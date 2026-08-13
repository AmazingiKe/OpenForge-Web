/**
 * 职责: resume 后按 lane 分派「从头重跑」——旧行已终结，前端据 ResumeJobResponse 走原 lane 触发端点
 * 场景: 任务面板恢复 paused 任务；resume 语义=不续断点、新建一行重跑（ADR-0016 契约 3）
 * 可替换性: 按 lane 分派的纯调度，触发实现复用现有各 lane API；新增 lane 仅扩展本文件
 */
import { archiveApi } from "@/shared/api/salvage/archive";
import { compositionApi } from "@/shared/api/salvage/composition";
import { dirScansApi } from "@/shared/api/salvage/dirScans";
import { projectsApi } from "@/shared/api/salvage/projects";
import type { CompositionScanKind } from "@/shared/api/salvage/composition";
import type { DirScanDepth, JobKind, ResumeJobResponse } from "@/shared/types/salvage";

// archive payload 命名空间（对齐后端 0016 payload.archive.*）
interface ArchivePayload {
  archive?: {
    source_path?: string;
    target_path?: string | null;
  };
}

// scavenge payload 命名空间（对齐后端 dirscan StartScan payload.scavenge.*）
interface ScavengePayload {
  scavenge?: {
    root_path?: string;
    depth?: DirScanDepth;
  };
}

// composition kind 白名单：仅 shallow/deep 可由前端重触发
const COMPOSITION_KINDS = new Set<JobKind>(["shallow", "deep"]);

// scavenge 可自动恢复的 kind：仅扫描(shallow/deep)；删除/迁移/对齐是危险动作，保持手动
const SCAVENGE_SCAN_KINDS = new Set<JobKind>(["shallow", "deep"]);

export interface ReTriggerResult {
  // 是否成功发起重跑；false 表示该 lane/参数暂不支持，需人工处理
  triggered: boolean;
  // 给用户的提示文案
  message: string;
}

/** 从 resume 响应 payload 安全取 archive 命名空间 */
function readArchivePayload(payload: unknown): ArchivePayload["archive"] | null {
  if (payload === null || typeof payload !== "object") {
    return null;
  }
  const archive = (payload as ArchivePayload).archive;
  if (archive === undefined) {
    return null;
  }
  return archive;
}

/** composition kind 收敛：非 shallow/deep 回退 deep（构成扫描默认全量） */
function resolveCompositionKind(kind: JobKind | string): CompositionScanKind {
  if (kind === "shallow") {
    return "shallow";
  }
  return "deep";
}

/**
 * 按 lane 重触发：archive / composition / scan 已闭环；scavenge 留 TODO。
 * actor 透传创建人溯源；无 auth 时上游传 undefined。
 */
export async function reTriggerFromResume(
  resp: ResumeJobResponse,
  actor?: string,
): Promise<ReTriggerResult> {
  if (resp.lane === "archive") {
    return reTriggerArchive(resp, actor);
  }
  if (resp.lane === "composition") {
    return reTriggerComposition(resp);
  }
  if (resp.lane === "scan") {
    await projectsApi.triggerScan();
    return { triggered: true, message: "已重新发起雷达扫描" };
  }
  if (resp.lane === "scavenge") {
    return reTriggerScavenge(resp);
  }
  return {
    triggered: false,
    message: "该任务暂不支持自动恢复，请回对应面板手动重发",
  };
}

/** 从 resume 响应 payload 安全取 scavenge 命名空间 */
function readScavengePayload(payload: unknown): ScavengePayload["scavenge"] | null {
  if (payload === null || typeof payload !== "object") {
    return null;
  }
  const scavenge = (payload as ScavengePayload).scavenge;
  if (scavenge === undefined) {
    return null;
  }
  return scavenge;
}

/**
 * scavenge 重跑：仅支持目录扫描(shallow/deep)，从 payload.scavenge 取 root_path/depth。
 * 删除/迁移/对齐(delete/dir_migrate/align)是危险动作，不自动重跑——提示回整理面板手动操作。
 */
async function reTriggerScavenge(resp: ResumeJobResponse): Promise<ReTriggerResult> {
  if (!SCAVENGE_SCAN_KINDS.has(resp.kind as JobKind)) {
    return {
      triggered: false,
      message: "清扫的删除/迁移/对齐任务不支持自动恢复，请回整理面板手动重发",
    };
  }
  const scavenge = readScavengePayload(resp.payload);
  if (scavenge === undefined || scavenge === null || !scavenge.root_path || !scavenge.depth) {
    return {
      triggered: false,
      message: "清扫任务缺少扫描路径，无法自动恢复",
    };
  }
  await dirScansApi.create({
    root_path: scavenge.root_path,
    depth: scavenge.depth,
  });
  return { triggered: true, message: "已重新发起目录扫描" };
}

/** archive 重跑：从 payload.archive 取 source_path，target_root 由后端重算 */
async function reTriggerArchive(
  resp: ResumeJobResponse,
  actor?: string,
): Promise<ReTriggerResult> {
  const archive = readArchivePayload(resp.payload);
  if (archive === undefined || archive === null || !archive.source_path) {
    return {
      triggered: false,
      message: "归档任务缺少源路径，无法自动恢复",
    };
  }
  if (!resp.salvage_project_id) {
    return {
      triggered: false,
      message: "归档任务缺少项目信息，无法自动恢复",
    };
  }
  await archiveApi.create({
    salvage_project_id: resp.salvage_project_id,
    source_path: archive.source_path,
    target_path: archive.target_path ?? null,
    created_by: actor ?? null,
  });
  return { triggered: true, message: "已重新发起归档任务" };
}

/** composition 重跑：需绑定项目；kind 沿用原 shallow/deep */
async function reTriggerComposition(
  resp: ResumeJobResponse,
): Promise<ReTriggerResult> {
  if (!resp.salvage_project_id) {
    return {
      triggered: false,
      message: "构成扫描缺少项目信息，无法自动恢复",
    };
  }
  if (!COMPOSITION_KINDS.has(resp.kind as JobKind)) {
    return {
      triggered: false,
      message: "未知构成扫描档位，无法自动恢复",
    };
  }
  await compositionApi.scan(
    resp.salvage_project_id,
    resolveCompositionKind(resp.kind),
  );
  return { triggered: true, message: "已重新发起构成扫描" };
}
