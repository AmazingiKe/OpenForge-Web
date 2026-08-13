import { useMemo } from 'react';
import type { WorkKindCategory } from '@/shared/types';
import { getProductionSubKinds } from '@/shared/utils/workKindUtils';
import type { TaskCategory } from '../types';
import { mapCategoryToDetailTableCode } from '../utils';

interface UseWorkKindsParams {
  currentCategory: TaskCategory;
  workKindCategories?: WorkKindCategory[];
}

/**
 * 当前 Tab 下的工种(业务子类)派生：来自 work_kind_categories
 * 提供：分类可选子类、制作业务子类、新建行下拉、默认子类、分组标题显示名映射
 */
export function useWorkKinds({ currentCategory, workKindCategories }: UseWorkKindsParams) {
  /** 当前 Tab 下可选的任务分类；事务/额外取主类的子节点作为业务子类 */
  const workKindsForCategory = useMemo(() => {
    const code = mapCategoryToDetailTableCode(currentCategory);
    const all = workKindCategories || [];
    if (currentCategory === 'General' || currentCategory === 'Extra') {
      const rootIds = new Set(all.filter((k) => k.detailTableCode === code && k.parentId == null).map((k) => k.id));
      const subclasses = all.filter(
        (k) => k.parentId != null && rootIds.has(k.parentId) && !k.isGroup
      );
      return subclasses.length > 0 ? subclasses : all.filter((k) => k.detailTableCode === code && !k.isGroup);
    }
    return all.filter((k) => k.detailTableCode === code && !k.isGroup);
  }, [currentCategory, workKindCategories]);

  /** 制作 Tab 下仅显示业务子类（镜头、资产等，parentId 非空且属于制作域） */
  const workKindsProductionSub = useMemo(
    () => getProductionSubKinds(workKindCategories || []),
    [workKindCategories]
  );

  /** 新建行下拉选项：制作用业务子类，其余用任务分类 */
  const workKindsForNewRow = currentCategory === 'Production' ? workKindsProductionSub : workKindsForCategory;

  /** 外包默认业务子类为 PACKAGE（整包）；其余为列表首项 */
  const defaultWorkKindIdForNewRow = useMemo(() => {
    const list = workKindsForNewRow;
    if (currentCategory === 'Outsource' && list.length > 0) {
      const pack = list.find(
        (k) =>
          (k.code || '').toUpperCase() === 'PACKAGE' ||
          (k.shortName || '').includes('整包') ||
          (k.name || '').includes('整包')
      );
      return pack?.id ?? list[0]?.id ?? '';
    }
    return list[0]?.id ?? '';
  }, [currentCategory, workKindsForNewRow]);

  /** 事务/额外：分组标题显示名从 work_kind_categories 解析（主类的子节点） */
  const workKindDisplayNameByKey = useMemo(() => {
    const code = mapCategoryToDetailTableCode(currentCategory);
    const all = workKindCategories || [];
    let list: WorkKindCategory[] = [];
    if (currentCategory === 'General' || currentCategory === 'Extra') {
      const rootIds = new Set(all.filter((k) => k.detailTableCode === code && k.parentId == null).map((k) => k.id));
      list = all.filter((k) => k.parentId != null && rootIds.has(k.parentId));
      if (list.length === 0) list = all.filter((k) => k.detailTableCode === code);
    } else {
      list = all.filter((k) => k.detailTableCode === code);
    }
    const map = new Map<string, string>();
    list.forEach((k) => {
      const display = k.name || k.shortName || k.code || '';
      if (k.code) map.set(k.code, display);
      if (k.shortName) map.set(k.shortName, display);
      if (k.name) map.set(k.name, display);
    });
    return map;
  }, [currentCategory, workKindCategories]);

  return {
    workKindsForCategory,
    workKindsProductionSub,
    workKindsForNewRow,
    defaultWorkKindIdForNewRow,
    workKindDisplayNameByKey,
  };
}
