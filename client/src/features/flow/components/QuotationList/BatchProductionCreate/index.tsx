/**
 * 批量新建制作任务（第二版 · 列表内联式 + 真预设）
 *
 * 职责: 选业务子类 → 选具名预设（带出特定环节）→ 批量录入 code → 一次创建
 * 形态: 轻量弹窗，仅负责「创建」；结果落入现有制作列表（按 code 分组）后就地编辑
 * 痛点: 替代「逐个建 + 逐个勾环节」；预设是「特定环节子集」而非全选
 *
 * 预设: 拉真实 pipeline_templates（全局共享），引用真实 step_id；不再用前端 mock
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { AlertTriangle, Settings, Clapperboard } from 'lucide-react';
import type {
  WorkUnitView,
  Project,
  WorkKindCategory,
  PipelineStep,
  PipelineTemplate,
} from '@/shared/types';
import { getProductionSubKinds } from '@/shared/utils/workKindUtils';
import { expandCodeRange } from '@/shared/utils/rangeExpander';
import api from '@/shared/api/client';
import { useToast } from '@/shared/components/Toast';
import { TaskFormDialogShell } from '../dialogs/shared/TaskFormDialogShell';
import { PipelineTemplateManager } from '../../PipelineTemplateManager';
import { createInitialTaskForm } from '../dialogs';
import { runTaskCreate, type RunDeps, type RunCallbacks } from '../taskCreation/runTaskCreate';
import { KidooShotPicker } from './KidooShotPicker';
import type { WorkUnitListProps } from '../types';

/** 已存在判定键：code + 环节 */
function cellKey(code: string, stepId: string): string {
  return `${code}${stepId}`;
}

export interface BatchProductionCreateProps {
  isOpen: boolean;
  onClose: () => void;
  workUnitViews: WorkUnitView[];
  projects: Project[];
  workKindCategories: WorkKindCategory[];
  taskStatusCategories: RunDeps['taskStatusCategories'];
  pipelineSteps: PipelineStep[];
  /** 当前列表选中的项目（'ALL' 或 null 表示全部项目视图） */
  selectedProjectId: string | null;
  /** 与 WorkUnitList 同款签名（detail 为具体联合），内部适配为机制层的 Record 形态 */
  onAddWorkUnit: WorkUnitListProps['onAddWorkUnit'];
  /** 创建成功后的收尾回调（如刷新统计） */
  onCreated?: () => void;
}

export const BatchProductionCreate: React.FC<BatchProductionCreateProps> = ({
  isOpen,
  onClose,
  workUnitViews,
  projects,
  workKindCategories,
  taskStatusCategories,
  pipelineSteps,
  selectedProjectId,
  onAddWorkUnit,
  onCreated,
}) => {
  // ====== 派生数据 ======
  const productionSubKinds = useMemo(
    () => getProductionSubKinds(workKindCategories),
    [workKindCategories]
  );

  /** 可选叶子环节（排除分组 / 停用），按 sort 排序 */
  const leafSteps = useMemo(() => {
    const leaves = pipelineSteps.filter((s) => !s.isGroup && s.isActive !== false);
    leaves.sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0));
    return leaves;
  }, [pipelineSteps]);

  // 所属项目恒为列表当前选中项：入口已门槛（未选项目点不开弹窗），弹窗内只读展示
  const projectId = selectedProjectId && selectedProjectId !== 'ALL' ? selectedProjectId : '';
  const projectName = useMemo(
    () => projects.find((p) => p.id === projectId)?.name ?? '',
    [projects, projectId]
  );

  const toast = useToast();

  // ====== 表单状态 ======
  const [semanticKindId, setSemanticKindId] = useState('');
  const [templates, setTemplates] = useState<PipelineTemplate[]>([]);
  const [templateId, setTemplateId] = useState('');
  // 已选环节（预设仅作为初始值，切换即覆盖；之后可自由增删）
  const [selectedStepIds, setSelectedStepIds] = useState<string[]>([]);
  const [codeText, setCodeText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // 预设编排器开关（增删改 / 排序后回拉刷新下拉）
  const [managerOpen, setManagerOpen] = useState(false);
  // 从 Kidoo 拉镜头选择器开关
  const [shotPickerOpen, setShotPickerOpen] = useState(false);

  // 拉取启用中的预设（后端已按 sort 升序）
  const reloadTemplates = useCallback(async () => {
    const all = await api.pipelineTemplates.getAll();
    const active = all.filter((t) => t.isActive);
    setTemplates(active);
    return active;
  }, []);

  // 打开时初始化业务子类 + 拉预设
  useEffect(() => {
    if (!isOpen) return;
    if (!semanticKindId && productionSubKinds.length > 0) {
      setSemanticKindId(productionSubKinds[0].id);
    }
    reloadTemplates().catch((e) => {
      console.error(e);
      toast.error('预设加载失败');
    });
  }, [isOpen, productionSubKinds, semanticKindId, reloadTemplates, toast]);

  // 预设列表变化后保证选中项有效：失效则落到首项，空列表清空
  useEffect(() => {
    if (templates.length === 0) {
      if (templateId !== '') setTemplateId('');
      return;
    }
    const stillValid = templates.some((t) => t.id === templateId);
    if (!stillValid) setTemplateId(templates[0].id);
  }, [templates, templateId]);

  // ====== 派生：当前预设 → 环节对象 ======
  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === templateId) ?? null,
    [templates, templateId],
  );

  // 切换预设 = 用预设环节覆盖当前已选（过滤已删 / 停用）；之后可自由增删
  useEffect(() => {
    if (!selectedTemplate) {
      setSelectedStepIds([]);
      return;
    }
    const validIds = new Set(leafSteps.map((s) => s.id));
    setSelectedStepIds(selectedTemplate.stepIds.filter((id) => validIds.has(id)));
  }, [selectedTemplate, leafSteps]);

  /** 已选环节对象（按 leafSteps 的 sort 顺序，供 chips / 计数 / 提交统一消费） */
  const selectedSteps = useMemo(() => {
    const chosen = new Set(selectedStepIds);
    return leafSteps.filter((s) => chosen.has(s.id));
  }, [selectedStepIds, leafSteps]);

  /** toggle 单个环节（叠加在预设之上的手动增删） */
  const toggleStep = useCallback((stepId: string) => {
    setSelectedStepIds((prev) =>
      prev.includes(stepId) ? prev.filter((id) => id !== stepId) : [...prev, stepId]
    );
  }, []);

  /** Kidoo 镜头名并入录入框：按 token 去重，保序追加（含 '-' 的名字由下游范围解析兜底提示） */
  const handlePickShots = useCallback((shotNames: string[]) => {
    setShotPickerOpen(false);
    if (shotNames.length === 0) return;
    setCodeText((prev) => {
      const existing = new Set(
        prev.split(/[\r\n,，]+/).map((s) => s.trim()).filter(Boolean)
      );
      const merged = prev.trim() ? [prev.trim()] : [];
      for (const name of shotNames) {
        if (existing.has(name)) continue;
        existing.add(name);
        merged.push(name);
      }
      return merged.join('\n');
    });
  }, []);

  const codeExpansion = useMemo(() => expandCodeRange(codeText), [codeText]);

  /** 该项目下已存在的 (code, 环节) 集合，用于去重 */
  const existingSet = useMemo(() => {
    const set = new Set<string>();
    if (!projectId) return set;
    for (const view of workUnitViews) {
      if (view.unit.projectId !== projectId) continue;
      const detail = view.detail;
      if (!detail || detail.type !== 'PRODUCTION') continue;
      const code = view.unit.code;
      const stepId = detail.pipelineStepId;
      if (!code || !stepId) continue;
      set.add(cellKey(code, stepId));
    }
    return set;
  }, [workUnitViews, projectId]);

  function isExisting(code: string, stepId: string): boolean {
    return existingSet.has(cellKey(code, stepId));
  }

  /** 实际待创建数（排除已存在组合） */
  const netCount = useMemo(() => {
    let count = 0;
    for (const code of codeExpansion.codes) {
      for (const step of selectedSteps) {
        if (!isExisting(code, step.id)) count += 1;
      }
    }
    return count;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeExpansion.codes, selectedSteps, existingSet]);

  /** 已存在、被跳过的组合数 */
  const skipCount = useMemo(() => {
    let count = 0;
    for (const code of codeExpansion.codes) {
      for (const step of selectedSteps) {
        if (isExisting(code, step.id)) count += 1;
      }
    }
    return count;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [codeExpansion.codes, selectedSteps, existingSet]);

  function resetAndClose() {
    setSemanticKindId('');
    setTemplateId('');
    setSelectedStepIds([]);
    setCodeText('');
    setFormError(null);
    onClose();
  }

  async function handleSubmit() {
    setFormError(null);
    if (!projectId) {
      setFormError('请选择所属项目');
      return;
    }
    if (selectedSteps.length === 0) {
      setFormError('请至少选择一个环节');
      return;
    }
    if (codeExpansion.codes.length === 0) {
      setFormError('请录入至少一个 Code');
      return;
    }
    if (netCount === 0) {
      setFormError('没有可创建的任务（所选组合可能都已存在）');
      return;
    }

    const deps: RunDeps = {
      currentCategory: 'Production',
      workKindCategories,
      taskStatusCategories,
      selectedProjectId: projectId,
      pipelineSteps,
    };

    setIsSubmitting(true);
    let firstError: string | null = null;
    try {
      for (const code of codeExpansion.codes) {
        const stepIds: string[] = [];
        for (const step of selectedSteps) {
          if (!isExisting(code, step.id)) stepIds.push(step.id);
        }
        if (stepIds.length === 0) continue;

        let failedMsg: string | null = null;
        await runTaskCreate(
          {
            ...createInitialTaskForm(),
            name: code,
            code,
            workKindId: semanticKindId,
            projectId,
            pipelineStepIds: stepIds,
            appendStepSuffixToName: true,
            isManualName: true,
            isManualCode: true,
          },
          deps,
          {
            // 机制层 detail 为 Record<string,unknown>，父组件为具体联合，运行时结构一致，做边界断言
            onAddWorkUnit: onAddWorkUnit as unknown as RunCallbacks['onAddWorkUnit'],
            setErrors: (errs) => {
              failedMsg = errs._form || '创建失败';
            },
            onSuccess: () => {},
          }
        );

        if (failedMsg && !firstError) {
          firstError = `${code}：${failedMsg}`;
        }
      }
    } finally {
      setIsSubmitting(false);
    }

    if (firstError) {
      setFormError(firstError);
      return;
    }

    resetAndClose();
    onCreated?.();
  }

  if (!isOpen) return null;

  const submitLabel = isSubmitting ? '创建中…' : `创建 ${netCount} 个`;

  return (
    <>
    <TaskFormDialogShell
      title="批量新建制作任务"
      onClose={resetAndClose}
      submitLabel={submitLabel}
      submitClassName="bg-blue-600 hover:bg-blue-700"
      onSubmit={handleSubmit}
      size="wide"
    >
      {/* 业务子类 + 项目 */}
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">业务子类</span>
          <select
            value={semanticKindId}
            onChange={(e) => setSemanticKindId(e.target.value)}
            className="px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-700 text-sm outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            {productionSubKinds.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">所属项目</span>
          {/* 只读：归属项目锁定为列表当前选中项，弹窗内不可改 */}
          <div
            className="px-3 py-2 rounded-lg bg-gray-100 dark:bg-gray-800 text-sm text-gray-700 dark:text-gray-300 truncate"
            title={projectName}
          >
            {projectName}
          </div>
        </label>
      </div>

      {/* 预设选择 + 预设环节（只读展示，体现「预设 = 特定子集」） */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">流程预设</span>
          <button
            type="button"
            onClick={() => setManagerOpen(true)}
            className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-700 dark:text-blue-400"
          >
            <Settings size={12} /> 管理预设
          </button>
        </div>
        {templates.length === 0 ? (
          <div className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-900/20">
            <AlertTriangle size={12} />
            暂无预设，点右上「管理预设」新建
          </div>
        ) : (
          <select
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            className="px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-700 text-sm outline-none focus:ring-2 focus:ring-blue-500/30"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}（{t.stepIds.length} 环节）
              </option>
            ))}
          </select>
        )}
        {/* 环节多选：预设带出初始勾选，可在此自由增删（点击 toggle） */}
        <div className="flex flex-wrap items-center gap-1.5 min-h-[24px] max-h-[120px] overflow-y-auto">
          {leafSteps.length === 0 ? (
            <span className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
              <AlertTriangle size={11} />
              暂无可用环节（环节可能未配置 / 全部停用）
            </span>
          ) : (
            leafSteps.map((step) => {
              const active = selectedStepIds.includes(step.id);
              const activeClass =
                'bg-blue-600 text-white dark:bg-blue-600';
              const idleClass =
                'bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-400 dark:hover:bg-gray-600';
              return (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => toggleStep(step.id)}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] transition-colors ${active ? activeClass : idleClass}`}
                >
                  <span>{step.name}</span>
                  {step.shorten && step.shorten !== step.name && (
                    <span className="opacity-60 text-[10px]">{step.shorten}</span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* 任务批量录入 */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">
            任务批量录入（逗号或换行分隔，支持 sh010-sh030 范围；末尾 x10 控制步长，比如 sh010-sh030x3 就是这样sh010，sh020，sh030）
          </span>
          <button
            type="button"
            onClick={() => setShotPickerOpen(true)}
            className="flex items-center gap-1 text-[11px] text-blue-600 hover:text-blue-700 dark:text-blue-400 shrink-0"
          >
            <Clapperboard size={12} /> 从 Kidoo 拉镜头
          </button>
        </div>
        <textarea
          value={codeText}
          onChange={(e) => setCodeText(e.target.value)}
          rows={4}
          placeholder={'sh010, sh020\nshot0010-0100x10'}
          className="px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-700 text-sm font-mono outline-none focus:ring-2 focus:ring-blue-500/30 resize-y"
        />
        {codeExpansion.invalidLines.length > 0 && (
          <span className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1">
            <AlertTriangle size={11} />
            无法解析：{codeExpansion.invalidLines.join('、')}
          </span>
        )}
      </div>

      {/* 创建数提示 */}
      {codeExpansion.codes.length > 0 && selectedSteps.length > 0 && (
        <div className="text-xs text-gray-500 dark:text-gray-400">
          将创建 {codeExpansion.codes.length} code × {selectedSteps.length} 环节 ={' '}
          <span className="text-blue-600 dark:text-blue-300 font-bold">{netCount}</span> 个任务
          {skipCount > 0 && (
            <span className="text-amber-600 dark:text-amber-400 ml-2">（{skipCount} 个已存在，跳过）</span>
          )}
        </div>
      )}

      {formError && (
        <div className="text-[12px] text-red-500 flex items-center gap-1">
          <AlertTriangle size={12} /> {formError}
        </div>
      )}
    </TaskFormDialogShell>

      {/* 从 Kidoo 拉镜头选择器（两步：选项目 → 选镜头），确认后并入录入框 */}
      <KidooShotPicker
        isOpen={shotPickerOpen}
        onClose={() => setShotPickerOpen(false)}
        onPick={handlePickShots}
      />

      {/* 预设编排器（同 z-50，置于 shell 之后自然叠在其上）；关闭后回拉刷新下拉 */}
      <PipelineTemplateManager
        isOpen={managerOpen}
        onClose={() => {
          setManagerOpen(false);
          reloadTemplates().catch((e) => {
            console.error(e);
            toast.error('预设刷新失败');
          });
        }}
      />
    </>
  );
};
