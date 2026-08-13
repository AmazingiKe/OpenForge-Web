// 职责: TrueNAS 实时指标的标准化数据结构 + 原始响应解析（解耦 client 协议层与上层 collector）。
// 场景: collector 拼装 system.info / pool.query / reporting.realtime 三路数据 → HostMetrics 单一快照。
// 可替换性: 字段命名对齐前端 HostMetricsBanner schema；后续换数据源（zabbix/prometheus）只需替换解析器。
package truenas

import (
	"encoding/json"
	"time"
)

// HostMetrics 是单次快照（推给前端的统一形态；snake_case 直接对齐前端类型）。
type HostMetrics struct {
	Host      string         `json:"host"`
	Version   string         `json:"version"`
	CPU       CPUMetrics     `json:"cpu"`
	Memory    MemoryMetrics  `json:"memory"`
	Pool      PoolMetrics    `json:"pool"`
	Network   NetworkMetrics `json:"network"`
	Timestamp time.Time      `json:"timestamp"`
}

type CPUMetrics struct {
	UsagePercent float64  `json:"usage_percent"`            // 所有核平均
	Cores        int      `json:"cores"`                    // 物理核
	Threads      int      `json:"threads"`                  // 逻辑核
	Model        string   `json:"model"`
	TemperatureC *float64 `json:"temperature_c,omitempty"`  // reporting.realtime 不含；先留 null
}

type MemoryMetrics struct {
	TotalBytes    int64 `json:"total_bytes"`
	FreeBytes     int64 `json:"free_bytes"`      // = memory.classes.unused
	ZFSCacheBytes int64 `json:"zfs_cache_bytes"` // = memory.classes.arc
	ServicesBytes int64 `json:"services_bytes"`  // = total - free - arc（剩余兜底）
}

type PoolMetrics struct {
	Name        string  `json:"name"`
	UsedPercent float64 `json:"used_percent"`
	FreeBytes   int64   `json:"free_bytes"`
	TotalBytes  int64   `json:"total_bytes"`
	DiskCount   int     `json:"disk_count"`
	Online      bool    `json:"online"`
}

type NetworkMetrics struct {
	Iface     string  `json:"iface"`
	RxBps     float64 `json:"rx_bps"`
	TxBps     float64 `json:"tx_bps"`
	LinkUp    bool    `json:"link_up"`
	SpeedMbps int     `json:"speed_mbps"`
}

// ==================== 原始响应结构（仅解析需要的字段） ====================

// rawSystemInfo 是 system.info 返回的子集。
type rawSystemInfo struct {
	Cores         int    `json:"cores"`          // 逻辑核
	PhysicalCores int    `json:"physical_cores"` // 物理核
	Model         string `json:"model"`
	Physmem       int64  `json:"physmem"`
	Version       string `json:"version"`
	Hostname      string `json:"hostname"`
}

// rawPool 是 pool.query 数组单元素的子集。
type rawPool struct {
	Name      string `json:"name"`
	Healthy   bool   `json:"healthy"`
	Allocated int64  `json:"allocated"`
	Free      int64  `json:"free"`
	Topology  *struct {
		Data []struct {
			Children []struct {
				Type string `json:"type"`
			} `json:"children"`
			Type string `json:"type"`
		} `json:"data"`
	} `json:"topology,omitempty"`
}

// rawDataset 是 pool.dataset.query 数组单元素的子集；池根 dataset 的 id == 池名。
// 用它替换 pool.query 的 free/allocated —— 后者是 zpool raw（含 parity 空间），UI 显示的是这个 ZFS 视角。
type rawDataset struct {
	ID        string         `json:"id"`
	Pool      string         `json:"pool"`
	Available rawDatasetSize `json:"available"`
	Used      rawDatasetSize `json:"used"`
}

type rawDatasetSize struct {
	Parsed int64 `json:"parsed"`
}

// rawRealtime 是 reporting.realtime 推送的字段（按 schema 探活结果）。
type rawRealtime struct {
	CPU            map[string]rawCPUCore   `json:"cpu"`
	VirtualMemory  rawVirtualMemory        `json:"virtual_memory"`
	Memory         rawMemory               `json:"memory"`
	Interfaces     map[string]rawInterface `json:"interfaces"`
}

type rawCPUCore struct {
	Idle   float64 `json:"idle"`
	Usage  float64 `json:"usage"`
}

type rawVirtualMemory struct {
	Total int64 `json:"total"`
	Used  int64 `json:"used"`
	Free  int64 `json:"free"`
}

type rawMemory struct {
	Classes struct {
		ARC    int64 `json:"arc"`
		Unused int64 `json:"unused"`
	} `json:"classes"`
}

type rawInterface struct {
	LinkState         string  `json:"link_state"`
	ReceivedBytesRate float64 `json:"received_bytes_rate"`
	SentBytesRate     float64 `json:"sent_bytes_rate"`
	Speed             *int    `json:"speed"`
}

// ==================== 解析函数 ====================

// parseSystemInfo 把 system.info 原始 JSON 填入 HostMetrics。
func parseSystemInfo(raw json.RawMessage, out *HostMetrics) error {
	var info rawSystemInfo
	if err := json.Unmarshal(raw, &info); err != nil {
		return err
	}
	out.Version = info.Version
	out.CPU.Cores = info.PhysicalCores
	out.CPU.Threads = info.Cores
	out.CPU.Model = info.Model
	out.Memory.TotalBytes = info.Physmem
	return nil
}

// parsePoolQuery 选取第一个匹配名的池（preferName 为空则取第一个）→ 填入 HostMetrics.Pool。
func parsePoolQuery(raw json.RawMessage, preferName string, out *HostMetrics) error {
	var pools []rawPool
	if err := json.Unmarshal(raw, &pools); err != nil {
		return err
	}
	if len(pools) == 0 {
		return nil
	}
	chosen := pools[0]
	if preferName != "" {
		for _, p := range pools {
			if p.Name == preferName {
				chosen = p
				break
			}
		}
	}
	total := chosen.Allocated + chosen.Free
	usedPct := 0.0
	if total > 0 {
		usedPct = float64(chosen.Allocated) / float64(total) * 100
	}
	out.Pool = PoolMetrics{
		Name:        chosen.Name,
		UsedPercent: usedPct,
		FreeBytes:   chosen.Free,
		TotalBytes:  total,
		DiskCount:   countPoolDisks(chosen),
		Online:      chosen.Healthy,
	}
	return nil
}

// applyDatasetCapacity 用 pool.dataset.query 池根 dataset 的 available/used 覆盖 free/total。
// 选择匹配 out.Pool.Name 的根 dataset（id == 池名）；找不到时不动既有数据。
func applyDatasetCapacity(raw json.RawMessage, out *HostMetrics) error {
	var datasets []rawDataset
	if err := json.Unmarshal(raw, &datasets); err != nil {
		return err
	}
	if out.Pool.Name == "" {
		return nil
	}
	for _, ds := range datasets {
		if ds.ID != out.Pool.Name {
			continue
		}
		out.Pool.FreeBytes = ds.Available.Parsed
		out.Pool.TotalBytes = ds.Available.Parsed + ds.Used.Parsed
		if out.Pool.TotalBytes > 0 {
			out.Pool.UsedPercent = float64(ds.Used.Parsed) / float64(out.Pool.TotalBytes) * 100
		}
		return nil
	}
	return nil
}

// countPoolDisks 数 topology.data.*.children 累加 —— TrueNAS pool topology 是 vdev 树。
func countPoolDisks(p rawPool) int {
	if p.Topology == nil {
		return 0
	}
	n := 0
	for _, vdev := range p.Topology.Data {
		if len(vdev.Children) == 0 {
			n++ // 单盘 vdev
			continue
		}
		n += len(vdev.Children)
	}
	return n
}

// applyRealtime 把 reporting.realtime 推送的快照合并入 HostMetrics（覆盖 CPU/Memory/Network）。
// preferIface 为空则选第一个 LINK_STATE_UP 的接口（跳过 docker0/tailscale0 这类虚拟口）。
func applyRealtime(raw json.RawMessage, preferIface string, out *HostMetrics) error {
	var rt rawRealtime
	if err := json.Unmarshal(raw, &rt); err != nil {
		return err
	}

	// CPU 使用率：所有核 usage 平均
	if n := len(rt.CPU); n > 0 {
		sum := 0.0
		for _, core := range rt.CPU {
			sum += core.Usage
		}
		out.CPU.UsagePercent = sum / float64(n)
	}

	// 内存：Free = unused, ZFS Cache = arc, Services = total - free - arc（确保非负）
	out.Memory.FreeBytes = rt.Memory.Classes.Unused
	out.Memory.ZFSCacheBytes = rt.Memory.Classes.ARC
	if out.Memory.TotalBytes == 0 {
		out.Memory.TotalBytes = rt.VirtualMemory.Total
	}
	services := out.Memory.TotalBytes - out.Memory.FreeBytes - out.Memory.ZFSCacheBytes
	if services < 0 {
		services = 0
	}
	out.Memory.ServicesBytes = services

	// 网络：优先取指定接口；否则取首个 LINK_STATE_UP 物理口
	chosen, chosenName := pickInterface(rt.Interfaces, preferIface)
	if chosenName != "" {
		out.Network = NetworkMetrics{
			Iface:  chosenName,
			RxBps:  chosen.ReceivedBytesRate,
			TxBps:  chosen.SentBytesRate,
			LinkUp: chosen.LinkState == "LINK_STATE_UP",
		}
		if chosen.Speed != nil {
			out.Network.SpeedMbps = *chosen.Speed
		}
	}
	return nil
}

// pickInterface 命中顺序：指定名 → 首个 UP 且 speed != nil（排除虚拟口）→ 首个 UP → 空
func pickInterface(ifaces map[string]rawInterface, prefer string) (rawInterface, string) {
	if prefer != "" {
		if v, ok := ifaces[prefer]; ok {
			return v, prefer
		}
	}
	// 排序保证选择稳定（map 遍历无序）
	var firstUpPhysical, firstUpAny string
	for name, v := range ifaces {
		if v.LinkState != "LINK_STATE_UP" {
			continue
		}
		if v.Speed != nil && firstUpPhysical == "" {
			firstUpPhysical = name
		}
		if firstUpAny == "" {
			firstUpAny = name
		}
	}
	if firstUpPhysical != "" {
		return ifaces[firstUpPhysical], firstUpPhysical
	}
	if firstUpAny != "" {
		return ifaces[firstUpAny], firstUpAny
	}
	return rawInterface{}, ""
}
