// Package health 暴露健康检查端点。
//
// 职责: 提供 /api/health，用于探活 / 反代健康检查。
// 场景: docker healthcheck / nginx upstream / k8s liveness。
// 可替换性: 后续可扩展为 readiness（检查数据目录、索引器存活等）。
package health

import (
	"encoding/json"
	"net/http"
)

const serviceName = "salvage_service"

// healthResponse 是 /api/health 的固定响应结构。
type healthResponse struct {
	Status  string `json:"status"`
	Service string `json:"service"`
}

// Handler 返回 JSON {"status":"ok","service":"salvage_service"}。
func Handler() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(healthResponse{
			Status:  "ok",
			Service: serviceName,
		})
	}
}
