/**
 * 时间线单行：左侧 sticky 信息列 + 右侧时间条区域（ghost、draft、空闲、泳道线、任务条）
 * 内部使用 TimelineTaskBar 渲染任务条，无业务 state，由 props 控制
 */
import React from 'react';
import { Plus, Briefcase } from 'lucide-react';
import { parseISO } from '@/shared/constants';
import type { User, Project } from '@/shared/types';
import type { Task, ProcessedRow, ViewMode } from './types';
import type { TimelineTaskBarLayout, TimelineTaskBarStyle } from './TimelineTaskBar';
import { TimelineTaskBar } from './TimelineTaskBar';
import { ROW_PADDING, TASK_GAP, SIDEBAR_WIDTH, type LinkStyle } from './constants';
import { diffInDaysRaw, getTaskStartOffsetDays, computeBarVertical } from './utils';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';
import { MULTI_SPAN_MIN_COUNT, type SpanVisual } from './styleHelpers';
import { MultiSpanLinkLayer } from './MultiSpanLinkLayer';

export interface TimelineRowProps {
  row: ProcessedRow;
  viewMode: ViewMode;
  isCompactMode: boolean;
  currentTaskHeight: number;
  entityName: string;
  entityAvatar: string | null;
  getDeptName: (id: string) => string;
  getDeptColorDot: (id: string) => string;
  getStatusCategory: (id: string) => { name: string; color?: string } | undefined;
  ghostTask: { rowId: string; left: number; top: number; width: number; height: number } | null;
  draftTask: { rowId: string; startDate: Date; duration: number; top?: number } | null;
  timelineStart: Date;
  colWidth: number;
  visualTransform: string;
  transitionClass: string;
  isPanning: boolean;
  onRowMouseDown: (e: React.MouseEvent, rowId: string, laneCount: number) => void;
  onRowClick: (e: React.MouseEvent, rowId: string, laneCount: number) => void;
  onRowMouseMove: (e: React.MouseEvent, rowId: string, laneCount: number) => void;
  onRowMouseLeave: () => void;
  getProject: (id: string) => Project | undefined;
  getProjectStyles: (colorTheme: string | undefined, isInteract: boolean, isGroup: boolean, isSelected: boolean, spanVisual?: SpanVisual) => TimelineTaskBarStyle;
  draggingTaskId: string | null;
  resizingTaskId: string | null;
  resizingLeftTaskId: string | null;
  currentDragX: number;
  currentDragY: number;
  isAnyInteracting: boolean;
  showAvatars: boolean;
  onTaskMouseDown: (e: React.MouseEvent, task: Task, action: 'move' | 'resize' | 'resize-left') => void;
  onSplitTask: (task: Task, e: React.MouseEvent) => void;
  isSplitMode: boolean;
  splitHover: { taskId: string; x: number } | null;
  setSplitHover: (v: { taskId: string; x: number } | null) => void;
  onTaskMouseEnter: (e: React.MouseEvent, task: Task) => void;
  onTaskMouseLeave: () => void;
  onTaskContextMenu?: (e: React.MouseEvent, task: Task) => void;
  selectedTaskIds?: Set<string>;
  onTaskSelect?: (taskId: string, isMultiSelect: boolean) => void;
  /** 平移层 DOM ref 回调：pan 时由父组件直接改 transform */
  transformRef?: (el: HTMLDivElement | null) => void;
  /** 段间连接线样式（个人配置注入） */
  linkStyle: LinkStyle;
}

function TimelineRowInner({
  row,
  viewMode,
  isCompactMode,
  currentTaskHeight,
  entityName,
  entityAvatar,
  getDeptName,
  getDeptColorDot,
  getStatusCategory,
  ghostTask,
  draftTask,
  timelineStart,
  colWidth,
  visualTransform,
  transitionClass,
  isPanning,
  onRowMouseDown,
  onRowClick,
  onRowMouseMove,
  onRowMouseLeave,
  getProject,
  getProjectStyles,
  draggingTaskId,
  resizingTaskId,
  resizingLeftTaskId,
  currentDragX,
  currentDragY,
  isAnyInteracting,
  showAvatars,
  onTaskMouseDown,
  onSplitTask,
  isSplitMode,
  splitHover,
  setSplitHover,
  onTaskMouseEnter,
  onTaskMouseLeave,
  onTaskContextMenu,
  selectedTaskIds,
  onTaskSelect,
  transformRef,
  linkStyle,
}: TimelineRowProps) {
  return (
    <div key={row.id} data-row-id={row.id} className="flex border-b border-surface-border group">
      {/* 左侧 sticky 信息列 */}
      <div
        className={`sticky left-0 z-10 bg-surface-elevated group-hover:bg-surface-base transition-colors border-r border-surface-border flex items-center px-4 shrink-0 shadow-[4px_0_12px_-4px_rgba(0,0,0,0.05)] ${isPanning ? 'pointer-events-auto' : ''}`}
        style={{ width: SIDEBAR_WIDTH, height: row.rowHeight }}
        onMouseDown={(e) => {
          e.stopPropagation();
        }}
      >
        <div className="flex items-center gap-3 w-full">
          {viewMode === 'user' ? (
            <div className="relative">
              {entityAvatar ? (
                <img
                  src={entityAvatar}
                  className={`${isCompactMode ? 'w-6 h-6' : 'w-10 h-10'} rounded-full object-cover ring-2 ring-surface-border transition-all`}
                  alt={entityName}
                />
              ) : (
                <div
                  className={`${isCompactMode ? 'w-6 h-6' : 'w-10 h-10'} rounded-full bg-indigo-50 border-2 border-surface-elevated flex items-center justify-center text-indigo-400 font-bold ${isCompactMode ? 'text-[8px]' : 'text-xs'}`}
                >
                  {entityName?.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
          ) : (
            <div
              className="w-8 h-8 rounded flex items-center justify-center shrink-0"
              style={{
                backgroundColor: (row.data as Project).colorTheme ? `${(row.data as Project).colorTheme}20` : DEFAULT_COLORS.gridLine,
                color: (row.data as Project).colorTheme || DEFAULT_COLORS.textSecondary,
              }}
            >
              <Briefcase size={16} />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex justify-between items-center">
              <div className={`font-semibold text-text-base truncate flex items-center gap-1 ${isCompactMode ? 'text-xs' : 'text-sm'}`}>
                {entityName}
              </div>
            </div>
            {!isCompactMode && viewMode === 'user' && (
              <div className="text-xs text-text-secondary flex items-center gap-1.5 mt-0.5">
                <span
                  className="inline-block w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: getDeptColorDot((row.data as User).departmentId) }}
                />
                {getDeptName((row.data as User).departmentId)}
              </div>
            )}
            {!isCompactMode && viewMode === 'project' && (
              <div className="text-xs text-text-muted mt-0.5">{(row.data as Project).code}</div>
            )}
          </div>
        </div>
      </div>

      {/* 右侧时间条区域 */}
      <div
        className="relative flex-1 group/timeline-row hover:bg-black/[0.02]"
        style={{ height: row.rowHeight, overflow: 'visible' }}
        onMouseDown={(e) => onRowMouseDown(e, row.id, row.laneCount)}
        onClick={(e) => onRowClick(e, row.id, row.laneCount)}
        onMouseMove={(e) => onRowMouseMove(e, row.id, row.laneCount)}
        onMouseLeave={onRowMouseLeave}
      >
        <div ref={transformRef} className={`absolute inset-0 w-[50000px] ${transitionClass}`} style={{ transform: visualTransform }}>
          {ghostTask && ghostTask.rowId === row.id && (
            <div
              className="absolute bg-surface-base/60 border-2 border-dashed border-surface-border rounded-md pointer-events-none z-20 flex items-center justify-center group/ghost"
              style={{
                left: `${ghostTask.left}px`,
                top: `${ghostTask.top}px`,
                width: `${ghostTask.width}px`,
                height: `${ghostTask.height}px`,
              }}
            >
              <Plus size={14} className="text-text-muted" />
            </div>
          )}

          {draftTask && draftTask.rowId === row.id && (
            <div
              className="absolute bg-blue-100/50 border-2 border-blue-400 border-dashed z-30 pointer-events-none rounded-md flex items-center justify-center"
              style={{
                left: `${diffInDaysRaw(draftTask.startDate, timelineStart) * colWidth}px`,
                width: `${draftTask.duration * colWidth}px`,
                top: isCompactMode ? '2px' : `${draftTask.top ?? ROW_PADDING}px`,
                height: isCompactMode ? '32px' : `${currentTaskHeight}px`,
              }}
            >
              <span className="text-xs font-bold text-blue-600 bg-white/80 px-2 rounded shadow-sm whitespace-nowrap">
                {draftTask.duration.toFixed(1)} Days
              </span>
            </div>
          )}

          {row.laneCount > 1 && !isCompactMode &&
            Array.from({ length: row.laneCount - 1 }).map((_, idx) => (
              <div
                key={`lane-guide-${idx}`}
                className="absolute left-0 right-0 border-t border-surface-border border-dashed pointer-events-none opacity-50"
                style={{ top: ROW_PADDING + (idx + 1) * (currentTaskHeight + TASK_GAP) - TASK_GAP / 2 }}
              />
            ))}

          {/* 段间连接线：bars 之前渲染（压在 bar 之下），随平移层移动；
              拖拽/缩放态透传 dragX/dragY，端点逐帧跟随 bar 视觉偏移 */}
          <MultiSpanLinkLayer
            tasks={row.tasks}
            timelineStart={timelineStart}
            colWidth={colWidth}
            isCompactMode={isCompactMode}
            currentTaskHeight={currentTaskHeight}
            getProject={getProject}
            draggingTaskId={draggingTaskId}
            resizingTaskId={resizingTaskId}
            resizingLeftTaskId={resizingLeftTaskId}
            currentDragX={currentDragX}
            currentDragY={currentDragY}
            selectedTaskIds={selectedTaskIds}
            linkStyle={linkStyle}
          />

          {row.tasks.map((task) => {
            const project = getProject(task.projectId);

            // 多选拖拽：主任务在选中集合中且选中数 > 1 时，所有选中任务均跟随移动
            const isMultiDrag = draggingTaskId !== null
              && (selectedTaskIds?.has(draggingTaskId) ?? false)
              && (selectedTaskIds?.size ?? 0) > 1;
            const isDragging = draggingTaskId !== null && (
              task.id === draggingTaskId
              || (isMultiDrag && (selectedTaskIds?.has(task.id) ?? false))
            );
            const isResizing = resizingTaskId === task.id;
            const isResizingLeft = resizingLeftTaskId === task.id;
            // 槽位制几何：上半天落整列、下半天落半列（ADR-0014）
            const dayDiffFloat = getTaskStartOffsetDays(task.startDate, timelineStart);
            let left = dayDiffFloat * colWidth;

            // 垂直定位走唯一公式（与段间连接线共用）
            const { top, height } = computeBarVertical(isCompactMode, currentTaskHeight, task.laneIndex || 0);

            const actualDuration = task.duration;
            const abnormalDuration = task.abnormalDuration || 0;
            let actualWidth = actualDuration * colWidth;
            let abnormalWidth = abnormalDuration * colWidth;
            let totalWidth = actualWidth + abnormalWidth;

            const isInteracting = (isDragging || isResizing || isResizingLeft) && !isCompactMode;
            const isTiny = totalWidth < 15;

            if (isResizing) {
              const deltaW = currentDragX;
              const minW = colWidth * 0.5;
              const newTotalW = Math.max(minW, totalWidth + deltaW);
              totalWidth = newTotalW;
              actualWidth = Math.max(0, totalWidth - abnormalWidth);
            }

            if (isResizingLeft) {
              const deltaX = currentDragX;
              const minW = colWidth * 0.5;
              // 左侧 resize 只改变 actualWidth，不改变 abnormalWidth
              const newActualW = Math.max(minW, actualWidth - deltaX);
              actualWidth = newActualW;
              totalWidth = actualWidth + abnormalWidth;
            }

            const isGroupTask = task.type === 'group';
            const isSelected = selectedTaskIds?.has(task.id) ?? false;
            // 多段视觉归属：≥2 段才构造，单段/分组/审批事件视觉零变化
            let spanVisual: SpanVisual | undefined = undefined;
            if ((task.unitSpanCount ?? 0) >= MULTI_SPAN_MIN_COUNT && task.unitId) {
              spanVisual = { unitId: task.unitId, isFirstSpan: task.unitSpanIndex === 0 };
            }
            const dynamicStyle = getProjectStyles(project?.colorTheme, isInteracting, isGroupTask, isSelected, spanVisual);
            const statusMeta = getStatusCategory(task.status);
            const statusColor = statusMeta?.color || '#9ca3af';

            const layout: TimelineTaskBarLayout = {
              left,
              top,
              height,
              totalWidth,
              actualWidth,
              abnormalWidth,
            };

            return (
              <TimelineTaskBar
                key={task.id}
                task={task}
                layout={layout}
                colWidth={colWidth}
                isCompactMode={isCompactMode}
                currentTaskHeight={currentTaskHeight}
                isDragging={isDragging}
                isResizing={isResizing}
                isResizingLeft={isResizingLeft}
                isInteracting={isInteracting}
                isTiny={isTiny}
                currentDragX={currentDragX}
                currentDragY={currentDragY}
                dynamicStyle={dynamicStyle}
                statusMeta={statusMeta}
                statusColor={statusColor}
                isSplitMode={isSplitMode}
                splitHover={splitHover}
                onSelect={onTaskSelect}
                onMouseDownMove={onTaskMouseDown}
                onContextMenu={onTaskContextMenu ? (e) => onTaskContextMenu(e, task) : undefined}
                onClick={(e) => (isSplitMode ? onSplitTask(task, e) : e.stopPropagation())}
                onMouseMove={(e) => {
                  if (isSplitMode) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    setSplitHover({ taskId: task.id, x: e.clientX - rect.left });
                  }
                }}
                onMouseEnter={onTaskMouseEnter}
                onMouseLeave={onTaskMouseLeave}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function rowContainsTaskById(row: ProcessedRow, taskId: string | null) {
  return !!taskId && row.tasks.some((task) => task.id === taskId);
}

function areTimelineRowPropsEqual(prev: TimelineRowProps, next: TimelineRowProps) {
  if (prev.row !== next.row) return false;
  if (prev.viewMode !== next.viewMode) return false;
  if (prev.isCompactMode !== next.isCompactMode) return false;
  if (prev.currentTaskHeight !== next.currentTaskHeight) return false;
  if (prev.linkStyle !== next.linkStyle) return false;
  if (prev.entityName !== next.entityName) return false;
  if (prev.entityAvatar !== next.entityAvatar) return false;
  const prevGhostInRow = prev.ghostTask?.rowId === prev.row.id ? prev.ghostTask : null;
  const nextGhostInRow = next.ghostTask?.rowId === next.row.id ? next.ghostTask : null;
  if (prevGhostInRow !== nextGhostInRow) return false;

  const prevDraftInRow = prev.draftTask?.rowId === prev.row.id ? prev.draftTask : null;
  const nextDraftInRow = next.draftTask?.rowId === next.row.id ? next.draftTask : null;
  if (prevDraftInRow !== nextDraftInRow) return false;
  if (prev.timelineStart !== next.timelineStart) return false;
  if (prev.colWidth !== next.colWidth) return false;
  if (prev.visualTransform !== next.visualTransform) return false;
  if (prev.transitionClass !== next.transitionClass) return false;
  if (prev.isPanning !== next.isPanning) return false;
  if (prev.isAnyInteracting !== next.isAnyInteracting) return false;
  if (prev.showAvatars !== next.showAvatars) return false;
  if (prev.isSplitMode !== next.isSplitMode) return false;
  if (prev.splitHover !== next.splitHover) {
    const prevSplitInRow = rowContainsTaskById(prev.row, prev.splitHover?.taskId ?? null);
    const nextSplitInRow = rowContainsTaskById(next.row, next.splitHover?.taskId ?? null);
    if (prevSplitInRow || nextSplitInRow) return false;
  }

  // selectedTaskIds 变化影响选中光环和 onTaskMouseDown 闭包，需要重渲染
  if (prev.selectedTaskIds !== next.selectedTaskIds) {
    const rowTaskIds = new Set(next.row.tasks.map((t) => t.id));
    const prevRowSelected = prev.selectedTaskIds
      ? [...prev.selectedTaskIds].filter((id) => rowTaskIds.has(id)).sort().join(',')
      : '';
    const nextRowSelected = next.selectedTaskIds
      ? [...next.selectedTaskIds].filter((id) => rowTaskIds.has(id)).sort().join(',')
      : '';
    if (prevRowSelected !== nextRowSelected) return false;
  }

  if (prev.draggingTaskId !== next.draggingTaskId) {
    const prevIncludes = rowContainsTaskById(prev.row, prev.draggingTaskId);
    const nextIncludes = rowContainsTaskById(next.row, next.draggingTaskId);
    if (prevIncludes || nextIncludes) return false;
  }

  if (prev.resizingTaskId !== next.resizingTaskId) {
    const prevIncludes = rowContainsTaskById(prev.row, prev.resizingTaskId);
    const nextIncludes = rowContainsTaskById(next.row, next.resizingTaskId);
    if (prevIncludes || nextIncludes) return false;
  }

  if (prev.resizingLeftTaskId !== next.resizingLeftTaskId) {
    const prevIncludes = rowContainsTaskById(prev.row, prev.resizingLeftTaskId);
    const nextIncludes = rowContainsTaskById(next.row, next.resizingLeftTaskId);
    if (prevIncludes || nextIncludes) return false;
  }

  // 判断是否为多选拖拽状态
  const isMultiDrag = next.draggingTaskId !== null
    && (next.selectedTaskIds?.has(next.draggingTaskId) ?? false)
    && (next.selectedTaskIds?.size ?? 0) > 1;
  // 本行是否参与当前拖拽（含多选场景）
  const dragInThisRow = rowContainsTaskById(next.row, next.draggingTaskId)
    || rowContainsTaskById(prev.row, prev.draggingTaskId)
    || (isMultiDrag && next.row.tasks.some(t => next.selectedTaskIds!.has(t.id)));
  if (dragInThisRow && (prev.currentDragX !== next.currentDragX || prev.currentDragY !== next.currentDragY)) {
    return false;
  }

  const resizeInThisRow = rowContainsTaskById(next.row, next.resizingTaskId) || rowContainsTaskById(prev.row, prev.resizingTaskId);
  if (resizeInThisRow && prev.currentDragX !== next.currentDragX) {
    return false;
  }

  const resizeLeftInThisRow = rowContainsTaskById(next.row, next.resizingLeftTaskId) || rowContainsTaskById(prev.row, prev.resizingLeftTaskId);
  if (resizeLeftInThisRow && prev.currentDragX !== next.currentDragX) {
    return false;
  }

  return true;
}

export const TimelineRow = React.memo(TimelineRowInner, areTimelineRowPropsEqual);
