/**
 * 制作任务创建/编辑弹窗
 */
import React, { memo, useState, useEffect } from 'react';
import { TaskFormDialogShell, BaseTaskFormFields } from './shared';
import { ProductionDetailForm } from '@/shared/components/details/ProductionDetailForm';
import type { MultiSelectItem } from '@/shared/components/MultiSelectDialog';
import api from '@/shared/api/client';
import type { TaskFormDialogPropsBase } from './types';

export const ProductionTaskDialog = memo<TaskFormDialogPropsBase>(({
  isOpen,
  onClose,
  mode,
  values,
  onChange,
  onSubmit,
  workKinds,
  formResources,
  existingCodes,
  editingTaskId,
  errors,
  multiSpanLock,
}) => {
  const [pipelineSteps, setPipelineSteps] = useState<MultiSelectItem[]>([]);
  const [loadingPipelineSteps, setLoadingPipelineSteps] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const fetchPipelineSteps = async () => {
      try {
        setLoadingPipelineSteps(true);
        const data = await api.pipelineSteps.getAll();
        setPipelineSteps(data.map((step) => ({
          id: step.id,
          name: step.name,
          code: step.code,
          isGroup: step.isGroup,
          parentId: step.parentId,
          color: step.color,
          isActive: step.isActive,
          sort: step.sort,
        })));
      } catch (error) {
        console.error('Failed to fetch pipeline steps:', error);
      } finally {
        setLoadingPipelineSteps(false);
      }
    };
    fetchPipelineSteps();
  }, [isOpen]);

  if (!isOpen) return null;

  const isEdit = mode === 'edit';
  const title = isEdit ? '编辑任务' : '新建制作';

  // 批量创建时动态显示将创建的任务数量
  const stepCount = values.pipelineStepIds?.length ?? 0;
  const submitLabel = isEdit
    ? '保存修改'
    : stepCount > 1
      ? `创建 ${stepCount} 个制作任务`
      : '立即创建';

  return (
    <TaskFormDialogShell
      title={title}
      onClose={onClose}
      submitLabel={submitLabel}
      submitClassName="bg-blue-600 hover:bg-blue-700 shadow-blue-500/20 w-full py-3 rounded-xl font-bold text-sm text-white shadow-lg mt-2 transition-all active:scale-95"
      onSubmit={onSubmit}
      size="wide"
    >
      {errors?._form && (
        <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
          {errors._form}
        </div>
      )}
      <div className="flex gap-6 min-h-0 -m-1">
        {/* 左侧：表单字段 */}
        <div className="flex-1 min-w-0 space-y-4">
          <BaseTaskFormFields
            name={values.name}
            code={values.code}
            workKindId={values.workKindId}
            startDate={values.startDate}
            endDate={values.endDate}
            startHalfDay={values.startHalfDay}
            endHalfDay={values.endHalfDay}
            userId={values.userId}
            isManualName={values.isManualName}
            isManualCode={values.isManualCode}
            workKinds={workKinds}
            formResources={formResources}
            existingCodes={existingCodes}
            isEdit={isEdit}
            assigneeLabel="负责人"
            assigneeRequired={false}
            workKindLabel="业务子类"
            syncNameCodeFromWorkKind={false}
            showAppendStepSuffix={!isEdit}
            appendStepSuffixToName={values.appendStepSuffixToName ?? true}
            onAppendStepSuffixChange={(v) => onChange({ appendStepSuffixToName: v })}
            additionalTimeSpans={values.additionalTimeSpans}
            enableAdditionalSpans={!isEdit}
            multiSpanLock={multiSpanLock}
            errors={errors}
            onChange={onChange}
          />
        </div>

        {/* 右侧：制作环节选择面板（全部展示，无需点击打开） */}
        <div className="w-80 shrink-0 flex flex-col min-h-[280px] max-h-[500px]">
          <ProductionDetailForm
            pipelineStepIds={values.pipelineStepIds ?? []}
            pipelineSteps={pipelineSteps}
            loading={loadingPipelineSteps}
            variant="panel"
            onChange={(ids) => onChange({ pipelineStepIds: ids })}
          />
          {errors?.pipelineStepIds && (
            <p className="text-xs text-red-500 mt-2">{errors.pipelineStepIds}</p>
          )}
        </div>
      </div>
    </TaskFormDialogShell>
  );
});

ProductionTaskDialog.displayName = 'ProductionTaskDialog';
