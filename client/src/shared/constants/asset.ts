/**
 * 职责: ForgeAsset 资产库的分类常量与中文展示名
 * 场景: 左侧分类筛选栏、资产卡片 badge、详情栏共用；禁止业务文件散落字面量
 * 可替换性: 新增大类只改本文件；展示名调整不动业务代码
 */

import type { AssetCategory } from '@/shared/types/asset';

// ==================== 资产大类 ====================

/** 资产大类全集（顺序即 UI 展示顺序） */
export const ASSET_CATEGORIES: AssetCategory[] = ['chr', 'env', 'prp'];

/** 大类中文展示名 */
export const ASSET_CATEGORY_LABELS: Record<AssetCategory, string> = {
  chr: '角色',
  env: '环境',
  prp: '道具',
};

/** 生产环节缩写展示名（mock 阶段静态表；后端落地后改由 pipeline_steps 提供） */
export const ASSET_STEP_LABELS: Record<string, string> = {
  mod: '建模',
  rig: '绑定',
  ldv: '材质渲染',
};
