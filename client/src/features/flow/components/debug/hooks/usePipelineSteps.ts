import { useEffect, useState } from 'react';
import api from '@/shared/api/client';
import type { MultiSelectItem } from '@/shared/components/MultiSelectDialog';

/**
 * 职责：拉取 pipeline steps 并映射为 MultiSelectItem。
 * 场景：MultiSelect 三态 demo 共享同一份可选数据源。
 * 可替换性：纯数据 hook，返回 items + loading，与 UI 解耦。
 */
export const usePipelineSteps = (): { items: MultiSelectItem[]; loading: boolean } => {
  const [items, setItems] = useState<MultiSelectItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const fetchSteps = async () => {
      setLoading(true);
      try {
        const data = await api.pipelineSteps.getAll();
        if (cancelled) {
          return;
        }
        const mapped: MultiSelectItem[] = data.map((step) => ({
          id: step.id,
          name: step.name,
          code: step.code,
          isGroup: step.isGroup,
          parentId: step.parentId,
          color: step.color,
          isActive: step.isActive,
          sort: step.sort,
        }));
        setItems(mapped);
      } catch (error) {
        // debug 页：拉取失败不阻塞其它 demo，仅留空清单
        console.error('Failed to fetch pipeline steps:', error);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    fetchSteps();
    return () => {
      cancelled = true;
    };
  }, []);

  return { items, loading };
};
