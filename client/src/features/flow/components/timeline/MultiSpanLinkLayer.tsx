/**
 * 段间连接线层（ADR-0009 v1.1 增强）
 * 职责：同一任务（unit）的相邻时间段之间画派生色虚线桥——前段右缘中点直连后段左缘中点；
 *       拖拽/缩放进行中时，端点几何复刻 bar 的实时偏移，连线逐帧跟随，不再整组隐藏
 * 场景：TimelineRow 的 transform 平移层内、bars 之前渲染；随平移/缩放/拖拽自动跟随
 * 可替换性：纯展示 SVG overlay，pointer-events 穿透，删除本组件即回到无连线形态
 */
import React from 'react';
import { parseISO } from '@/shared/constants';
import type { Project } from '@/shared/types';
import type { Task } from './types';
import { getTaskStartOffsetDays, computeBarVertical } from './utils';
import { getUnitDerivedTheme, toRgba, MULTI_SPAN_MIN_COUNT } from './styleHelpers';
import { type LinkStyle } from './constants';
import { buildSpanLinkPath } from './spanLinkPath';

/** 连接线描边透明度（与 bar 底色 alpha 0.28 拉开层次，弱于描边 hover） */
const LINK_STROKE_ALPHA = 0.55;
const LINK_STROKE_WIDTH = 1.5;
const LINK_STROKE_DASH = '5 4';
/** bar 最小宽度系数（与 TimelineRow resize 钳制同源：colWidth * 0.5） */
const MIN_BAR_WIDTH_RATIO = 0.5;

export interface MultiSpanLinkLayerProps {
  /** 该行全量 task（含单段，内部自行筛多段） */
  tasks: Task[];
  timelineStart: Date;
  colWidth: number;
  isCompactMode: boolean;
  currentTaskHeight: number;
  getProject: (id: string) => Project | undefined;
  /** 交互态实时偏移（与 bar 同源）：连线端点据此逐帧跟随拖拽/缩放中的段 */
  draggingTaskId: string | null;
  resizingTaskId: string | null;
  resizingLeftTaskId: string | null;
  currentDragX: number;
  currentDragY: number;
  /** 多选拖拽集合：与 TimelineRow 的 isMultiDrag 判定同源，整组段同步平移 */
  selectedTaskIds?: Set<string>;
  /** 连接线样式（个人配置注入）：直线/贝塞尔/正交折线 */
  linkStyle: LinkStyle;
}

interface LinkSegment {
  key: string;
  /** 已按 linkStyle 构造好的 SVG path d */
  d: string;
  stroke: string;
}

/** 交互偏移上下文：computeBarGeometry 据此复刻 bar 的实时位移 */
interface InteractionContext {
  timelineStart: Date;
  colWidth: number;
  isCompactMode: boolean;
  currentTaskHeight: number;
  draggingTaskId: string | null;
  resizingTaskId: string | null;
  resizingLeftTaskId: string | null;
  currentDragX: number;
  currentDragY: number;
  selectedTaskIds?: Set<string>;
}

/** 判断某段是否处于 move 拖拽中（含多选整组拖拽，与 TimelineRow 判定同源） */
function isTaskDragging(
  task: Task,
  draggingTaskId: string | null,
  selectedTaskIds?: Set<string>,
): boolean {
  if (draggingTaskId === null) {
    return false;
  }
  if (task.id === draggingTaskId) {
    return true;
  }
  // 多选拖拽：主拖拽段与本段都在选中集合内、且选中数 > 1 时整组跟随
  const draggingSelected = selectedTaskIds?.has(draggingTaskId) ?? false;
  const multiSelected = (selectedTaskIds?.size ?? 0) > 1;
  const taskSelected = selectedTaskIds?.has(task.id) ?? false;
  if (draggingSelected && multiSelected && taskSelected) {
    return true;
  }
  return false;
}

/**
 * 计算一条 bar 的视觉几何（左右缘 + 垂直中点），含交互态实时偏移
 * 职责：连线端点必须落在 bar 的视觉边缘上，故偏移公式与 TimelineTaskBar 的 displayLeft/displayTop 同源
 *   - move 拖拽：左右缘 +dragX、中点 +dragY（整体平移）
 *   - 右缩放：左缘不动，右缘随 dragX 伸缩
 *   - 左缩放：右缘钉死，左缘随 dragX 走
 */
function computeBarGeometry(
  task: Task,
  ctx: InteractionContext,
): { left: number; right: number; centerY: number } {
  const baseLeft = getTaskStartOffsetDays(task.startDate, ctx.timelineStart) * ctx.colWidth;
  const abnormalWidth = (task.abnormalDuration || 0) * ctx.colWidth;
  const baseTotalWidth = (task.duration + (task.abnormalDuration || 0)) * ctx.colWidth;
  const minWidth = ctx.colWidth * MIN_BAR_WIDTH_RATIO;

  let left = baseLeft;
  let right = baseLeft + baseTotalWidth;
  let offsetY = 0;

  const dragging = isTaskDragging(task, ctx.draggingTaskId, ctx.selectedTaskIds);
  const resizing = ctx.resizingTaskId === task.id;
  const resizingLeft = ctx.resizingLeftTaskId === task.id;

  if (dragging) {
    left = baseLeft + ctx.currentDragX;
    right = baseLeft + baseTotalWidth + ctx.currentDragX;
    offsetY = ctx.currentDragY;
  } else if (resizing) {
    // 右缩放：右缘 = 左缘 + 钳制后总宽
    right = baseLeft + Math.max(minWidth, baseTotalWidth + ctx.currentDragX);
  } else if (resizingLeft) {
    // 左缩放：左缘跟 dragX 走、actualWidth 反向钳制，右缘恒定
    const baseActualWidth = task.duration * ctx.colWidth;
    const newActualWidth = Math.max(minWidth, baseActualWidth - ctx.currentDragX);
    left = baseLeft + ctx.currentDragX;
    right = left + newActualWidth + abnormalWidth;
  }

  const vert = computeBarVertical(ctx.isCompactMode, ctx.currentTaskHeight, task.laneIndex || 0);
  const centerY = vert.top + vert.height / 2 + offsetY;
  return { left, right, centerY };
}

export const MultiSpanLinkLayer: React.FC<MultiSpanLinkLayerProps> = ({
  tasks,
  timelineStart,
  colWidth,
  isCompactMode,
  currentTaskHeight,
  getProject,
  draggingTaskId,
  resizingTaskId,
  resizingLeftTaskId,
  currentDragX,
  currentDragY,
  selectedTaskIds,
  linkStyle,
}) => {
  // 按 unitId 分组多段 bar（≥2 段且身份字段齐全）
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    if ((task.unitSpanCount ?? 0) < MULTI_SPAN_MIN_COUNT) continue;
    if (!task.unitId || !task.spanId || !task.startDate) continue;
    const existing = groups.get(task.unitId);
    if (existing) {
      existing.push(task);
    } else {
      groups.set(task.unitId, [task]);
    }
  }
  if (groups.size === 0) {
    return null;
  }

  const ctx: InteractionContext = {
    timelineStart,
    colWidth,
    isCompactMode,
    currentTaskHeight,
    draggingTaskId,
    resizingTaskId,
    resizingLeftTaskId,
    currentDragX,
    currentDragY,
    selectedTaskIds,
  };
  const segments: LinkSegment[] = [];

  for (const [unitId, groupTasks] of groups) {
    // 行内只投影出 1 段（其余段被过滤/在别处）时无相邻对可连
    if (groupTasks.length < 2) continue;

    const ordered = [...groupTasks].sort(
      (a, b) => (a.unitSpanIndex ?? 0) - (b.unitSpanIndex ?? 0),
    );
    const project = getProject(ordered[0].projectId || '');
    const derivedTheme = getUnitDerivedTheme(project?.colorTheme, unitId);
    const stroke = toRgba(derivedTheme, LINK_STROKE_ALPHA);

    for (let i = 0; i < ordered.length - 1; i++) {
      const prev = ordered[i];
      const next = ordered[i + 1];
      const prevGeo = computeBarGeometry(prev, ctx);
      const nextGeo = computeBarGeometry(next, ctx);
      // 贴合/重叠的相邻段不画线，避免穿模（用含交互偏移的视觉几何判定）
      if (nextGeo.left - prevGeo.right <= 0) continue;
      // 端点 → path d：样式由策略表注入（机制/策略分离）
      const d = buildSpanLinkPath(linkStyle, {
        x1: prevGeo.right,
        y1: prevGeo.centerY,
        x2: nextGeo.left,
        y2: nextGeo.centerY,
      });
      segments.push({ key: `${prev.id}->${next.id}`, d, stroke });
    }
  }

  if (segments.length === 0) {
    return null;
  }

  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none"
      style={{ overflow: 'visible' }}
      aria-hidden="true"
    >
      {segments.map((seg) => (
        <path
          key={seg.key}
          d={seg.d}
          fill="none"
          stroke={seg.stroke}
          strokeWidth={LINK_STROKE_WIDTH}
          strokeDasharray={LINK_STROKE_DASH}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
};
