import { Outlet } from 'react-router-dom';
import { Monitor } from 'lucide-react';

/**
 * DCC 内嵌面板布局
 * 极简设计：仅保留紧凑的标识栏，最大化内容区域
 * 适用于 Maya/Houdini 等 DCC 工具的 CEF/QWebEngine 面板
 */
export default function DccLayout() {
  return (
    <div className="min-h-screen bg-dcc-bg text-dcc-text">
      {/* DCC 紧凑标识栏 */}
      <header className="bg-dcc-header border-b border-dcc-border px-3 py-1.5 flex items-center gap-2">
        <Monitor className="w-4 h-4 text-dcc-accent" />
        <span className="text-sm font-medium text-dcc-text">{__FORGE_APP_NAME__} DCC</span>
      </header>

      {/* DCC 内容区域：使用更紧凑的间距 */}
      <main className="p-3">
        <Outlet />
      </main>
    </div>
  );
}
