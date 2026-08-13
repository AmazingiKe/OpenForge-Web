// Command truenas-smoke 是 TrueNAS WS 客户端的最小连通性测试。
//
// 职责: 加载 .env → 连接 TrueNAS → 依次调用 system.info / pool.query / interface.query → 打印 JSON。
// 场景: 部署前手工验收；CI 不跑。
// 可替换性: 仅依赖 truenas.Client 公开 API，方法名可任意替换。
//
// 用法（在 server/salvage_service 目录下）:
//
//	go run ./cmd/truenas-smoke
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"time"

	"github.com/amazing-ike/forge_web/salvage_service/internal/config"
	"github.com/amazing-ike/forge_web/salvage_service/internal/truenas"
	"github.com/joho/godotenv"
)

// env 候选路径（与 main 入口对齐）
var envCandidates = []string{
	"../.env",
	"../../.env",
	"../../../.env",
	".env",
}

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelDebug}))
	slog.SetDefault(logger)

	for _, p := range envCandidates {
		if err := godotenv.Load(p); err == nil {
			logger.Info("dotenv loaded", "path", p)
			break
		}
	}

	cfg, err := config.Load()
	if err != nil {
		logger.Error("load config failed", "err", err)
		os.Exit(1)
	}
	if !cfg.TrueNASEnabled() {
		logger.Error("truenas not configured",
			"hint", "set PROJECT_TRUENAS_WS_URL and PROJECT_TRUENAS_KEY in server/.env",
		)
		os.Exit(1)
	}

	client := truenas.NewClient(truenas.ClientOptions{
		URL:       cfg.TrueNASWSURL,
		APIKey:    cfg.TrueNASAPIKey,
		VerifyTLS: cfg.TrueNASVerifyTLS,
		Logger:    logger,
	})

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	if err := client.Connect(ctx); err != nil {
		logger.Error("connect failed", "err", err)
		os.Exit(1)
	}
	defer client.Close()

	// 依次试三个核心方法，任何一个失败不中断（便于一次性看响应形态）
	probe(ctx, client, "system.info", nil)
	probe(ctx, client, "pool.query", nil)
	probe(ctx, client, "pool.dataset.query", nil)
	probe(ctx, client, "interface.query", nil)

	// 跑 collector 15 秒，每次 emit 打一行
	probeCollector(client, cfg, 15*time.Second)
}

func probeCollector(client *truenas.Client, cfg *config.Config, duration time.Duration) {
	col := truenas.NewCollector(client, truenas.CollectorConfig{
		Host:          "truenas.example.com",
		PoolPollSec:   5,
		SystemPollSec: 60,
	}, slog.Default())

	col.SetEmitter(func(m truenas.HostMetrics) {
		fmt.Printf("\n[%s] cpu=%.1f%% mem free=%.1fG arc=%.1fG svc=%.1fG | pool %s used=%.0f%% free=%.1fT | %s rx=%.1fKB/s tx=%.1fMB/s\n",
			m.Timestamp.Format("15:04:05"),
			m.CPU.UsagePercent,
			float64(m.Memory.FreeBytes)/(1<<30),
			float64(m.Memory.ZFSCacheBytes)/(1<<30),
			float64(m.Memory.ServicesBytes)/(1<<30),
			m.Pool.Name, m.Pool.UsedPercent,
			float64(m.Pool.FreeBytes)/(1<<40),
			m.Network.Iface,
			m.Network.RxBps/1024,
			m.Network.TxBps/(1<<20),
		)
	})

	ctx, cancel := context.WithTimeout(context.Background(), duration)
	defer cancel()
	if err := col.Run(ctx); err != nil {
		slog.Error("collector exited", "err", err)
	}
}

func probeSubscription(client *truenas.Client, name string, maxEvents int, timeout time.Duration) {
	subCtx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	sub, err := client.Subscribe(subCtx, name, nil, 32)
	if err != nil {
		slog.Error("subscribe failed", "name", name, "err", err)
		return
	}
	defer sub.Close()

	fmt.Printf("\n=== SUB %s (collect %d events, %s timeout) ===\n", name, maxEvents, timeout)
	got := 0
	for got < maxEvents {
		select {
		case ev, ok := <-sub.Events:
			if !ok {
				fmt.Println("(channel closed)")
				return
			}
			if ev.Type == "ready" {
				fmt.Println("[ready]")
				continue
			}
			if ev.Type == "nosub" {
				fmt.Println("[nosub - server rejected]")
				return
			}
			got++
			var pretty any
			fieldsRaw := ev.Fields
			if err := json.Unmarshal(fieldsRaw, &pretty); err == nil {
				// 探字段时打印 top-level keys + 单核心样本（避免 24 核 × 12 字段刷屏）
				if m, ok := pretty.(map[string]any); ok {
					keys := make([]string, 0, len(m))
					for k := range m {
						keys = append(keys, k)
					}
					fmt.Printf("\n--- event #%d [%s] TOP-LEVEL keys = %v ---\n", got, ev.Type, keys)
					if cpu, ok := m["cpu"].(map[string]any); ok {
						for coreKey, v := range cpu {
							sample, _ := json.MarshalIndent(v, "", "  ")
							fmt.Printf("cpu[%q] sample = %s\n", coreKey, sample)
							break
						}
					}
					for _, k := range []string{"virtual_memory", "memory", "interfaces", "interface", "disks", "pools"} {
						if v, ok := m[k]; ok {
							sample, _ := json.MarshalIndent(v, "", "  ")
							if len(sample) > 1200 {
								sample = append(sample[:1200], []byte("\n... (truncated)")...)
							}
							fmt.Printf("\n%s = %s\n", k, sample)
						}
					}
					continue
				}
				out, _ := json.MarshalIndent(pretty, "", "  ")
				if len(out) > 1000 {
					out = append(out[:1000], []byte("\n... (truncated)")...)
				}
				fmt.Printf("\n--- event #%d [%s collection=%s doc=%s] ---\n%s\n",
					got, ev.Type, ev.Collection, ev.DocID, out)
			} else {
				fmt.Printf("\n--- event #%d [%s] raw ---\n%s\n", got, ev.Type, string(fieldsRaw))
			}
		case <-subCtx.Done():
			fmt.Printf("(timeout after %d events)\n", got)
			return
		}
	}
}

func probe(ctx context.Context, client *truenas.Client, method string, params any) {
	callCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()

	raw, err := client.Call(callCtx, method, params)
	if err != nil {
		slog.Error("call failed", "method", method, "err", err)
		return
	}

	// 美化打印（前 800 字节足以判断形态）
	var pretty any
	if err := json.Unmarshal(raw, &pretty); err == nil {
		out, _ := json.MarshalIndent(pretty, "", "  ")
		if len(out) > 800 {
			fmt.Printf("\n=== %s ===\n%s\n... (truncated, total %d bytes)\n", method, out[:800], len(out))
			return
		}
		fmt.Printf("\n=== %s ===\n%s\n", method, out)
		return
	}
	fmt.Printf("\n=== %s (raw) ===\n%s\n", method, string(raw))
}
