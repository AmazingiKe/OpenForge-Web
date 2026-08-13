/**
 * 职责: 周期轮询后端 /system/version, 当 version 与当前页加载时不一致时上报"有新版本"
 * 场景: App.tsx / DccApp.tsx 顶层挂载, 触发 VersionUpdateBanner 弹出
 * 可替换性: 轮询间隔 / 比对字段集中在此, 业务展示通过 onMismatch 回调注入
 *
 * 设计:
 * - 比对 version (CalVer YYYY.MAJOR.PATCH), 不比对 buildUuid:
 *   同 version 多次 push (开发期常见迭代) 用户无感; 只在显式 bump VERSION 后才提示
 * - buildUuid 仍保留做审计 (DB app_versions 表) 与 /system/releases 历史页展示
 * - 仅在 visibility=visible 时轮询, 避免后台 tab 持续打 API
 * - 失败静默 (网络抖动不该弹窗), 仅 console.warn
 * - 一旦发现 mismatch 立即停止轮询 (省网络, 用户已被提示)
 */
import { useEffect, useRef, useState } from 'react';
import { systemVersionApi, type AppVersionInfo } from '@/shared/api/system';

const DEFAULT_INTERVAL_MS = 30_000;
// 启动后延迟首次检查, 避免和应用初始化的其他请求挤一起
const INITIAL_DELAY_MS = 5_000;

export interface VersionCheckState {
  /** 客户端构建指纹 (页面加载那一刻被 vite 注入的) */
  clientUuid: string;
  clientVersion: string;
  /** 最近一次成功拉取的后端版本 */
  serverInfo: AppVersionInfo | null;
  /** server 与 client 指纹不一致 → 需要刷新 */
  hasUpdate: boolean;
}

export function useVersionCheck(intervalMs: number = DEFAULT_INTERVAL_MS): VersionCheckState {
  const clientUuid = __BUILD_UUID__;
  const clientVersion = __APP_VERSION__;
  const [serverInfo, setServerInfo] = useState<AppVersionInfo | null>(null);
  const [hasUpdate, setHasUpdate] = useState(false);
  const stoppedRef = useRef(false);

  useEffect(() => {
    // dev 占位版本时跳过轮询 (本地开发噪音; 真源缺失时 build_info.py 会降级为 0.0.0-dev)
    if (clientVersion === '0.0.0-dev') return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      if (stoppedRef.current) return;
      if (document.visibilityState !== 'visible') {
        scheduleNext();
        return;
      }
      try {
        const info = await systemVersionApi.current();
        setServerInfo(info);
        if (info.version && info.version !== clientVersion) {
          setHasUpdate(true);
          stoppedRef.current = true;
          return;
        }
      } catch (err) {
        console.warn('[useVersionCheck] 拉取版本失败 (将重试):', err);
      }
      scheduleNext();
    };

    const scheduleNext = () => {
      if (stoppedRef.current) return;
      timer = setTimeout(tick, intervalMs);
    };

    timer = setTimeout(tick, INITIAL_DELAY_MS);
    return () => {
      stoppedRef.current = true;
      if (timer) clearTimeout(timer);
    };
  }, [clientVersion, intervalMs]);

  return { clientUuid, clientVersion, serverInfo, hasUpdate };
}
