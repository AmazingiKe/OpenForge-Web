import React, { useState } from 'react';
import { Plus, Edit3, Trash2, Package } from 'lucide-react';
import { TaskFormDialog } from '@/features/flow/components/timeline/dialogs/TaskFormDialog';
import { ProjectFormDialog } from '@/features/flow/components/projectList/dialogs/ProjectFormDialog';
import { BatchEditDialog } from '@/features/flow/components/QuotationList/dialogs/BatchEditDialog';
import { BatchDeleteConfirmDialog } from '@/features/flow/components/QuotationList/dialogs/BatchDeleteConfirmDialog';
import { ProductionTaskDialog } from '@/features/flow/components/QuotationList/dialogs/ProductionTaskDialog';
import { InternalTaskDialog } from '@/features/flow/components/QuotationList/dialogs/InternalTaskDialog';
import { OutsourceTaskDialog } from '@/features/flow/components/QuotationList/dialogs/OutsourceTaskDialog';
import { ExtraTaskDialog } from '@/features/flow/components/QuotationList/dialogs/ExtraTaskDialog';
import { DeleteConfirmDialog } from '@/features/flow/components/vendorPanel/DeleteConfirmDialog';
import { MultiSelectDialog } from '@/shared/components/MultiSelectDialog';
import type { TaskFormData } from '@/features/flow/components/QuotationList/dialogs/types';
import { getCategoryLabel as resolveCategoryLabel } from '@/features/flow/components/QuotationList/utils';
import { useFlow } from '@/features/flow/FlowProvider';
import { useCategories } from '@/shared/context/CategoryContext';
import { DemoTrigger } from '../components/DemoTrigger';
import { DemoEcho } from '../components/DemoEcho';
import { usePipelineSteps } from '../hooks/usePipelineSteps';

/**
 * 职责：业务弹窗类控件的自包含 live demo（表单/批量/任务类型/确认/多选）。
 * 场景：DebugPanel 右侧文档区「业务弹窗」分组的预览。
 * 可替换性：每个 demo 自管 open/values state；任务类型四件套由工厂注入差异（策略）。
 */

// ===== 任务类型四件套：共用骨架，差异通过工厂注入 =====

/** 生成完整 TaskFormData，避免各处重复字面量 */
const buildTaskFormData = (
  workKindId: string,
  userId: string,
  overrides: Partial<TaskFormData>,
): TaskFormData => ({
  name: '',
  code: '',
  workKindId,
  duration: 1,
  userId,
  projectId: '',
  isNonProjectExpense: false,
  startDate: '2026-02-11',
  endDate: '2026-02-15',
  startHalfDay: 'AM',
  endHalfDay: 'PM',
  revenue: 0,
  location: '',
  quantity: 1,
  unitPrice: 0,
  amount: 0,
  currency: 'CNY',
  occurredAt: '',
  supplier: '',
  categoryCode: '',
  invoice: '',
  extraOccurrenceMode: 'point',
  isManualName: false,
  isManualCode: false,
  pipelineStepIds: [],
  additionalTimeSpans: [],
  ...overrides,
});

type TaskTypeDialog = typeof ProductionTaskDialog;

interface TaskTypeDemoConfig {
  Dialog: TaskTypeDialog;
  description: string;
  createClass: string;
  editClass: string;
  /** 编辑模式预填的差异字段 */
  editOverrides: Partial<TaskFormData>;
}

/** 工厂：产出一个任务类型 demo 组件（机制统一，策略由 config 注入） */
const makeTaskTypeDemo = (config: TaskTypeDemoConfig): React.FC => {
  const { Dialog, description, createClass, editClass, editOverrides } = config;
  const TaskTypeDemo: React.FC = () => {
    const { users, projects } = useFlow();
    const { workKindCategories } = useCategories();
    const [isOpen, setIsOpen] = useState(false);
    const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
    const [values, setValues] = useState<TaskFormData>(() =>
      buildTaskFormData(workKindCategories[0]?.id || '', users[0]?.id || '', {}),
    );

    const workKindId = workKindCategories[0]?.id || '';
    const userId = users[0]?.id || '';

    const openCreate = () => {
      setEditingTaskId(null);
      setValues(buildTaskFormData(workKindId, userId, {}));
      setIsOpen(true);
    };
    const openEdit = () => {
      setEditingTaskId('EDIT_DEMO');
      setValues(buildTaskFormData(workKindId, userId, editOverrides));
      setIsOpen(true);
    };

    return (
      <div className="space-y-3">
        <p className="text-xs text-gray-500 dark:text-gray-400">{description}</p>
        <div className="flex gap-2">
          <div className="flex-1">
            <DemoTrigger onClick={openCreate} className={createClass} icon={<Plus size={14} />}>
              创建
            </DemoTrigger>
          </div>
          <div className="flex-1">
            <DemoTrigger onClick={openEdit} className={editClass} icon={<Edit3 size={14} />}>
              编辑
            </DemoTrigger>
          </div>
        </div>
        <Dialog
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          mode={editingTaskId ? 'edit' : 'create'}
          values={values}
          onChange={(v) => setValues((prev) => ({ ...prev, ...v }))}
          onSubmit={() => {
            setEditingTaskId(null);
            setIsOpen(false);
          }}
          workKinds={workKindCategories}
          projects={projects}
          formResources={users}
          existingCodes={[]}
          getCategoryLabel={(cat) => resolveCategoryLabel(cat, workKindCategories)}
        />
      </div>
    );
  };
  return TaskTypeDemo;
};

export const ProductionTaskDemo = makeTaskTypeDemo({
  Dialog: ProductionTaskDialog,
  description: '创建制作类任务，支持制作环节选择。',
  createClass: 'bg-indigo-600 text-white hover:bg-indigo-700',
  editClass: 'bg-indigo-500 text-white hover:bg-indigo-600',
  editOverrides: {
    name: '制作任务编辑示例',
    code: 'PROD_EDIT_001',
    duration: 5,
    location: '编辑室',
    isManualName: true,
    isManualCode: true,
  },
});

export const InternalTaskDemo = makeTaskTypeDemo({
  Dialog: InternalTaskDialog,
  description: '创建内部事务任务，支持非项目支出标记。',
  createClass: 'bg-emerald-600 text-white hover:bg-emerald-700',
  editClass: 'bg-emerald-500 text-white hover:bg-emerald-600',
  editOverrides: {
    name: '内部事务编辑示例',
    code: 'INT_EDIT_001',
    duration: 3,
    isNonProjectExpense: true,
    location: '会议室',
    isManualName: true,
    isManualCode: true,
  },
});

export const OutsourceTaskDemo = makeTaskTypeDemo({
  Dialog: OutsourceTaskDialog,
  description: '创建外包任务，支持供应商选择。',
  createClass: 'bg-orange-600 text-white hover:bg-orange-700',
  editClass: 'bg-orange-500 text-white hover:bg-orange-600',
  editOverrides: {
    name: '外包任务编辑示例',
    code: 'OUT_EDIT_001',
    duration: 7,
    isManualName: true,
    isManualCode: true,
  },
});

export const ExtraTaskDemo = makeTaskTypeDemo({
  Dialog: ExtraTaskDialog,
  description: '创建额外任务，用于临时性工作。',
  createClass: 'bg-cyan-600 text-white hover:bg-cyan-700',
  editClass: 'bg-cyan-500 text-white hover:bg-cyan-600',
  editOverrides: {
    name: '额外任务编辑示例',
    code: 'EXTRA_EDIT_001',
    isNonProjectExpense: true,
    unitPrice: 100,
    amount: 100,
    occurredAt: '2026-02-11',
    supplier: '供应商示例',
    categoryCode: 'CAT_001',
    invoice: 'INV_001',
    isManualName: true,
    isManualCode: true,
  },
});

// ===== 表单类 =====

export const TaskFormDemo: React.FC = () => {
  const { workKindCategories, taskStatusCategories } = useCategories();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        用于创建或编辑排期条，包含名称、子类、编码及日期选择。
      </p>
      <DemoTrigger
        onClick={() => setIsOpen(true)}
        className="bg-gray-900 dark:bg-white text-white dark:text-black hover:opacity-90"
        icon={<Plus size={14} />}
      >
        打开任务弹窗
      </DemoTrigger>
      {isOpen ? (
        <TaskFormDialog
          isOpen={isOpen}
          mode="create"
          initialValues={{
            projectId: 'debug-project',
            workKindId: workKindCategories[0]?.id ?? '',
            name: '',
            code: '',
            startDate: '2026-02-11',
            startHalfDay: 'AM',
            endDate: '2026-02-15',
            endHalfDay: 'PM',
            status: taskStatusCategories[0]?.id ?? '',
            collaboratorIds: [],
          }}
          existingCodes={[]}
          workKindCategories={workKindCategories}
          taskStatusCategories={taskStatusCategories}
          onClose={() => setIsOpen(false)}
          onSubmit={() => setIsOpen(false)}
        />
      ) : null}
    </div>
  );
};

export const ProjectFormDemo: React.FC = () => {
  const { users } = useFlow();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        项目基础信息配置，包括预算、日期、PM/PD 负责人及主题色。
      </p>
      <DemoTrigger
        onClick={() => setIsOpen(true)}
        className="bg-indigo-600 text-white hover:bg-indigo-700"
        icon={<Plus size={14} />}
      >
        打开项目弹窗
      </DemoTrigger>
      {isOpen ? (
        <ProjectFormDialog
          isOpen={isOpen}
          editingProject={null}
          initialValues={{
            name: 'Debug Project',
            code: 'DEBUG_01',
            projectTypeId: '',
            oaCode: '',
            budget: 100000,
            startDate: '2026-02-01',
            deliveryDate: '2026-12-31',
            pmLeadIds: [],
            pdLeadIds: [],
            hue: 200,
          }}
          users={users}
          projectTypeCategories={[]}
          onClose={() => setIsOpen(false)}
          onSubmit={() => setIsOpen(false)}
        />
      ) : null}
    </div>
  );
};

// ===== 批量类 =====

export const BatchEditDemo: React.FC = () => {
  const { projects, users } = useFlow();
  const { taskStatusCategories, workKindCategories } = useCategories();
  const [isOpen, setIsOpen] = useState(false);
  const [values, setValues] = useState({
    projectId: '',
    status: '',
    userId: '',
    startDate: '',
    endDate: '',
  });
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        多选任务后进行属性同步修改，支持项目、状态、日期等批量操作。
      </p>
      <DemoTrigger
        onClick={() => setIsOpen(true)}
        className="bg-blue-600 text-white hover:bg-blue-700"
        icon={<Edit3 size={14} />}
      >
        打开批量编辑
      </DemoTrigger>
      <BatchEditDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        selectedCount={5}
        currentCategory="Production"
        values={values}
        onChange={(v) => setValues((prev) => ({ ...prev, ...v }))}
        onConfirm={() => setIsOpen(false)}
        onClear={() =>
          setValues({ projectId: '', status: '', userId: '', startDate: '', endDate: '' })
        }
        projects={projects}
        taskStatuses={taskStatusCategories}
        formResources={users}
        workKinds={workKindCategories}
      />
    </div>
  );
};

export const BatchDeleteDemo: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        批量删除任务时的二次确认，显示受影响的任务数量。
      </p>
      <DemoTrigger
        onClick={() => setIsOpen(true)}
        className="bg-rose-600 text-white hover:bg-rose-700"
        icon={<Trash2 size={14} />}
      >
        打开批量删除
      </DemoTrigger>
      <BatchDeleteConfirmDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        selectedCount={12}
        onConfirm={() => setIsOpen(false)}
      />
    </div>
  );
};

export const DeleteConfirmDemo: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">单项删除确认，具有风险提示色。</p>
      <DemoTrigger
        onClick={() => setIsOpen(true)}
        className="border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/20"
        icon={<Trash2 size={14} />}
      >
        打开删除确认
      </DemoTrigger>
      {isOpen ? (
        <DeleteConfirmDialog
          isOpen={isOpen}
          onConfirm={() => setIsOpen(false)}
          onCancel={() => setIsOpen(false)}
        />
      ) : null}
    </div>
  );
};

// ===== MultiSelect 三态 =====

export const MultiSelectDemo: React.FC = () => {
  const { items, loading } = usePipelineSteps();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        通用多选弹窗，支持搜索、全选、分组显示，适用于 Pipeline Steps 等场景。
      </p>
      <DemoTrigger
        onClick={() => setIsOpen(true)}
        className={loading ? 'bg-purple-300 text-white cursor-wait' : 'bg-purple-600 text-white hover:bg-purple-700'}
        icon={<Package size={14} />}
      >
        {loading ? '加载中...' : '打开多选弹窗'}
      </DemoTrigger>
      <DemoEcho>已选 {selectedIds.length} 项</DemoEcho>
      <MultiSelectDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="选择 Pipeline Steps"
        items={items}
        selectedIds={selectedIds}
        onChange={setSelectedIds}
        onConfirm={() => setIsOpen(false)}
        searchPlaceholder="搜索步骤名称或编码..."
        emptyText="未找到匹配的步骤"
      />
    </div>
  );
};

export const MultiSelectGroupableDemo: React.FC = () => {
  const { items, loading } = usePipelineSteps();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        <code className="px-1 py-0.5 bg-gray-100 dark:bg-gray-800 rounded text-[10px]">allowSelectGroup</code>{' '}
        打开：分组节点解除禁选，可勾选并计入「全选」。
      </p>
      <DemoTrigger
        onClick={() => setIsOpen(true)}
        className={loading ? 'bg-amber-300 text-white cursor-wait' : 'bg-amber-600 text-white hover:bg-amber-700'}
        icon={<Package size={14} />}
      >
        {loading ? '加载中...' : '打开（含分组）多选'}
      </DemoTrigger>
      <DemoEcho>已选 {selectedIds.length} 项（含分组）</DemoEcho>
      <MultiSelectDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="选择环节（含分组）"
        items={items}
        selectedIds={selectedIds}
        onChange={setSelectedIds}
        onConfirm={() => setIsOpen(false)}
        allowSelectGroup
        searchPlaceholder="搜索环节名称或编码..."
        emptyText="暂无可选环节"
      />
    </div>
  );
};

export const MultiSelectSingleDemo: React.FC = () => {
  const { items, loading } = usePipelineSteps();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const selectedName = selectedIds[0] ? items.find((s) => s.id === selectedIds[0])?.name || '-' : '未选择';
  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        同一组件 <code className="px-1 py-0.5 bg-gray-100 dark:bg-gray-800 rounded text-[10px]">singleSelect</code>{' '}
        模式：点击立即选中并关闭，隐藏全选按钮，可清空。
      </p>
      <DemoTrigger
        onClick={() => setIsOpen(true)}
        className={loading ? 'bg-fuchsia-300 text-white cursor-wait' : 'bg-fuchsia-600 text-white hover:bg-fuchsia-700'}
        icon={<Package size={14} />}
      >
        {loading ? '加载中...' : '打开单选弹窗'}
      </DemoTrigger>
      <DemoEcho>当前选中: {selectedName}</DemoEcho>
      <MultiSelectDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        title="选择上级环节（单选）"
        items={items}
        selectedIds={selectedIds}
        onChange={setSelectedIds}
        onConfirm={() => setIsOpen(false)}
        singleSelect
        searchPlaceholder="搜索环节名称或编码..."
        emptyText="暂无可选环节"
      />
    </div>
  );
};
