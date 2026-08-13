// Package archive — Hash
//
// 职责: 按 config 选择哈希算法构造 hash.Hash 实例；统一流式哈希入口。
// 场景: Migrator 边复制边哈希；Verifier 重读 target 计算哈希比对。
// 可替换性: 通过算法名工厂注入，可平滑扩展 blake3 等。
package archive

import (
	"crypto/md5"
	"crypto/sha1"
	"crypto/sha256"
	"fmt"
	"hash"
)

// newHasher 按算法名构造 hash.Hash；未知算法返回错误（快速失败）。
func newHasher(algorithm string) (hash.Hash, error) {
	switch algorithm {
	case "md5":
		return md5.New(), nil
	case "sha1":
		return sha1.New(), nil
	case "sha256":
		return sha256.New(), nil
	default:
		return nil, fmt.Errorf("unsupported hash algorithm: %s", algorithm)
	}
}
