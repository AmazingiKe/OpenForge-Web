/**
 * 职责: Salvage Service API 端点常量集中地
 * 场景: 所有 salvage 子模块共用；禁止在业务文件 hardcode 路径
 * 可替换性: 改 baseURL / 端点结构只动这里
 */

// vite proxy 把 /api/salvage/v1 重写为 :9870/api/v1
// 生产环境由 nginx 负责同样的 location 反代
export const SALVAGE_API_BASE = "/api/salvage/v1";
export const SALVAGE_SSE_BASE = "/api/salvage/sse/v1";

export const SALVAGE_ENDPOINTS = {
  // Health
  health: () => `${SALVAGE_API_BASE}/health`,

  // Radar
  projects: () => `${SALVAGE_API_BASE}/projects`,
  projectsScan: () => `${SALVAGE_API_BASE}/projects/scan`,
  project: (projectId: string) => `${SALVAGE_API_BASE}/projects/${projectId}`,
  // 项目强制锁定（manual lane）：POST 锁定 / DELETE 解锁
  projectLock: (projectId: string) => `${SALVAGE_API_BASE}/projects/${projectId}/lock`,

  // 项目构成（手动单项目 / 全局扫描 + 读取）
  projectComposition: (projectId: string) =>
    `${SALVAGE_API_BASE}/projects/${projectId}/composition`,
  projectCompositionScan: (projectId: string) =>
    `${SALVAGE_API_BASE}/projects/${projectId}/composition/scan`,
  projectsCompositionScanAll: () =>
    `${SALVAGE_API_BASE}/projects/composition/scan-all`,

  // 统一任务表 salvage_jobs（四 lane 共用；query 过滤由调用方拼）
  jobs: () => `${SALVAGE_API_BASE}/jobs`,
  job: (jobId: string) => `${SALVAGE_API_BASE}/jobs/${jobId}`,
  jobLatest: () => `${SALVAGE_API_BASE}/jobs/latest`,
  jobCurrent: () => `${SALVAGE_API_BASE}/jobs/current`,
  jobsHistory: () => `${SALVAGE_API_BASE}/jobs/history`,
  jobCancel: (jobId: string) => `${SALVAGE_API_BASE}/jobs/${jobId}/cancel`,
  jobPause: (jobId: string) => `${SALVAGE_API_BASE}/jobs/${jobId}/pause`,
  jobResume: (jobId: string) => `${SALVAGE_API_BASE}/jobs/${jobId}/resume`,

  // Archive
  archiveJobs: () => `${SALVAGE_API_BASE}/archive/jobs`,
  archiveJob: (jobId: string) => `${SALVAGE_API_BASE}/archive/jobs/${jobId}`,
  archiveJobCancel: (jobId: string) =>
    `${SALVAGE_API_BASE}/archive/jobs/${jobId}/cancel`,
  archiveJobDeleteSource: (jobId: string) =>
    `${SALVAGE_API_BASE}/archive/jobs/${jobId}/delete-source`,
  archiveJobManifest: (jobId: string) =>
    `${SALVAGE_API_BASE}/archive/jobs/${jobId}/manifest`,

  // Scavenge 目录扫描（清扫主线：解耦归档，浅/深扫任意文件夹）
  dirScans: () => `${SALVAGE_API_BASE}/dir-scans`,
  dirScanDelete: () => `${SALVAGE_API_BASE}/dir-scans/delete`,
  dirScan: (scanId: string) => `${SALVAGE_API_BASE}/dir-scans/${scanId}`,
  dirScanDirs: (scanId: string) => `${SALVAGE_API_BASE}/dir-scans/${scanId}/dirs`,
  dirScanCancel: (scanId: string) => `${SALVAGE_API_BASE}/dir-scans/${scanId}/cancel`,
  dirScanMigrate: (scanId: string) => `${SALVAGE_API_BASE}/dir-scans/${scanId}/migrate`,
  dirScanAlign: (scanId: string) => `${SALVAGE_API_BASE}/dir-scans/${scanId}/align`,

  // Config: 非项目名称黑名单
  excludedNames: () => `${SALVAGE_API_BASE}/excluded-names`,
  excludedName: (id: string) => `${SALVAGE_API_BASE}/excluded-names/${id}`,

  // Config: Active Roots
  activeRoots: () => `${SALVAGE_API_BASE}/active-roots`,
  activeRoot: (id: string) => `${SALVAGE_API_BASE}/active-roots/${id}`,
  activeRootPrimary: () => `${SALVAGE_API_BASE}/active-roots/primary`,

  // Config: Archive Targets
  archiveTargets: () => `${SALVAGE_API_BASE}/archive-targets`,
  archiveTarget: (id: string) => `${SALVAGE_API_BASE}/archive-targets/${id}`,

  // Host Metrics (TrueNAS 实时监控；首屏预 fetch，之后走 SSE 增量)
  hostMetricsLatest: () => `${SALVAGE_API_BASE}/host-metrics/latest`,

  // Scan Jobs（DB Pull 架构；前端轮询单行获取进度）
  scanJobs: () => `${SALVAGE_API_BASE}/projects/scan-jobs`,
  scanJobLatest: () => `${SALVAGE_API_BASE}/projects/scan-jobs/latest`,
  scanJobCurrent: () => `${SALVAGE_API_BASE}/projects/scan-jobs/current`,

  // Scan File-Lock（NAS metadata 文件锁；运维可见 + 强制释放）
  scanLock: () => `${SALVAGE_API_BASE}/projects/scan-lock`,

  // Settings（KV 配置；状态阈值/项目识别正则/黑白名单/归档保留 等）
  settings: () => `${SALVAGE_API_BASE}/settings`,
  setting: (key: string) => `${SALVAGE_API_BASE}/settings/${encodeURIComponent(key)}`,

  // Liveness 派生阈值（前端启动期拉一次，避免硬编码）
  configLiveness: () => `${SALVAGE_API_BASE}/config/liveness`,

  // SSE
  sseProjects: () => `${SALVAGE_SSE_BASE}/sse/projects`,
  sseArchive: (jobId: string) => `${SALVAGE_SSE_BASE}/sse/archive/${jobId}`,
  sseHostMetrics: () => `${SALVAGE_SSE_BASE}/sse/host-metrics`,
  sseAll: () => `${SALVAGE_SSE_BASE}/sse/all`,
};
