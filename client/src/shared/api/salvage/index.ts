/**
 * 职责: Salvage Service 前端 API 入口聚合
 * 场景: feature 层 `import { projectsApi, archiveApi, dirScansApi, salvageSse } from "@/shared/api/salvage"`
 * 可替换性: 重组子模块时只动本文件 re-export
 */

export { SalvageApiError } from "./_client";
export { SALVAGE_API_BASE, SALVAGE_SSE_BASE, SALVAGE_ENDPOINTS } from "./_endpoints";

export { projectsApi } from "./projects";
export { compositionApi } from "./composition";
export type { CompositionScanKind } from "./composition";

export {
  jobsApi,
  isJobNotTerminalError,
  JOB_ERR_ALREADY_TERMINAL,
  JOB_ERR_NOT_TERMINAL,
} from "./jobs";
export type {
  SalvageJob,
  JobLane,
  JobBaseState,
  ListJobsFilter,
  JobListResponse,
} from "./jobs";
export { excludedNamesApi } from "./excludedNames";
export type { ExcludedName } from "./excludedNames";
export type {
  ScanTriggerResponse,
  ListProjectsParams,
  ProjectListResult,
} from "./projects";

export { archiveApi } from "./archive";
export type {
  CreateArchiveJobRequest,
  DeleteSourceRequest,
  Manifest,
  ManifestEntry,
  ListArchiveJobsParams,
  ArchiveJobListResult,
} from "./archive";

export { dirScansApi } from "./dirScans";
export type {
  CreateDirScanRequest,
  DirScanListResponse,
  DirsResponse,
} from "./dirScans";

export { activeRootsApi } from "./activeRoots";
export type {
  ActiveRoot,
  ListActiveRootsResponse,
  PrimaryActiveRootResponse,
  CreateActiveRootPayload,
  UpdateActiveRootPayload,
} from "./activeRoots";

export { archiveTargetsApi } from "./archiveTargets";
export type {
  ArchiveTarget,
  ListArchiveTargetsResponse,
  CreateArchiveTargetPayload,
  UpdateArchiveTargetPayload,
} from "./archiveTargets";

export { scanJobsApi } from "./scanJobs";
export type {
  ScanJob,
  ScanJobState,
  ScanJobTrigger,
  ScanJobListResponse,
} from "./scanJobs";

export { livenessConfigApi, LIVENESS_FALLBACK } from "./livenessConfig";
export type { LivenessConfig } from "./livenessConfig";

export { settingsApi, SETTING_KEYS } from "./settings";
export type { SettingItem, SettingKey, StatusThresholdsValue, ScanBudgetsValue } from "./settings";

export { salvageSse } from "./sse";
export type {
  SalvageEvent,
  SalvageLane,
  SalvageEventHandler,
  SalvageErrorHandler,
  Unsubscribe,
} from "./sse";
