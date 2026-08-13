/**
 * 职责: 清扫目录扫描 REST client（清扫重做·阶段一：解耦归档，浅/深扫任意文件夹）
 * 场景: 目录清扫页发起扫描、轮询会话、拉目录树、取消
 * 可替换性: 会话形态复用统一 SalvageJob；后端 snake_case 直接对齐，无映射层
 */

import type {
  DeleteMode,
  DeleteRuleSpec,
  DirNode,
  DirScanDepth,
  SalvageJob,
} from "@/shared/types/salvage";
import { salvageHttp } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

export interface CreateDirScanRequest {
  root_path: string;
  depth: DirScanDepth;
  created_by?: string | null;
}

export interface DeleteDirsRequest {
  scan_id: string;
  mode: DeleteMode;
  /** trash/permanent 直接指定；rule/smart 留空由后端按扫描结果集算出 */
  targets?: string[];
  /** mode=rule 必填：规则匹配参数 */
  rule_spec?: DeleteRuleSpec;
  created_by?: string | null;
}

/** 目录迁移请求：把扫描结果集内选中目录迁到另一归档根 */
export interface MigrateDirsRequest {
  target_root: string;
  /** 待迁目录绝对路径（须来自该次扫描结果） */
  sources: string[];
  created_by?: string | null;
}

/** 扫描对齐请求：按活动项目构成快照补齐归档侧缺失（复制不删源） */
export interface AlignDirsRequest {
  /** 可选指定活动项目路径；缺省后端反查 */
  active_project_path?: string | null;
  created_by?: string | null;
}

export interface DirScanListResponse {
  items: SalvageJob[];
  total: number;
}

export interface DirsResponse {
  items: DirNode[];
  total: number;
}

export const dirScansApi = {
  /** 发起扫描；后端校验路径存在且为目录，否则 400 */
  create(body: CreateDirScanRequest): Promise<SalvageJob> {
    return salvageHttp.post<SalvageJob>(SALVAGE_ENDPOINTS.dirScans(), { body });
  },

  /** 列出目录扫描会话（lane=scavenge 且 kind in shallow/deep） */
  list(): Promise<DirScanListResponse> {
    return salvageHttp.get<DirScanListResponse>(SALVAGE_ENDPOINTS.dirScans());
  },

  /** 单次扫描会话详情（含进度，供轮询） */
  get(scanId: string): Promise<SalvageJob> {
    return salvageHttp.get<SalvageJob>(SALVAGE_ENDPOINTS.dirScan(scanId));
  },

  /** 拉某次扫描的目录树（按 depth 升序 + size 倒序） */
  listDirs(scanId: string): Promise<DirsResponse> {
    return salvageHttp.get<DirsResponse>(SALVAGE_ENDPOINTS.dirScanDirs(scanId));
  },

  /** 取消进行中扫描 */
  cancel(scanId: string): Promise<unknown> {
    return salvageHttp.post<unknown>(SALVAGE_ENDPOINTS.dirScanCancel(scanId));
  },

  /** 在某次扫描结果上删除目录（trash/permanent/rule/smart）；返回删除任务，复用 get 轮询进度 */
  deleteDirs(body: DeleteDirsRequest): Promise<SalvageJob> {
    return salvageHttp.post<SalvageJob>(SALVAGE_ENDPOINTS.dirScanDelete(), { body });
  },

  /** 迁移：把选中目录迁到另一归档根（同卷 rename / 跨卷 copy+删源）；返回迁移任务 */
  migrate(scanId: string, body: MigrateDirsRequest): Promise<SalvageJob> {
    return salvageHttp.post<SalvageJob>(SALVAGE_ENDPOINTS.dirScanMigrate(scanId), { body });
  },

  /** 对齐：按活动项目快照补齐归档侧缺失子目录（仅活动项目已收录者，否则 409） */
  align(scanId: string, body: AlignDirsRequest): Promise<SalvageJob> {
    return salvageHttp.post<SalvageJob>(SALVAGE_ENDPOINTS.dirScanAlign(scanId), { body });
  },
};
