/**
 * 职责: ForgeAsset 资产库的核心类型契约
 * 场景: 资产网格 / 详情栏 / 标签筛选共享数据形态
 * 可替换性: 当前由 features/asset/mocks 提供假数据；后端落地后由 shared/api/asset.ts 做映射产出本文件类型
 */

// ==================== 分类 ====================

/** 资产大类（对应旧项目 assets/ 下的一级目录） */
export type AssetCategory = 'chr' | 'env' | 'prp';

// ==================== 项目 ====================

/** 资产来源项目（扫描入库时登记；按项目浏览视图的数据源） */
export interface AssetProject {
  id: string;
  code: string;                     // 项目号（= NAS 根目录名，如 lnpv2604）
  name: string;                     // 项目展示名（初始 = code，可改中文名）
  rootPath: string;                 // 项目根完整路径
  lastScannedAt: string | null;     // 最近扫描时间
  assetCount: number;               // 已入库资产数
}

// ==================== 资产 ====================

export interface ForgeAssetItem {
  id: string;
  name: string;                     // 资产名（= 旧项目资产目录名，如 npcfD）
  category: AssetCategory;
  pipelineStep: string;             // 生产环节缩写（ldv / rig / mod），后续对齐 pipeline_steps 树
  stepDetail: string;               // 环节细分（如 hi）
  projectCode: string;              // 来源项目号（如 lnpv2604）
  version: string;                  // 最新发布版本（来自 info.txt，如 v001）
  publishedAt: string;              // 最新发布时间（来自 info.txt）
  latestDir: string;                // 成品目录（_latest 的完整 NAS 路径，复制导入用）
  thumbnail: string | null;         // 预览图 URL（来自 _review；null = 无预览）
  formats: string[];                // 成品文件格式（ma / abc / tex 等）
  tagIds: string[];                 // 已挂标签 id 集合
}

// ==================== 扫描 ====================

/** 扫描根路径配置（一条可以是项目根，也可以是含多个项目的父目录） */
export interface AssetScanRoot {
  id: string;
  path: string;
  isActive: boolean;
  note: string | null;
}

/** 单个项目的扫描结果摘要 */
export interface AssetScanProjectSummary {
  projectCode: string;
  created: number;
  updated: number;
  skipped: number;
  partial: boolean;
  elapsedSec: number;
  errors: string[];
}

// ==================== 标签（组 → 标签 两级） ====================

export interface AssetTagItem {
  id: string;
  name: string;
  color: string | null;             // UI 标识色；null = 默认灰
}

export interface AssetTagGroup {
  id: string;
  name: string;
  icon: string;                     // lucide 图标名
  tags: AssetTagItem[];
}
