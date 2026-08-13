// Package archive — Manifest
//
// 职责: 描述并落盘归档清单（文件相对路径 / size / mtime / hash）。
// 场景: Scanner 产出 manifest 草稿；Migrator 回填 hash；Verifier 读 manifest 比对。
// 可替换性: 纯数据结构 + 文件 IO；可替换为 DB 表（更高一致性，但牺牲查阅便利）。
package archive

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"github.com/google/uuid"
)

// ManifestFileName 是 manifest JSON 在 target_path 下的固定文件名。
const ManifestFileName = ".salvage_manifest.json"

// Manifest 是归档文件清单（落盘 JSON）。
type Manifest struct {
	JobID         uuid.UUID       `json:"job_id"`
	SourcePath    string          `json:"source_path"`
	TargetPath    string          `json:"target_path"`
	HashAlgorithm string          `json:"hash_algorithm"`
	Files         []ManifestEntry `json:"files"`
	TotalBytes    int64           `json:"total_bytes"`
	GeneratedAt   time.Time       `json:"generated_at"`
}

// ManifestEntry 是单文件条目。
type ManifestEntry struct {
	RelPath string    `json:"rel_path"`
	Size    int64     `json:"size"`
	Mtime   time.Time `json:"mtime"`
	Hash    string    `json:"hash,omitempty"`
}

// scanProgressEvery 是建清单进度回调的触发粒度（每收录 N 个文件回调一次，节流由调用方 throttler 兜底）。
const scanProgressEvery = 200

// ScanSource 遍历 sourcePath 全树，产出 manifest 草稿（不计算 hash）。
// 跳过软链接、设备文件、socket 等非常规文件，仅纳入 regular file。
// onProgress 可为 nil；非 nil 时周期回报已收录文件数/字节数（大项目建清单耗时数分钟，面板需要活进度）。
func ScanSource(jobID uuid.UUID, sourcePath, targetPath, hashAlgorithm string, onProgress func(filesSeen int64, bytesSeen int64)) (*Manifest, error) {
	src := filepath.Clean(sourcePath)
	info, err := os.Stat(src)
	if err != nil {
		return nil, fmt.Errorf("stat source: %w", err)
	}
	if !info.IsDir() {
		return nil, fmt.Errorf("source path is not a directory: %s", src)
	}

	m := &Manifest{
		JobID:         jobID,
		SourcePath:    src,
		TargetPath:    filepath.Clean(targetPath),
		HashAlgorithm: hashAlgorithm,
		Files:         make([]ManifestEntry, 0, 256),
		GeneratedAt:   time.Now().UTC(),
	}

	walkErr := filepath.WalkDir(src, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			return nil
		}
		// 仅常规文件
		if !d.Type().IsRegular() {
			return nil
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return fmt.Errorf("rel path: %w", err)
		}
		// 跳过 manifest 自身（防止源里残留同名文件干扰）
		if rel == ManifestFileName {
			return nil
		}
		fi, err := d.Info()
		if err != nil {
			return fmt.Errorf("stat entry %s: %w", rel, err)
		}
		m.Files = append(m.Files, ManifestEntry{
			RelPath: filepath.ToSlash(rel),
			Size:    fi.Size(),
			Mtime:   fi.ModTime().UTC(),
		})
		m.TotalBytes += fi.Size()
		if onProgress != nil && len(m.Files)%scanProgressEvery == 0 {
			onProgress(int64(len(m.Files)), m.TotalBytes)
		}
		return nil
	})
	if walkErr != nil {
		return nil, fmt.Errorf("walk source: %w", walkErr)
	}
	return m, nil
}

// WriteManifest 把 manifest 落盘到 targetPath/.salvage_manifest.json。
func WriteManifest(targetPath string, m *Manifest) (string, error) {
	if m == nil {
		return "", errors.New("manifest is nil")
	}
	if err := os.MkdirAll(targetPath, 0o755); err != nil {
		return "", fmt.Errorf("mkdir target: %w", err)
	}
	manifestPath := filepath.Join(targetPath, ManifestFileName)
	raw, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return "", fmt.Errorf("marshal manifest: %w", err)
	}
	if err := os.WriteFile(manifestPath, raw, 0o644); err != nil {
		return "", fmt.Errorf("write manifest: %w", err)
	}
	return manifestPath, nil
}

// ReadManifest 从指定路径读 manifest JSON。
func ReadManifest(manifestPath string) (*Manifest, error) {
	raw, err := os.ReadFile(manifestPath)
	if err != nil {
		return nil, fmt.Errorf("read manifest: %w", err)
	}
	var m Manifest
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, fmt.Errorf("unmarshal manifest: %w", err)
	}
	return &m, nil
}
