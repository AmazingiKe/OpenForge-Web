import { useState, useCallback, useMemo } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { format, addDays } from 'date-fns';
import type {
  WorkUnit,
  OutsourceDetail,
  ProductionDetail,
  InternalDetail,
  ExtraDetail,
  Currency,
  PipelineStep,
  WorkKindCategory,
  BasicCategory,
} from '@/shared/types';
import { isOutsourceDetail, isProductionDetail, isInternalDetail, isExtraDetail } from '@/shared/types';
import { parseISO } from '@/shared/constants';
import { type TimeSpanCreateInput } from '@/shared/api/client';
import { runTaskCreate } from '../taskCreation/runTaskCreate';
import { buildTimeSpans } from '../taskCreation/buildTimeSpans';
import type { DetailTableCode } from '../taskCreation/types';
import { validateTaskForm, type TaskFormErrors } from '../dialogs/quotationTaskFormSchema';
import { type TaskFormData, createInitialTaskForm } from '../dialogs';
import { mapCategoryToDetailTableCode } from '../utils';
import type { DisplayTask, TaskCategory, WorkUnitListProps } from '../types';

type ActiveMenu = { id: string; x: number; y: number } | null;

interface UseTaskFormParams {
  currentCategory: TaskCategory;
  selectedProjectId?: string;
  displayTasks: DisplayTask[];
  defaultWorkKindIdForNewRow: string;
  workKindCategories: WorkKindCategory[];
  taskStatusCategories: BasicCategory[];
  pipelineSteps: PipelineStep[];
  editingTaskId: string | null;
  setEditingTaskId: Dispatch<SetStateAction<string | null>>;
  onAddWorkUnit: WorkUnitListProps['onAddWorkUnit'];
  onUpdateWorkUnit: WorkUnitListProps['onUpdateWorkUnit'];
  setShowTaskConfirmation: Dispatch<SetStateAction<boolean>>;
  setIsCreateModalOpen: Dispatch<SetStateAction<boolean>>;
  setActiveMenu: Dispatch<SetStateAction<ActiveMenu>>;
  scheduleRecalcRowMetrics: () => void;
}

/**
 * 任务表单 CRUD：新建走机制层 runTaskCreate，编辑走 onUpdateWorkUnit 增量。
 * 拥有表单态（newShot/formErrors），dialog 开关由主组件持有、setter 注入。
 * 时间段写回守卫：后端收到 time_spans 即全删 link 重建，少传段=删段；多段任务弹窗不回写。
 */
export function useTaskForm({
  currentCategory,
  selectedProjectId,
  displayTasks,
  defaultWorkKindIdForNewRow,
  workKindCategories,
  taskStatusCategories,
  pipelineSteps,
  editingTaskId,
  setEditingTaskId,
  onAddWorkUnit,
  onUpdateWorkUnit,
  setShowTaskConfirmation,
  setIsCreateModalOpen,
  setActiveMenu,
  scheduleRecalcRowMetrics,
}: UseTaskFormParams) {
  const [newShot, setNewShot] = useState<TaskFormData>(createInitialTaskForm);
  /** Zod 校验错误：fieldName → 消息，提交时填充，输入时按字段清掉避免红字常驻 */
  const [formErrors, setFormErrors] = useState<TaskFormErrors>({});

  const updateNewShot = useCallback((updates: Partial<TaskFormData>) => {
    setNewShot((prev) => ({ ...prev, ...updates }));
    setFormErrors((prev) => {
      if (Object.keys(prev).length === 0) return prev;
      const cleaned = { ...prev };
      let changed = false;
      for (const k of Object.keys(updates)) {
        if (cleaned[k]) {
          delete cleaned[k];
          changed = true;
        }
      }
      return changed ? cleaned : prev;
    });
  }, []);

  /**
   * 编辑态多段锁：当前编辑任务有多个时间段时注入弹窗，日期区只读、保存不回写时间段
   * 多段时间的增删改唯一入口是排期列 ScheduleCell（单段精准更新，不动其他段）
   */
  const editingMultiSpanLock = useMemo(() => {
    if (!editingTaskId) return undefined;
    const task = displayTasks.find((t) => t.id === editingTaskId);
    if (!task?.scheduleSummary) return undefined;
    const { minStart, maxEnd, count } = task.scheduleSummary;
    if (count <= 1) return undefined;
    return {
      rangeLabel: `${minStart.slice(0, 10)} → ${maxEnd.slice(0, 10)}`,
      count,
    };
  }, [editingTaskId, displayTasks]);

  /** 新建提交后的表单复位：回到该 Tab 的默认初始值（保留当前项目预选） */
  const resetNewShotForCreate = (): TaskFormData => {
    let presetProjectId = '';
    if (selectedProjectId && selectedProjectId !== 'ALL') {
      presetProjectId = selectedProjectId;
    }
    return {
      ...createInitialTaskForm(),
      workKindId: defaultWorkKindIdForNewRow,
      projectId: presetProjectId,
    };
  };

  /**
   * 编辑提交：仅处理已有任务的更新（新建统一走 runTaskCreate 机制层）
   * 职责：校验 → 构建 unit/detail 增量 → 调 onUpdateWorkUnit → 收尾
   */
  const executeTaskSubmit = () => {
    if (!editingTaskId) return;

    // Zod 校验：失败时同步错误到本地 state，由 Dialog 内联展示
    const validation = validateTaskForm(newShot as unknown as Record<string, unknown>, currentCategory);
    if (!validation.ok) {
      setFormErrors(validation.errors);
      return;
    }
    setFormErrors({});

    const code = mapCategoryToDetailTableCode(currentCategory) as DetailTableCode;

    const displayTask = displayTasks.find((t) => t.id === editingTaskId);
    if (!displayTask?.workUnitView) return;
    const { unit, detail } = displayTask.workUnitView;

    // 时间段写回守卫：后端收到 time_spans 即全删 link 重建，少传段=删段
    const spanPairs = displayTask.workUnitView.timeSpans ?? [];
    let timeSpans: TimeSpanCreateInput[] | undefined;
    if (spanPairs.length > 1) {
      // 多段任务：弹窗不回写时间段（多段管理唯一入口是排期列 ScheduleCell）
      timeSpans = undefined;
    } else {
      timeSpans = buildTimeSpans(newShot, code);
      // 复用原 span id：后端走「更新既有段」分支，布局快照（按 span id 回迁行号）不失配
      const existingSpanId = spanPairs[0]?.span?.id;
      if (timeSpans && timeSpans.length > 0 && existingSpanId) {
        timeSpans[0] = { ...timeSpans[0], id: existingSpanId };
      }
    }

    // 项目归属：非项目支出强制置空，否则取当前项目或表单项目
    let projectIdValue: string | undefined = undefined;
    if ((currentCategory === 'General' || currentCategory === 'Extra') && newShot.isNonProjectExpense) {
      projectIdValue = undefined;
    } else if (selectedProjectId && selectedProjectId !== 'ALL') {
      projectIdValue = selectedProjectId;
    } else if (newShot.projectId) {
      projectIdValue = newShot.projectId;
    }

    // 负责人：外包用供应商(走 detail.vendorId)，unit 不带 assignee
    let assigneeIdValue: string | undefined = undefined;
    if (currentCategory !== 'Outsource') {
      assigneeIdValue = newShot.userId || undefined;
    }

    const unitUpdates: Partial<WorkUnit> = {
      id: unit.id,
      name: newShot.name,
      code: (newShot.code || '').trim() || undefined,
      workKindId: newShot.workKindId || undefined,
      projectId: projectIdValue,
      assigneeId: assigneeIdValue,
    };

    let detailUpdates: Partial<OutsourceDetail | ProductionDetail | InternalDetail | ExtraDetail> = {};
    if (isOutsourceDetail(detail)) {
      detailUpdates = {
        vendorId: newShot.userId || '',
        quantity: newShot.quantity || 1,
        unitPrice: newShot.amount || 0,
        ...(newShot.workKindId ? { semanticKindId: newShot.workKindId } : {}),
      };
    } else if (isProductionDetail(detail)) {
      detailUpdates = {
        semanticKindId: newShot.workKindId || undefined,
        itemName: (newShot.code || '').trim() || newShot.name,
      };
    } else if (isInternalDetail(detail)) {
      detailUpdates = {
        semanticKindId: newShot.workKindId,
        ...((newShot.location || '').trim() ? { location: (newShot.location || '').trim() } : {}),
      };
    } else if (isExtraDetail(detail)) {
      detailUpdates = {
        semanticKindId: newShot.workKindId,
        quantity: newShot.quantity || 1,
        unitPrice: newShot.amount || 0,
        currency: (newShot.currency || 'CNY') as Currency,
        supplier: (newShot.supplier || '').trim() || undefined,
        categoryCode: (newShot.categoryCode || '').trim() || undefined,
        invoice: (newShot.invoice || '').trim() || undefined,
      };
    } else if (newShot.workKindId) {
      detailUpdates = { semanticKindId: newShot.workKindId };
    }
    onUpdateWorkUnit(unitUpdates, detailUpdates, timeSpans);

    setShowTaskConfirmation(false);
    setIsCreateModalOpen(false);
    setEditingTaskId(null);
    setNewShot(resetNewShotForCreate);
    setFormErrors({});
    scheduleRecalcRowMetrics();
  };

  /**
   * 新建提交：四类任务统一走机制/策略层(runTaskCreate)
   * 职责：注入依赖与回调，校验/解析/展开/提交/错误冒泡全在机制层
   * 场景：handleCreateShotClick 直接调用，或 General/Extra 非项目支出二次确认后调用
   */
  const submitNewViaMechanism = () => {
    void runTaskCreate(
      newShot,
      { currentCategory, workKindCategories, taskStatusCategories, selectedProjectId, pipelineSteps },
      {
        onAddWorkUnit,
        setErrors: setFormErrors,
        onSuccess: () => {
          setShowTaskConfirmation(false);
          // 制作任务保持弹窗连续创建；其余创建后关闭
          if (currentCategory !== 'Production') {
            setIsCreateModalOpen(false);
          }
          // 复位：清空环节与表单（连续创建体验一致）
          setNewShot(resetNewShotForCreate());
          setFormErrors({});
          scheduleRecalcRowMetrics();
        },
      },
    );
  };

  const handleCreateShotClick = () => {
    // 编辑：走更新路径（executeTaskSubmit 仅处理编辑）
    if (editingTaskId) {
      executeTaskSubmit();
      return;
    }

    // 新建：General/Extra 勾选「非项目支出」→ 二次确认 UI gate（决策 A）；确认后再走机制层
    if ((currentCategory === 'General' || currentCategory === 'Extra') && newShot.isNonProjectExpense) {
      setFormErrors({});
      setShowTaskConfirmation(true);
      return;
    }

    // 其余新建：直接走机制层（校验/项目必填/环节展开全在 runTaskCreate 内）
    submitNewViaMechanism();
  };

  const handleEditTaskClick = (task: DisplayTask) => {
    setEditingTaskId(task.id);
    let duration = task.duration;
    let userId = task.userId || '';
    let location = '';
    let quantity = 1;
    let unitPrice = 0;
    let amount = 0;
    let currency: Currency = 'CNY';
    let occurredAt = '';
    let supplier = '';
    let categoryCode = '';
    let invoice = '';
    let extraOccurrenceMode: 'point' | 'range' = 'point';

    if (isOutsourceDetail(task.workUnitView.detail)) {
      const d = task.workUnitView.detail;
      duration = d.quantity || 1;
      userId = d.vendorId || '';
      quantity = d.quantity || 1;
      unitPrice = d.unitPrice || 0;
      amount = d.unitPrice || 0;
    } else if (isExtraDetail(task.workUnitView.detail)) {
      const d = task.workUnitView.detail;
      quantity = d.quantity ?? 1;
      unitPrice = d.unitPrice ?? 0;
      amount = d.unitPrice ?? 0; // Sync amount with unitPrice for the form
      currency = (d.currency || 'CNY') as Currency;
      occurredAt = task.startDate || ''; // 发生日期由 time_spans 承载，用排期开始日作为单日展示
      supplier = d.supplier || '';
      categoryCode = d.categoryCode || '';
      invoice = d.invoice || '';
      extraOccurrenceMode = task.startDate !== task.endDate ? 'range' : 'point';
    } else if (isInternalDetail(task.workUnitView.detail)) {
      const d = task.workUnitView.detail;
      location = d.location || '';
    }

    const detail = task.workUnitView.detail;

    // 读取 pipelineStepId（仅 PRODUCTION 有此字段，编辑时回填）
    let editPipelineStepIds: string[] = [];
    if (isProductionDetail(detail)) {
      const d = detail;
      if (d.pipelineStepId) {
        editPipelineStepIds = [d.pipelineStepId];
      }
    }

    setNewShot({
      name: task.name,
      code: task.code || '',
      workKindId: task.workUnitView.kind?.id || '',
      duration: duration,
      userId: userId,
      projectId: task.workUnitView.unit.projectId || '',
      isNonProjectExpense: !(task.workUnitView.unit.projectId),
      startDate: task.startDate,
      endDate: task.endDate || format(addDays(parseISO(task.startDate), duration), 'yyyy-MM-dd'),
      startHalfDay: task.startHalfDay || 'AM',
      endHalfDay: task.endHalfDay || 'PM',
      revenue: task.revenue || 0,
      location: location,
      quantity: quantity,
      unitPrice: unitPrice,
      amount: amount,
      currency: currency,
      occurredAt: occurredAt,
      supplier: supplier,
      categoryCode: categoryCode,
      invoice: invoice,
      extraOccurrenceMode: extraOccurrenceMode,
      isManualName: true,
      isManualCode: true,
      pipelineStepIds: editPipelineStepIds,
      appendStepSuffixToName: true,
      // 编辑态不开多段录入（多段管理走任务面板 ScheduleCell），置空即可
      additionalTimeSpans: [],
    });
    setIsCreateModalOpen(true);
    setActiveMenu(null);
  };

  return {
    newShot,
    setNewShot,
    formErrors,
    setFormErrors,
    updateNewShot,
    editingMultiSpanLock,
    submitNewViaMechanism,
    handleCreateShotClick,
    handleEditTaskClick,
  };
}
