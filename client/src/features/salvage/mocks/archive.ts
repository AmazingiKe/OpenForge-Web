/**
 * ⚠️ DEPRECATED: 已被 shared/api/salvage 真接口替换
 * 保留用于：单元测试 mock / 后端宕机 fallback 调研
 * 后续真接口稳定后可删除
 *
 * 职责: 归档任务 Mock 数据
 * 场景: 归档 Dashboard / JobDetail 占位演示
 * 可替换性: 切换真接口仅替换 api 模块
 */
import type { ArchiveJob, MigrationLock } from "@/features/salvage/types/archive";

const now = new Date();
const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000).toISOString();
const daysAgo = (n: number) => new Date(now.getTime() - n * 86400_000).toISOString();

export const MOCK_ARCHIVE_JOBS: ArchiveJob[] = [
  {
    id: "j301",
    project_id: "p007",
    project_code: "MIGRATING_TEST",
    project_name: "MIGRATING_TEST",
    source_path: "D:/projects/MIGRATING_TEST",
    target_path: "E:/archive/MIGRATING_TEST_20260514",
    manifest_path: null,
    status: "migrating",
    progress: {
      progress_percent: 48,
      units_done: 1.93 * 1024 ** 4,
      units_total: 3.2 * 1024 ** 4,
      unit_label: "bytes",
      progress_current: "shots/sh010/comp/v032/render.0312.exr",
      progress_message: "迁移中",
    },
    scan_passed: false,
    error: null,
    created_at: minutesAgo(45),
    started_at: minutesAgo(44),
    finished_at: null,
    updated_at: minutesAgo(2),
  },
  {
    id: "j201",
    project_id: "p004",
    project_code: "OLDSHOW_2022",
    project_name: "OLDSHOW_2022",
    source_path: "D:/projects/OLDSHOW_2022",
    target_path: "E:/archive/OLDSHOW_2022_20260420",
    manifest_path: "E:/archive/OLDSHOW_2022_20260420/.salvage_manifest.json",
    status: "archived",
    progress: {
      progress_percent: 100,
      units_done: 5.7 * 1024 ** 4,
      units_total: 5.7 * 1024 ** 4,
      unit_label: "bytes",
      progress_current: null,
      progress_message: "归档完成",
    },
    scan_passed: true,
    error: null,
    created_at: daysAgo(25),
    started_at: daysAgo(25),
    finished_at: daysAgo(24),
    updated_at: daysAgo(24),
  },
  {
    id: "j401",
    project_id: "p008",
    project_code: "FAILED_JOB",
    project_name: "FAILED_JOB",
    source_path: "D:/projects/FAILED_JOB",
    target_path: "E:/archive/FAILED_JOB_20260510",
    manifest_path: null,
    status: "failed",
    progress: {
      progress_percent: 67,
      units_done: 0.92 * 1024 ** 4,
      units_total: 1.1 * 1024 ** 4,
      unit_label: "bytes",
      progress_current: null,
      progress_message: "校验中",
    },
    scan_passed: false,
    error: "校验未通过: 12 个文件 hash 不匹配",
    created_at: daysAgo(4),
    started_at: daysAgo(4),
    finished_at: daysAgo(4),
    updated_at: daysAgo(4),
  },
];

export const MOCK_LOCKS: MigrationLock[] = [
  {
    project_id: "p007",
    project_path: "D:/projects/MIGRATING_TEST",
    job_id: "j301",
    lane: "archive",
    owner: "salvage-orchestrator",
    acquired_at: minutesAgo(45),
    reason: "auto-acquire on start",
  },
];
