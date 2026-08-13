# ADR-0016: Salvage 三面板重构 + 统一 Job 体系

- 日期: 2026-06-22
- 状态: Accepted
- 决策人: 阿皓
- 影响范围: `salvage_service` 全后端 + `client/src/features/salvage` 全前端

## Context

ForgeSalvage 现行四面板（项目雷达 / 归档 / 清扫 / 任务）设计臃肿，复杂度高于模块本应承载的职责。三个根因：

1. **双 Job 体系并存** —— `archive_jobs`（独立 11 态状态机）与统一 `salvage_jobs`（8 态 `state` × `phase` 正交轴）各跑各的。任务面板被迫拼两个数据源、维护三套 stage 枚举（`ArchiveStage`/`ScavengeStage`/`SalvageStage`）。
2. **项目实体被强建模污染** —— `ProjectEntry` 硬挂 `archive_summary`/`scavenge_summary`/`salvage_stage`，把弱关联的归档/清扫结果塞进项目核心实体。
3. **扫描概念三套并行** —— `scan`(后台 indexer 自动) / `composition`(项目构成) / `dirscan`(任意目录)。

**关键洞察**：统一表 `salvage_jobs` + `JobsRepo` 本就是为吸收 archive 设计的（`repository/jobs.go` 注释明写"收敛旧 ScanJobsRepo/**ArchiveJobsRepo**/ScavengeScansRepo 的能力并集"），`domain.JobPhase` 已预留 `locked/scanning/migrating/verifying/source_deleting`。唯一"未完成统一"的是 archive orchestrator 仍用旧 `ArchiveJobsRepo`。本次重构 = **接通半成品**，而非从零造。

## Decision

收敛为三面板，彻底统一 Job 体系，项目实体瘦身，扫描改纯手动触发。

### 三面板目标态

| 面板 | 路由 | 职责 |
|---|---|---|
| 项目面板 | `/salvage` | NAS 监控 + 活动项目（手动快速/深度扫描）+ 排除/判活/跳转/强制锁定 + 归档动作内联 |
| 整理面板 | `/salvage/dir-scan` | 多归档盘 + 快速/结构扫描 + 清扫（删项目/手动/规则/批量/智能）+ 扫描对齐 + 迁移 |
| 任务面板 | `/salvage/activity` | 单源 `/jobs`：溯源（谁提交/暂停/取消）+ 暂停/恢复/取消 |

**删除**：`/salvage/archive`(Dashboard)、`/salvage/archive/locks`(Locks)。保留 `/salvage/archive/:jobId` 作归档详情。二级导航去「归档」tab。

### 核心契约 1 —— 归档 11 态 → `state × phase` 降维

archive 病根是"把 phase 当 state"。统一表早已留好正交轴：

| 旧 `domain.JobState`(11) | → `state` | → `phase` |
|---|---|---|
| pending | queued | nil |
| locked | running | locked |
| scanning | running | scanning |
| migrating | running | migrating |
| verifying | running | verifying |
| archived | **done** | nil |
| source_deleting | running | source_deleting |
| source_deleted | **done** | nil（独立 source_delete 行）|
| failed | failed | nil |
| paused | paused | (保留进入暂停前的 phase) |
| cancelled | cancelled | nil |

### 核心契约 2 —— archive payload schema（对齐 0016 已落地命名空间）

**历史数据已由 migration 0016 回填进 salvage_jobs**（lane=archive/kind=migrate），命名空间为 `payload.archive.*`。orchestrator 切换后新建行必须沿用同一命名空间：

```jsonc
// lane=archive, kind=migrate → payload.archive
{
  "archive": {
    "source_path":   "string",      // 源目录
    "target_path":   "string|null", // 目标（Submit 时算出）
    "manifest_path": "string|null", // migrate 后落盘
    "scan_passed":   false          // verify 通过
  }
}
// lane=archive, kind=source_delete → payload.archive
{
  "archive": {
    "source_path":    "string",
    "archive_job_id": "uuid"        // 回指母行
  }
}
```

读取点（`resolveTargetPath` / `DeleteSource` manifest 校验 / `Migrator` 入参）一律改从 `payload.archive.*` 取，用 `MergePayload` 写。

### 核心契约 3 —— 溯源字段（salvage_jobs 增列）

```
cancelled_by text, cancelled_at timestamptz,
paused_by    text, paused_at    timestamptz,
resumed_by   text, resumed_at   timestamptz
```

`pause`/`resume`/`cancel` handler 从请求捕获操作人写入。**resume 语义 = 新建一行从头跑，不续断点。**

### 核心契约 4 —— 端点清单（新增/变更）

```
POST /api/v1/jobs/{id}/pause     # queued|running → paused，写 paused_by/at
POST /api/v1/jobs/{id}/resume    # paused → 新建同 lane/kind 行 queued，写 resumed_by/at
POST /api/v1/jobs/{id}/cancel    # 已有，补写 cancelled_by/at
POST /api/v1/dir-scans/{id}/migrate   # {target_root} 迁移
POST /api/v1/dir-scans/{id}/align     # 扫描对齐（仅活动项目已选项目）
POST /api/v1/dir-scans/delete         # mode 扩展：trash|permanent|rule|smart
```

archive 操作端点 DTO：`ArchiveJob` → `SalvageJob`（payload 取三路径）。

### 扫描改纯手动

`main.go` 去掉 `Indexer.RunLoop` 自动周期 goroutine。项目面板"快速扫描"按钮触发一次性 `triggerScan`（端点不变，仅不再周期跑），扫描锁单例 + 409 仍生效（防多人并发）。

### 项目实体瘦身

`ProjectEntry` 卸载 `archive_summary`/`scavenge_summary`/`salvage_stage`（降为按需查询）。前端删 `ArchiveJob`/`JobStatus`(11 态)，归一到 `SalvageJob`。

## 执行批次

后端批 1→2→3 为**一锥子**（数据迁移 + orchestrator 切换不可半截上线）。

> 注：archive 历史数据已由 0016 回填，B1 **不再需要回填 migration**，仅加溯源列。

| 批 | 内容 | 依赖 |
|---|---|---|
| B1 数据层 | migration 0017(溯源 6 列) + JobsRepo.UpdateActor | — |
| B2 orchestrator | archive orchestrator 切 JobsRepo + 状态降维 + payload 读写 | B1 |
| B3 archive API | handler DTO 改 SalvageJob，cancel/delete 归一 /jobs | B2 |
| B4 indexer | main.go 关自动 RunLoop | — |
| B5 dirscan | migrate/align/规则/智能删除 端点 + deleter/guard 扩展 | — |
| B6 jobs 操作 | pause/resume/cancel 溯源 handler | B1 |
| FE 前端 | 实体瘦身 + 路由/导航删除 + 三面板改造 + archive 改源 | B1-B6 契约 |

每批独立 commit；后端 `go build`、前端 `tsc --noEmit` + `npm run build` 各自验证。

## Consequences

- **正向**：单一 Job 体系、单一任务数据源、项目实体职责清晰、扫描并发可控。
- **代价**：B1-B3 强耦合一次性上线；archive 历史数据靠 0017 迁移，旧表保留只读兜底。
- **风险点**：orchestrator 切换涉及 source/target/manifest 全部读取点改 payload；需逐一核对 `Migrator`/`Verifier`/`Cleaner` 入参。

## 落地状态（2026-06-22）

后端 B1-B6 + 装配 + 死代码清理全部完成：`go build ./...` + `go vet` 绿，migration 0001-0021 连续。
前端共享层契约对齐 + 三面板重构 + 路由/导航清理完成：`tsc --noEmit` 0 错误，`npm run build` 通过。

### 已知后续缺口（TODO）
1. ~~**强制锁定缺后端端点**~~ ✅ 已完成：manual lane（migration 0022）+ `AcquireManual/ReleaseManual/IsManuallyLocked` + `POST/DELETE /projects/{id}/lock`；归档创建 + 清源前置拦截手动锁（真正阻断修改，非仅显示）；项目列表带 `is_locked/lock_reason`，卡片锁定/解锁 UI。
2. ~~**scavenge lane resume 重触发**~~ ✅ 已完成：scavenge 扫描(shallow/deep) 从 `payload.scavenge.{root_path,depth}` 重触发 `dirScansApi.create`；删除/迁移/对齐危险动作保持手动。
3. ~~**align 路径映射**~~ ✅ 已完成：实评相对路径比对对标准归档布局本就成立；真正风险是 Windows/SMB 大小写不敏感导致误判缺失，已改 `relPathSet`/`computeMissingDirs` 小写归一比对（补齐仍用原始大小写）。
4. ~~**ProjectEntry 瘦身**~~ ✅ 已完成：按「弱关联保留展示、强关联功能去掉」——删死字段 `archive_summary`/`scavenge_summary`(后端从不返回)及其 `ArchiveStage`/`ScavengeStage` 死枚举；项目面板去掉阶段筛选器 + 归档中统计；保留 `salvage_stage` 徽章/泳道色（弱展示）；删孤儿 `ProjectArchiveRow.tsx`。

> 「未来铺路」项（多活动盘扩展、排除规则化）属原设计明确推迟的未来范围，不在本次重构内。

> 注：手动锁当前只阻断 archive lane（项目级修改动作）；scavenge 在新模型是路径级、非项目锁定故不适用。解锁是 force 语义（不校验 owner）。
