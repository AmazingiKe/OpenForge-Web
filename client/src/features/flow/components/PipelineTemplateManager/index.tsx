/**
 * 制作环节预设编排器（Pipeline Template Manager）
 *
 * 职责: 预设的完整 CRUD + 预设内环节拖拽排序，即时落库（全局共享预设）
 * 形态: 弹窗，左栏预设列表，右栏选中预设的有序环节
 * 数据: 自管 —— 拉 pipeline_templates（预设）+ pipeline_steps（环节，用于名称映射与添加选择）
 *
 * 取代 shared/constants/pipelineTemplates.ts 的前端 mock：预设引用真实 step_id（稳），
 * 不再靠 shorten 字符串匹配。
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X, Plus, Trash2, GripVertical, Layers, AlertTriangle } from 'lucide-react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { PipelineStep, PipelineTemplate } from '@/shared/types';
import api, { generateUUID } from '@/shared/api/client';
import { useToast } from '@/shared/components/Toast';
import {
  MultiSelectDialog,
  type MultiSelectItem,
} from '@/shared/components/MultiSelectDialog';

interface PipelineTemplateManagerProps {
  isOpen: boolean;
  onClose: () => void;
}

/** 单条可拖拽环节行（dnd-kit sortable item） */
function SortableStepRow({
  id,
  label,
  shorten,
  onRemove,
}: {
  id: string;
  label: string;
  shorten?: string;
  onRemove: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className="flex items-center gap-2 px-3 py-2 bg-white border border-gray-200 rounded-lg"
    >
      <button
        type="button"
        className="cursor-grab text-gray-400 hover:text-gray-600 active:cursor-grabbing touch-none"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={16} />
      </button>
      <span className="flex-1 text-sm text-gray-800 truncate">{label}</span>
      {shorten && (
        <span className="px-1.5 py-0.5 bg-blue-50 text-blue-600 rounded text-[10px] font-mono">
          {shorten}
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        className="text-gray-300 hover:text-red-500 transition-colors"
        title="移除环节"
      >
        <X size={15} />
      </button>
    </div>
  );
}

export const PipelineTemplateManager: React.FC<PipelineTemplateManagerProps> = ({
  isOpen,
  onClose,
}) => {
  const toast = useToast();

  const [templates, setTemplates] = useState<PipelineTemplate[]>([]);
  const [steps, setSteps] = useState<PipelineStep[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addSelected, setAddSelected] = useState<string[]>([]);
  // 待删除确认的预设 id（null = 无确认中）
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  );

  // 拉取预设 + 环节（仅打开时）
  const reload = useCallback(async () => {
    const [tpls, stps] = await Promise.all([
      api.pipelineTemplates.getAll(),
      api.pipelineSteps.getAll(),
    ]);
    setTemplates(tpls);
    setSteps(stps);
    return tpls;
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    reload().catch((e) => {
      console.error(e);
      toast.error('预设/环节加载失败');
    });
  }, [isOpen, reload, toast]);

  const stepById = useMemo(
    () => new Map(steps.map((s) => [s.id, s])),
    [steps],
  );

  // 可添加的环节项（叶子可选；分组作视觉容器，MultiSelectDialog 默认禁选分组）
  const stepItems = useMemo<MultiSelectItem[]>(
    () =>
      steps
        .filter((s) => s.isActive !== false)
        .map((s) => ({
          id: s.id,
          name: s.name,
          code: s.code,
          isGroup: s.isGroup,
          parentId: s.parentId,
          color: s.color,
          sort: s.sort,
        })),
    [steps],
  );

  const selected = templates.find((t) => t.id === selectedId) ?? null;
  const currentStepIds = selected?.stepIds ?? [];
  const deletingTemplate = templates.find((t) => t.id === deletingId) ?? null;

  // 字段级乐观更新 + 落库，失败回拉真值
  const patchTemplate = useCallback(
    async (id: string, patch: Partial<PipelineTemplate>) => {
      setTemplates((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)));
      try {
        await api.pipelineTemplates.update(id, patch);
      } catch (e) {
        console.error(e);
        toast.error('保存失败，已还原');
        reload().catch(() => {});
      }
    },
    [reload, toast],
  );

  const handleCreate = useCallback(async () => {
    const maxSort = templates.reduce((m, t) => Math.max(m, t.sort), 0);
    const draft: PipelineTemplate = {
      id: generateUUID(),
      name: '新预设',
      stepIds: [],
      isActive: true,
      sort: maxSort + 1,
    };
    setTemplates((prev) => [...prev, draft]);
    setSelectedId(draft.id);
    try {
      await api.pipelineTemplates.create(draft);
    } catch (e) {
      console.error(e);
      toast.error('创建失败');
      reload().catch(() => {});
    }
  }, [templates, reload, toast]);

  const handleDelete = useCallback(
    async (id: string) => {
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      if (selectedId === id) setSelectedId(null);
      try {
        await api.pipelineTemplates.delete(id);
      } catch (e) {
        console.error(e);
        toast.error('删除失败');
        reload().catch(() => {});
      }
    },
    [selectedId, reload, toast],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event;
      if (!over || active.id === over.id || !selected) return;
      const oldIndex = currentStepIds.indexOf(String(active.id));
      const newIndex = currentStepIds.indexOf(String(over.id));
      if (oldIndex < 0 || newIndex < 0) return;
      const next = arrayMove(currentStepIds, oldIndex, newIndex);
      patchTemplate(selected.id, { stepIds: next });
    },
    [selected, currentStepIds, patchTemplate],
  );

  const handleRemoveStep = useCallback(
    (stepId: string) => {
      if (!selected) return;
      patchTemplate(selected.id, {
        stepIds: currentStepIds.filter((id) => id !== stepId),
      });
    },
    [selected, currentStepIds, patchTemplate],
  );

  const openAddDialog = useCallback(() => {
    setAddSelected(currentStepIds);
    setAddOpen(true);
  }, [currentStepIds]);

  // 合并：保留原序中仍勾选的，新增按 stepItems 顺序追加到末尾（不打乱已排好的顺序）
  const handleAddConfirm = useCallback(() => {
    if (!selected) {
      setAddOpen(false);
      return;
    }
    const kept = currentStepIds.filter((id) => addSelected.includes(id));
    const added = stepItems
      .map((it) => it.id)
      .filter((id) => addSelected.includes(id) && !currentStepIds.includes(id));
    patchTemplate(selected.id, { stepIds: [...kept, ...added] });
    setAddOpen(false);
  }, [selected, currentStepIds, addSelected, stepItems, patchTemplate]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-[880px] max-w-full h-[600px] max-h-full bg-white rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
            <Layers size={18} className="text-blue-600" /> 制作环节预设编排
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-700 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 flex min-h-0">
          {/* 左栏：预设列表 */}
          <div className="w-64 border-r border-gray-100 flex flex-col">
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {templates.length === 0 && (
                <p className="text-xs text-gray-400 text-center py-8">暂无预设</p>
              )}
              {templates.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`group w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left transition-colors ${
                    selectedId === t.id ? 'bg-blue-50' : 'hover:bg-gray-50'
                  }`}
                >
                  <span className="flex-1 text-sm text-gray-800 truncate">{t.name}</span>
                  <span className="text-[10px] text-gray-400">{t.stepIds.length} 环节</span>
                  <span
                    role="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeletingId(t.id);
                    }}
                    className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-all"
                    title="删除预设"
                  >
                    <Trash2 size={14} />
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleCreate}
              className="m-2 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border border-dashed border-gray-300 text-gray-500 hover:border-blue-400 hover:text-blue-600 transition-colors"
            >
              <Plus size={15} /> 新建预设
            </button>
          </div>

          {/* 右栏：选中预设的环节编排 */}
          <div className="flex-1 flex flex-col min-w-0">
            {!selected ? (
              <div className="flex-1 flex items-center justify-center text-sm text-gray-400">
                选择左侧预设进行编排
              </div>
            ) : (
              <>
                <div className="px-5 py-4 border-b border-gray-100 flex items-center gap-3">
                  <input
                    value={selected.name}
                    onChange={(e) =>
                      setTemplates((prev) =>
                        prev.map((t) =>
                          t.id === selected.id ? { ...t, name: e.target.value } : t,
                        ),
                      )
                    }
                    onBlur={(e) => patchTemplate(selected.id, { name: e.target.value })}
                    className="flex-1 px-3 py-2 rounded-lg bg-gray-50 text-sm font-medium outline-none focus:ring-2 focus:ring-blue-500/30"
                    placeholder="预设名称"
                  />
                  <button
                    type="button"
                    onClick={openAddDialog}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border border-blue-200 text-blue-600 hover:bg-blue-50 transition-colors whitespace-nowrap"
                  >
                    <Plus size={15} /> 添加环节
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-2">
                  {currentStepIds.length === 0 ? (
                    <p className="text-xs text-gray-400 text-center py-8">
                      还没有环节，点「添加环节」选取，拖拽 <GripVertical size={11} className="inline" /> 调序
                    </p>
                  ) : (
                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleDragEnd}
                    >
                      <SortableContext
                        items={currentStepIds}
                        strategy={verticalListSortingStrategy}
                      >
                        <div className="space-y-2">
                          {currentStepIds.map((stepId) => {
                            const step = stepById.get(stepId);
                            return (
                              <SortableStepRow
                                key={stepId}
                                id={stepId}
                                label={step?.name ?? '未知环节（已删除/停用）'}
                                shorten={step?.shorten}
                                onRemove={() => handleRemoveStep(stepId)}
                              />
                            );
                          })}
                        </div>
                      </SortableContext>
                    </DndContext>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 添加环节：复用通用多选弹窗（分组不可选，仅选叶子） */}
      <MultiSelectDialog
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        title="添加制作环节"
        items={stepItems}
        selectedIds={addSelected}
        onChange={setAddSelected}
        onConfirm={handleAddConfirm}
        searchPlaceholder="搜索环节名称或编码..."
        emptyText="暂无可选环节"
      />

      {/* 删除预设二次确认（就近内联：删预设是本组件强业务，文案带预设名） */}
      {deletingTemplate && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm p-6 text-center">
            <div className="w-12 h-12 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={24} />
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-2">删除预设？</h3>
            <p className="text-sm text-gray-500 mb-6">
              将删除预设「{deletingTemplate.name}」，此操作无法撤销。
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setDeletingId(null)}
                className="flex-1 py-2.5 border border-gray-200 text-gray-600 rounded-lg hover:bg-gray-50 font-medium text-sm transition-colors"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDelete(deletingTemplate.id);
                  setDeletingId(null);
                }}
                className="flex-1 py-2.5 rounded-lg font-medium text-sm text-white bg-red-600 hover:bg-red-700 transition-all"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
