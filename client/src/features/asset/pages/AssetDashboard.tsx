import { useState } from 'react';
import { Home, Clapperboard, Boxes, FolderKanban } from 'lucide-react';
import { ColorClasses } from '../tokens';
import HomeTab from '../components/HomeTab';
import KidooPanel from '../components/KidooPanel';
import LibraryPanel from '../components/LibraryPanel';
import ProjectsPanel from '../components/ProjectsPanel';

// scrollbar 样式隔离在 #forge-asset-root 容器内，不影响 forge_web 其他页面
const SCROLLBAR_CSS = `
  #forge-asset-root ::-webkit-scrollbar { width: 6px; height: 6px; }
  #forge-asset-root ::-webkit-scrollbar-track { background: #111215; }
  #forge-asset-root ::-webkit-scrollbar-thumb { background: #2d2e32; border-radius: 3px; }
  #forge-asset-root ::-webkit-scrollbar-thumb:hover { background: #3a3b40; }
`;

function AssetShellContent() {
  const [activeTab, setActiveTab] = useState<'home' | 'library' | 'projects' | 'kidoo'>('home');

  return (
    <div
      className={`flex flex-col h-full ${ColorClasses.bgPrimary} select-none text-gray-200 overflow-hidden font-sans`}
      id="quixel-bridge-root"
    >
      <div className="flex-1 flex overflow-hidden relative">

        {/* 左侧 64px 导航图标列 */}
        <div
          className={`w-16 ${ColorClasses.bgSecondary} border-r ${ColorClasses.borderDefault} flex flex-col items-center py-4 gap-6 shrink-0`}
          id="left-sidebar-rail"
        >
          <div
            onClick={() => setActiveTab('home')}
            className="w-10 h-10 bg-[#00a3ff] rounded-md flex items-center justify-center cursor-pointer hover:scale-105 transition-all text-white font-extrabold text-base shadow-lg shadow-blue-500/10 active:scale-95"
            title="Bridge 首页"
            id="logo-icon-btn"
          >
            B
          </div>

          <div className="w-8 h-px bg-[#2d2e32]" />

          <button
            id="nav-home-btn"
            onClick={() => setActiveTab('home')}
            className={`p-3 rounded-lg transition-all ${activeTab === 'home' ? ColorClasses.navBtnActive : ColorClasses.navBtnInactive}`}
            title="精品推荐"
          >
            <Home className="w-5 h-5" />
          </button>

          <button
            id="nav-library-btn"
            onClick={() => setActiveTab('library')}
            className={`p-3 rounded-lg transition-all ${activeTab === 'library' ? ColorClasses.navBtnActive : ColorClasses.navBtnInactive}`}
            title="资产库"
          >
            <Boxes className="w-5 h-5" />
          </button>

          <button
            id="nav-projects-btn"
            onClick={() => setActiveTab('projects')}
            className={`p-3 rounded-lg transition-all ${activeTab === 'projects' ? ColorClasses.navBtnActive : ColorClasses.navBtnInactive}`}
            title="项目资产"
          >
            <FolderKanban className="w-5 h-5" />
          </button>

          <button
            id="nav-kidoo-btn"
            onClick={() => setActiveTab('kidoo')}
            className={`p-3 rounded-lg transition-all ${activeTab === 'kidoo' ? ColorClasses.navBtnActive : ColorClasses.navBtnInactive}`}
            title="Kidoo 项目浏览"
          >
            <Clapperboard className="w-5 h-5" />
          </button>
        </div>

        {/* 主内容区 */}
        <div className={`flex-1 flex flex-col overflow-hidden ${ColorClasses.bgPrimary}`} id="main-content-display">
          {activeTab === 'home' && <HomeTab />}
          {activeTab === 'library' && <LibraryPanel />}
          {activeTab === 'projects' && <ProjectsPanel />}
          {activeTab === 'kidoo' && <KidooPanel />}
        </div>
      </div>
    </div>
  );
}

export default function AssetDashboard() {
  return (
    <>
      <style>{SCROLLBAR_CSS}</style>
      <div id="forge-asset-root" className="h-full overflow-hidden bg-[#111215]">
        <AssetShellContent />
      </div>
    </>
  );
}
