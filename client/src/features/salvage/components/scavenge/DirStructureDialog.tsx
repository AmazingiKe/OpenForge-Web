/**
 * 职责: 结构扫描「查看结构」弹窗 —— 切出某一级目录的子树下钻展示 + 手动删除深层目录
 * 场景: 深扫后点 ScavengeProjectCard「查看结构」打开；浅扫无此入口
 * 可替换性: 机制（子树切片 + 选择 + 删除确认）自洽；删除执行(onDelete)由父注入，禁止弹窗内发请求
 */
import { useMemo, useState } from 'react';
import { X, FolderTree, HardDrive, Files, Trash2, ArchiveX } from 'lucide-react';
import type { DeleteMode, DirNode } from '@/shared/types/salvage';
import DirTree from '@/features/salvage/components/scavenge/DirTree';
import ConfirmDialog from '@/features/salvage/components/common/ConfirmDialog';
import { ProgressBar } from '@/shared/components/ProgressBar';
import { formatBytes } from '@/features/salvage/utils/format';
import type { SalvageJob } from '@/shared/types/salvage';

interface Props {
  /** 点开的一级目录；null = 关闭 */
  node: DirNode | null;
  /** 本次扫描全量目录节点，用于切出子树 */
  allDirs: DirNode[];
  /** 删除执行（父复用扫描会话发起 deleteDirs + 轮询）；mode 限手动删 trash/permanent */
  onDelete: (mode: DeleteMode, targets: string[]) => void;
  /** 删除进行中：禁用动作 + 展示进度 */
  deleting: boolean;
  /** 进行中的删除任务（进度展示） */
  actionJob: SalvageJob | null;
  onClose: () => void;
}

// path 是否在 base 子树内（含 base 自身）；跨平台兼容 \ 与 /
function isUnder(path: string, base: string): boolean {
  if (path === base) {
    return true;
  }
  return path.startsWith(`${base}\\`) || path.startsWith(`${base}/`);
}

export default function DirStructureDialog({
  node,
  allDirs,
  onDelete,
  deleting,
  actionJob,
  onClose,
}: Props) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pendingMode, setPendingMode] = useState<DeleteMode | null>(null);

  // 后代节点（排除一级目录自身：删整个一级目录走卡片层，弹窗只管深层结构）
  const descendants = useMemo(() => {
    if (!node) {
      return [];
    }
    return allDirs.filter((d) => d.path !== node.path && isUnder(d.path, node.path));
  }, [allDirs, node]);

  const selectedDirs = useMemo(
    () => descendants.filter((d) => selected.has(d.path)),
    [descendants, selected],
  );
  const selectedBytes = useMemo(
    () => selectedDirs.reduce((sum, d) => sum + d.size_bytes, 0),
    [selectedDirs],
  );

  const toggle = (path: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  };

  const toggleAll = (checked: boolean) => {
    if (checked) {
      setSelected(new Set(descendants.map((d) => d.path)));
    } else {
      setSelected(new Set());
    }
  };

  if (!node) {
    return null;
  }

  const permanentConfirmText =
    selectedDirs.length === 1 ? selectedDirs[0].name || selectedDirs[0].path : `永久删除 ${selectedDirs.length} 项`;

  const handleConfirmDelete = () => {
    if (!pendingMode || selected.size === 0) {
      return;
    }
    onDelete(pendingMode, [...selected]);
    setSelected(new Set());
    setPendingMode(null);
  };

  return (
    <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface-elevated rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200">
        {/* 头部 */}
        <div className="px-5 py-4 border-b border-surface-border flex items-start gap-3">
          <FolderTree size={20} className="text-warning shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-text-base truncate" title={node.name || node.path}>
              {node.name || node.path}
            </h3>
            <div className="text-[11px] font-mono text-text-muted truncate" title={node.path}>
              {node.path}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-text-muted hover:text-text-base hover:bg-surface-base transition-colors shrink-0"
            title="关闭"
          >
            <X size={18} />
          </button>
        </div>

        {/* 摘要 */}
        <div className="px-5 py-3 flex items-center gap-5 text-xs border-b border-surface-border">
          <span className="flex items-center gap-1.5 text-text-secondary">
            <HardDrive size={12} className="text-text-muted" /> {formatBytes(node.size_bytes)}
          </span>
          <span className="flex items-center gap-1.5 text-text-secondary">
            <Files size={12} className="text-text-muted" /> {node.file_count.toLocaleString()} 文件
          </span>
          <span className="text-text-muted">{descendants.length} 个深层目录</span>
        </div>

        {/* 删除进度 */}
        {deleting && actionJob && (
          <div className="mx-5 mt-3 px-3 py-2.5 rounded-lg border border-primary/40 bg-primary/5">
            <ProgressBar
              percent={actionJob.progress_percent}
              indeterminate={actionJob.units_total === undefined || actionJob.units_total === null}
              animated
              showPercent
              label={actionJob.progress_message ?? '删除中...'}
            />
          </div>
        )}

        {/* 选中动作区 */}
        {selected.size > 0 && (
          <div className="mx-5 mt-3 px-3 py-2.5 rounded-lg border border-warning/40 bg-warning/5 text-sm flex items-center gap-3 flex-wrap">
            <span className="text-text-secondary">
              已选 <span className="font-semibold text-text-base">{selected.size}</span> 个 · 共{' '}
              <span className="font-semibold text-text-base font-mono">{formatBytes(selectedBytes)}</span>
            </span>
            <div className="ml-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPendingMode('trash')}
                disabled={deleting}
                className="px-3 py-1.5 rounded-lg text-xs border border-surface-border text-text-secondary hover:bg-surface-base disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                <Trash2 size={13} /> 移入回收站
              </button>
              <button
                type="button"
                onClick={() => setPendingMode('permanent')}
                disabled={deleting}
                className="px-3 py-1.5 rounded-lg text-xs bg-danger text-text-inverse hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
              >
                <ArchiveX size={13} /> 永久删除
              </button>
            </div>
          </div>
        )}

        {/* 结构树（可选后代节点；按子树根对齐缩进） */}
        <div className="p-5 overflow-auto">
          <DirTree
            dirs={descendants}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            depthOffset={node.depth + 1}
          />
        </div>
      </div>

      {/* 软删确认 */}
      <ConfirmDialog
        open={pendingMode === 'trash'}
        tone="danger"
        title="移入回收站"
        description={`将选中的 ${selected.size} 个深层目录（共 ${formatBytes(selectedBytes)}）移入该归档盘回收站，可后续手动恢复或彻底清理。`}
        confirmLabel="移入回收站"
        onConfirm={handleConfirmDelete}
        onClose={() => setPendingMode(null)}
      />

      {/* 永久删确认：需输入确认词 */}
      <ConfirmDialog
        open={pendingMode === 'permanent'}
        tone="danger"
        title="永久删除"
        description={`将永久删除选中的 ${selected.size} 个深层目录（共 ${formatBytes(selectedBytes)}），不可恢复。`}
        requireText={permanentConfirmText}
        requireHint={`请输入「${permanentConfirmText}」以确认`}
        confirmLabel="永久删除"
        onConfirm={handleConfirmDelete}
        onClose={() => setPendingMode(null)}
      />
    </div>
  );
}
