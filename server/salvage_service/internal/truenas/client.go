// 职责: TrueNAS WS 客户端 —— 维护单条长连接 + RPC 请求/响应配对 + ping/pong 心跳。
// 场景: 上层 Service daemon 周期调用 Call(ctx, "system.info", nil) 等方法。
// 可替换性: 不感知业务，只暴露 Connect/Call/Subscribe/Close；可被任意 daemon 复用。
package truenas

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

// 各阶段的内置超时（避免无限阻塞）。
const (
	dialTimeout    = 10 * time.Second
	handshakeTime  = 5 * time.Second
	callTimeoutDef = 10 * time.Second
	// 32 MiB 单帧上限：构成扫描的 filesystem.listdir 对超大目录（上万同级文件）
	// 单个响应可超 1 MiB，旧值会触发 read limit 断连。监控类小响应不受影响。
	readWriteLimit = 32 << 20
)

// 内部错误。
var (
	ErrNotConnected    = errors.New("truenas: client not connected")
	ErrHandshakeFailed = errors.New("truenas: ddp handshake failed")
	ErrAuthFailed      = errors.New("truenas: api key authentication failed")
)

// ClientOptions 用 zero-value 即可（NewClient 内部填默认）。
type ClientOptions struct {
	URL       string // 例如 wss://truenas.example.com/websocket
	APIKey    string
	VerifyTLS bool          // false 时跳过自签证书校验
	Logger    *slog.Logger  // nil 则用 slog.Default()
}

// Client 单条 WS 长连接的封装；并发安全。
type Client struct {
	opts ClientOptions
	log  *slog.Logger

	mu      sync.Mutex
	conn    *websocket.Conn
	pending map[string]chan frame      // method id → 结果通道
	subs    map[string]*Subscription   // sub id → 订阅句柄
	subColl map[string]*Subscription   // collection 名 → 订阅句柄（reporting.realtime 这类 1:1 假设）
	closed  atomic.Bool
	nextID  atomic.Int64

	writeMu sync.Mutex // 保护 conn.Write（DDP 串行写）
}

// SubEvent 是订阅推送的统一事件（覆盖 added/changed/removed/ready/nosub）。
type SubEvent struct {
	Type       string          // added | changed | removed | ready | nosub
	Collection string          // server 推的 collection 名
	DocID      string          // 文档 id（ready/nosub 时为空）
	Fields     json.RawMessage // added/changed 时的字段（map[string]any）
	Cleared    []string        // changed 时被清空的字段
}

// Subscription 是订阅句柄；通过 Events 读推送，Close 取消订阅。
type Subscription struct {
	ID     string
	Name   string
	Events <-chan SubEvent

	client *Client
	out    chan SubEvent
}

// Close 取消订阅；幂等。
func (s *Subscription) Close() error {
	if s == nil || s.client == nil {
		return nil
	}
	c := s.client
	c.mu.Lock()
	delete(c.subs, s.ID)
	delete(c.subColl, s.Name)
	c.mu.Unlock()
	// 通知服务端
	_ = c.writeFrame(frame{Msg: msgUnsub, ID: s.ID})
	return nil
}

// NewClient 构造客户端；不会立即连接。
func NewClient(opts ClientOptions) *Client {
	if opts.Logger == nil {
		opts.Logger = slog.Default()
	}
	return &Client{
		opts:    opts,
		log:     opts.Logger.With("component", "truenas"),
		pending: make(map[string]chan frame),
		subs:    make(map[string]*Subscription),
		subColl: make(map[string]*Subscription),
	}
}

// Subscribe 发起 DDP 订阅；返回 Subscription，调用方通过 Events 通道收事件。
// buffer 为事件缓冲区容量（满时丢弃旧事件，避免阻塞 readLoop）。
func (c *Client) Subscribe(ctx context.Context, name string, params any, buffer int) (*Subscription, error) {
	if buffer <= 0 {
		buffer = 64
	}
	c.mu.Lock()
	if c.conn == nil {
		c.mu.Unlock()
		return nil, ErrNotConnected
	}
	c.mu.Unlock()

	id := strconv.FormatInt(c.nextID.Add(1), 10)
	rawParams, err := encodeParams(params)
	if err != nil {
		return nil, fmt.Errorf("truenas: encode sub params: %w", err)
	}

	out := make(chan SubEvent, buffer)
	sub := &Subscription{
		ID:     id,
		Name:   name,
		Events: out,
		client: c,
		out:    out,
	}

	c.mu.Lock()
	c.subs[id] = sub
	c.subColl[name] = sub
	c.mu.Unlock()

	if err := c.writeFrame(frame{
		Msg:    msgSub,
		ID:     id,
		Name:   name,
		Params: rawParams,
	}); err != nil {
		c.mu.Lock()
		delete(c.subs, id)
		delete(c.subColl, name)
		c.mu.Unlock()
		return nil, fmt.Errorf("truenas: send sub: %w", err)
	}
	_ = ctx // ctx 当前仅用于将来扩展（如等待 ready 同步语义）
	return sub, nil
}

// Connect 完成三步：拨号 → DDP 握手 → API key 认证。
// 成功后启动后台 reader goroutine；失败回收所有资源。
func (c *Client) Connect(ctx context.Context) error {
	if c.closed.Load() {
		return errors.New("truenas: client already closed")
	}

	dialCtx, cancel := context.WithTimeout(ctx, dialTimeout)
	defer cancel()

	httpClient := &http.Client{}
	if !c.opts.VerifyTLS {
		httpClient.Transport = &http.Transport{
			TLSClientConfig: &tls.Config{InsecureSkipVerify: true}, //nolint:gosec // 自签 NAS 场景
		}
	}

	conn, _, err := websocket.Dial(dialCtx, c.opts.URL, &websocket.DialOptions{
		HTTPClient: httpClient,
	})
	if err != nil {
		return fmt.Errorf("truenas: dial %s failed: %w", c.opts.URL, err)
	}
	conn.SetReadLimit(readWriteLimit)

	c.mu.Lock()
	c.conn = conn
	c.mu.Unlock()

	// 启动 reader（必须在握手前启动，握手响应也走它）
	go c.readLoop()

	// DDP 握手
	if err := c.handshake(ctx); err != nil {
		_ = c.Close()
		return err
	}

	// API key 认证
	if err := c.authenticate(ctx); err != nil {
		_ = c.Close()
		return err
	}

	c.log.Info("truenas connected", "url", c.opts.URL)
	return nil
}

// handshake 阻塞等 connected 响应（专门的 ID-less 同步等待）。
func (c *Client) handshake(ctx context.Context) error {
	if err := c.writeFrame(connectFrame()); err != nil {
		return fmt.Errorf("%w: send connect: %v", ErrHandshakeFailed, err)
	}

	// 握手响应没有 id，临时插一个 "__handshake__" 等待通道
	ch := make(chan frame, 1)
	c.mu.Lock()
	c.pending["__handshake__"] = ch
	c.mu.Unlock()
	defer func() {
		c.mu.Lock()
		delete(c.pending, "__handshake__")
		c.mu.Unlock()
	}()

	select {
	case f := <-ch:
		if f.Msg == msgConnected {
			return nil
		}
		return fmt.Errorf("%w: got msg=%s", ErrHandshakeFailed, f.Msg)
	case <-time.After(handshakeTime):
		return fmt.Errorf("%w: timeout", ErrHandshakeFailed)
	case <-ctx.Done():
		return ctx.Err()
	}
}

// authenticate 调用 auth.login_with_api_key，期望 result=true。
func (c *Client) authenticate(ctx context.Context) error {
	authCtx, cancel := context.WithTimeout(ctx, callTimeoutDef)
	defer cancel()

	raw, err := c.Call(authCtx, "auth.login_with_api_key", []any{c.opts.APIKey})
	if err != nil {
		return fmt.Errorf("%w: %v", ErrAuthFailed, err)
	}
	var ok bool
	if err := json.Unmarshal(raw, &ok); err != nil || !ok {
		return fmt.Errorf("%w: result=%s", ErrAuthFailed, string(raw))
	}
	return nil
}

// Call 同步调用一个 TrueNAS RPC 方法；ctx 控制超时。
// params 会被 JSON 编码（nil → 空数组 []，符合 DDP）。
func (c *Client) Call(ctx context.Context, method string, params any) (json.RawMessage, error) {
	c.mu.Lock()
	if c.conn == nil {
		c.mu.Unlock()
		return nil, ErrNotConnected
	}
	c.mu.Unlock()

	id := strconv.FormatInt(c.nextID.Add(1), 10)
	rawParams, err := encodeParams(params)
	if err != nil {
		return nil, fmt.Errorf("truenas: encode params: %w", err)
	}

	ch := make(chan frame, 1)
	c.mu.Lock()
	c.pending[id] = ch
	c.mu.Unlock()
	defer func() {
		c.mu.Lock()
		delete(c.pending, id)
		c.mu.Unlock()
	}()

	if err := c.writeFrame(frame{
		Msg:    msgMethod,
		ID:     id,
		Method: method,
		Params: rawParams,
	}); err != nil {
		return nil, fmt.Errorf("truenas: send call: %w", err)
	}

	select {
	case f := <-ch:
		if f.Error != nil {
			return nil, fmt.Errorf("truenas rpc error: %s (%s)", f.Error.Reason, f.Error.ErrName)
		}
		return f.Result, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// Close 主动关闭连接；幂等。
func (c *Client) Close() error {
	if !c.closed.CompareAndSwap(false, true) {
		return nil
	}
	c.mu.Lock()
	conn := c.conn
	c.conn = nil
	// 唤醒所有等待的 caller，避免泄漏
	for _, ch := range c.pending {
		close(ch)
	}
	c.pending = make(map[string]chan frame)
	// 关闭所有订阅事件通道
	for _, sub := range c.subs {
		close(sub.out)
	}
	c.subs = make(map[string]*Subscription)
	c.subColl = make(map[string]*Subscription)
	c.mu.Unlock()
	if conn != nil {
		return conn.Close(websocket.StatusNormalClosure, "client closed")
	}
	return nil
}

// readLoop 是后台读循环：解析每条 frame → 按 id/msg 分发给等待者。
func (c *Client) readLoop() {
	defer func() {
		c.log.Debug("truenas read loop exited")
	}()

	for {
		c.mu.Lock()
		conn := c.conn
		c.mu.Unlock()
		if conn == nil {
			return
		}

		_, data, err := conn.Read(context.Background())
		if err != nil {
			if !c.closed.Load() {
				c.log.Warn("truenas read failed", "err", err)
			}
			_ = c.Close()
			return
		}

		var f frame
		if err := json.Unmarshal(data, &f); err != nil {
			c.log.Warn("truenas malformed frame", "err", err, "raw", string(data))
			continue
		}

		c.dispatch(f)
	}
}

// dispatch 按消息类型分流：result/updated → 找 id 对应通道；ping → 自动 pong；connected/failed → 握手通道。
func (c *Client) dispatch(f frame) {
	switch f.Msg {
	case msgPing:
		// DDP 心跳：回 pong（id 可选透传）
		_ = c.writeFrame(frame{Msg: msgPong, ID: f.ID})

	case msgConnected, msgFailed:
		c.deliver("__handshake__", f)

	case msgResult:
		c.deliver(f.ID, f)

	case msgUpdated:
		// updated 表示方法已应用；我们的 Call 只等 result，忽略
		return

	case msgPong:
		return

	case msgAdded, msgChanged, msgRemoved:
		c.deliverSubByCollection(f.Collection, SubEvent{
			Type:       f.Msg,
			Collection: f.Collection,
			DocID:      f.ID,
			Fields:     f.Fields,
			Cleared:    f.Cleared,
		})

	case msgReady:
		for _, subID := range f.Subs {
			c.deliverSubByID(subID, SubEvent{Type: msgReady})
		}

	case msgNoSub:
		c.deliverSubByID(f.ID, SubEvent{Type: msgNoSub})

	default:
		c.log.Debug("truenas unhandled frame", "msg", f.Msg)
	}
}

// deliverSubByCollection 按 collection 名找订阅 → 投递事件。
func (c *Client) deliverSubByCollection(coll string, ev SubEvent) {
	c.mu.Lock()
	sub, ok := c.subColl[coll]
	c.mu.Unlock()
	if !ok {
		return
	}
	c.sendSubEvent(sub, ev)
}

// deliverSubByID 按 sub id 找订阅 → 投递事件。
func (c *Client) deliverSubByID(id string, ev SubEvent) {
	c.mu.Lock()
	sub, ok := c.subs[id]
	c.mu.Unlock()
	if !ok {
		return
	}
	c.sendSubEvent(sub, ev)
}

// sendSubEvent 非阻塞投递；缓冲满时丢弃最旧事件（保持最新）。
func (c *Client) sendSubEvent(sub *Subscription, ev SubEvent) {
	select {
	case sub.out <- ev:
	default:
		// 通道满：丢弃最旧，塞新的（实时监控场景下"最新值最重要"）
		select {
		case <-sub.out:
		default:
		}
		select {
		case sub.out <- ev:
		default:
			c.log.Warn("truenas sub event dropped", "sub", sub.Name)
		}
	}
}

// deliver 把 frame 投递到 pending[id]；如果没人在等就丢弃（避免阻塞）。
func (c *Client) deliver(id string, f frame) {
	c.mu.Lock()
	ch, ok := c.pending[id]
	c.mu.Unlock()
	if !ok {
		return
	}
	select {
	case ch <- f:
	default:
		c.log.Warn("truenas deliver dropped (no receiver)", "id", id)
	}
}

// writeFrame 串行写一帧到 conn（DDP 不支持并发写）。
func (c *Client) writeFrame(f frame) error {
	data, err := json.Marshal(f)
	if err != nil {
		return err
	}
	c.writeMu.Lock()
	defer c.writeMu.Unlock()

	c.mu.Lock()
	conn := c.conn
	c.mu.Unlock()
	if conn == nil {
		return ErrNotConnected
	}

	writeCtx, cancel := context.WithTimeout(context.Background(), callTimeoutDef)
	defer cancel()
	return conn.Write(writeCtx, websocket.MessageText, data)
}

// encodeParams 将 params 序列化为 DDP 期望的 JSON 数组。
func encodeParams(params any) (json.RawMessage, error) {
	if params == nil {
		return json.RawMessage("[]"), nil
	}
	// 已是数组/切片直接编；其它包一层
	switch v := params.(type) {
	case []any, []string, []int, []float64, []bool:
		return json.Marshal(v)
	case json.RawMessage:
		return v, nil
	default:
		return json.Marshal([]any{v})
	}
}
