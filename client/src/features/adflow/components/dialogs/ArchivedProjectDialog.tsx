/**
 * ArchivedProjectDialog
 * 职责：归档项目的设置弹窗 —— 恢复 / 硬删除
 * 场景：从 TopBar 项目下拉「归档项目」分区点击 ⚙ 打开
 * 可替换性：与 ProjectFormDialog 解耦（活动/归档语义差异大），独立维护
 */
import { useState } from 'react';
import { useAdFlow } from '../../AdFlowProvider';
import { useToast } from '@/shared/components/Toast';

interface ArchivedProjectDialogProps {
  projectId: string | null;
  onClose: () => void;
}

export function ArchivedProjectDialog({ projectId, onClose }: ArchivedProjectDialogProps) {
  const { projects, restoreProject, hardDeleteProject } = useAdFlow();
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const toast = useToast();

  if (!projectId) return null;
  const project = projects.find((p) => p.id === projectId);
  if (!project) return null;

  const handleRestore = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await restoreProject(project.id);
      toast.success('已恢复');
      onClose();
    } catch (err) {
      console.error('[AdFlow] 恢复项目失败', err);
      toast.error('恢复失败');
    } finally {
      setBusy(false);
    }
  };

  const handleHardDelete = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await hardDeleteProject(project.id);
      toast.success('已删除');
      onClose();
    } catch (err) {
      console.error('[AdFlow] 硬删除项目失败', err);
      toast.error('删除失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-800">归档项目设置</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="text-sm text-slate-700">
            项目「<span className="font-medium">{project.name}</span>」已归档。
          </div>
          {project.client ? (
            <div className="text-xs text-slate-500">客户：{project.client}</div>
          ) : null}
          <div className="text-xs text-slate-500">
            起止：{project.startDate?.slice(0, 10)} ~ {project.endDate?.slice(0, 10)}
          </div>

          {confirmingDelete ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-2">
              <div className="text-xs text-red-700 font-medium">
                确认硬删除？此操作不可撤销，且会级联删除项目下所有任务与标记。
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleHardDelete}
                  className="flex-1 px-3 py-2 bg-red-600 text-white rounded-lg text-xs font-medium hover:bg-red-700 disabled:opacity-50"
                >
                  {busy ? '删除中…' : '确认删除'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmingDelete(false)}
                  className="px-3 py-2 border border-slate-200 text-slate-600 rounded-lg text-xs hover:bg-slate-50"
                >
                  取消
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleRestore}
                className="flex-1 px-4 py-2.5 border border-emerald-200 text-emerald-700 rounded-xl text-sm font-medium hover:bg-emerald-50 disabled:opacity-50"
              >
                ↩ 恢复项目
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmingDelete(true)}
                className="flex-1 px-4 py-2.5 border border-red-200 text-red-700 rounded-xl text-sm font-medium hover:bg-red-50 disabled:opacity-50"
              >
                🗑 硬删除
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
