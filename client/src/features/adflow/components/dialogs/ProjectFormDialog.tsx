/**
 * ProjectFormDialog
 * 职责：新建 / 编辑项目（共用一份表单）
 * 场景：顶栏 "+" 与 "齿轮设置" 共用
 * 可替换性：mode prop 区分行为，归档按钮仅在 edit 模式出现
 */
import { useEffect, useState, type FormEvent } from 'react';
import { useAdFlow } from '../../AdFlowProvider';
import { useToast } from '@/shared/components/Toast';
import {
  ADFLOW_COLOR_THEME_OPTIONS,
  ADFLOW_DEFAULT_COLOR_THEME,
  ADFLOW_DEFAULT_PROJECT_TYPE,
  ADFLOW_PROJECT_TYPE_OPTIONS,
} from '../../constants';
import { buildRescheduleBatch } from '../../utils/rescheduleTasks';
import type {
  AdFlowColorTheme,
  AdFlowProjectDetail,
  AdFlowProjectType,
} from '@/shared/types/adflow';

interface ProjectFormDialogProps {
  mode: 'create' | 'edit';
  isOpen: boolean;
  onClose: () => void;
  /** edit 模式：目标项目 ID（不依赖 currentProject，避免点设置即切换） */
  targetProjectId?: string | null;
}

interface FormState {
  name: string;
  client: string;
  startDate: string;
  endDate: string;
  projectType: AdFlowProjectType;
  colorTheme: AdFlowColorTheme;
}

const INITIAL_FORM: FormState = {
  name: '',
  client: '',
  startDate: '',
  endDate: '',
  projectType: ADFLOW_DEFAULT_PROJECT_TYPE,
  colorTheme: ADFLOW_DEFAULT_COLOR_THEME,
};

function trimDateIso(value: string | null | undefined): string {
  if (!value) return '';
  return value.slice(0, 10);
}

function projectToForm(detail: AdFlowProjectDetail | null): FormState {
  if (!detail) return INITIAL_FORM;
  return {
    name: detail.name,
    client: detail.client ?? '',
    startDate: trimDateIso(detail.startDate),
    endDate: trimDateIso(detail.endDate),
    projectType: detail.projectType,
    colorTheme: detail.colorTheme,
  };
}

export function ProjectFormDialog({ mode, isOpen, onClose, targetProjectId }: ProjectFormDialogProps) {
  const {
    projects,
    currentProject,
    currentProjectId,
    createProject,
    updateProject,
    archiveProject,
    refreshProjects,
    switchProject,
    batchUpdateTasks,
    recordMutation,
  } = useAdFlow();

  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  useEffect(() => {
    if (!isOpen) return;
    if (mode === 'edit') {
      // 优先用 targetProjectId 找对应项目（避免依赖 currentProject 产生切换副作用）
      const target = targetProjectId
        ? projects.find((p) => p.id === targetProjectId) ?? null
        : currentProject;
      setForm(projectToForm(target as typeof currentProject));
    } else {
      const today = new Date();
      const later = new Date(today.getTime() + 30 * 24 * 60 * 60 * 1000);
      setForm({
        ...INITIAL_FORM,
        startDate: today.toISOString().split('T')[0],
        endDate: later.toISOString().split('T')[0],
      });
    }
  }, [isOpen, mode, targetProjectId, projects, currentProject]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      if (mode === 'create') {
        const created = await createProject({
          name: form.name,
          client: form.client || null,
          startDate: form.startDate,
          endDate: form.endDate,
          projectType: form.projectType,
          colorTheme: form.colorTheme,
        });
        recordMutation({
          label: '新建项目',
          forward: async () => {
            // redo：用同一 id 重建（先把可能的旧记录恢复，否则用 isActive=true）
            await updateProject(created.id, { isActive: true });
            await refreshProjects();
            switchProject(created.id);
          },
          inverse: async () => {
            await archiveProject(created.id);
          },
        });
      } else {
        const editId = targetProjectId ?? currentProjectId;
        if (!editId) return;
        const target = projects.find((p) => p.id === editId);
        if (!target) return;

        const oldStart = trimDateIso(target.startDate);
        const oldEnd = trimDateIso(target.endDate);
        const dateChanged = oldStart !== form.startDate || oldEnd !== form.endDate;

        const prevProject = {
          name: target.name,
          client: target.client,
          startDate: oldStart,
          endDate: oldEnd,
          projectType: target.projectType,
          colorTheme: target.colorTheme,
        };
        const nextProject = {
          name: form.name,
          client: form.client || null,
          startDate: form.startDate,
          endDate: form.endDate,
          projectType: form.projectType,
          colorTheme: form.colorTheme,
        };

        await updateProject(editId, nextProject);

        // 改期 → 任务等比缩放（仅在编辑当前项目时才能拿到 tasks）
        let prevTasksBatch: Array<{ id: string; startAt?: string; endAt?: string }> = [];
        let nextTasksBatch: Array<{ id: string; startAt?: string; endAt?: string }> = [];
        if (dateChanged && editId === currentProjectId && currentProject && currentProject.tasks.length > 0) {
          nextTasksBatch = buildRescheduleBatch({
            oldStart,
            oldEnd,
            newStart: form.startDate,
            newEnd: form.endDate,
            tasks: currentProject.tasks,
          });
          prevTasksBatch = currentProject.tasks.map((t) => ({
            id: t.id,
            startAt: t.startAt.slice(0, 10),
            endAt: t.endAt.slice(0, 10),
          }));
          if (nextTasksBatch.length > 0) {
            await batchUpdateTasks(nextTasksBatch);
          }
        }

        recordMutation({
          label: '编辑项目',
          forward: async () => {
            await updateProject(editId, nextProject);
            if (nextTasksBatch.length > 0) await batchUpdateTasks(nextTasksBatch);
          },
          inverse: async () => {
            await updateProject(editId, prevProject);
            if (prevTasksBatch.length > 0) await batchUpdateTasks(prevTasksBatch);
          },
        });
      }
      toast.success(mode === 'create' ? '项目已创建' : '已保存');
      onClose();
    } catch (err) {
      console.error('[AdFlow] 保存项目失败', err);
      toast.error('保存失败，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const title = mode === 'create' ? '新建项目' : '项目设置';

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h3 className="text-lg font-bold text-slate-800">{title}</h3>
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">项目名称</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">客户</label>
            <input
              type="text"
              value={form.client}
              onChange={(e) => setForm({ ...form, client: e.target.value })}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-500 outline-none"
            />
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
              <label className="block text-xs font-medium text-slate-500 mb-1">结束日期</label>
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
            <label className="block text-xs font-medium text-slate-500 mb-1">项目类型</label>
            <div className="grid grid-cols-2 gap-2">
              {ADFLOW_PROJECT_TYPE_OPTIONS.map((opt) => {
                const active = form.projectType === opt.value;
                return (
                  <button
                    type="button"
                    key={opt.value}
                    onClick={() => {
                      // 类型切换时联动默认配色（与老 HTML selectProjectType 行为对齐）
                      let nextColor: AdFlowColorTheme = form.colorTheme;
                      if (opt.value === 'cg') nextColor = 'purple';
                      if (opt.value === 'live-action') nextColor = 'gray';
                      setForm({ ...form, projectType: opt.value, colorTheme: nextColor });
                    }}
                    className={`px-3 py-2 border rounded-lg text-sm transition-colors ${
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
            <label className="block text-xs font-medium text-slate-500 mb-1">配色</label>
            <div className="grid grid-cols-6 gap-2">
              {ADFLOW_COLOR_THEME_OPTIONS.map((opt) => {
                const active = form.colorTheme === opt.value;
                return (
                  <button
                    type="button"
                    key={opt.value}
                    onClick={() => setForm({ ...form, colorTheme: opt.value })}
                    className={`h-8 rounded-md border-2 text-[10px] ${
                      active ? 'border-slate-700' : 'border-transparent hover:border-slate-300'
                    }`}
                    title={opt.label}
                    style={{ background: themeSwatchBg(opt.value) }}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 px-4 py-2.5 bg-slate-700 text-white rounded-xl font-medium hover:bg-slate-800 disabled:opacity-50 transition-colors text-sm"
            >
              {submitting ? '保存中…' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// 调色板按钮背景：用 production 主色快速预览
function themeSwatchBg(theme: AdFlowColorTheme): string {
  const map: Record<string, string> = {
    gray: '#57534e',
    blue: '#2563eb',
    red: '#dc2626',
    green: '#16a34a',
    yellow: '#ca8a04',
    purple: '#7c3aed',
  };
  return map[theme] ?? '#57534e';
}
