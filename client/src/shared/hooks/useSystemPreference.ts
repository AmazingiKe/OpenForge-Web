// 通用系统偏好 hook（全局，所有用户共享一份；与 useUserPreference 个人偏好对仗）
// 机制层：不关心 key 语义，策略由调用方注入泛型 T 和 defaultValue
// 用法: const [cfg, setCfg, loading] = useSystemPreference(SYSTEM_PREF_KEYS.TIMELINE_MAX_LANES, { maxLanes: 12 })

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSystemPreference, upsertSystemPreference } from '@/shared/api/system';

const DEBOUNCE_MS = 600;

export function useSystemPreference<T>(
  key: string,
  defaultValue: T,
): [T, (next: T) => void, boolean] {
  const [value, setValue] = useState<T>(defaultValue);
  const [loading, setLoading] = useState(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 首屏拉取
  useEffect(() => {
    let cancelled = false;
    getSystemPreference(key).then((item) => {
      if (cancelled) return;
      if (item !== null) setValue(item.value as T);
      setLoading(false);
    }).catch(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [key]);

  // debounce 写入
  const set = useCallback((next: T) => {
    setValue(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      upsertSystemPreference(key, next).catch(console.error);
    }, DEBOUNCE_MS);
  }, [key]);

  return [value, set, loading];
}
