// 职责: TrueNAS 实时指标采集守护 —— 整合 system.info + pool.query + reporting.realtime 订阅，输出 HostMetrics 流。
// 场景: salvage_service 启动期作为后台 goroutine 长跑；推 events.Hub 给 SSE 转发。
// 可替换性: 通过 EmitFunc 回调解耦，可替换为 channel/Kafka/HTTP push 等任何 sink。
package truenas

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync"
	"time"
)

// CollectorConfig 是 Collector 的可配置项；零值给出合理默认。
type CollectorConfig struct {
	Host          string // 显示用 host 名（前端展示）；空则用 WS URL 兜底
	PoolName      string // 关注的池名；空则取第一个
	InterfaceName string // 关注的接口名；空则取第一个 LINK_STATE_UP 物理口
	PoolPollSec   int    // pool.query 重拉周期（默认 30s；容量变化慢）
	SystemPollSec int    // system.info 重拉周期（默认 300s；几乎不变）
}

// EmitFunc 是 Collector 的输出回调；每次 metrics 更新时被调用（同步阻塞，调用方不应耗时）。
type EmitFunc func(HostMetrics)

// Collector 是采集器；并发安全。
type Collector struct {
	client *Client
	cfg    CollectorConfig
	log    *slog.Logger

	mu     sync.RWMutex
	latest HostMetrics
	hasData bool

	emit EmitFunc
}

// NewCollector 构造采集器；client 必须已 Connect。
func NewCollector(client *Client, cfg CollectorConfig, logger *slog.Logger) *Collector {
	if logger == nil {
		logger = slog.Default()
	}
	if cfg.PoolPollSec <= 0 {
		cfg.PoolPollSec = 30
	}
	if cfg.SystemPollSec <= 0 {
		cfg.SystemPollSec = 300
	}
	return &Collector{
		client: client,
		cfg:    cfg,
		log:    logger.With("component", "truenas.collector"),
	}
}

// SetEmitter 设置数据更新回调（线程安全；可在 Run 启动后随时切换）。
func (c *Collector) SetEmitter(fn EmitFunc) {
	c.mu.Lock()
	c.emit = fn
	c.mu.Unlock()
}

// Latest 返回最新一次快照（无数据时 hasData=false）。
func (c *Collector) Latest() (HostMetrics, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	return c.latest, c.hasData
}

// Run 阻塞执行；ctx 取消时退出，期间任何子任务失败均记录 + 返回。
func (c *Collector) Run(ctx context.Context) error {
	// 1. 初次拉静态数据
	if err := c.refreshSystemInfo(ctx); err != nil {
		return fmt.Errorf("initial system.info: %w", err)
	}
	if err := c.refreshPoolQuery(ctx); err != nil {
		// 池查询失败不致命（可能权限不足）；记录后继续
		c.log.Warn("initial pool.query failed", "err", err)
	}

	// 2. 订阅 reporting.realtime
	sub, err := c.client.Subscribe(ctx, "reporting.realtime", nil, 64)
	if err != nil {
		return fmt.Errorf("subscribe reporting.realtime: %w", err)
	}
	defer sub.Close()

	// 3. 周期刷新 pool / system 信息
	poolTicker := time.NewTicker(time.Duration(c.cfg.PoolPollSec) * time.Second)
	defer poolTicker.Stop()
	sysTicker := time.NewTicker(time.Duration(c.cfg.SystemPollSec) * time.Second)
	defer sysTicker.Stop()

	c.log.Info("collector started",
		"host", c.cfg.Host,
		"pool_pref", c.cfg.PoolName,
		"iface_pref", c.cfg.InterfaceName,
		"pool_poll_sec", c.cfg.PoolPollSec,
	)

	for {
		select {
		case <-ctx.Done():
			c.log.Info("collector stopped", "reason", ctx.Err())
			return nil

		case ev, ok := <-sub.Events:
			if !ok {
				return errors.New("realtime subscription closed unexpectedly")
			}
			c.onRealtimeEvent(ev)

		case <-poolTicker.C:
			if err := c.refreshPoolQuery(ctx); err != nil {
				c.log.Warn("pool.query refresh failed", "err", err)
			}

		case <-sysTicker.C:
			if err := c.refreshSystemInfo(ctx); err != nil {
				c.log.Warn("system.info refresh failed", "err", err)
			}
		}
	}
}

// refreshSystemInfo 同步调用 system.info → 合并入 latest（仅覆盖静态字段）。
func (c *Collector) refreshSystemInfo(ctx context.Context) error {
	callCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()

	raw, err := c.client.Call(callCtx, "system.info", nil)
	if err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if err := parseSystemInfo(raw, &c.latest); err != nil {
		return err
	}
	// 用 hostname 兜底（若 config 未给）
	if c.latest.Host == "" {
		c.latest.Host = c.cfg.Host
	}
	return nil
}

// refreshPoolQuery 同步拉两次：
//  1. pool.query → 拿 name / disk_count / healthy (zpool 视角，对 UI 不重要的字段)
//  2. pool.dataset.query → 拿真实可用容量 (ZFS dataset 视角，与 TrueNAS UI 完全一致)
//
// 分两个 RPC 是因为 TrueNAS 没单一 API 同时返回这两类字段；5s 周期内额外一次调用可接受。
func (c *Collector) refreshPoolQuery(ctx context.Context) error {
	callCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()

	poolRaw, err := c.client.Call(callCtx, "pool.query", nil)
	if err != nil {
		return fmt.Errorf("pool.query: %w", err)
	}
	dsRaw, err := c.client.Call(callCtx, "pool.dataset.query", nil)
	if err != nil {
		return fmt.Errorf("pool.dataset.query: %w", err)
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	if err := parsePoolQuery(poolRaw, c.cfg.PoolName, &c.latest); err != nil {
		return err
	}
	if err := applyDatasetCapacity(dsRaw, &c.latest); err != nil {
		c.log.Warn("dataset capacity apply failed; falling back to zpool view", "err", err)
	}
	return nil
}

// onRealtimeEvent 把 reporting.realtime 推送合并入 latest → emit 通知订阅者。
func (c *Collector) onRealtimeEvent(ev SubEvent) {
	switch ev.Type {
	case msgAdded, msgChanged:
		// fields 即整个 metrics 快照
	case msgReady:
		c.log.Debug("realtime subscription ready")
		return
	case msgNoSub:
		c.log.Warn("realtime subscription rejected")
		return
	default:
		return
	}

	c.mu.Lock()
	if err := applyRealtime(ev.Fields, c.cfg.InterfaceName, &c.latest); err != nil {
		c.mu.Unlock()
		c.log.Warn("apply realtime event failed", "err", err)
		return
	}
	c.latest.Host = c.cfg.Host
	c.latest.Timestamp = time.Now().UTC()
	c.hasData = true
	snapshot := c.latest
	emit := c.emit
	c.mu.Unlock()

	if emit != nil {
		emit(snapshot)
	}
}
