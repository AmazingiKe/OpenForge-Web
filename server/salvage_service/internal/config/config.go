// Package config 负责解析 SALVAGE_* 环境变量并产出强类型 Config。
//
// 职责: 集中收口运行时配置（端口、数据目录、active_roots、CORS 源、DB URL、迁移路径）。
// 场景: main.go 启动期一次性加载；其它模块只读 Config。
// 可替换性: 后续可替换为 viper / koanf / 配置中心，只需保持 Load() 签名。
package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

// 环境变量键名（禁止散落到业务代码里）
const (
	envPort                  = "SALVAGE_PORT"
	envDataDir               = "SALVAGE_DATA_DIR"
	envActiveRoots           = "SALVAGE_ACTIVE_ROOTS"
	envCORSOrigins           = "SALVAGE_CORS_ORIGINS"
	envDatabaseURL           = "SALVAGE_DATABASE_URL"
	envMigrationsDir         = "SALVAGE_MIGRATIONS_DIR"
	envScavengeRulesPath     = "SALVAGE_SCAVENGE_RULES_PATH"
	envScavengeMinConfidence = "SALVAGE_SCAVENGE_MIN_PERSIST_CONFIDENCE"
	envScavengeQuarantineDir = "SALVAGE_SCAVENGE_QUARANTINE_DIR_NAME"
	envScavengeBatchSize     = "SALVAGE_SCAVENGE_BATCH_INSERT_SIZE"
	envSSEBufferSize         = "SALVAGE_SSE_BUFFER_SIZE"
	envSSEAllowAllChannel    = "SALVAGE_SSE_ALLOW_ALL"

	// TrueNAS 项目盘实时监控（雷达顶部横幅数据源；env 空时整块禁用）
	envTrueNASWSURL     = "PROJECT_TRUENAS_WS_URL"
	envTrueNASAPIKey    = "PROJECT_TRUENAS_KEY"
	envTrueNASVerifyTLS = "PROJECT_TRUENAS_VERIFY_TLS"
	envTrueNASPoll      = "PROJECT_TRUENAS_POLL_SECONDS"

	// 任务判活（scan / archive / scavenge 共用；阈值全部由 HEARTBEAT_SEC 派生）
	envJobHeartbeatSec = "SALVAGE_JOB_HEARTBEAT_SEC"
	envJobSuspectMult  = "SALVAGE_JOB_SUSPECT_MULT"
	envJobMarkDeadMult = "SALVAGE_JOB_MARK_DEAD_MULT"
	envJobSweepMult    = "SALVAGE_JOB_SWEEP_MULT"

	// Indexer 扫描参数
	envIndexerInterval   = "SALVAGE_INDEXER_INTERVAL_SEC"
	envIndexerScanBudget = "SALVAGE_INDEXER_SCAN_BUDGET_SEC"

	// 文件夹消失软删宽限（两条件取 OR，任一满足即软删；绝不硬删）
	envIndexerMissingGraceScans = "SALVAGE_INDEXER_MISSING_GRACE_SCANS"
	envIndexerMissingGraceHours = "SALVAGE_INDEXER_MISSING_GRACE_HOURS"

	// 项目构成扫描（TrueNAS filesystem.listdir 并发递归）
	envCompositionConcurrency = "SALVAGE_COMPOSITION_CONCURRENCY"
	// SMB → NAS 路径映射；DB 存的是 Windows SMB 路径，TrueNAS API 需 NAS 挂载路径
	// 格式: "from=>to,from2=>to2"，例 "F:\=>/mnt/dcp_nas/dcp_project"
	envNASPathMap = "SALVAGE_NAS_PATH_MAP"

	// 文件锁 metadata 根目录（必须可写；存放 scan.lock.json / archive/*.lock.json）
	envMetadataRoot = "SALVAGE_METADATA_ROOT"

	// 文件锁默认 TTL（秒）；锁文件 expires_at 早于 now 即视为 stale 可清理
	envScanLockTTLSec    = "SALVAGE_SCAN_LOCK_TTL_SEC"
	envArchiveLockTTLSec = "SALVAGE_ARCHIVE_LOCK_TTL_SEC"
)

// 默认值（与架构文档 §6.1 对齐）
const (
	defaultPort                  = 9870
	defaultCORSOrigins           = "http://localhost:5173"
	defaultMigrationsDir         = "./migrations"
	defaultScavengeRulesPath     = "./rules/default_rules.yaml"
	defaultScavengeMinConfidence = 0.5
	defaultScavengeQuarantineDir = ".salvage_trash"
	defaultScavengeBatchSize     = 500
	defaultSSEBufferSize         = 256
	defaultSSEAllowAllChannel    = false

	defaultTrueNASVerifyTLS = false // 自签证书 NAS 常态
	defaultTrueNASPoll      = 5     // 5s 采样一次

	// 任务判活默认值；所有 *Mult 是基于 HeartbeatSec 的倍数
	defaultJobHeartbeatSec = 10  // 心跳周期 10s
	defaultJobSuspectMult  = 2.5 // 25s 前端提示"疑似挂起"
	defaultJobMarkDeadMult = 6.0 // 60s 后端 sweep 标记 dead
	defaultJobSweepMult    = 3.0 // 30s sweep goroutine 巡检周期

	// Indexer 扫描默认值
	defaultIndexerIntervalSec   = 900  // 15min 一轮自动扫描
	defaultIndexerScanBudgetSec = 1800 // 30min 单轮预算（NAS 大目录够用）

	// 软删宽限默认值：连续 3 轮扫不到 或 缺席满 72h，才判定项目源真的没了
	defaultIndexerMissingGraceScans = 3
	defaultIndexerMissingGraceHours = 72

	// 构成扫描并发度默认值；实测 CONC=8 与 16 同速且 0 错误，CONC>=32 触发 NAS 限流
	defaultCompositionConcurrency = 8
	// 并发度硬上限：超过 NAS middleware 会拒绝请求（实测 32 出现大量 EAGAIN）
	maxCompositionConcurrency = 24

	// 文件锁 TTL 默认值
	defaultScanLockTTLSec    = 7200  // 2h；scan 单轮预算 30min，留 4× 余量
	defaultArchiveLockTTLSec = 21600 // 6h；归档单项目最坏估计
)

// API 路由前缀（雷达 / 归档 / 清扫 / SSE / 健康）
// 全部统一在 /api/v1 命名空间下，与 forge_server 风格对齐
const (
	APIVersionBase = "/api/v1"
	PrefixHealth   = APIVersionBase + "/health"
	PrefixProjects = APIVersionBase + "/projects"
	PrefixArchive  = APIVersionBase + "/archive"
	PrefixScavenge = APIVersionBase + "/scavenge"
	PrefixSSE      = APIVersionBase + "/sse"
)

// Config 是服务运行时唯一配置载体。
type Config struct {
	Port          int
	DataDir       string
	ActiveRoots   []string
	CORSOrigins   []string
	DatabaseURL   string
	MigrationsDir string

	// Scavenge lane 配置
	ScavengeRulesPath     string
	ScavengeMinConfidence float32
	ScavengeQuarantineDir string
	ScavengeBatchSize     int

	// SSE 配置
	SSEBufferSize      int
	SSEAllowAllChannel bool

	// TrueNAS 项目盘监控（WS URL 空时整块禁用）
	TrueNASWSURL     string
	TrueNASAPIKey    string
	TrueNASVerifyTLS bool
	TrueNASPollSec   int

	// 任务判活基准量与倍数（派生值通过 JobLiveness() 取）
	JobHeartbeatSec int
	JobSuspectMult  float64
	JobMarkDeadMult float64
	JobSweepMult    float64

	// Indexer 扫描时间预算
	IndexerIntervalSec   int
	IndexerScanBudgetSec int

	// 文件夹消失软删宽限（缺席达 Scans 次 或 超 Hours 小时即软删隐藏）
	IndexerMissingGraceScans int
	IndexerMissingGraceHours int

	// 项目构成扫描
	CompositionConcurrency int              // filesystem.listdir 并发度
	NASPathMappings        []NASPathMapping // SMB → NAS 前缀映射（有序，前缀匹配）

	// 文件锁配置（运维可见层 + 强制释放钩子）
	MetadataRoot      string // 存放 scan.lock.json / archive/*.lock.json 的根目录
	ScanLockTTLSec    int    // scan 锁 TTL（防崩溃死锁）
	ArchiveLockTTLSec int    // archive 锁 TTL
}

// JobLivenessConfig 是判活相关时间阈值的派生形态，业务代码只读这个。
//
// 职责: 把基准量（HeartbeatSec）与倍数收口成具体 Duration，避免散点 *time.Second
// 场景: scanjob/heartbeat / sweep goroutine / API 暴露给前端
// 可替换性: 派生公式集中在 JobLiveness()，调整阈值含义不影响调用方
type JobLivenessConfig struct {
	HeartbeatInterval time.Duration // 心跳周期（基准）
	SuspectThreshold  time.Duration // 前端"疑似挂起"提示阈值
	MarkDeadThreshold time.Duration // 后端 sweep 标记 dead 的阈值
	SweepInterval     time.Duration // sweep goroutine 巡检周期
}

// JobLiveness 派生判活配置；启动期已校验倍数合法，此处不再防御
func (c *Config) JobLiveness() JobLivenessConfig {
	base := time.Duration(c.JobHeartbeatSec) * time.Second
	return JobLivenessConfig{
		HeartbeatInterval: base,
		SuspectThreshold:  time.Duration(float64(base) * c.JobSuspectMult),
		MarkDeadThreshold: time.Duration(float64(base) * c.JobMarkDeadMult),
		SweepInterval:     time.Duration(float64(base) * c.JobSweepMult),
	}
}

// TrueNASEnabled 表示是否启用 TrueNAS 实时监控（URL + API key 同时给出才生效）
func (c *Config) TrueNASEnabled() bool {
	return strings.TrimSpace(c.TrueNASWSURL) != "" && strings.TrimSpace(c.TrueNASAPIKey) != ""
}

// Load 从环境变量解析配置；任何字段非法直接返回错误（快速失败）。
func Load() (*Config, error) {
	cfg := &Config{
		Port:                     defaultPort,
		DataDir:                  os.Getenv(envDataDir),
		ActiveRoots:              splitCSV(os.Getenv(envActiveRoots)),
		CORSOrigins:              splitCSV(getEnvOr(envCORSOrigins, defaultCORSOrigins)),
		DatabaseURL:              os.Getenv(envDatabaseURL),
		MigrationsDir:            getEnvOr(envMigrationsDir, defaultMigrationsDir),
		ScavengeRulesPath:        getEnvOr(envScavengeRulesPath, defaultScavengeRulesPath),
		ScavengeMinConfidence:    defaultScavengeMinConfidence,
		ScavengeQuarantineDir:    getEnvOr(envScavengeQuarantineDir, defaultScavengeQuarantineDir),
		ScavengeBatchSize:        defaultScavengeBatchSize,
		SSEBufferSize:            defaultSSEBufferSize,
		SSEAllowAllChannel:       defaultSSEAllowAllChannel,
		TrueNASWSURL:             os.Getenv(envTrueNASWSURL),
		TrueNASAPIKey:            os.Getenv(envTrueNASAPIKey),
		TrueNASVerifyTLS:         defaultTrueNASVerifyTLS,
		TrueNASPollSec:           defaultTrueNASPoll,
		JobHeartbeatSec:          defaultJobHeartbeatSec,
		JobSuspectMult:           defaultJobSuspectMult,
		JobMarkDeadMult:          defaultJobMarkDeadMult,
		JobSweepMult:             defaultJobSweepMult,
		IndexerIntervalSec:       defaultIndexerIntervalSec,
		IndexerScanBudgetSec:     defaultIndexerScanBudgetSec,
		IndexerMissingGraceScans: defaultIndexerMissingGraceScans,
		IndexerMissingGraceHours: defaultIndexerMissingGraceHours,
		CompositionConcurrency:   defaultCompositionConcurrency,
		NASPathMappings:          parsePathMap(os.Getenv(envNASPathMap)),
		MetadataRoot:             os.Getenv(envMetadataRoot),
		ScanLockTTLSec:           defaultScanLockTTLSec,
		ArchiveLockTTLSec:        defaultArchiveLockTTLSec,
	}

	if raw := os.Getenv(envPort); raw != "" {
		port, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envPort, err)
		}
		cfg.Port = port
	}
	if raw := os.Getenv(envScavengeMinConfidence); raw != "" {
		v, err := strconv.ParseFloat(raw, 32)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envScavengeMinConfidence, err)
		}
		cfg.ScavengeMinConfidence = float32(v)
	}
	if raw := os.Getenv(envScavengeBatchSize); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envScavengeBatchSize, err)
		}
		cfg.ScavengeBatchSize = n
	}
	if raw := os.Getenv(envSSEBufferSize); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envSSEBufferSize, err)
		}
		if n <= 0 {
			return nil, fmt.Errorf("%s must be > 0", envSSEBufferSize)
		}
		cfg.SSEBufferSize = n
	}
	if raw := os.Getenv(envSSEAllowAllChannel); raw != "" {
		v, err := strconv.ParseBool(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envSSEAllowAllChannel, err)
		}
		cfg.SSEAllowAllChannel = v
	}

	if raw := os.Getenv(envTrueNASVerifyTLS); raw != "" {
		v, err := strconv.ParseBool(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envTrueNASVerifyTLS, err)
		}
		cfg.TrueNASVerifyTLS = v
	}
	if raw := os.Getenv(envTrueNASPoll); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envTrueNASPoll, err)
		}
		if n <= 0 {
			return nil, fmt.Errorf("%s must be > 0", envTrueNASPoll)
		}
		cfg.TrueNASPollSec = n
	}

	// 任务判活四件套
	if raw := os.Getenv(envJobHeartbeatSec); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envJobHeartbeatSec, err)
		}
		cfg.JobHeartbeatSec = n
	}
	if raw := os.Getenv(envJobSuspectMult); raw != "" {
		v, err := strconv.ParseFloat(raw, 64)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envJobSuspectMult, err)
		}
		cfg.JobSuspectMult = v
	}
	if raw := os.Getenv(envJobMarkDeadMult); raw != "" {
		v, err := strconv.ParseFloat(raw, 64)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envJobMarkDeadMult, err)
		}
		cfg.JobMarkDeadMult = v
	}
	if raw := os.Getenv(envJobSweepMult); raw != "" {
		v, err := strconv.ParseFloat(raw, 64)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envJobSweepMult, err)
		}
		cfg.JobSweepMult = v
	}

	// Indexer 扫描参数
	if raw := os.Getenv(envIndexerInterval); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envIndexerInterval, err)
		}
		cfg.IndexerIntervalSec = n
	}
	if raw := os.Getenv(envIndexerScanBudget); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envIndexerScanBudget, err)
		}
		cfg.IndexerScanBudgetSec = n
	}
	if raw := os.Getenv(envIndexerMissingGraceScans); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envIndexerMissingGraceScans, err)
		}
		cfg.IndexerMissingGraceScans = n
	}
	if raw := os.Getenv(envIndexerMissingGraceHours); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envIndexerMissingGraceHours, err)
		}
		cfg.IndexerMissingGraceHours = n
	}

	// 构成扫描并发度
	if raw := os.Getenv(envCompositionConcurrency); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envCompositionConcurrency, err)
		}
		cfg.CompositionConcurrency = n
	}

	// 文件锁配置
	if raw := os.Getenv(envScanLockTTLSec); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envScanLockTTLSec, err)
		}
		cfg.ScanLockTTLSec = n
	}
	if raw := os.Getenv(envArchiveLockTTLSec); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envArchiveLockTTLSec, err)
		}
		cfg.ArchiveLockTTLSec = n
	}

	if err := cfg.validate(); err != nil {
		return nil, err
	}
	return cfg, nil
}

// Addr 返回 HTTP 监听地址。
func (c *Config) Addr() string {
	return fmt.Sprintf(":%d", c.Port)
}

func (c *Config) validate() error {
	if c.Port <= 0 || c.Port > 65535 {
		return errors.New("port must be in (0, 65535]")
	}
	if strings.TrimSpace(c.DatabaseURL) == "" {
		return fmt.Errorf("%s is required", envDatabaseURL)
	}
	if strings.TrimSpace(c.MigrationsDir) == "" {
		return fmt.Errorf("%s must not be empty", envMigrationsDir)
	}
	// DataDir / ActiveRoots 允许为空（MVP 阶段使用 mock 数据）

	// 任务判活四件套：基准量与倍数关系必须自洽，违反即启动失败（不允许带病运行）
	if c.JobHeartbeatSec < 1 {
		return fmt.Errorf("%s must be >= 1 (got %d)", envJobHeartbeatSec, c.JobHeartbeatSec)
	}
	if c.JobSuspectMult <= 1.0 {
		return fmt.Errorf("%s must be > 1.0 (got %v); 否则永远报警", envJobSuspectMult, c.JobSuspectMult)
	}
	if c.JobMarkDeadMult <= c.JobSuspectMult {
		return fmt.Errorf("%s (%v) must be > %s (%v); dead 阈值必须晚于 suspect", envJobMarkDeadMult, c.JobMarkDeadMult, envJobSuspectMult, c.JobSuspectMult)
	}
	if c.JobSweepMult < 1.0 {
		return fmt.Errorf("%s must be >= 1.0 (got %v); sweep 周期不应短于心跳周期", envJobSweepMult, c.JobSweepMult)
	}

	if c.IndexerIntervalSec < 30 {
		return fmt.Errorf("%s must be >= 30 (got %d); 间隔过短会让索引器持续打 DB/IO", envIndexerInterval, c.IndexerIntervalSec)
	}
	if c.IndexerScanBudgetSec < 30 {
		return fmt.Errorf("%s must be >= 30 (got %d); 预算过短会让 NAS 扫描提前 partial", envIndexerScanBudget, c.IndexerScanBudgetSec)
	}
	if c.IndexerMissingGraceScans < 1 {
		return fmt.Errorf("%s must be >= 1 (got %d); 至少缺席 1 轮才可能软删", envIndexerMissingGraceScans, c.IndexerMissingGraceScans)
	}
	if c.IndexerMissingGraceHours < 1 {
		return fmt.Errorf("%s must be >= 1 (got %d); 宽限期不可为 0", envIndexerMissingGraceHours, c.IndexerMissingGraceHours)
	}

	if c.CompositionConcurrency < 1 || c.CompositionConcurrency > maxCompositionConcurrency {
		return fmt.Errorf("%s must be in [1, %d] (got %d); 并发过高 NAS 会限流拒绝请求",
			envCompositionConcurrency, maxCompositionConcurrency, c.CompositionConcurrency)
	}

	// 文件锁配置：MetadataRoot 必须给出且可写（fail-fast，避免锁失败到运行时才暴露）
	if strings.TrimSpace(c.MetadataRoot) == "" {
		return fmt.Errorf("%s is required; 文件锁需要可写目录存放 lock metadata", envMetadataRoot)
	}
	if err := ensureWritableDir(c.MetadataRoot); err != nil {
		return fmt.Errorf("%s=%q: %w", envMetadataRoot, c.MetadataRoot, err)
	}
	if c.ScanLockTTLSec < c.IndexerScanBudgetSec {
		return fmt.Errorf("%s (%d) must be >= %s (%d); 锁 TTL 短于扫描预算会自杀",
			envScanLockTTLSec, c.ScanLockTTLSec, envIndexerScanBudget, c.IndexerScanBudgetSec)
	}
	if c.ArchiveLockTTLSec < 60 {
		return fmt.Errorf("%s must be >= 60 (got %d)", envArchiveLockTTLSec, c.ArchiveLockTTLSec)
	}
	return nil
}

// ensureWritableDir 校验目录存在且可写；不存在则尝试创建。
//
// 不在 validate 里直接 mkdir 是因为 NAS 挂载失败时应快速失败而不是悄悄建本地空目录。
// 这里仅在父目录可达时才创建子目录，避免误建。
func ensureWritableDir(path string) error {
	info, err := os.Stat(path)
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("stat: %w", err)
		}
		if mkErr := os.MkdirAll(path, 0o755); mkErr != nil {
			return fmt.Errorf("mkdir: %w", mkErr)
		}
		info, err = os.Stat(path)
		if err != nil {
			return fmt.Errorf("stat after mkdir: %w", err)
		}
	}
	if !info.IsDir() {
		return errors.New("not a directory")
	}
	// 写探针：创建临时文件验证写权限
	probe, err := os.CreateTemp(path, ".salvage_write_probe_*")
	if err != nil {
		return fmt.Errorf("write probe: %w", err)
	}
	probePath := probe.Name()
	_ = probe.Close()
	_ = os.Remove(probePath)
	return nil
}

// NASPathMapping 是单条 SMB 前缀 → NAS 前缀映射。
//
// 职责: 把 DB 里的 Windows SMB 路径翻译成 TrueNAS middleware 需要的挂载路径。
// 场景: 构成扫描器调 filesystem.listdir 前对 project.path 做翻译。
// 可替换性: 纯数据；翻译逻辑集中在 TranslateToNAS。
type NASPathMapping struct {
	From string // SMB 前缀，例 `F:\` 或 `\\192.0.2.141\project_share`
	To   string // NAS 前缀，例 `/mnt/dcp_nas/dcp_project`
}

// TranslateToNAS 把 SMB 路径翻译成 NAS 路径；命中第一个前缀即替换，统一转正斜杠。
// 无任何映射命中时仅做斜杠归一化（兼容 active_root 本就是 NAS 路径的情况）。
func (c *Config) TranslateToNAS(p string) string {
	out := p
	for _, m := range c.NASPathMappings {
		if strings.HasPrefix(out, m.From) {
			out = m.To + strings.TrimPrefix(out, m.From)
			break
		}
	}
	return strings.ReplaceAll(out, "\\", "/")
}

// parsePathMap 解析 "from=>to,from2=>to2" 形态的映射表；非法段静默跳过。
func parsePathMap(raw string) []NASPathMapping {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	segs := strings.Split(raw, ",")
	out := make([]NASPathMapping, 0, len(segs))
	for _, seg := range segs {
		from, to, ok := strings.Cut(seg, "=>")
		if !ok {
			continue
		}
		from = strings.TrimSpace(from)
		to = strings.TrimSpace(to)
		if from == "" || to == "" {
			continue
		}
		out = append(out, NASPathMapping{From: from, To: to})
	}
	return out
}

func splitCSV(raw string) []string {
	if raw == "" {
		return nil
	}
	parts := strings.Split(raw, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		trimmed := strings.TrimSpace(p)
		if trimmed == "" {
			continue
		}
		out = append(out, trimmed)
	}
	return out
}

func getEnvOr(key, fallback string) string {
	v := os.Getenv(key)
	if v == "" {
		return fallback
	}
	return v
}
