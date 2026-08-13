/**
 * 职责: 迁移目标盘选择弹窗 —— 选目标归档根 + 确认迁移选中目录
 * 场景: DirScanPanel 触发；提交后由父发起 dirScansApi.migrate
 * 可替换性: 机制（弹层/选择/确认）固定，候选盘列表与提交逻辑由父注入
 */
import { useEffect, useState } from 'react';
import { FolderInput, AlertTriangle } from 'lucide-react';
import type { ArchiveTarget } from '@/shared/api/salvage';
import { formatBytes } from '@/features/salvage/utils/format';

interface Props {
  open: boolean;
  /** 待迁目录数 */
  sourceCount: number;
  /** 待迁总占用字节 */
  sourceBytes: number;
  /** 可迁目标候选（已排除当前盘自身） */
  candidates: ArchiveTarget[];
  submitting: boolean;
  onSubmit: (targetRoot: string) => void;
  onClose: () => void;
}

export default function MigrateDialog({
  open,
  sourceCount,
  sourceBytes,
  candidates,
  submitting,
  onSubmit,
  onClose,
}: Props) {
  const [targetRoot, setTargetRoot] = useState('');

  // 打开时默认选第一个候选；关闭复位
  useEffect(() => {
    if (open && candidates.length > 0) {
      setTargetRoot(candidates[0].path);
    }
    if (!open) {
      setTargetRoot('');
    }
  }, [open, candidates]);

  if (!open) {
    return null;
  }

  const noCandidate = candidates.length === 0;

  return (
    <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface-elevated rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
        <div className="p-6">
          <div className="flex items-center gap-2 mb-1">
            <FolderInput size={18} className="text-primary" />
            <h3 className="text-lg font-bold text-text-base">迁移到其他归档盘</h3>
          </div>
          <p className="text-sm text-text-secondary mb-5">
            将选中的 <span className="font-semibold text-text-base">{sourceCount}</span> 个目录（共{' '}
            <span className="font-semibold text-text-base font-mono">{formatBytes(sourceBytes)}</span>
            ）迁到目标归档根。同卷直接 rename，跨卷复制后删源。
          </p>

          {noCandidate ? (
            <div className="px-3 py-2.5 rounded-lg border border-warning/40 bg-warning/10 text-warning text-sm">
              没有可迁移的其他归档盘，请先在设置页添加。
            </div>
          ) : (
            <div>
              <label className="block text-xs text-text-secondary mb-1.5">目标归档根</label>
              <select
                value={targetRoot}
                onChange={(e) => setTargetRoot(e.target.value)}
                className="w-full bg-surface-base border border-surface-border rounded-lg px-3 py-2 text-sm font-mono focus:border-primary focus:outline-none transition-colors"
              >
                {candidates.map((t) => (
                  <option key={t.id} value={t.path}>
                    {t.label ? `${t.label} · ${t.path}` : t.path}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="mt-4 px-3 py-2 rounded-lg bg-warning/5 border border-warning/30 text-[11px] text-text-secondary flex items-start gap-2">
            <AlertTriangle size={13} className="text-warning shrink-0 mt-0.5" />
            <span>跨卷迁移会先复制再删源，过程较慢且占用目标盘空间，请确认目标盘容量充足。</span>
          </div>

          <div className="flex gap-3 mt-6">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-surface-border text-text-secondary rounded-xl hover:bg-surface-base font-semibold text-sm transition-colors"
            >
              取消
            </button>
            <button
              type="button"
              onClick={() => onSubmit(targetRoot)}
              disabled={submitting || noCandidate || targetRoot === ''}
              className="flex-1 py-2.5 rounded-xl font-semibold text-sm bg-primary text-text-inverse hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-lg"
            >
              开始迁移
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
