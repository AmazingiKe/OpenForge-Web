// Package sse 提供 Server-Sent Events 写入工具。
//
// 职责: 统一封装 SSE 响应头与单条事件写入（event/data/id 字段）。
// 场景: /sse/projects/* /sse/archive/{job_id} /sse/scavenge/{scan_id} 推流。
// 可替换性: 不依赖三方库，可平滑替换为 tmaxmax/go-sse 或 sse.Server 实现。
package sse

import (
	"encoding/json"
	"fmt"
	"net/http"
)

// 错误：响应不支持 Flusher，无法做 SSE。
var errNotFlushable = fmt.Errorf("response writer does not support flushing")

// PrepareHeaders 在首字节前设置 SSE 标准响应头与反代关键 Header。
func PrepareHeaders(w http.ResponseWriter) error {
	flusher, ok := w.(http.Flusher)
	if !ok {
		return errNotFlushable
	}
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-cache")
	h.Set("Connection", "keep-alive")
	h.Set("X-Accel-Buffering", "no") // 关闭 nginx 缓冲（与架构文档 §5.1 对齐）
	w.WriteHeader(http.StatusOK)
	flusher.Flush()
	return nil
}

// SendEvent 写一条 SSE 事件；payload 会被 json 序列化为 data 字段。
func SendEvent(w http.ResponseWriter, event string, payload any) error {
	flusher, ok := w.(http.Flusher)
	if !ok {
		return errNotFlushable
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal sse payload: %w", err)
	}
	if _, err := fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, body); err != nil {
		return err
	}
	flusher.Flush()
	return nil
}
