import React from 'react';
import { CheckSquare, Square, MoreVertical } from 'lucide-react';
import type {
  Project,
  User,
  PipelineStep,
  ProductionDetail,
  ExtraDetail,
  OutsourceDetail,
} from '@/shared/types';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';
import { UserSearchSelect } from '@/shared/components/UserSearchSelect';
import { ScheduleCell } from '../../scheduleCell/ScheduleCell';
import type { DisplayTask, TaskCategory } from '../types';
import { NO_PROJECT_LABEL } from '../constants';

interface TaskRowProps {
  task: DisplayTask;
  isSelected: boolean;
  currentCategory: TaskCategory;
  resourceById: Map<string, { name: string; nickname?: string; avatar?: string }>;
  getTaskCost: (task: DisplayTask) => number;
  getStatusCategory: (statusId: string) => { name?: string; color?: string | null } | undefined;
  pipelineSteps: PipelineStep[];
  projectById: Map<string, Project>;
  formResources: User[];
  editingCell: { taskId: string; field: 'userId' | 'schedule' } | null;
  onEditCellChange: (cell: { taskId: string; field: 'userId' | 'schedule' } | null) => void;
  onInlineUserIdChange: (taskId: string, userId: string) => void;
  onAddTimeSpan?: (taskId: string, span: { startAt: string; endAt: string }) => void;
  onUpdateTimeSpan?: (taskId: string, spanId: string, span: { startAt: string; endAt: string }) => void;
  onRemoveTimeSpan?: (taskId: string, spanId: string) => void;
  onEditStatus: (id: string, x: number, y: number) => void;
  onToggleSelect: (id: string) => void;
  onMenuTrigger: (e: React.MouseEvent, taskId: string) => void;
  /** 注册/注销行 DOM 引用（框选行坐标缓存用） */
  registerRow: (id: string, el: HTMLTableRowElement | null) => void;
}

/** 单行任务渲染 */
export function TaskRow({
  task,
  isSelected,
  currentCategory,
  resourceById,
  getTaskCost,
  getStatusCategory,
  pipelineSteps,
  projectById,
  formResources,
  editingCell,
  onEditCellChange,
  onInlineUserIdChange,
  onAddTimeSpan,
  onUpdateTimeSpan,
  onRemoveTimeSpan,
  onEditStatus,
  onToggleSelect,
  onMenuTrigger,
  registerRow,
}: TaskRowProps) {
  const resource = resourceById.get(task.userId);
  const calculatedValue = getTaskCost(task);
  const statusMeta = getStatusCategory(task.status);

  return (
    <tr
      ref={(el) => registerRow(task.id, el)}
      className={`hover:bg-gray-50/50 dark:hover:bg-gray-700/30 transition-colors group ${isSelected ? 'bg-blue-50/30 dark:bg-blue-900/10' : ''}`}
    >
      <td className="px-6 py-4 text-center">
        <button
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(task.id);
          }}
          className={`p-1 rounded-md transition-all ${isSelected
            ? 'text-blue-600 dark:text-blue-400'
            : 'text-gray-300 dark:text-gray-600 group-hover:text-gray-400'
            }`}
        >
          {isSelected ? (
            <CheckSquare size={20} />
          ) : (
            <Square size={20} />
          )}
        </button>
      </td>

      <td className="px-6 py-4 font-bold text-gray-900 dark:text-white">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2">
            {currentCategory === 'Production' && (() => {
              const detail = task.workUnitView.detail as ProductionDetail | undefined;
              if (!detail?.pipelineStepId) return null;
              const ids = Array.isArray(detail.pipelineStepId)
                ? detail.pipelineStepId
                : [detail.pipelineStepId];
              return (
                <div className="flex flex-wrap gap-1">
                  {ids.map(id => {
                    const step = pipelineSteps.find(s => s.id === id);
                    if (!step) return null;
                    return (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded text-[10px] font-medium"
                      >
                        {step.name + " | "+step.shorten}
                      </span>
                    );
                  })}
                </div>
              );
            })()}
            <span>{task.name}</span>
          </div>

          {/* 项目名称 */}
          {(() => {
            const proj = projectById.get(task.projectId || '');
            return (
              <span className="text-[10px] text-gray-400 dark:text-gray-500 font-normal">
                {proj?.name || NO_PROJECT_LABEL}
              </span>
            );
          })()}
        </div>
      </td>

      <td
        className="px-4 py-4 cursor-pointer"
        onClick={(e) => {
          e.stopPropagation();
          onEditCellChange(editingCell?.taskId === task.id && editingCell?.field === 'userId' ? null : { taskId: task.id, field: 'userId' });
        }}
      >
        {editingCell?.taskId === task.id && editingCell?.field === 'userId' ? (
          <div className="min-w-[140px]" onClick={(e) => e.stopPropagation()}>
            <UserSearchSelect
              users={formResources}
              value={task.userId || ''}
              onChange={(id) => onInlineUserIdChange(task.id, id)}
              placeholder={currentCategory === 'Outsource' ? '选择供应商...' : '选择负责人...'}
              defaultOpen
            />
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {resource?.avatar ? (
              <img
                src={resource.avatar}
                className="w-6 h-6 rounded-full border border-white dark:border-gray-700 shadow-sm object-cover"
                alt=""
              />
            ) : (
              <div className="w-6 h-6 rounded-full border border-white dark:border-gray-700 shadow-sm bg-gray-100 dark:bg-gray-700 flex items-center justify-center text-[10px] font-bold text-gray-400">
                {resource?.name?.slice(0, 1).toUpperCase() || '?'}
              </div>
            )}
            <span className="text-xs text-gray-600 dark:text-gray-400 font-medium">
              {resource?.name || task.userId}
            </span>
          </div>
        )}
      </td>

      <td className="px-4 py-4" onClick={(e) => e.stopPropagation()}>
        <ScheduleCell
          timeSpans={task.workUnitView.timeSpans ?? []}
          summary={task.scheduleSummary}
          onAddSpan={(startAt, endAt) => onAddTimeSpan?.(task.id, { startAt, endAt })}
          onUpdateSpan={(spanId, startAt, endAt) => onUpdateTimeSpan?.(task.id, spanId, { startAt, endAt })}
          onRemoveSpan={(spanId) => onRemoveTimeSpan?.(task.id, spanId)}
        />
      </td>

      <td className="px-4 py-4 text-center">
        {currentCategory === 'Outsource' ? (
          <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-50 text-purple-600 border border-purple-100">
            外包
          </span>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              onEditStatus(task.id, rect.left, rect.bottom + 4);
            }}
            className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border cursor-pointer hover:opacity-80 transition-opacity"
            style={{
              color: statusMeta?.color || DEFAULT_COLORS.categoryColor,
              backgroundColor: `${statusMeta?.color || DEFAULT_COLORS.categoryColor}15`,
              borderColor: `${statusMeta?.color || DEFAULT_COLORS.categoryColor}30`
            }}
          >
            {statusMeta?.name || task.status}
          </button>
        )}
      </td>

      <td className="px-4 py-4 font-mono font-bold text-gray-600 dark:text-gray-300">
        {task.duration.toFixed(1)}
      </td>

      <td className="px-4 py-4 font-mono font-bold text-emerald-600 dark:text-emerald-400">
        ¥{Math.round(
          currentCategory === 'Extra'
            ? (task.workUnitView.detail as ExtraDetail)?.unitPrice || 0
            : currentCategory === 'Outsource'
              ? (task.workUnitView.detail as OutsourceDetail)?.unitPrice || 0
              : calculatedValue
        ).toLocaleString()}
      </td>

      {(currentCategory === 'Extra' || currentCategory === 'Outsource') && (
        <td className={`px-4 py-4 font-mono font-bold text-center ${currentCategory === 'Outsource' ? 'text-purple-600 dark:text-purple-400' : 'text-amber-600 dark:text-amber-400'}`}>
          ¥{Math.round(calculatedValue).toLocaleString()}
        </td>
      )}

      <td className="px-4 py-4 text-right">
        <button
          onClick={(e) => onMenuTrigger(e, task.id)}
          className="p-2 text-gray-300 dark:text-gray-600 hover:text-black dark:hover:text-white transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100 outline-none"
        >
          <MoreVertical size={16} />
        </button>
      </td>
    </tr>
  );
}
