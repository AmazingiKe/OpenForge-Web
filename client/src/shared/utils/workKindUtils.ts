/**
 * 业务分类（WorkKind）工具函数
 */
import type { WorkKindCategory } from '@/shared/types';

/**
 * 获取制作域下的业务子类（镜头、资产等）
 * 仅返回 parent_id 非空且属于制作域（自身或父级 detail_table_code === 'PRODUCTION'）的非分组节点
 */
export function getProductionSubKinds(
  workKindCategories: WorkKindCategory[]
): WorkKindCategory[] {
  if (!workKindCategories?.length) return [];
  return workKindCategories.filter((k) => {
    if (k.isGroup || k.parentId == null) return false;
    const isProductionSelf = k.detailTableCode === 'PRODUCTION';
    const parent = workKindCategories.find((p) => p.id === k.parentId);
    const isProductionParent = parent?.detailTableCode === 'PRODUCTION';
    return isProductionSelf || isProductionParent;
  });
}
