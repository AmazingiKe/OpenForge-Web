/**
 * TaskEditDialog
 * 职责：编辑任务起止日 / 负责人 / 删除任务
 * 场景：双击任务条 / 右键菜单 → 编辑
 * 可替换性：通过 taskId 传入，本身不持有业务状态
 */
import { useEffect, useState, type FormEvent } from 'react';
import { useAdFlow } from '../../AdFlowProvider';
import { useToast } from '@/shared/components/Toast';

interface TaskEditDialogProps {
  taskId: string | null;
  onClose: () => void;
}

interface FormState {
  startDate: string;
  endDate: string;
  ownerName: string;
  note: string;
}

export function TaskEditDialog({ taskId, onClose }: TaskEditDialogProps) {
  const { currentProject, tags, updateTask, removeTask, createTask, recordMutation } = useAdFlow();
  const [form, setForm] = useState<FormState>({ startDate: '', endDate: '', ownerName: '', note: '' });
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  const task = currentProject?.tasks.find((t) => t.id === taskId) ?? null;
  const tag = task ? tags.find((t) => t.id === task.tagId) ?? null : null;

  useEffect(() => {
    if (!task) return;
    setForm({
      startDate: task.startAt.slice(0, 10),
      endDate: task.endAt.slice(0, 10),
      ownerName: task.ownerName ?? '',
      note: task.note ?? '',
    });
  }, [task]);

  if (!taskId || !task) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      // 保留旧值用于撤销
      const prev = {
        startAt: task.startAt.slice(0, 10),
        endAt: task.endAt.slice(0, 10),
        ownerName: task.ownerName ?? null,
        note: task.note ?? null,
      };
      const next = {
        startAt: form.startDate,
        endAt: form.endDate,
        ownerName: form.ownerName || null,
        note: form.note || null,
      };
      await updateTask(task.id, next);
      recordMutation({
        label: '编辑任务',
        forward: async () => {
          await updateTask(task.id, next);
        },
        inverse: async () => {
          await updateTask(task.id, prev);
        },
      });
      toast.success('已保存');
      onClose();
    } catch (err) {
      console.error('[AdFlow] 更新任务失败', err);
      toast.error('保存失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    // 不弹确认：撤销栈兜底，误删可 Ctrl+Z 还原
    try {
      // 保留任务快照用于撤销重建
      const snapshot = {
        id: task.id,
        tagId: task.tagId,
        startAt: task.startAt,
        endAt: task.endAt,
        ownerName: task.ownerName,
        ownerUserId: task.ownerUserId,
        rowOrder: task.rowOrder,
        note: task.note,
      };
      await removeTask(task.id);
      recordMutation({
        label: '删除任务',
        forward: async () => {
          await removeTask(snapshot.id);
        },
        inverse: async () => {
          // 用同一 id 重建，保持 row_order / tag_id 一致
          await createTask(snapshot);
        },
      });
      toast.success('已删除（可撤销）');
      onClose();
    } catch (err) {
      console.error('[AdFlow] 删除任务失败', err);
      toast.error('删除失败');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-800">编辑环节</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-slate-100 rounded-lg"
          >
            <svg className="w-5 h-5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50">
            <div
              className="w-3 h-8 rounded"
              style={{ background: tag?.color || '#94a3b8' }}
            />
            <span className="font-semibold text-slate-800">{tag?.name ?? task.tagId}</span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">开始日期</label>
              <input
                type="date"
                required
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">截止日期</label>
              <input
                type="date"
                required
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">负责人</label>
            <input
              type="text"
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">备注</label>
            <textarea
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              rows={3}
              placeholder="附加说明、链接、注意事项…"
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-500 outline-none resize-none"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={handleDelete}
              className="px-4 py-2.5 border border-red-200 text-red-600 rounded-xl font-medium hover:bg-red-50 text-sm"
            >
              删除
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 px-4 py-2.5 bg-slate-700 text-white rounded-xl font-medium hover:bg-slate-800 disabled:opacity-50 text-sm"
            >
              {submitting ? '保存中…' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
