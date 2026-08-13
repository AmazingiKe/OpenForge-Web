// Package repository — ScavengeDirsRepo
//
// 职责: salvage_scavenge_dirs（目录级摘要）的 SQL 入口 —— 批量写 + 按扫描会话读目录树。
// 场景: dirscan.Service 扫描后批量落库；handler 按 scan_id 拉目录树展示。
// 可替换性: 与旧 ScavengeItemsRepo（文件级）并存，阶段三删旧。
package repository

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/amazing-ike/forge_web/salvage_service/internal/domain"
)

// dirColumns 读路径列顺序（与 scanDirNode 对齐）。
const dirColumns = `
	id, scan_id, path, parent_path, name, depth,
	size_bytes, file_count, ext_composition,
	modified_at, latest_child_mtime, created_at_fs, created_at
`

// ScavengeDirsRepo 是 salvage_scavenge_dirs 的 SQL 入口。
type ScavengeDirsRepo struct {
	pool *pgxpool.Pool
}

// NewScavengeDirsRepo 注入连接池构造仓储。
func NewScavengeDirsRepo(pool *pgxpool.Pool) *ScavengeDirsRepo {
	return &ScavengeDirsRepo{pool: pool}
}

// BulkInsert 用 CopyFrom 批量写目录摘要（深扫可达数千节点，避免逐条 round-trip）。
func (r *ScavengeDirsRepo) BulkInsert(ctx context.Context, scanID uuid.UUID, nodes []domain.DirNode) (int64, error) {
	if len(nodes) == 0 {
		return 0, nil
	}
	rows := make([][]any, 0, len(nodes))
	for i := range nodes {
		ext, err := nodes[i].MarshalExtComposition()
		if err != nil {
			return 0, fmt.Errorf("marshal ext_composition: %w", err)
		}
		rows = append(rows, []any{
			scanID, nodes[i].Path, nodes[i].ParentPath, nodes[i].Name, nodes[i].Depth,
			nodes[i].SizeBytes, nodes[i].FileCount, string(ext),
			nodes[i].ModifiedAt, nodes[i].LatestChildMtime, nodes[i].CreatedAtFS,
		})
	}
	n, err := r.pool.CopyFrom(
		ctx,
		pgx.Identifier{"salvage_scavenge_dirs"},
		[]string{
			"scan_id", "path", "parent_path", "name", "depth",
			"size_bytes", "file_count", "ext_composition",
			"modified_at", "latest_child_mtime", "created_at_fs",
		},
		pgx.CopyFromRows(rows),
	)
	if err != nil {
		return 0, fmt.Errorf("bulk insert scavenge_dirs: %w", err)
	}
	return n, nil
}

// DeleteByScanPathPrefix 删除某扫描会话内指定目录及其子树的快照行。
// 场景: 删除/迁移任务成功后同步清快照，否则前端重拉仍显示已不存在的目录（快照必须跟随事实）。
// 子树匹配用 starts_with(path, p + sep) 而非 LIKE——Windows 路径反斜杠是 LIKE 转义符，会误匹配。
func (r *ScavengeDirsRepo) DeleteByScanPathPrefix(ctx context.Context, scanID uuid.UUID, paths []string, sep string) (int64, error) {
	if len(paths) == 0 {
		return 0, nil
	}
	const q = `
		DELETE FROM salvage_scavenge_dirs d
		USING unnest($2::text[]) AS t(p)
		WHERE d.scan_id = $1
		  AND (d.path = t.p OR starts_with(d.path, t.p || $3))
	`
	tag, err := r.pool.Exec(ctx, q, scanID, paths, sep)
	if err != nil {
		return 0, fmt.Errorf("delete scavenge_dirs by path prefix: %w", err)
	}
	return tag.RowsAffected(), nil
}

// ListByScan 拉某次扫描的全部目录节点，按层级 + 大小倒序（浅层大户优先）。
func (r *ScavengeDirsRepo) ListByScan(ctx context.Context, scanID uuid.UUID) ([]domain.DirNode, error) {
	q := `SELECT ` + dirColumns + ` FROM salvage_scavenge_dirs WHERE scan_id = $1 ORDER BY depth ASC, size_bytes DESC`
	rows, err := r.pool.Query(ctx, q, scanID)
	if err != nil {
		return nil, fmt.Errorf("list scavenge_dirs: %w", err)
	}
	defer rows.Close()

	out := make([]domain.DirNode, 0, 128)
	for rows.Next() {
		node, scanErr := scanDirNode(rows)
		if scanErr != nil {
			return nil, fmt.Errorf("scan scavenge_dir: %w", scanErr)
		}
		out = append(out, node)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate scavenge_dirs: %w", err)
	}
	return out, nil
}

func scanDirNode(row pgx.Row) (domain.DirNode, error) {
	var n domain.DirNode
	var extRaw []byte
	err := row.Scan(
		&n.ID, &n.ScanID, &n.Path, &n.ParentPath, &n.Name, &n.Depth,
		&n.SizeBytes, &n.FileCount, &extRaw,
		&n.ModifiedAt, &n.LatestChildMtime, &n.CreatedAtFS, &n.CreatedAt,
	)
	if err != nil {
		return n, err
	}
	n.ExtComposition = map[string]domain.ExtStat{}
	if len(extRaw) > 0 {
		if err := json.Unmarshal(extRaw, &n.ExtComposition); err != nil {
			return n, fmt.Errorf("unmarshal ext_composition: %w", err)
		}
	}
	return n, nil
}
