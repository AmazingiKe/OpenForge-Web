/**
 * 额外支出任务创建/编辑弹窗
 */
import React, { memo } from 'react';
import { TaskFormDialogShell, BaseTaskFormFields } from './shared';
import { ExtraDetailForm } from '@/shared/components/details/ExtraDetailForm';
import type { TaskFormDialogPropsBase } from './types';
import type { Currency } from '@/shared/types';

export const ExtraTaskDialog = memo<TaskFormDialogPropsBase>(({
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
  const title = isEdit ? '编辑任务' : '新建额外支出';

  const handleExtraDetailChange = (val: {
    quantity?: number;
    unitPrice?: number;
    currency?: Currency;
    supplier?: string;
    categoryCode?: string;
    invoice?: string;
  }) => {
    onChange({
      quantity: val.quantity ?? 1,
      amount: val.unitPrice ?? 0,
      currency: val.currency ?? 'CNY',
      supplier: val.supplier ?? '',
      categoryCode: val.categoryCode ?? '',
      invoice: val.invoice ?? '',
    });
  };

  return (
    <TaskFormDialogShell
      title={title}
      onClose={onClose}
      submitLabel={isEdit ? '保存修改' : '立即创建'}
      submitClassName="bg-amber-600 hover:bg-amber-700 shadow-amber-500/20 w-full py-3 rounded-xl font-bold text-sm text-white shadow-lg mt-2 transition-all active:scale-95"
      onSubmit={onSubmit}
    >
      <>
        {/* 多段锁定时发生模式不可切换：时间段管理收敛到排期列 */}
        {!multiSpanLock && (
          <div className="flex gap-4 mb-4">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="extraOccurrenceMode"
                checked={values.extraOccurrenceMode === 'point'}
                onChange={() => onChange({ extraOccurrenceMode: 'point', endDate: values.startDate, additionalTimeSpans: [] })}
                className="text-amber-600"
              />
              <span className="text-sm font-bold text-text-secondary dark:text-gray-300">单日支出</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="extraOccurrenceMode"
                checked={values.extraOccurrenceMode === 'range'}
                onChange={() => onChange({ extraOccurrenceMode: 'range' })}
                className="text-amber-600"
              />
              <span className="text-sm font-bold text-text-secondary dark:text-gray-300">时间段支出</span>
            </label>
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
          endDateDisabled={values.extraOccurrenceMode === 'point'}
          additionalTimeSpans={values.additionalTimeSpans}
          enableAdditionalSpans={!isEdit && values.extraOccurrenceMode === 'range'}
          multiSpanLock={multiSpanLock}
          errors={errors}
          onChange={onChange}
        />

        <ExtraDetailForm
          value={{
            quantity: values.quantity,
            unitPrice: values.amount,
            currency: values.currency as Currency,
            supplier: values.supplier,
            categoryCode: values.categoryCode,
            invoice: values.invoice,
          }}
          onChange={handleExtraDetailChange}
        />
        {errors?.amount && <p className="text-xs text-red-500 mt-1">{errors.amount}</p>}

        <div className="space-y-3">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={values.isNonProjectExpense}
              onChange={(e) => onChange({ isNonProjectExpense: e.target.checked })}
              className="w-4 h-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">非项目支出</span>
          </label>
        </div>
      </>
    </TaskFormDialogShell>
  );
});

ExtraTaskDialog.displayName = 'ExtraTaskDialog';
