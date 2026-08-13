import { useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { format, addDays } from 'date-fns';
import type { WorkUnit, ProductionDetail, InternalDetail } from '@/shared/types';
import { generateUUID, type TimeSpanCreateInput } from '@/shared/api/client';
import { encodeStartFromHalfDay, encodeEndFromHalfDay } from '@/shared/time';
import type { DisplayTask, WorkUnitListProps } from '../types';
import type { BatchUpdateData } from '../dialogs';
import {
  batchUpdateSchema,
  validateBulkValue,
  type TaskFormErrors,
} from '../dialogs/quotationTaskFormSchema';

interface UseBatchActionsParams {
  selectedTaskIds: Set<string>;
  setSelectedTaskIds: Dispatch<SetStateAction<Set<string>>>;
  displayTasks: DisplayTask[];
  onUpdateWorkUnit: WorkUnitListProps['onUpdateWorkUnit'];
  onDeleteWorkUnit: WorkUnitListProps['onDeleteWorkUnit'];
  onBulkDeleteWorkUnits: WorkUnitListProps['onBulkDeleteWorkUnits'];
  setIsStatusMenuOpen: Dispatch<SetStateAction<boolean>>;
  setShowBatchDeleteConfirm: Dispatch<SetStateAction<boolean>>;
  setIsBatchEditOpen: Dispatch<SetStateAction<boolean>>;
}

/**
 * 批量操作：状态批改 / 单字段批改 / 多字段批量编辑 / 批量删除。
 * 拥有批量数据态（updates/errors/bulk），dialog 开关由主组件持有、setter 注入。
 * 多段任务的日期写回一律跳过：单段视角写回会被后端全删重建放大成丢段。
 */
export function useBatchActions({
  selectedTaskIds,
  setSelectedTaskIds,
  displayTasks,
  onUpdateWorkUnit,
  onDeleteWorkUnit,
  onBulkDeleteWorkUnits,
  setIsStatusMenuOpen,
  setShowBatchDeleteConfirm,
  setIsBatchEditOpen,
}: UseBatchActionsParams) {
  const [activeBulkEditField, setActiveBulkEditField] = useState<
    'userId' | 'startDate' | 'endDate' | null
  >(null);
  const [bulkValue, setBulkValue] = useState<any>('');
  const [batchUpdates, setBatchUpdates] = useState<BatchUpdateData>({});
  /** 批量编辑 dialog 的 Zod 错误（顶部错误条） */
  const [batchErrors, setBatchErrors] = useState<TaskFormErrors>({});
  /** 单字段批量编辑（旧版）的错误消息 */
  const [bulkError, setBulkError] = useState<string | null>(null);

  const handleBatchStatusUpdate = (statusId: string) => {
    selectedTaskIds.forEach((id) => {
      onUpdateWorkUnit({ id, statusId }, {});
    });
    setSelectedTaskIds(new Set());
    setIsStatusMenuOpen(false);
  };

  const openBulkEdit = (field: 'userId' | 'startDate' | 'endDate') => {
    setActiveBulkEditField(field);
    if (field === 'startDate') setBulkValue(format(new Date(), 'yyyy-MM-dd'));
    else if (field === 'endDate') setBulkValue(format(addDays(new Date(), 3), 'yyyy-MM-dd'));
    else setBulkValue('');
  };

  const handleBulkUpdateConfirm = () => {
    if (!activeBulkEditField) return;
    // Zod 校验：必填字段不能为空
    const err = validateBulkValue(activeBulkEditField, bulkValue);
    if (err) {
      setBulkError(err);
      return;
    }
    setBulkError(null);

    if (activeBulkEditField === 'userId') {
      selectedTaskIds.forEach((id) => {
        onUpdateWorkUnit({ id, assigneeId: bulkValue }, {});
      });
    } else if (activeBulkEditField === 'startDate' || activeBulkEditField === 'endDate') {
      selectedTaskIds.forEach((id) => {
        const task = displayTasks.find((t) => t.id === id);
        // 多段任务跳过批量改期：单段视角写回会被后端全删重建放大成丢段
        if ((task?.workUnitView.timeSpans?.length ?? 0) > 1) {
          return;
        }
        const existingSpan = task?.workUnitView.timeSpans?.[0]?.span;

        // 构建 timeSpans
        const startDate = activeBulkEditField === 'startDate' ? bulkValue : (task?.startDate || '');
        const endDate = activeBulkEditField === 'endDate' ? bulkValue : (task?.endDate || startDate);

        if (startDate || endDate) {
          const timeSpans: TimeSpanCreateInput[] = [{
            id: existingSpan?.id || generateUUID(),
            startAt: startDate ? encodeStartFromHalfDay(startDate, 'AM') : (existingSpan?.startAt || ''),
            endAt: endDate ? encodeEndFromHalfDay(endDate, 'PM') : (existingSpan?.endAt || ''),
            isActive: true,
          }];
          onUpdateWorkUnit({ id }, {}, timeSpans);
        }
      });
    }

    setActiveBulkEditField(null);
    setSelectedTaskIds(new Set());
  };

  const confirmBatchDelete = () => {
    const ids = Array.from(selectedTaskIds);
    if (onBulkDeleteWorkUnits) {
      // 走对账路径：并发删除 + 末尾 reconcile，杜绝幽灵任务残留
      onBulkDeleteWorkUnits(ids);
    } else {
      // 回退：保持旧行为，等待父组件接入 onBulkDeleteWorkUnits
      ids.forEach((id) => onDeleteWorkUnit(id));
    }
    setSelectedTaskIds(new Set());
    setShowBatchDeleteConfirm(false);
  };

  // --- Batch Edit Logic ---
  const handleBatchUpdateChange = (updates: Partial<BatchUpdateData>) => {
    setBatchUpdates((prev) => ({ ...prev, ...updates }));
  };

  const handleBatchEditConfirm = () => {
    // Zod 校验：跨字段一致性（结束日期 ≥ 开始日期）
    const validation = batchUpdateSchema.safeParse(batchUpdates);
    if (!validation.success) {
      const errs: TaskFormErrors = {};
      for (const issue of validation.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !errs[key]) errs[key] = issue.message;
      }
      setBatchErrors(errs);
      return;
    }
    setBatchErrors({});
    const base: Partial<WorkUnit> = {};
    if (batchUpdates.projectId !== undefined) base.projectId = batchUpdates.projectId;
    if (batchUpdates.status) base.statusId = batchUpdates.status;
    if (batchUpdates.userId !== undefined) base.assigneeId = batchUpdates.userId;
    if (batchUpdates.workKindId) base.workKindId = batchUpdates.workKindId;

    // 非项目支出：通过将 projectId 设为 undefined 来实现
    if (batchUpdates.isNonProjectExpense === true) {
      base.projectId = undefined;
    }

    // 批量编辑当前不涉及 detail 层字段
    const detailUpdates: Partial<ProductionDetail | InternalDetail> = {};

    selectedTaskIds.forEach((id) => {
      // 构建 timeSpans（如果提供了日期）
      let timeSpans: TimeSpanCreateInput[] | undefined;
      if (batchUpdates.startDate || batchUpdates.endDate) {
        const task = displayTasks.find((t) => t.id === id);
        // 多段任务跳过日期写入（其余字段照常更新）：单段视角写回会丢段
        if ((task?.workUnitView.timeSpans?.length ?? 0) > 1) {
          onUpdateWorkUnit({ id, ...base }, detailUpdates, undefined);
          return;
        }
        const existingSpan = task?.workUnitView.timeSpans?.[0]?.span;
        const startDate = batchUpdates.startDate || task?.startDate || '';
        const endDate = batchUpdates.endDate || task?.endDate || startDate;

        if (startDate || endDate) {
          timeSpans = [{
            id: existingSpan?.id || generateUUID(),
            startAt: startDate ? encodeStartFromHalfDay(startDate, 'AM') : (existingSpan?.startAt || ''),
            endAt: endDate ? encodeEndFromHalfDay(endDate, 'PM') : (existingSpan?.endAt || ''),
            isActive: true,
          }];
        }
      }

      onUpdateWorkUnit({ id, ...base }, detailUpdates, timeSpans);
    });

    setIsBatchEditOpen(false);
    setSelectedTaskIds(new Set());
    setBatchUpdates({});
  };

  return {
    activeBulkEditField,
    setActiveBulkEditField,
    bulkValue,
    setBulkValue,
    batchUpdates,
    setBatchUpdates,
    batchErrors,
    setBatchErrors,
    bulkError,
    setBulkError,
    handleBatchStatusUpdate,
    openBulkEdit,
    handleBulkUpdateConfirm,
    confirmBatchDelete,
    handleBatchUpdateChange,
    handleBatchEditConfirm,
  };
}
