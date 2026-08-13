// Package archive — Config
//
// 职责: 集中 archive lane 运行时配置（目标根、并发、哈希算法）。
// 场景: main.go / wire.go 启动期一次性加载；Orchestrator / Migrator 只读。
// 可替换性: 后续可并入 config.Config 统一加载，保持字段语义不变。
package archive

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
)

// 环境变量键名（禁止散落到业务代码里）
const (
	envTargetRoot         = "SALVAGE_ARCHIVE_TARGET_ROOT"
	envPerJobConcurrency  = "SALVAGE_ARCHIVE_PER_JOB_CONCURRENCY"
	envMaxConcurrentJobs  = "SALVAGE_ARCHIVE_MAX_CONCURRENT_JOBS"
	envHashAlgorithm      = "SALVAGE_ARCHIVE_HASH_ALGORITHM"
)

// 默认值
const (
	defaultPerJobConcurrency = 8
	defaultMaxConcurrentJobs = 2
	defaultHashAlgorithm     = "md5"
)

// 支持的哈希算法（白名单）
var supportedHashAlgorithms = map[string]struct{}{
	"md5":    {},
	"sha1":   {},
	"sha256": {},
}

// Config 是 archive lane 运行时配置载体。
type Config struct {
	TargetRoot         string
	PerJobConcurrency  int
	MaxConcurrentJobs  int
	HashAlgorithm      string
}

// LoadConfig 从环境变量解析配置；全部字段可缺省。
// TargetRoot 为空 = 无默认归档盘，创建任务时必须显式传 target_root（前端选盘）。
func LoadConfig() (*Config, error) {
	cfg := &Config{
		TargetRoot:        strings.TrimSpace(os.Getenv(envTargetRoot)),
		PerJobConcurrency: defaultPerJobConcurrency,
		MaxConcurrentJobs: defaultMaxConcurrentJobs,
		HashAlgorithm:     defaultHashAlgorithm,
	}

	if raw := os.Getenv(envPerJobConcurrency); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envPerJobConcurrency, err)
		}
		cfg.PerJobConcurrency = n
	}
	if raw := os.Getenv(envMaxConcurrentJobs); raw != "" {
		n, err := strconv.Atoi(raw)
		if err != nil {
			return nil, fmt.Errorf("invalid %s: %w", envMaxConcurrentJobs, err)
		}
		cfg.MaxConcurrentJobs = n
	}
	if raw := strings.TrimSpace(os.Getenv(envHashAlgorithm)); raw != "" {
		cfg.HashAlgorithm = strings.ToLower(raw)
	}

	if err := cfg.validate(); err != nil {
		return nil, err
	}
	return cfg, nil
}

func (c *Config) validate() error {
	if c.PerJobConcurrency <= 0 {
		return errors.New("per_job_concurrency must be > 0")
	}
	if c.MaxConcurrentJobs <= 0 {
		return errors.New("max_concurrent_jobs must be > 0")
	}
	if _, ok := supportedHashAlgorithms[c.HashAlgorithm]; !ok {
		return fmt.Errorf("unsupported hash algorithm: %s", c.HashAlgorithm)
	}
	return nil
}
