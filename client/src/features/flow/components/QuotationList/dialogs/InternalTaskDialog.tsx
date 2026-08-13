/**
 * 内部事务任务创建/编辑弹窗
 */
import React, { memo } from 'react';
import { TaskFormDialogShell, BaseTaskFormFields } from './shared';
import { GeneralDetailForm } from '@/shared/components/details/GeneralDetailForm';
import type { TaskFormDialogPropsBase } from './types';

export const InternalTaskDialog = memo<TaskFormDialogPropsBase>(({
  isOpen,
  onClose,
  mode,
  values,
  onChange,
  onSubmit,
  workKinds,
  formResources,
  existingCodes,
  errors,
  multiSpanLock,
}) => {
  if (!isOpen) return null;

  const isEdit = mode === 'edit';
  const title = isEdit ? '编辑任务' : '新建内部事务';

  return (
    <TaskFormDialogShell
      title={title}
      onClose={onClose}
      submitLabel={isEdit ? '保存修改' : '立即创建'}
      submitClassName="bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/20 w-full py-3 rounded-xl font-bold text-sm text-white shadow-lg mt-2 transition-all active:scale-95"
      onSubmit={onSubmit}
    >
      <>
        {errors?._form && (
          <div className="mb-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
            {errors._form}
          </div>
        )}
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
          workKindLabel="业务子类"
          syncNameCodeFromWorkKind={true}
          additionalTimeSpans={values.additionalTimeSpans}
          enableAdditionalSpans={!isEdit}
          multiSpanLock={multiSpanLock}
          errors={errors}
          onChange={onChange}
        />

        <GeneralDetailForm
          location={values.location}
          onChange={(v) => onChange(v)}
        />

        <div className="space-y-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={values.isNonProjectExpense}
              onChange={(e) => onChange({ isNonProjectExpense: e.target.checked })}
              className="w-4 h-4 rounded border-surface-border text-emerald-600 focus:ring-emerald-500"
            />
            <span className="text-sm font-medium text-text-secondary dark:text-gray-300">非项目支出</span>
          </label>
        </div>
      </>
    </TaskFormDialogShell>
  );
});

InternalTaskDialog.displayName = 'InternalTaskDialog';
