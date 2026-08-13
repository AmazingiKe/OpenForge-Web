/**
 * 单条任务条：展示、拖拽、缩放、剪切线
 * 无内部业务 state，由 props 控制
 */
import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Task } from './types';
import { getWecomApprovalColor, getWecomApprovalName, MULTI_SPAN_MIN_COUNT } from './styleHelpers';

export interface TimelineTaskBarLayout {
  left: number;
  top: number;
  height: number;
  totalWidth: number;
  actualWidth: number;
  abnormalWidth: number;
}

export interface TimelineTaskBarStyle {
  className: string;
  style: React.CSSProperties;
}

export interface TimelineTaskBarProps {
  task: Task & { laneIndex?: number };
  layout: TimelineTaskBarLayout;
  colWidth: number;
  isCompactMode: boolean;
  currentTaskHeight: number;
  isDragging: boolean;
  isResizing: boolean;
  isResizingLeft: boolean;
  isInteracting: boolean;
  isTiny: boolean;
  currentDragX: number;
  currentDragY: number;
  dynamicStyle: TimelineTaskBarStyle;
  statusMeta: { name: string; color?: string } | undefined;
  statusColor: string;
  isSplitMode: boolean;
  splitHover: { taskId: string; x: number } | null;
  onSelect?: (taskId: string, isMultiSelect: boolean) => void;
  onMouseDownMove: (e: React.MouseEvent, task: Task, action: 'move' | 'resize' | 'resize-left') => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  onClick: (e: React.MouseEvent, task: Task) => void;
  onMouseMove: (e: React.MouseEvent, task: Task) => void;
  onMouseEnter: (e: React.MouseEvent, task: Task) => void;
  onMouseLeave: () => void;
}

function TimelineTaskBarImpl({
  task,
  layout,
  colWidth,
  isCompactMode,
  currentTaskHeight,
  isDragging,
  isResizing,
  isResizingLeft,
  isInteracting,
  isTiny,
  currentDragX,
  currentDragY,
  dynamicStyle,
  statusMeta,
  statusColor,
  isSplitMode,
  splitHover,
  onSelect,
  onMouseDownMove,
  onContextMenu,
  onClick,
  onMouseMove,
  onMouseEnter,
  onMouseLeave,
}: TimelineTaskBarProps) {
  const { left, top, height, totalWidth, actualWidth, abnormalWidth } = layout;
  const displayLeft = left + (isDragging ? currentDragX : 0) + (isResizingLeft ? currentDragX : 0);
  const displayTop = top + (isDragging ? currentDragY : 0);
  const renderDebugLastTsRef = React.useRef(0);

  // 左侧 resize 时，transformOrigin 应该在右侧，这样 scale 不会让右侧边缘移动
  const transformOrigin = isResizingLeft ? 'right center' : 'left center';

  // 计算 pointerEvents 值用于调试
  const pointerEventsValue = isInteracting ? 'none' : (isCompactMode ? 'none' : 'auto');
  
  // 首次渲染时输出状态（仅一次）
  // React.useEffect(() => {
  //   console.log('[TimelineDragTest] TimelineTaskBar mounted/re-rendered', JSON.stringify({
  //     taskId: task.id,
  //     isCompactMode,
  //     isInteracting,
  //     pointerEvents: pointerEventsValue,
  //     canReceiveEvents: pointerEventsValue === 'auto'
  //   }, null, 2));
  // }, [task.id, isCompactMode, isInteracting, pointerEventsValue]);

  // React.useEffect(() => {
  //   console.log('[TimelineDragTest] TimelineTaskBar useEffect triggered', JSON.stringify({ 
  //     taskId: task.id, 
  //     isDragging, 
  //     isResizing,
  //     hasWindow: typeof window !== 'undefined'
  //   }, null, 2));
  //   if (!isDragging || typeof window === 'undefined') {
  //     console.log('[TimelineDragTest] TimelineTaskBar useEffect early return', JSON.stringify({ 
  //       isDragging, 
  //       hasWindow: typeof window !== 'undefined' 
  //     }, null, 2));
  //     return;
  //   }
  //   // 强制输出，不检查开关（用于调试）
  //   const now = performance.now();
  //   if ((now - renderDebugLastTsRef.current) < 80) {
  //     console.log('[TimelineDragTest] TimelineTaskBar throttled');
  //     return;
  //   }
  //   renderDebugLastTsRef.current = now;

  //   const renderData = {
  //     ts: Math.round(now),
  //     taskId: task.id,
  //     colWidth,
  //     left,
  //     currentDragX,
  //     currentDragY,
  //     displayLeft,
  //     displayTop,
  //     totalWidth,
  //     actualWidth,
  //     abnormalWidth,
  //     isDragging,
  //     isResizing,
  //     viewMode,
  //   };
  //   console.log('[TimelineDragRender]', JSON.stringify(renderData, null, 2));
  // }, [
  //   isDragging,
  //   isResizing,
  //   task.id,
  //   colWidth,
  //   left,
  //   currentDragX,
  //   currentDragY,
  //   displayLeft,
  //   displayTop,
  //   totalWidth,
  //   actualWidth,
  //   abnormalWidth,
  //   viewMode,
  // ]);

  // 企业微信审批事件：独立渲染，只读，不支持拖拽
  if (task.type === 'wecom-approval') {
    const approvalColor = getWecomApprovalColor(task.wecomApprovalType ?? 0);
    const approvalName  = getWecomApprovalName(task.wecomApprovalType ?? 0);
    const tooltipText   = `${approvalName} · ${task.name} · ${task.duration}天`;

    return (
      <div
        title={tooltipText}
        onMouseEnter={(e) => onMouseEnter(e, task)}
        onMouseLeave={onMouseLeave}
        style={{
          position: 'absolute',
          transform: `translate3d(${displayLeft}px, ${displayTop}px, 0)`,
          width: `${totalWidth}px`,
          height: `${height}px`,
          zIndex: 8,
          borderRadius: '4px',
          borderLeft: `4px solid ${approvalColor}`,
          backgroundColor: `${approvalColor}26`,  // 15% 透明度
          backgroundImage: 'repeating-linear-gradient(45deg, transparent, transparent 4px, rgba(255,255,255,0.3) 4px, rgba(255,255,255,0.3) 5px)',
          overflow: 'hidden',
          cursor: 'default',
          display: 'flex',
          alignItems: 'center',
          paddingLeft: '6px',
          boxSizing: 'border-box',
        }}
      >
        {!isTiny && (
          <span
            style={{
              fontSize: '10px',
              fontWeight: 600,
              color: approvalColor,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {approvalName}
          </span>
        )}
      </div>
    );
  }

  return (
    <React.Fragment>
      <div
        draggable={false}
        data-task-bar="true"
        data-task-id={task.id}
        onMouseDown={(e) => {
          if (e.button === 0) {
            e.preventDefault();
            if (isSplitMode || isCompactMode) return;
            onMouseDownMove(e, task, 'move');
          }
        }}
        onContextMenu={onContextMenu}
        onClick={(e) => {
          if (isSplitMode) {
            onClick(e, task);
          } else {
            e.stopPropagation();
            onSelect?.(task.id, e.shiftKey || e.ctrlKey || e.metaKey);
          }
        }}
        onMouseMove={(e) => onMouseMove(e, task)}
        onMouseEnter={(e) => onMouseEnter(e, task)}
        onMouseLeave={onMouseLeave}
        className={dynamicStyle.className}
        style={{
          ...dynamicStyle.style,
          transform: `translate3d(${displayLeft}px, ${displayTop}px, 0) scale(${isInteracting ? 1.02 : 1})`,
          transformOrigin,
          width: `${totalWidth}px`,
          height: `${height}px`,
          pointerEvents: pointerEventsValue,
          willChange: isInteracting ? 'transform, width' : 'auto',
          // zIndex 由 dynamicStyle.style 提供（选中 70 / 交互 60 / 普通 10），已在 getProjectStyles 统一计算
          overflow: 'hidden',
          cursor: isSplitMode ? 'crosshair' : (isDragging ? 'grabbing' : (isCompactMode ? 'default' : 'grab')),
        }}
      >
        {isSplitMode && splitHover?.taskId === task.id && (
          <div
            className="absolute top-0 bottom-0 w-px border-l-2 border-red-500 border-dashed z-50 pointer-events-none"
            style={{ left: splitHover.x }}
          />
        )}

        <div className="absolute top-0 bottom-0 left-0 h-full" style={{ width: `${actualWidth}px`, overflow: 'hidden' }}>
          {!isTiny && (
            <div className={`h-full w-full flex flex-col justify-center ${isCompactMode ? 'px-0.5' : 'px-2'} relative z-10`}>
              <div className={`flex items-center ${isCompactMode ? 'justify-center' : 'gap-2'} w-full`}>
                {(currentTaskHeight >= 20 || isCompactMode) && (
                  <div
                    className="w-2 h-2 rounded-full shrink-0 ring-1 ring-white shadow-sm"
                    title={statusMeta?.name}
                    style={{ backgroundColor: statusColor }}
                  />
                )}
                {!isCompactMode && currentTaskHeight >= 24 && (
                  <span className="font-bold truncate leading-tight text-xs flex-1" style={{ fontSize: Math.max(9, Math.min(12, currentTaskHeight * 0.4)) }}>
                    {task.name}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* 多段时间序角标：按 startAt 升序的「第几段/共几段」，太矮/太窄/紧凑模式隐藏 */}
          {(task.unitSpanCount ?? 0) >= MULTI_SPAN_MIN_COUNT && !isTiny && !isCompactMode && currentTaskHeight >= 24 && (
            <span className="absolute top-0.5 right-1.5 text-[9px] font-bold opacity-40 pointer-events-none select-none z-10">
              {(task.unitSpanIndex ?? 0) + 1}/{task.unitSpanCount}
            </span>
          )}

        </div>

        {abnormalWidth > 1 && !isInteracting && (
          <div
            className="absolute top-0 bottom-0 right-0 border-l border-rose-500/20 z-0 bg-rose-500/10"
            style={{
              width: `${abnormalWidth}px`,
              backgroundImage: 'linear-gradient(45deg,rgba(244,63,94,0.15) 25%,transparent 25%,transparent 50%,rgba(244,63,94,0.15) 50%,rgba(244,63,94,0.15) 75%,transparent 75%,transparent)',
              backgroundSize: '6px 6px',
            }}
            title={`异常耗时: ${(task.abnormalDuration ?? 0)}天`}
          >
            {abnormalWidth > 20 && currentTaskHeight >= 24 && !isCompactMode && (
              <div className="flex items-center justify-center h-full">
                <AlertTriangle size={Math.min(12, currentTaskHeight * 0.4)} className="text-rose-400/80" />
              </div>
            )}
          </div>
        )}

        {/* 左侧 Resize 手柄：默认完全隐形，仅在 hover 任务条时浮出，避免与左色条视觉打架 */}
        <div
          onMouseDown={(e) => {
            if (e.button === 0) {
              e.preventDefault();
              if (isSplitMode || isCompactMode) return;
              onMouseDownMove(e, task, 'resize-left');
            }
          }}
          className={`absolute left-0 top-0 bottom-0 w-3 flex items-center justify-center group/resize-left z-50 ${isSplitMode ? 'cursor-crosshair' : 'cursor-col-resize'}`}
        >
          {!isSplitMode && !isCompactMode && (
            <div className="w-1 h-4 rounded-full bg-black/20 opacity-0 group-hover/task:opacity-60 group-hover/resize-left:!opacity-100 transition-opacity duration-150" />
          )}
        </div>

        {/* 右侧 Resize 手柄：默认完全隐形，仅在 hover 任务条时浮出 */}
        <div
          onMouseDown={(e) => {
            if (e.button === 0) {
              e.preventDefault();
              if (isSplitMode || isCompactMode) return;
              onMouseDownMove(e, task, 'resize');
            }
          }}
          className={`absolute right-0 top-0 bottom-0 w-3 flex items-center justify-center group/resize z-50 ${isSplitMode ? 'cursor-crosshair' : 'cursor-col-resize'}`}
        >
          {!isSplitMode && !isCompactMode && (
            <div className="w-1 h-4 rounded-full bg-black/20 opacity-0 group-hover/task:opacity-60 group-hover/resize:!opacity-100 transition-opacity duration-150" />
          )}
        </div>
      </div>
    </React.Fragment>
  );
}

/**
 * 自定义 memo 对比器：
 *   - 不比较 callback 函数（拖动期间用户不会去点别的，stale closure 影响为零）
 *   - 用 value-equality 对比 layout / style，因 TimelineRow 每帧都重建这些对象
 *   - 关键：拖动时仅"被拖动那条"会真正进入比较失败 → 其他条全部 skip 重渲染
 */
function arePropsEqual(prev: TimelineTaskBarProps, next: TimelineTaskBarProps): boolean {
  // 任务标识 + 关键基础数据
  if (prev.task !== next.task) return false;
  if (prev.isInteracting !== next.isInteracting) return false;
  if (prev.isDragging !== next.isDragging) return false;
  if (prev.isResizing !== next.isResizing) return false;
  if (prev.isResizingLeft !== next.isResizingLeft) return false;
  if (prev.isCompactMode !== next.isCompactMode) return false;
  if (prev.isSplitMode !== next.isSplitMode) return false;
  if (prev.isTiny !== next.isTiny) return false;
  if (prev.colWidth !== next.colWidth) return false;
  if (prev.currentTaskHeight !== next.currentTaskHeight) return false;
  if (prev.statusColor !== next.statusColor) return false;
  if (prev.statusMeta?.color !== next.statusMeta?.color) return false;
  if (prev.statusMeta?.name !== next.statusMeta?.name) return false;

  // drag / resize 偏移只对真正在交互的那条 task bar 有视觉效果
  // 关键修复：拖动时 Timeline 把 currentDragX/Y 同时下发给整行所有 task bar，
  //         若无下面 isXXX 守卫，未被拖的兄弟 bar 会跟着每帧重渲染 → "一抽一抽"
  const dragMoved = prev.currentDragX !== next.currentDragX || prev.currentDragY !== next.currentDragY;
  if (dragMoved && (next.isDragging || prev.isDragging)) return false;
  const resizeMoved = prev.currentDragX !== next.currentDragX;
  if (resizeMoved && (next.isResizing || prev.isResizing || next.isResizingLeft || prev.isResizingLeft)) return false;

  // layout 按值对比，避免引用变化误伤
  const pl = prev.layout;
  const nl = next.layout;
  if (
    pl.left !== nl.left ||
    pl.top !== nl.top ||
    pl.height !== nl.height ||
    pl.totalWidth !== nl.totalWidth ||
    pl.actualWidth !== nl.actualWidth ||
    pl.abnormalWidth !== nl.abnormalWidth
  ) {
    return false;
  }

  // dynamicStyle 只比真正影响视觉的少数字段
  const ps = prev.dynamicStyle.style;
  const ns = next.dynamicStyle.style;
  if (
    ps.backgroundColor !== ns.backgroundColor ||
    ps.border !== ns.border ||
    ps.boxShadow !== ns.boxShadow ||
    ps.color !== ns.color ||
    ps.zIndex !== ns.zIndex ||
    prev.dynamicStyle.className !== next.dynamicStyle.className
  ) {
    return false;
  }

  // splitHover 仅关心是否落在当前 task
  const prevHits = prev.splitHover?.taskId === prev.task.id;
  const nextHits = next.splitHover?.taskId === next.task.id;
  if (prevHits !== nextHits) return false;
  if (nextHits && prev.splitHover?.x !== next.splitHover?.x) return false;

  return true;
}

export const TimelineTaskBar = React.memo(TimelineTaskBarImpl, arePropsEqual);
