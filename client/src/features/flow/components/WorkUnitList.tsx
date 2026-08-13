import React, {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
  useTransition,
  memo,
} from 'react';
import {
  User, WorkKindCategory
} from '@/shared/types';

import type { TaskCategory, WorkUnitListProps, DisplayTask } from './QuotationList/types';
import { NO_PROJECT_KEY, NO_PROJECT_LABEL } from './QuotationList/constants';
import {
  urlCategoryToTaskCategory,
  taskCategoryToUrlCategory,
  mapCategoryToDetailTableCode,
  getCategoryLabel,
} from './QuotationList/utils';
import { getWorkUnitCost } from '@/features/flow/shared/costing';
import { useOutsourceCategories } from '@/shared/hooks/useOutsourceCategories';
import api from '@/shared/api/client';
import type { PipelineStep } from '@/shared/types';
import { useCategories } from '@/shared/context/CategoryContext';
import { LayoutGrid } from 'lucide-react';
import { format, addDays } from 'date-fns';
import { encodeStartFromHalfDay, encodeEndFromHalfDay } from '@/shared/time';
import { pinyin } from 'pinyin-pro';
import { UserSearchSelect } from '@/shared/components/UserSearchSelect';
import { ScheduleCell } from './scheduleCell/ScheduleCell';
import { TaskSearchSelect } from './QuotationList/TaskSearchSelect';
import { useBoxSelection } from './QuotationList/hooks/useBoxSelection';
import { useCollapseState } from './QuotationList/hooks/useCollapseState';
import { useWorkKinds } from './QuotationList/hooks/useWorkKinds';
import { useDisplayTasks } from './QuotationList/hooks/useDisplayTasks';
import { useBatchActions } from './QuotationList/hooks/useBatchActions';
import { useTaskForm } from './QuotationList/hooks/useTaskForm';
import { SelectionBox } from './QuotationList/components/SelectionBox';
import { TaskRow } from './QuotationList/components/TaskRow';
import { CodeContainerGroup } from './QuotationList/components/CodeContainerGroup';
import { SubCategoryGroupCard } from './QuotationList/components/SubCategoryGroupCard';
import { ProjectGroupSection } from './QuotationList/components/ProjectGroupSection';
import { TaskContextMenu } from './QuotationList/components/TaskContextMenu';
import { StatusInlinePopover } from './QuotationList/components/StatusInlinePopover';
import { CategoryTabs } from './QuotationList/components/CategoryTabs';
import { FilterToolbar } from './QuotationList/components/FilterToolbar';
import { BatchActionBar } from './QuotationList/components/BatchActionBar';
import {
  BatchEditDialog,
  BatchDeleteConfirmDialog,
  BulkEditValueDialog,
  ProductionTaskDialog,
  InternalTaskDialog,
  ExtraTaskDialog,
  OutsourceTaskDialog,
  NonProjectConfirmDialog,
} from './QuotationList/dialogs';
import { BatchProductionCreate } from './QuotationList/BatchProductionCreate';

// 四类任务弹窗共享 TaskFormDialogPropsBase，仅组件不同 → 按 Tab 映射选弹窗，消除重复
const TASK_DIALOG_BY_CATEGORY: Record<TaskCategory, typeof ProductionTaskDialog> = {
  Production: ProductionTaskDialog,
  General: InternalTaskDialog,
  Extra: ExtraTaskDialog,
  Outsource: OutsourceTaskDialog,
};

export const WorkUnitList = memo<WorkUnitListProps>(({
  workUnitViews,
  users,
  userRates,
  projects,
  vendors,
  selectedProjectId,
  activeCategory: propActiveCategory,
  onCategoryChange: propOnCategoryChange,
  initialFilterText,
  onAddWorkUnit,
  onUpdateWorkUnit,
  onAddTimeSpan,
  onUpdateTimeSpan,
  onRemoveTimeSpan,
  onDeleteWorkUnit,
  onBulkDeleteWorkUnits,
  onRefresh,
}) => {
  const { categories: outsourceCategories } = useOutsourceCategories();
  const { taskStatusCategories, workKindCategories, getStatusCategory } = useCategories();

  // 加载 pipeline 步骤数据（用于列表显示）
  const [pipelineSteps, setPipelineSteps] = useState<PipelineStep[]>([]);
  useEffect(() => {
    api.pipelineSteps.getAll().then(setPipelineSteps).catch(() => {});
  }, []);

  // 手动刷新：调父级全量对账，期间禁用按钮 + 图标转圈
  const [isRefreshing, setIsRefreshing] = useState(false);
  const handleManualRefresh = useCallback(async () => {
    if (!onRefresh || isRefreshing) return;
    setIsRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setIsRefreshing(false);
    }
  }, [onRefresh, isRefreshing]);

  // 局部「看全部」：开启时跨项目展示全部任务，仅影响显示/过滤，不改新建归属
  const [showAllProjects, setShowAllProjects] = useState(false);
  let effectiveSelectedProjectId: string | undefined = selectedProjectId;
  if (showAllProjects) {
    effectiveSelectedProjectId = undefined;
  }

  // Get unique existing codes for the current project to populate the TaskSearchSelect
  const existingCodes = useMemo(() => {
    const codesSet = new Set<string>();
    const currentProjId = effectiveSelectedProjectId || null;

    workUnitViews.forEach(v => {
      if (currentProjId && v.unit.projectId !== currentProjId) return;
      if (v.unit.code) codesSet.add(v.unit.code);
    });
    return Array.from(codesSet)
      .map(code => ({ code }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [workUnitViews, effectiveSelectedProjectId]);

  const resolveOutsourceLabel = (id: string) => {
    const cat = outsourceCategories.find((c) => c.id === id);
    return cat ? cat.name : id;
  };

  // URL 驱动的分类状态：优先使用 propActiveCategory，否则回退到内部状态
  const [internalCategory, setInternalCategory] =
    useState<TaskCategory>('Production');

  // 当前激活的分类：优先 URL 驱动
  const currentCategory: TaskCategory = propActiveCategory
    ? urlCategoryToTaskCategory(propActiveCategory)
    : internalCategory;

  // 分类切换处理：优先使用 URL 导航，否则更新内部状态
  const handleCategoryChange = (cat: TaskCategory) => {
    if (propOnCategoryChange) {
      propOnCategoryChange(taskCategoryToUrlCategory(cat));
    } else {
      setInternalCategory(cat);
    }
  };


  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  // 批量新建制作任务面板（仅制作 tab）
  const [isBatchCreateOpen, setIsBatchCreateOpen] = useState(false);
  const [showTaskConfirmation, setShowTaskConfirmation] = useState(false);
  const [showBatchDeleteConfirm, setShowBatchDeleteConfirm] = useState(false);

  // Bulk edit state update: Using Date Strings instead of duration number

  const [activeMenu, setActiveMenu] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // 行内状态编辑：点击状态单元格弹浮层（createPortal 定位，避开表格裁剪）
  const [editingStatus, setEditingStatus] = useState<{ id: string; x: number; y: number } | null>(null);
  const statusInlineRef = useRef<HTMLDivElement>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);

  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(
    new Set()
  );

  // Batch Edit Modal State
  const [isBatchEditOpen, setIsBatchEditOpen] = useState(false);

  const [isStatusMenuOpen, setIsStatusMenuOpen] = useState(false);
  const statusMenuRef = useRef<HTMLDivElement>(null);

  /** 内联编辑：艺术家 / 排期 单元格 */
  const [editingCell, setEditingCell] = useState<{
    taskId: string;
    field: 'userId' | 'schedule';
  } | null>(null);

  const [isPending, startTransition] = useTransition();

  // ====== 框选相关：交互逻辑抽到 useBoxSelection，选中集合仍由本组件持有 ======
  // 与单/全选共享的上次选中缓存
  const lastSelectedSetRef = useRef<Set<string>>(new Set());
  const {
    containerRef,
    rowRefs,
    isSelecting,
    selectionBox,
    handleMouseDown,
    handleMouseMove,
    handleMouseUp,
    handleScroll,
    scheduleRecalcRowMetrics,
  } = useBoxSelection({
    currentCategory,
    selectedTaskIds,
    setSelectedTaskIds,
    lastSelectedSetRef,
  });

  // ====== 新建 / 编辑 ======

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (statusMenuRef.current && !statusMenuRef.current.contains(target))
        setIsStatusMenuOpen(false);
      if (activeMenu && menuRef.current && !menuRef.current.contains(target))
        setActiveMenu(null);
      if (editingStatus && statusInlineRef.current && !statusInlineRef.current.contains(target))
        setEditingStatus(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [activeMenu, editingStatus]);

  // Keyboard listener for batch delete
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      // Skip if focusing on input elements
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable) {
        return;
      }

      // Check for Delete key (or Backspace if preferred, but usually Delete)
      if (e.key === 'Delete') {
        if (selectedTaskIds.size > 0) {
          e.preventDefault();
          setShowBatchDeleteConfirm(true);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedTaskIds]);

  // 清理无效的选中项：当 workUnitViews 更新时，移除已不存在的任务ID
  useEffect(() => {
    const validTaskIds = new Set(workUnitViews.map((v) => v.unit.id));
    
    // 清理无效的选中项
    setSelectedTaskIds((prev) => {
      const newSet = new Set<string>();
      prev.forEach((id) => {
        if (validTaskIds.has(id)) {
          newSet.add(id);
        }
      });
      // 只有当选中项发生变化时才更新，避免不必要的重渲染
      if (newSet.size !== prev.size) {
        return newSet;
      }
      return prev;
    });
  }, [workUnitViews]);

  const getTaskCost = (task: DisplayTask) => {
    if (task._explicitCost !== undefined) return task._explicitCost;
    // 逐段计费唯一实现：与财务中心同口径（每段天数 × 该段开始日费率）
    return getWorkUnitCost(task.workUnitView, users, userRates).actual;
  };

  /**
   * 计算一组任务的总成本汇总
   * @param tasks 任务数组
   * @returns 总成本
   */
  const calculateTotalCost = (tasks: DisplayTask[]) => {
    return tasks.reduce((total, task) => total + getTaskCost(task), 0);
  };

  const {
    filterText,
    setFilterText,
    filterStepIds,
    setFilterStepIds,
    sortField,
    sortDirection,
    handleSortToggle,
    projectById,
    resourceById,
    displayTasks,
    groupedTasks,
    isAllProjectsView,
    projectGroupedTasks,
  } = useDisplayTasks({
    workUnitViews,
    currentCategory,
    selectedProjectId: effectiveSelectedProjectId,
    users,
    userRates,
    projects,
    vendors,
    workKindCategories,
    outsourceCategories,
    resolveOutsourceLabel,
    getStatusCategory,
    getTaskCost,
    initialFilterText,
  });

  /** 新建/编辑表单的负责人/供应商选择列表：Outsource 用 vendors，其他用 users */
  const formResources = useMemo((): User[] => {
    if (currentCategory === 'Outsource') {
      return vendors.map((v) => ({
        id: v.id,
        name: v.name,
        nickname: v.nickname,
        departmentId: 'vendor',
        levelId: '',
        isActive: true,
        typeId: '',
        avatar: v.avatar,
      })) as User[];
    }
    return users;
  }, [currentCategory, users, vendors]);

  const {
    workKindsProductionSub,
    workKindsForNewRow,
    defaultWorkKindIdForNewRow,
    workKindDisplayNameByKey,
  } = useWorkKinds({ currentCategory, workKindCategories });


  const {
    collapsedGroups,
    collapsedContainers,
    collapsedProjects,
    toggleGroup,
    toggleContainer,
    toggleProject,
    productionCollapseKeys,
    isAllProductionCollapsed,
    toggleAllProductionCollapse,
  } = useCollapseState({
    displayTasks,
    currentCategory,
    isAllProjectsView,
    scheduleRecalcRowMetrics,
  });


  const {
    newShot,
    setNewShot,
    formErrors,
    setFormErrors,
    updateNewShot,
    editingMultiSpanLock,
    submitNewViaMechanism,
    handleCreateShotClick,
    handleEditTaskClick,
  } = useTaskForm({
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
  });


  const handleMenuTrigger = (e: React.MouseEvent, taskId: string) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setActiveMenu({ id: taskId, x: rect.left - 100, y: rect.bottom + 5 });
  };

  const {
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
    handleBulkUpdateConfirm,
    confirmBatchDelete,
    handleBatchUpdateChange,
    handleBatchEditConfirm,
  } = useBatchActions({
    selectedTaskIds,
    setSelectedTaskIds,
    displayTasks,
    onUpdateWorkUnit,
    onDeleteWorkUnit,
    onBulkDeleteWorkUnits,
    setIsStatusMenuOpen,
    setShowBatchDeleteConfirm,
    setIsBatchEditOpen,
  });

  /** 半天时间处理：根据 AM/PM 返回对应的时间戳 */
  const handleInlineUserIdChange = (taskId: string, userId: string) => {
    if (currentCategory === 'Outsource') {
      onUpdateWorkUnit({ id: taskId }, { vendorId: userId });
    } else {
      onUpdateWorkUnit({ id: taskId, assigneeId: userId }, {});
    }
    setEditingCell(null);
  };


  const toggleSelectAll = (ids: string[]) => {
    const newSet = new Set(selectedTaskIds);
    const allSelected = ids.every((id) => newSet.has(id));
    if (allSelected) ids.forEach((id) => newSet.delete(id));
    else ids.forEach((id) => newSet.add(id));
    lastSelectedSetRef.current = newSet;
    setSelectedTaskIds(newSet);
  };

  const toggleSelectOne = (id: string) => {
    const newSet = new Set(selectedTaskIds);
    if (newSet.has(id)) newSet.delete(id);
    else newSet.add(id);
    lastSelectedSetRef.current = newSet;
    setSelectedTaskIds(newSet);
  };

  // Tab 点击时的完整处理：切换分类 + 重置状态
  const onCategoryTabClick = (key: TaskCategory) => {
    handleCategoryChange(key);
    setSelectedTaskIds(new Set());
    const code = mapCategoryToDetailTableCode(key);
    const all = workKindCategories || [];
    let firstKindId = '';
    if (key === 'Production') {
      firstKindId = workKindsProductionSub[0]?.id ?? '';
    } else {
      let list: WorkKindCategory[] = [];
      if (key === 'General' || key === 'Extra') {
        const rootIds = new Set(all.filter((c) => c.detailTableCode === code && c.parentId == null).map((c) => c.id));
        list = all.filter((c) => c.parentId != null && rootIds.has(c.parentId) && !c.isGroup);
        if (list.length === 0) list = all.filter((c) => c.detailTableCode === code && !c.isGroup);
      } else {
        list = all.filter((c) => c.detailTableCode === code && !c.isGroup);
      }
      if (key === 'Outsource' && list.length > 0) {
        const pack = list.find((c) => (c.code || '').toUpperCase() === 'PACKAGE' || (c.shortName || '').includes('整包') || (c.name || '').includes('整包'));
        firstKindId = pack?.id ?? list[0]?.id ?? '';
      } else {
        firstKindId = list[0]?.id ?? '';
      }
    }
    setNewShot((prev) => {
      const firstKind = all.find(k => k.id === firstKindId);
      const defaultName = (key === 'General' || key === 'Extra') ? (firstKind?.name || firstKind?.shortName || '') : '';
      return { 
        ...prev, 
        workKindId: firstKindId,
        code: defaultName,
        name: defaultName || prev.name,
        isManualName: false,
        isManualCode: false,
      };
    });
    scheduleRecalcRowMetrics();
  };





  // 行 DOM 引用注册（框选行坐标缓存用）
  const registerRow = (id: string, el: HTMLTableRowElement | null) => {
    if (el) rowRefs.current.set(id, el);
    else rowRefs.current.delete(id);
  };

  // 分组全选/取消：有选中则清空本组，否则全选本组
  const toggleSelectGroup = (subTasks: DisplayTask[]) => {
    const hasAnySelected = subTasks.some((t) => selectedTaskIds.has(t.id));
    if (hasAnySelected) {
      const newSet = new Set(selectedTaskIds);
      subTasks.forEach((t) => newSet.delete(t.id));
      lastSelectedSetRef.current = newSet;
      setSelectedTaskIds(newSet);
    } else {
      toggleSelectAll(subTasks.map((t) => t.id));
    }
  };

  // 行级渲染适配器：把行依赖喂给 TaskRow（render-prop 组合，避免 props 层层透传）
  const renderRow = (task: DisplayTask) => (
    <TaskRow
      key={task.id}
      task={task}
      isSelected={selectedTaskIds.has(task.id)}
      currentCategory={currentCategory}
      resourceById={resourceById}
      getTaskCost={getTaskCost}
      getStatusCategory={getStatusCategory}
      pipelineSteps={pipelineSteps}
      projectById={projectById}
      formResources={formResources}
      editingCell={editingCell}
      onEditCellChange={setEditingCell}
      onInlineUserIdChange={handleInlineUserIdChange}
      onAddTimeSpan={onAddTimeSpan}
      onUpdateTimeSpan={onUpdateTimeSpan}
      onRemoveTimeSpan={onRemoveTimeSpan}
      onEditStatus={(id, x, y) => setEditingStatus({ id, x, y })}
      onToggleSelect={toggleSelectOne}
      onMenuTrigger={handleMenuTrigger}
      registerRow={registerRow}
    />
  );

  const renderBody = (subTasks: DisplayTask[]) => (
    <CodeContainerGroup
      subTasks={subTasks}
      currentCategory={currentCategory}
      collapsedContainers={collapsedContainers}
      onToggleContainer={toggleContainer}
      calculateTotalCost={calculateTotalCost}
      renderRow={renderRow}
    />
  );

  const renderSubGroup = (sub: string, subTasks: DisplayTask[]) => (
    <SubCategoryGroupCard
      key={sub}
      sub={sub}
      subTasks={subTasks}
      currentCategory={currentCategory}
      isCollapsed={collapsedGroups.has(sub)}
      onToggleGroup={() => toggleGroup(sub)}
      groupTotalCost={calculateTotalCost(subTasks)}
      workKindDisplayNameByKey={workKindDisplayNameByKey}
      hasAnySelected={subTasks.some((t) => selectedTaskIds.has(t.id))}
      onToggleSelectGroup={() => toggleSelectGroup(subTasks)}
      sortField={sortField}
      sortDirection={sortDirection}
      onSortToggle={handleSortToggle}
      renderBody={renderBody}
    />
  );

  // 打开新建弹窗：按当前 Tab 注入默认环节 / 名称 / 项目预选
  const handleOpenCreateModal = () => {
    const defaultKind = workKindCategories?.find((k) => k.id === defaultWorkKindIdForNewRow);
    const defaultName = (currentCategory === 'General' || currentCategory === 'Extra') ? (defaultKind?.name || defaultKind?.shortName || '') : '';
    setEditingTaskId(null);
    setNewShot((prev) => ({
      ...prev,
      name: defaultName,
      code: defaultName,
      workKindId: defaultWorkKindIdForNewRow,
      projectId: selectedProjectId || '',
      userId: '',
      startDate: format(new Date(), 'yyyy-MM-dd'),
      endDate: format(addDays(new Date(), 3), 'yyyy-MM-dd'),
      isManualName: false,
      isManualCode: false,
      pipelineStepIds: [],
      appendStepSuffixToName: true,
    }));
    setIsCreateModalOpen(true);
  };

  return (
    <div className="flex-1 flex flex-col bg-white dark:bg-gray-900 transition-colors overflow-hidden relative min-h-0">
      {/* 行级「更多」菜单浮层 */}
      {activeMenu && (
        <TaskContextMenu
          menu={activeMenu}
          menuRef={menuRef}
          onEdit={(id) => {
            const task = displayTasks.find((t) => t.id === id);
            if (task) handleEditTaskClick(task);
          }}
          onDelete={(id) => {
            // 从选中列表中移除被删除的任务
            setSelectedTaskIds((prev) => {
              const newSet = new Set(prev);
              newSet.delete(id);
              return newSet;
            });
            onDeleteWorkUnit(id);
            setActiveMenu(null);
          }}
        />
      )}

      {/* 行内状态编辑浮层 */}
      {editingStatus && (
        <StatusInlinePopover
          editing={editingStatus}
          popoverRef={statusInlineRef}
          taskStatusCategories={taskStatusCategories}
          onSelect={(id, statusId) => {
            onUpdateWorkUnit({ id, statusId }, {});
            setEditingStatus(null);
          }}
        />
      )}

      {/* Top Filter Section */}
      <CategoryTabs
        currentCategory={currentCategory}
        workKindCategories={workKindCategories}
        onSelect={onCategoryTabClick}
      />

      {/* Toolbar: Search & Summary */}
      <FilterToolbar
        currentCategory={currentCategory}
        workKindCategories={workKindCategories}
        searchText={filterText}
        onSearchChange={setFilterText}
        pipelineSteps={pipelineSteps}
        selectedStepIds={filterStepIds}
        onStepSelectionChange={setFilterStepIds}
        showProductionCollapse={productionCollapseKeys.codes.length > 0}
        isAllProductionCollapsed={isAllProductionCollapsed}
        onToggleAllCollapse={toggleAllProductionCollapse}
        showRefresh={!!onRefresh}
        onRefresh={handleManualRefresh}
        isRefreshing={isRefreshing}
        onBatchCreate={() => setIsBatchCreateOpen(true)}
        batchCreateDisabled={isAllProjectsView}
        onCreateNew={handleOpenCreateModal}
        showAllProjects={showAllProjects}
        onToggleShowAllProjects={() => setShowAllProjects((prev) => !prev)}
      />

      {/* Main Table Content */}
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto bg-gray-50/30 dark:bg-gray-900/50 p-8 space-y-4 relative select-none outline-none"
        style={{ overscrollBehavior: 'none' }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onDragStart={(e) => e.preventDefault()}
      >
        {isSelecting && <SelectionBox box={selectionBox} />}

        {/* 渲染单个业务子类分组卡片 */}
        {(() => {
          /* ===== 条件分支：所有项目视图 vs 单项目视图 ===== */
          if (isAllProjectsView && projectGroupedTasks) {
            return Object.entries(projectGroupedTasks).map(([projKey, subGroups]) => {
              const projName = projKey === NO_PROJECT_KEY
                ? NO_PROJECT_LABEL
                : (projectById.get(projKey)?.name || '未知项目');
              const isProjectCollapsed = collapsedProjects.has(projKey);
              const projectTasks = Object.values(subGroups).flat();
              const projectTotalCost = calculateTotalCost(projectTasks);

              return (
                <ProjectGroupSection
                  key={projKey}
                  projName={projName}
                  taskCount={projectTasks.length}
                  totalCost={projectTotalCost}
                  isCollapsed={isProjectCollapsed}
                  onToggleProject={() => toggleProject(projKey)}
                  subGroups={subGroups}
                  renderSubGroup={renderSubGroup}
                />
              );
            });
          }

          /* 单项目视图：原有逻辑 */
          return (Object.entries(groupedTasks) as [string, DisplayTask[]][]).map(
            ([sub, subTasks]) => renderSubGroup(sub, subTasks)
          );
        })()}

        {displayTasks.length === 0 && (
          <div className="py-32 flex flex-col items-center justify-center text-gray-400">
            <LayoutGrid size={48} className="opacity-10 mb-4" />
            <p>没有找到相关任务</p>
          </div>
        )}
      </div>

      {/* Floating Batch Selection Bar */}
      {selectedTaskIds.size > 0 && (
        <BatchActionBar
          count={selectedTaskIds.size}
          statusMenuRef={statusMenuRef}
          isStatusMenuOpen={isStatusMenuOpen}
          onToggleStatusMenu={() => setIsStatusMenuOpen(!isStatusMenuOpen)}
          taskStatusCategories={taskStatusCategories}
          onStatusUpdate={handleBatchStatusUpdate}
          onBatchEdit={() => setIsBatchEditOpen(true)}
          onBatchDelete={() => setShowBatchDeleteConfirm(true)}
        />
      )}

      {/* 批量编辑弹窗 */}
      <BatchEditDialog
        isOpen={isBatchEditOpen}
        onClose={() => { setIsBatchEditOpen(false); setBatchErrors({}); }}
        selectedCount={selectedTaskIds.size}
        currentCategory={currentCategory}
        values={batchUpdates}
        onChange={(updates) => {
          handleBatchUpdateChange(updates);
          // 用户修改输入时清掉对应字段错误
          if (Object.keys(batchErrors).length > 0) {
            setBatchErrors((prev) => {
              const cleaned = { ...prev };
              for (const k of Object.keys(updates)) delete cleaned[k];
              return cleaned;
            });
          }
        }}
        onConfirm={handleBatchEditConfirm}
        onClear={() => { setBatchUpdates({}); setBatchErrors({}); }}
        projects={projects}
        taskStatuses={taskStatusCategories}
        formResources={formResources}
        workKinds={workKindsForNewRow}
        errors={batchErrors}
      />

      {/* 批量删除确认弹窗 */}
      <BatchDeleteConfirmDialog
        isOpen={showBatchDeleteConfirm}
        onClose={() => setShowBatchDeleteConfirm(false)}
        onConfirm={confirmBatchDelete}
        selectedCount={selectedTaskIds.size}
      />

      {/* 单字段批量编辑弹窗（旧版兼容） */}
      <BulkEditValueDialog
        isOpen={!!activeBulkEditField}
        onClose={() => { setActiveBulkEditField(null); setBulkError(null); }}
        field={activeBulkEditField}
        value={bulkValue}
        onValueChange={(v) => { setBulkValue(v); if (bulkError) setBulkError(null); }}
        onConfirm={handleBulkUpdateConfirm}
        formResources={formResources}
        error={bulkError}
      />

      {/* 任务创建/编辑弹窗：按当前 Tab 选弹窗类型（四类共享 TaskFormDialogPropsBase） */}
      {(() => {
        const TaskDialog = TASK_DIALOG_BY_CATEGORY[currentCategory];
        return (
          <TaskDialog
            isOpen={isCreateModalOpen}
            onClose={() => {
              setIsCreateModalOpen(false);
              setEditingTaskId(null);
              setFormErrors({});
            }}
            mode={editingTaskId ? 'edit' : 'create'}
            values={newShot}
            onChange={updateNewShot}
            onSubmit={handleCreateShotClick}
            getCategoryLabel={(cat) => getCategoryLabel(cat, workKindCategories)}
            workKinds={workKindsForNewRow}
            projects={projects}
            formResources={formResources}
            existingCodes={existingCodes}
            selectedProjectId={selectedProjectId}
            editingTaskId={editingTaskId}
            errors={formErrors}
            multiSpanLock={editingMultiSpanLock}
          />
        );
      })()}

      {/* 批量新建制作任务面板（原型）*/}
      <BatchProductionCreate
        isOpen={isBatchCreateOpen}
        onClose={() => setIsBatchCreateOpen(false)}
        workUnitViews={workUnitViews}
        projects={projects}
        workKindCategories={workKindCategories}
        taskStatusCategories={taskStatusCategories}
        pipelineSteps={pipelineSteps}
        selectedProjectId={selectedProjectId}
        onAddWorkUnit={onAddWorkUnit}
        onCreated={onRefresh}
      />

      {/* 非项目任务确认弹窗 */}
      <NonProjectConfirmDialog
        isOpen={showTaskConfirmation}
        onClose={() => setShowTaskConfirmation(false)}
        onConfirm={() => { setShowTaskConfirmation(false); submitNewViaMechanism(); }}
      />
    </div>
  );
});
