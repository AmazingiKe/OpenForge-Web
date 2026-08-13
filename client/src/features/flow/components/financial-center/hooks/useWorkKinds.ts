import { useEffect, useMemo, useState } from 'react';
import api from '@/shared/api/client';
import type { WorkKindCategory } from '@/shared/types';

// detailTableCode → 默认英文名（无对应工种配置时的兜底）
const DEFAULT_KIND_NAMES: Record<string, string> = {
  PRODUCTION: 'Production',
  OUTSOURCE: 'Outsource',
  INTERNAL: 'Internal',
  EXTRA: 'Extra',
};

/**
 * 职责: 加载工种分类树，并派生 detailTableCode → 展示名的映射。
 * 场景: 资金管理中外包分类解析（引擎）与桶名展示（视图）共用。
 * 可替换性: 数据源与派生解耦，消费方各取 categories / kindNameMap。
 */
export function useWorkKinds() {
  const [categories, setCategories] = useState<WorkKindCategory[]>([]);

  useEffect(() => {
    api.workKinds.getAll().then(setCategories).catch(console.error);
  }, []);

  // 根级工种（depth 0 或无父）以其 name 覆盖默认桶名
  const kindNameMap = useMemo(() => {
    const map: Record<string, string> = { ...DEFAULT_KIND_NAMES };
    categories.forEach((kind) => {
      if (kind.detailTableCode && (!kind.parentId || kind.depth === 0)) {
        map[kind.detailTableCode] = kind.name;
      }
    });
    return map;
  }, [categories]);

  return { categories, kindNameMap };
}
