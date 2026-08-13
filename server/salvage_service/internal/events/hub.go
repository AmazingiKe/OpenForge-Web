// Package events — in-process pub/sub Hub 实现。
//
// 职责: 多订阅者并发分发；订阅者 channel 满则丢最旧（newest-wins）防慢消费拖死生产者。
// 场景: 三条 lane 的 emitter 共享同一 Hub；HTTP /sse/* handler 订阅过滤后的事件流。
// 可替换性: 通过 Emitter 接口对上游兼容；订阅模型可换 NATS / Redis Pub/Sub。
package events

import (
	"log/slog"
	"sync"

	"github.com/google/uuid"
)

// 默认参数（禁止散落到调用处的魔法值）。
const (
	defaultBufSize = 256
)

// EventFilter 描述订阅者关心的事件子集；零值表示全订阅。
type EventFilter struct {
	Lane  string   // 空字符串表示不过滤 lane
	JobID string   // 空字符串表示不过滤 job_id
	Types []string // 空切片表示不过滤事件类型
}

// Subscriber 表示一个活跃订阅者。
type Subscriber struct {
	ID     uuid.UUID
	Filter EventFilter
	Ch     chan Event
}

// HubOption 是 Hub 构造期可调参数（函数选项模式）。
type HubOption func(*Hub)

// WithBufSize 自定义每订阅者 channel buffer 大小。
func WithBufSize(n int) HubOption {
	return func(h *Hub) {
		if n > 0 {
			h.bufSize = n
		}
	}
}

// WithSlogFallback 控制是否在 Emit 时同步写一份 slog（兼容旧 SlogEmitter 行为）。
func WithSlogFallback(enabled bool) HubOption {
	return func(h *Hub) {
		h.slogFallback = enabled
	}
}

// WithLogger 自定义 slog logger（默认使用 slog.Default()）。
func WithLogger(logger *slog.Logger) HubOption {
	return func(h *Hub) {
		if logger != nil {
			h.logger = logger
		}
	}
}

// Hub 是 in-process pub/sub 总线。
type Hub struct {
	subscribers  map[uuid.UUID]*Subscriber
	mu           sync.RWMutex
	bufSize      int
	slogFallback bool
	logger       *slog.Logger
	closed       bool
}

// NewHub 构造一个新的 Hub。
func NewHub(opts ...HubOption) *Hub {
	h := &Hub{
		subscribers:  make(map[uuid.UUID]*Subscriber),
		bufSize:      defaultBufSize,
		slogFallback: false,
		logger:       slog.Default(),
	}
	for _, opt := range opts {
		opt(h)
	}
	return h
}

// Emit 把事件分发到所有匹配的订阅者；channel 满时丢最旧。
func (h *Hub) Emit(event Event) {
	if h.slogFallback {
		h.logger.Info("salvage event",
			"type", event.Type,
			"lane", event.Lane,
			"job_id", event.JobID,
			"payload", event.Payload,
			"emitted_at", event.EmittedAt,
		)
	}

	h.mu.RLock()
	defer h.mu.RUnlock()
	if h.closed {
		return
	}

	for _, sub := range h.subscribers {
		if !matchFilter(sub.Filter, event) {
			continue
		}
		h.deliver(sub, event)
	}
}

// deliver 将事件投递给单个订阅者；channel 满则丢最旧再写入。
func (h *Hub) deliver(sub *Subscriber, event Event) {
	select {
	case sub.Ch <- event:
		return
	default:
	}
	// 慢消费：丢一条最旧的，再尝试写
	select {
	case <-sub.Ch:
		h.logger.Warn("sse subscriber slow, dropped oldest event",
			"subscriber", sub.ID.String(),
			"lane", event.Lane,
		)
	default:
	}
	select {
	case sub.Ch <- event:
	default:
		// 极端情况：仍然写不进去（被并发读者抢走名额），直接放弃这次投递
		h.logger.Warn("sse subscriber drop newest event",
			"subscriber", sub.ID.String(),
			"lane", event.Lane,
		)
	}
}

// Subscribe 注册一个订阅者；返回订阅句柄与取消函数。
func (h *Hub) Subscribe(filter EventFilter) (*Subscriber, func()) {
	sub := &Subscriber{
		ID:     uuid.New(),
		Filter: filter,
		Ch:     make(chan Event, h.bufSize),
	}

	h.mu.Lock()
	h.subscribers[sub.ID] = sub
	h.mu.Unlock()

	cancel := func() {
		h.unsubscribe(sub.ID)
	}
	return sub, cancel
}

// unsubscribe 从订阅集合移除并关闭 channel（仅关闭一次）。
func (h *Hub) unsubscribe(id uuid.UUID) {
	h.mu.Lock()
	defer h.mu.Unlock()
	sub, ok := h.subscribers[id]
	if !ok {
		return
	}
	delete(h.subscribers, id)
	close(sub.Ch)
}

// SubscriberCount 返回当前活跃订阅者数量（metrics 用）。
func (h *Hub) SubscriberCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.subscribers)
}

// Close 关闭 Hub：标记关闭、关闭所有订阅者 channel、清空 map。
func (h *Hub) Close() {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		return
	}
	h.closed = true
	for id, sub := range h.subscribers {
		close(sub.Ch)
		delete(h.subscribers, id)
	}
}

// matchFilter 判断事件是否命中订阅者过滤器。
func matchFilter(f EventFilter, e Event) bool {
	if f.Lane != "" && f.Lane != e.Lane {
		return false
	}
	if f.JobID != "" && f.JobID != e.JobID {
		return false
	}
	if len(f.Types) == 0 {
		return true
	}
	for _, t := range f.Types {
		if t == e.Type {
			return true
		}
	}
	return false
}
