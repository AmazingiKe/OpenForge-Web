/**
 * VendorPanel 工具函数
 */
import type { Vendor, BasicCategory, OutsourceCategory, OutsourceDetail } from '@/shared/types';
import type { OutsourceCategoryInfo } from './types';

/**
 * 根据 vendorTypeId 获取供应商类型代码
 */
export function getVendorTypeCode(vendorTypeId: string, vendorTypeCategories: BasicCategory[]): string {
  const vendorType = vendorTypeCategories.find(vt => vt.id === vendorTypeId);
  return vendorType?.code || 'ONSITE';
}

/**
 * 获取外包分类信息
 */
export function getOutsourceCategoryInfo(
  categoryId: string,
  outsourceCategories: OutsourceCategory[]
): OutsourceCategoryInfo {
  const item = outsourceCategories.find(c => c.id === categoryId);
  if (!item) {
    return {
      label: categoryId,
      categoryLabel: 'Unknown',
      color: 'gray',
      categoryKey: 'OTHER'
    };
  }

  if (item.parentId) {
    const parent = outsourceCategories.find(c => c.id === item.parentId);
    return {
      label: item.name,
      categoryLabel: parent ? parent.name : 'Unknown',
      color: parent ? parent.color || 'gray' : 'gray',
      categoryKey: parent ? parent.id : 'OTHER'
    };
  }

  return {
    label: item.name,
    categoryLabel: item.name,
    color: item.color || 'gray',
    categoryKey: item.id
  };
}

/**
 * 过滤供应商列表（根据任务分类）
 */
export function filterVendorsByCategory(
  vendors: Vendor[],
  taskCategoryKey: string | null,
  currentVendorId: string
): Vendor[] {
  return vendors.filter(v => {
    // 当前选中的供应商始终显示
    if (v.id === currentVendorId) return true;
    // 如果任务未指定分类，显示所有供应商
    if (!taskCategoryKey) return true;
    // 如果供应商未配置 categories，也显示（避免因配置缺失导致列表为空）
    if (!v.categories || v.categories.length === 0) return true;
    // 只有供应商明确配置了 categories 时才进行匹配过滤
    return v.categories.some(catId => taskCategoryKey === catId);
  });
}
