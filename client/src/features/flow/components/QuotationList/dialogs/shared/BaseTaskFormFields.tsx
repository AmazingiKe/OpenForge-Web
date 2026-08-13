/**
 * 任务表单公共字段
 * 职责: 任务名称、工作子类/任务分类、任务编码、开始/结束日期、负责人/供应商
 */
import React from 'react';
import { TaskSearchSelect } from '../../TaskSearchSelect';
import { UserSearchSelect } from '@/shared/components/UserSearchSelect';
import { DateRangeFieldWithHalfDay } from '@/shared/components/date/DateRangeFieldWithHalfDay';
import { AdditionalSpansField } from './AdditionalSpansField';
import type { HalfDay, TimeSpanDraft, MultiSpanLockInfo } from '../types';
import type { User, WorkKindCategory } from '@/shared/types';
import type { TaskFormErrors } from '../quotationTaskFormSchema';

export interface BaseTaskFormFieldsProps {
  name: string;
  code: string;
  workKindId: string;
  startDate: string;
  endDate: string;
  startHalfDay: HalfDay;
  endHalfDay: HalfDay;
  userId: string;
  isManualName: boolean;
  isManualCode: boolean;
  workKinds: WorkKindCategory[];
  formResources: User[];
  existingCodes: { code: string }[];
  isEdit: boolean;
  assigneeLabel: '负责人' | '供应商';
  assigneeRequired?: boolean; // 默认 true，Production 传 false
  workKindLabel?: string;
  syncNameCodeFromWorkKind?: boolean;
  endDateDisabled?: boolean;
  showAppendStepSuffix?: boolean;
  appendStepSuffixToName?: boolean;
  onAppendStepSuffixChange?: (v: boolean) => void;
  /** 创建态多段录入：附加段草稿列表（编辑态多段管理走任务面板 ScheduleCell，不经此） */
  additionalTimeSpans?: TimeSpanDraft[];
  /** 是否展示附加段录入（创建态 true；Extra 仅 range 模式开启） */
  enableAdditionalSpans?: boolean;
  /** 多段锁：存在即日期区只读展示聚合范围（编辑多段任务时由调用方注入） */
  multiSpanLock?: MultiSpanLockInfo;
  /** Zod 校验错误，fieldName → 消息；为空表示无错 */
  errors?: TaskFormErrors;
  onChange: (updates: {
    name?: string;
    code?: string;
    workKindId?: string;
    startDate?: string;
    endDate?: string;
    startHalfDay?: HalfDay;
    endHalfDay?: HalfDay;
    userId?: string;
    isManualName?: boolean;
    isManualCode?: boolean;
    appendStepSuffixToName?: boolean;
    additionalTimeSpans?: TimeSpanDraft[];
  }) => void;
}

export const BaseTaskFormFields: React.FC<BaseTaskFormFieldsProps> = ({
  name,
  code,
  workKindId,
  startDate,
  endDate,
  startHalfDay,
  endHalfDay,
  userId,
  isManualName,
  isManualCode,
  workKinds,
  formResources,
  existingCodes,
  isEdit,
  assigneeLabel,
  assigneeRequired = true,
  workKindLabel = '业务子类',
  syncNameCodeFromWorkKind = false,
  endDateDisabled = false,
  showAppendStepSuffix = false,
  appendStepSuffixToName = true,
  onAppendStepSuffixChange,
  additionalTimeSpans = [],
  enableAdditionalSpans = false,
  multiSpanLock,
  errors,
  onChange,
}) => {
  const errMsgClass = 'text-xs text-red-500 mt-1';
  const handleWorkKindChange = (selectedWorkKindId: string) => {
    let updatedCode = code;
    let updatedName = name;

    if (!isEdit && syncNameCodeFromWorkKind && selectedWorkKindId) {
      const selectedWorkKind = workKinds.find((k) => k.id === selectedWorkKindId);
      const newDefaultName = selectedWorkKind
        ? (selectedWorkKind.shortName || selectedWorkKind.name || selectedWorkKind.code || '')
        : '';
      if (!isManualCode) updatedCode = newDefaultName;
      if (!isManualName) updatedName = newDefaultName;
    }

    onChange({
      workKindId: selectedWorkKindId,
      code: updatedCode,
      name: updatedName,
    });
  };

  const handleCodeChange = (newCode: string) => {
    onChange({
      code: newCode,
      isManualCode: true,
      name: !isManualName ? newCode : name,
    });
  };

  const handleStartDateChange = (newStart: string) => {
    onChange({
      startDate: newStart,
      ...(endDateDisabled ? { endDate: newStart } : {}),
    });
  };

  return (
    <>
      <div>
        <label className="block text-xs font-bold text-text-muted dark:text-gray-400 uppercase mb-1.5 flex items-center justify-between gap-2">
          <span>任务名称 *</span>
          {showAppendStepSuffix && (
            <label className="flex items-center gap-1.5 cursor-pointer font-normal normal-case text-text-secondary">
              <input
                type="checkbox"
                checked={appendStepSuffixToName}
                onChange={(e) => onAppendStepSuffixChange?.(e.target.checked)}
                className="rounded border-border-base text-primary focus:ring-primary/20"
              />
              <span>加后缀名称</span>
            </label>
          )}
        </label>
        <input
          type="text"
          value={name}
          onChange={(e) => onChange({ name: e.target.value, isManualName: true })}
          placeholder="输入任务名称..."
          className="w-full bg-surface-base dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm font-medium outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white"
          autoFocus
        />
        {errors?.name && <p className={errMsgClass}>{errors.name}</p>}
      </div>

      <div>
        <label className="block text-xs font-bold text-text-muted dark:text-gray-400 uppercase mb-1.5">
          {workKindLabel} *
        </label>
        <select
          value={workKindId}
          onChange={(e) => handleWorkKindChange(e.target.value)}
          className="w-full bg-surface-base dark:bg-gray-900 border-none rounded-xl px-3 py-2.5 text-sm outline-none cursor-pointer dark:text-white"
        >
          <option value="">选择{workKindLabel}</option>
          {workKinds.map((k) => (
            <option key={k.id} value={k.id}>
              {k.shortName || k.name || k.code}
            </option>
          ))}
        </select>
        {errors?.workKindId && <p className={errMsgClass}>{errors.workKindId}</p>}
      </div>

      <div>
        <label className="block text-xs font-bold text-text-muted dark:text-gray-400 uppercase mb-1.5 flex justify-between">
          <span>任务编码 *</span>
          <span className="text-[10px] font-normal opacity-50">支持搜索现有编码</span>
        </label>
        <TaskSearchSelect
          existingCodes={existingCodes}
          selectedCode={code}
          onChange={handleCodeChange}
        />
        {errors?.code && <p className={errMsgClass}>{errors.code}</p>}
      </div>

      {multiSpanLock && (
        <div>
          <label className="block text-xs font-bold text-text-muted dark:text-gray-400 uppercase mb-1.5">
            时间范围
          </label>
          <div className="w-full bg-surface-base dark:bg-gray-900 rounded-xl px-4 py-2.5">
            <p className="text-sm font-medium text-text-secondary dark:text-gray-300">
              {multiSpanLock.rangeLabel} · 共 {multiSpanLock.count} 段
            </p>
            <p className="text-xs text-text-muted dark:text-gray-500 mt-0.5">
              多段任务的时间请在任务列表「排期」列管理，此处保存不会改动时间段
            </p>
          </div>
        </div>
      )}
      {!multiSpanLock && (
        <div>
          <DateRangeFieldWithHalfDay
            value={{
              start: startDate,
              startHalfDay: startHalfDay,
              end: endDate,
              endHalfDay: endHalfDay,
            }}
            onChange={(range) => {
              onChange({
                startDate: range.start,
                startHalfDay: range.startHalfDay,
                endDate: range.end,
                endHalfDay: range.endHalfDay,
              });
            }}
            label="时间范围"
            startLabel="开始时间"
            endLabel="结束时间"
          />
          {(errors?.startDate || errors?.endDate) && (
            <p className={errMsgClass}>{errors.startDate || errors.endDate}</p>
          )}
          {enableAdditionalSpans && (
            <div className="mt-2">
              <AdditionalSpansField
                spans={additionalTimeSpans}
                anchorEndDate={endDate}
                onChange={(spans) => onChange({ additionalTimeSpans: spans })}
              />
              {errors?.additionalTimeSpans && (
                <p className={errMsgClass}>{errors.additionalTimeSpans}</p>
              )}
            </div>
          )}
        </div>
      )}

      <div>
        <label className="block text-xs font-bold text-text-muted dark:text-gray-400 uppercase mb-1.5">
          {assigneeLabel}{assigneeRequired ? ' *' : '（选填）'}
        </label>
        <UserSearchSelect
          users={formResources}
          value={userId}
          onChange={(id) => onChange({ userId: id })}
          placeholder={assigneeLabel === '供应商' ? '选择供应商...' : '选择负责人...'}
        />
        {errors?.userId && <p className={errMsgClass}>{errors.userId}</p>}
      </div>
    </>
  );
};
