/**
 * 职责: 检测到后端版本指纹变化时, 渲染常驻刷新提示 (用户主动点刷新, 不自动 reload)
 * 场景: 挂在 App / DccApp 顶层; 显隐由 useVersionCheck.hasUpdate 控制
 * 可替换性: 视觉 + 文案集中在本组件, 检测逻辑全部在 useVersionCheck
 *
 * 不自动刷新原因: 用户可能正在编辑未保存内容, 自动 reload 会丢失工作
 */
import { useVersionCheck } from '@/shared/hooks/useVersionCheck';

export function VersionUpdateBanner() {
  const { hasUpdate, serverInfo, clientVersion } = useVersionCheck();

  if (!hasUpdate || !serverInfo) return null;

  const handleReload = () => {
    // 强制跳过缓存, 拉到全新 index.html + assets
    window.location.reload();
  };

  return (
    <div
      role="alert"
      className="fixed bottom-4 right-4 z-[10000] max-w-sm rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 shadow-lg dark:border-amber-700 dark:bg-amber-900/90"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-lg">🔄</span>
        <div className="flex-1">
          <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
            发现新版本 {serverInfo.version}
          </p>
          <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">
            当前 {clientVersion}, 刷新后生效. 请先保存正在编辑的内容.
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={handleReload}
              className="rounded-md bg-amber-600 px-3 py-1 text-xs font-medium text-white hover:bg-amber-700"
            >
              立即刷新
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
