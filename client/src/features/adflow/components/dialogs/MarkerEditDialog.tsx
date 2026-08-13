/**
 * MarkerEditDialog
 * 职责：日期标记的新建 / 编辑 / 删除
 * 场景：甘特表头事件条点击 / 日期单元格右键
 * 可替换性：mode=create 时仅取初始日期，mode=edit 时需要 markerId
 */
import { useEffect, useState, type FormEvent } from 'react';
import { useAdFlow } from '../../AdFlowProvider';
import { useToast } from '@/shared/components/Toast';
import type { AdFlowMarkerKind } from '@/shared/types/adflow';

interface MarkerEditDialogProps {
  // null = 关闭；object 为打开态
  state:
    | { mode: 'create'; defaultDate: string }
    | { mode: 'edit'; markerId: string }
    | null;
  onClose: () => void;
}

interface FormState {
  markerDate: string;
  label: string;
  color: string;
  kind: AdFlowMarkerKind;
  note: string;
}

const INITIAL: FormState = {
  markerDate: '',
  label: '',
  color: '#dc2626', // 默认红色（高亮）
  kind: 'milestone',
  note: '',
};

const KIND_OPTIONS: Array<{ value: AdFlowMarkerKind; label: string }> = [
  { value: 'milestone', label: '里程碑' },
  { value: 'meeting', label: '会议' },
  { value: 'deadline', label: '截止' },
  { value: 'custom', label: '自定义' },
];

const COLOR_SWATCHES = ['#dc2626', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#64748b'];

export function MarkerEditDialog({ state, onClose }: MarkerEditDialogProps) {
  const {
    currentProject,
    createMarker,
    updateMarker,
    removeMarker,
    recordMutation,
  } = useAdFlow();
  const [form, setForm] = useState<FormState>(INITIAL);
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  const editing =
    state?.mode === 'edit'
      ? currentProject?.markers.find((m) => m.id === state.markerId) ?? null
      : null;

  useEffect(() => {
    if (!state) return;
    if (state.mode === 'create') {
      setForm({ ...INITIAL, markerDate: state.defaultDate });
    } else if (editing) {
      setForm({
        markerDate: editing.markerDate.slice(0, 10),
        label: editing.label,
        color: editing.color || '#dc2626',
        kind: editing.kind || 'milestone',
        note: editing.note || '',
      });
    }
  }, [state, editing]);

  if (!state) return null;
  if (state.mode === 'edit' && !editing) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      if (state.mode === 'create') {
        const created = await createMarker({
          markerDate: form.markerDate,
          label: form.label,
          color: form.color,
          kind: form.kind,
          note: form.note || null,
        });
        recordMutation({
          label: '新建标记',
          forward: async () => {
            await createMarker({ ...created, id: created.id });
          },
          inverse: async () => {
            await removeMarker(created.id);
          },
        });
        toast.success('已新建标记');
      } else if (editing) {
        const prev = {
          markerDate: editing.markerDate,
          label: editing.label,
          color: editing.color,
          kind: editing.kind,
          note: editing.note,
        };
        const next = {
          markerDate: form.markerDate,
          label: form.label,
          color: form.color,
          kind: form.kind,
          note: form.note || null,
        };
        await updateMarker(editing.id, next);
        recordMutation({
          label: '编辑标记',
          forward: async () => {
            await updateMarker(editing.id, next);
          },
          inverse: async () => {
            await updateMarker(editing.id, prev);
          },
        });
        toast.success('已保存');
      }
      onClose();
    } catch (err) {
      console.error('[AdFlow] 保存标记失败', err);
      toast.error('保存失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (state.mode !== 'edit' || !editing) return;
    const ok = window.confirm(`确定要删除标记「${editing.label}」吗？`);
    if (!ok) return;
    try {
      const snapshot = {
        id: editing.id,
        markerDate: editing.markerDate,
        label: editing.label,
        color: editing.color,
        icon: editing.icon,
        kind: editing.kind,
        note: editing.note,
        sort: editing.sort,
      };
      await removeMarker(editing.id);
      recordMutation({
        label: '删除标记',
        forward: async () => {
          await removeMarker(snapshot.id);
        },
        inverse: async () => {
          await createMarker(snapshot);
        },
      });
      toast.success('已删除（可撤销）');
      onClose();
    } catch (err) {
      console.error('[AdFlow] 删除标记失败', err);
      toast.error('删除失败');
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-sm shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-800">
            {state.mode === 'create' ? '新建日期标记' : '编辑日期标记'}
          </h3>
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
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">日期</label>
            <input
              type="date"
              required
              value={form.markerDate}
              onChange={(e) => setForm({ ...form, markerDate: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">标题</label>
            <input
              type="text"
              required
              placeholder="提案会议 / 客户审片 / 终交付"
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">类型</label>
            <div className="grid grid-cols-4 gap-2">
              {KIND_OPTIONS.map((opt) => {
                const active = form.kind === opt.value;
                return (
                  <button
                    type="button"
                    key={opt.value}
                    onClick={() => setForm({ ...form, kind: opt.value })}
                    className={`px-2 py-1.5 border rounded-lg text-xs transition-colors ${
                      active
                        ? 'border-slate-700 bg-slate-50 text-slate-800'
                        : 'border-slate-200 text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">颜色</label>
            <div className="flex gap-2">
              {COLOR_SWATCHES.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setForm({ ...form, color: c })}
                  className={`w-7 h-7 rounded-full border-2 transition-all ${
                    form.color === c ? 'border-slate-700 scale-110' : 'border-transparent'
                  }`}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">备注</label>
            <textarea
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
              rows={3}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-500 outline-none resize-none"
            />
          </div>

          <div className="flex gap-2 pt-2">
            {state.mode === 'edit' ? (
              <button
                type="button"
                onClick={handleDelete}
                className="px-4 py-2.5 border border-red-200 text-red-600 rounded-xl font-medium hover:bg-red-50 text-sm"
              >
                删除
              </button>
            ) : null}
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
