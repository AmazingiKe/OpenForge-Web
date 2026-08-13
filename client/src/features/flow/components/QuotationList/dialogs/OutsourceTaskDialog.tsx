/**
 * 外包任务创建/编辑弹窗
 */
import React, { memo } from 'react';
import { TaskFormDialogShell, BaseTaskFormFields } from './shared';
import { OutsourceDetailForm } from '@/shared/components/details/OutsourceDetailForm';
import type { TaskFormDialogPropsBase } from './types';

export const OutsourceTaskDialog = memo<TaskFormDialogPropsBase>(({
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
  const title = isEdit ? '编辑任务' : '新建外包';

  return (
    <TaskFormDialogShell
      title={title}
      onClose={onClose}
      submitLabel={isEdit ? '保存修改' : '立即创建'}
      submitClassName="bg-purple-600 hover:bg-purple-700 shadow-purple-500/20 w-full py-3 rounded-xl font-bold text-sm text-white shadow-lg mt-2 transition-all active:scale-95"
      onSubmit={onSubmit}
    >
      <>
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
          assigneeLabel="供应商"
          workKindLabel="任务分类"
          syncNameCodeFromWorkKind={false}
          additionalTimeSpans={values.additionalTimeSpans}
          enableAdditionalSpans={!isEdit}
          multiSpanLock={multiSpanLock}
          errors={errors}
          onChange={onChange}
        />

        <OutsourceDetailForm
          quantity={values.quantity}
          amount={values.amount}
          onChange={(v) => onChange(v)}
        />
        {(errors?.amount || errors?.quantity) && (
          <p className="text-xs text-red-500 mt-1">{errors.amount || errors.quantity}</p>
        )}
      </>
    </TaskFormDialogShell>
  );
});

OutsourceTaskDialog.displayName = 'OutsourceTaskDialog';
