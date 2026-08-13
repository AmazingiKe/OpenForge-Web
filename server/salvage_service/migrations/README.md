# Salvage Service · 数据库 Migrations

数据库 **schema 版本演进**目录。每条 migration 一对文件：`up`（应用）+ `down`（回滚）。

## 运行机制

- **自动应用**：服务启动时 `main.go` → `db.RunMigrations` → `golang-migrate.Up()`，按序号补齐缺失版本。
- **幂等**：已是最新版本静默返回；应用过的版本记在 `schema_migrations` 表，不重跑。
- **失败即停**：任一 migration 失败 → `os.Exit(1)`，服务起不来（不会带病运行）。
- **down 仅回滚用**：正常启动只跑 `up`；`down` 删列 = 真删数据，生产慎用。

## 修改规约

- **不改已应用的文件** —— 改了也不会重跑，只会让环境间 schema 漂移；要改只能追加新序号。
- **序号连续递增**，不撞号、不跳号。
- 加列优先带 `DEFAULT`，避免存量行违反 `NOT NULL`；大表加列 / 加索引注意锁表。

## 文件清单

| 序号 | 名称 | 作用 |
| ---- | ---- | ---- |
| 0001 | init | 初始化建库（核心表） |
| 0002 | roots_and_targets | 扫描根 / 目标目录 |
| 0003 | include_children | 项目纳入子目录 |
| 0004 | scan_schedules | 定时扫描调度 |
| 0005 | scan_jobs | 扫描任务表 |
| 0006 | archive_jobs_progress | 归档任务进度字段 |
| 0007 | settings | 设置项表 |
| 0008 | project_protect_stats | 项目保护态 / 统计 |
| 0009 | project_composition | 项目目录扩展名构成（深扫） |
| 0010 | excluded_names | 扫描排除名单 |
| 0011 | scavenge_scan_progress | scavenge 扫描进度 |
| 0012 | project_soft_delete | 项目软删除 |
| 0013 | deprecate_forge_link | 弃用 forge 关联 |
| 0014 | weaken_job_project_link | 弱化 job↔project 外键 |
| 0015 | create_salvage_jobs | 新建打捞任务表 |
| 0016 | backfill_salvage_jobs | 回填存量打捞任务数据 |
| 0017 | scavenge_items_relink | scavenge 条目重新关联 |
| 0018 | scavenge_dir_scan | scavenge 目录扫描 |
| 0019 | scavenge_delete | scavenge 删除 |
| 0020 | salvage_jobs_actor | 打捞任务记录操作人 |
| 0021 | scavenge_migrate_align | scavenge 迁移对齐 |
| 0022 | project_manual_lock | 项目手动锁 |
| 0023 | project_size_complete | 体积完整性标记 `size_complete`（防残值覆盖精确值） |
