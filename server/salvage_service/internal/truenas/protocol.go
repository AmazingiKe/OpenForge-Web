// Package truenas 实现 TrueNAS SCALE 的 WebSocket DDP 协议客户端，用于拉取项目盘实时指标。
//
// 职责: WS 长连接 + DDP 握手 + auth.login_with_api_key 认证 + JSON-RPC 风格方法调用。
// 场景: salvage_service 后端 daemon 周期采样 CPU/内存/存储池/网络，推 events.Hub。
// 可替换性: Protocol 与 Client 解耦；后续若 TrueNAS 切到 JSON-RPC v2 (24.x+) 只需替换底层 codec。
//
// 协议参考: https://docs.meteor.com/api/ddp (Meteor DDP) + TrueNAS SCALE WebSocket API
package truenas

import "encoding/json"

// DDP 消息类型常量。
const (
	msgConnect   = "connect"
	msgConnected = "connected"
	msgFailed    = "failed"
	msgMethod    = "method"
	msgResult    = "result"
	msgUpdated   = "updated"
	msgPing      = "ping"
	msgPong      = "pong"
	msgSub       = "sub"
	msgNoSub     = "nosub"
	msgReady     = "ready"
	msgAdded     = "added"
	msgChanged   = "changed"
	msgRemoved   = "removed"
	msgUnsub     = "unsub"
)

const ddpVersion = "1"

// frame 是收/发的统一 DDP 消息载体；不存在的字段 omitempty 自然省略。
type frame struct {
	Msg     string          `json:"msg"`
	ID      string          `json:"id,omitempty"`
	Method  string          `json:"method,omitempty"`
	Params  json.RawMessage `json:"params,omitempty"`
	Result  json.RawMessage `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
	Version string          `json:"version,omitempty"`
	Support []string        `json:"support,omitempty"`
	Session string          `json:"session,omitempty"`
	Name    string          `json:"name,omitempty"`        // sub/unsub 名称
	Subs    []string        `json:"subs,omitempty"`        // ready 携带的订阅 ID
	Methods []string        `json:"methods,omitempty"`     // updated 携带的 method ID

	// 订阅推送字段（added/changed/removed）
	Collection string          `json:"collection,omitempty"`
	Fields     json.RawMessage `json:"fields,omitempty"`
	Cleared    []string        `json:"cleared,omitempty"`
}

// rpcError 是 TrueNAS 返回的方法错误体。
type rpcError struct {
	Error   any    `json:"error"`
	Reason  string `json:"reason,omitempty"`
	Message string `json:"message,omitempty"`
	ErrName string `json:"errname,omitempty"`
}

// connectFrame 构造握手消息。
func connectFrame() frame {
	return frame{
		Msg:     msgConnect,
		Version: ddpVersion,
		Support: []string{ddpVersion},
	}
}
