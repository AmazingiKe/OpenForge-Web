// 通用用户偏好 hook
// 机制层：不关心 key 语义，策略由调用方注入泛型 T 和 defaultValue
// 用法: const [hiddenDepts, setHiddenDepts] = useUserPreference(PREF_KEYS.TIMELINE_HIDDEN_DEPARTMENTS, { hiddenDeptIds: [] })

import { useCallback, useEffect, useRef, useState } from 'react';
import { getPreference, upsertPreference } from '@/shared/api/account';

const DEBOUNCE_MS = 600;

export function useUserPreference<T>(
  key: string,
  defaultValue: T,
): [T, (next: T | ((prev: T) => T)) => void, boolean] {
  const [value, setValue] = useState<T>(defaultValue);
  const [loading, setLoading] = useState(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 最新值快照：debounce 写入与 updater 求值的真相源（不依赖渲染时序）
  const valueRef = useRef<T>(defaultValue);
  // 用户已主动改动标志：迟到的首屏 GET 响应不得回滚本地改动
  const dirtyRef = useRef(false);

  // 首屏拉取：命中则灌入内存，404 保持 defaultValue
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const item = await getPreference(key);
      if (cancelled || dirtyRef.current) return;
      if (item !== null) {
        valueRef.current = item.value as T;
        setValue(item.value as T);
      }
    };
    load()
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [key]);

  // set：急切求值后 debounce 写入末次全量值（聚合 key 多字段连改合并为单次 PUT）
  const set = useCallback((next: T | ((prev: T) => T)) => {
    let resolved: T;
    if (typeof next === 'function') {
      resolved = (next as (prev: T) => T)(valueRef.current);
    } else {
      resolved = next;
    }
    valueRef.current = resolved;
    dirtyRef.current = true;
    setValue(resolved);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      upsertPreference(key, valueRef.current).catch(console.error);
    }, DEBOUNCE_MS);
  }, [key]);

  return [value, set, loading];
}
