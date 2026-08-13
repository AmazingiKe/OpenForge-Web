/**
 * 职责: 整理面板「一级子目录」卡片 —— 单个项目目录的占用快照 + 选择 / 查看结构入口
 * 场景: DirScanPanel 扫描结果以卡片网格呈现（对齐活动面板 ProjectCard 信息架构）
 * 可替换性: 纯展示 + 受控选择；是否可查看结构(canInspect)由父按扫描深度注入，禁止卡内判 kind
 */
import { Folder, HardDrive, Files, Clock, FolderTree, CheckSquare, Square } from 'lucide-react';
import type { DirNode } from '@/shared/types/salvage';
import { formatBytes, formatRelative, formatTopExts } from '@/features/salvage/utils/format';

interface Props {
  /** 一级子目录节点（depth=1） */
  node: DirNode;
  selected: boolean;
  onToggle: (path: string) => void;
  /** 深扫才可查看结构；浅扫无子树构成故父注入 false */
  canInspect: boolean;
  /** 点击查看结构（仅 canInspect 时有效） */
  onInspect: (node: DirNode) => void;
}

export function ScavengeProjectCard({ node, selected, onToggle, canInspect, onInspect }: Props) {
  const exts = formatTopExts(node.ext_composition);

  // 描边：默认实心 1.5px 描边；hover 提亮；选中加 ring 让边界更明确
  let cardBorderClass = 'border-surface-border hover:border-primary-light';
  if (selected) {
    cardBorderClass = 'border-warning hover:border-warning ring-2 ring-warning/30';
  }

  return (
    <div
      className={`bg-surface-elevated rounded-xl border-[1.5px] transition-all duration-300 flex flex-col relative group overflow-hidden hover:shadow-xl ${cardBorderClass}`}
    >
      {/* 顶部色条：选中态强调 */}
      <div className={`h-1.5 w-full transition-all group-hover:h-2 ${selected ? 'bg-warning' : 'bg-surface-border'}`} />

      <div className="p-5 flex-1 flex flex-col gap-4">
        {/* 标题区 + 选择框 */}
        <div className="flex justify-between items-start gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <Folder size={15} className="text-warning shrink-0" />
              <h3 className="font-bold text-text-base text-base truncate" title={node.name || node.path}>
                {node.name || node.path}
              </h3>
            </div>
            <div className="text-[10px] font-mono text-text-muted truncate" title={node.path}>
              {node.path}
            </div>
          </div>
          <button
            type="button"
            onClick={() => onToggle(node.path)}
            className={`p-1 rounded-md shrink-0 transition-colors ${
              selected ? 'text-warning' : 'text-text-muted hover:text-warning'
            }`}
            title={selected ? '取消选择' : '选择（用于删除 / 迁移）'}
          >
            {selected ? <CheckSquare size={18} /> : <Square size={18} />}
          </button>
        </div>

        {/* 元数据 grid */}
        <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
          <div>
            <div className="text-[10px] text-text-muted mb-0.5 uppercase">大小</div>
            <div className="font-medium text-text-secondary flex items-center gap-1.5">
              <HardDrive size={11} className="text-text-muted" />
              {formatBytes(node.size_bytes, 1)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-text-muted mb-0.5 uppercase">文件数</div>
            <div className="font-medium text-text-secondary flex items-center gap-1.5">
              <Files size={11} className="text-text-muted" />
              {node.file_count.toLocaleString()}
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-[10px] text-text-muted mb-0.5 uppercase">最后活动</div>
            <div className="font-medium text-text-secondary flex items-center gap-1.5">
              <Clock size={11} className="text-text-muted" />
              {formatRelative(node.latest_child_mtime)}
            </div>
          </div>
        </div>

        {/* 构成（深扫才有） */}
        {exts && (
          <div className="text-[11px] text-text-muted font-mono truncate" title={exts}>
            {exts}
          </div>
        )}

        {/* 操作区：查看结构（仅深扫可用） */}
        <div className="flex items-center gap-2 pt-2 border-t border-surface-border mt-auto">
          <button
            type="button"
            disabled={!canInspect}
            onClick={() => onInspect(node)}
            className="flex-1 flex items-center justify-center gap-1.5 text-[12px] font-medium px-3 py-1.5 rounded-lg border border-surface-border text-text-secondary hover:bg-surface-base transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            title={canInspect ? '查看该目录的结构下钻' : '浅扫无结构数据，深扫后可查看'}
          >
            <FolderTree size={13} /> {canInspect ? '查看结构' : '浅扫无结构'}
          </button>
        </div>
      </div>
    </div>
  );
}
