/**
 * 镜头库 → 时间线 拖放排期机制（最小原型）
 * 职责：从右侧资产库面板拖出一个 unit，跨到时间线行上松手即排一段时间
 * 机制 vs 策略：本 hook 只提供「拖拽手势 + 落点换算 + ghost 预览」机制；
 *   落点写入策略（onAddTimeSpan）由外部注入，时间编码沿用 handleRowClick 的半天→1天公式
 * 坐标系：与现有拖拽体系同源——hit-test 走 [data-row-id]，横向换算复用 renderDragOffset/BUFFER_DAYS
 * 暂不覆盖（后续迭代）：边缘自动滚动、多缩放档吸附、节假日裁剪
 */
import { useCallback, useRef, useState } from 'react';
import { addDays } from 'date-fns';
import { encodeStartFromHalfDay, encodeEndFromHalfDay } from '@/shared/time';
import { formatLocalISO, diffInDaysRaw } from '../utils';
import { BUFFER_DAYS, SIDEBAR_WIDTH, ROW_PADDING } from '../constants';
import type { AssignableUnit } from '../types';

/** 拖放期间从父组件实时读取的渲染基准（经 latestDataRef 透传，保证最新值） */
export interface AssetDragContext {
  colWidth: number;
  renderDragOffset: number;
  dates: Date[];
  timelineStart: Date;
  currentTaskHeight: number;
}

/** 时间线 ghost 预览状态（与 Timeline.ghostTask 同构） */
interface GhostState {
  rowId: string;
  date: Date;
  left: number;
  top: number;
  width: number;
  height: number;
}

interface UseTimelineAssetDragParams {
  /** 读取最新渲染基准（建议返回 latestDataRef.current 的子集） */
  getContext: () => AssetDragContext;
  /** 设置 / 清空时间线 ghost 预览（复用 Timeline.setGhostTask） */
  setGhost: (ghost: GhostState | null) => void;
  /** 落点写入：startAt/endAt 为完整 ISO（与 SpanAssignDialog 同走 shared/time codec） */
  onDrop: (unitId: string, startAt: string, endAt: string) => void;
}

/** 落点解析结果：缓存到 ref，松手时消费 */
interface PendingDrop {
  rowId: string;
  date: Date;
  isAfternoon: boolean;
}

export function useTimelineAssetDrag({ getContext, setGhost, onDrop }: UseTimelineAssetDragParams) {
  // 当前被拖拽的 unit（低频：起拖 / 松手各一次），用于跟随浮标展示
  const [draggingUnit, setDraggingUnit] = useState<AssignableUnit | null>(null);
  const draggingUnitRef = useRef<AssignableUnit | null>(null);
  const pendingDropRef = useRef<PendingDrop | null>(null);
  // 跟随鼠标的浮标 DOM：ref 直改 transform，不进 React state（沿用 hover cursor 的直改风格）
  const overlayRef = useRef<HTMLDivElement | null>(null);

  /** 把 viewport 坐标换算成「落在哪一行 + 哪个半天」，并刷新 ghost 预览 */
  const resolveDropPoint = useCallback((clientX: number, clientY: number) => {
    const el = document.elementFromPoint(clientX, clientY);
    const rowEl = el ? (el.closest('[data-row-id]') as HTMLElement | null) : null;
    if (!rowEl) {
      pendingDropRef.current = null;
      setGhost(null);
      return;
    }
    const rowId = rowEl.getAttribute('data-row-id');
    if (!rowId) {
      pendingDropRef.current = null;
      setGhost(null);
      return;
    }

    const { colWidth, renderDragOffset, dates, timelineStart, currentTaskHeight } = getContext();
    const rect = rowEl.getBoundingClientRect();
    // 右侧时间区起点 = 行左缘 + 左侧 sticky 信息列宽
    const areaX = clientX - rect.left - SIDEBAR_WIDTH;
    if (areaX < 0) {
      pendingDropRef.current = null;
      setGhost(null);
      return;
    }

    // 横向换算：与 handleRowClick 同一套公式（像素 → 半天 → 日期）
    const visualOffset = -(BUFFER_DAYS * colWidth) + renderDragOffset;
    const pixelOffsetFromStart = areaX - visualOffset;
    const halfDayIndex = Math.round((pixelOffsetFromStart / colWidth) * 2);
    const dateIndex = Math.floor(halfDayIndex / 2);
    const isAfternoon = halfDayIndex % 2 === 1;

    if (dateIndex < 0 || dateIndex >= dates.length) {
      pendingDropRef.current = null;
      setGhost(null);
      return;
    }

    const date = new Date(dates[dateIndex]);
    date.setHours(isAfternoon ? 12 : 0, 0, 0, 0);

    // 内容坐标：与任务条 left 同源（diffInDaysRaw * colWidth），半天 → 0.5 列偏移
    const left = diffInDaysRaw(date, timelineStart) * colWidth;
    pendingDropRef.current = { rowId, date, isAfternoon };
    setGhost({
      rowId,
      date,
      left,
      top: ROW_PADDING,
      width: colWidth, // 默认 1 天跨度
      height: currentTaskHeight,
    });
  }, [getContext, setGhost]);

  const handleMove = useCallback((e: MouseEvent) => {
    // 浮标跟随鼠标（ref 直改，不触发重渲）
    if (overlayRef.current) {
      overlayRef.current.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 12}px)`;
    }
    resolveDropPoint(e.clientX, e.clientY);
  }, [resolveDropPoint]);

  const handleUp = useCallback(() => {
    window.removeEventListener('mousemove', handleMove);
    window.removeEventListener('mouseup', handleUp);
    document.body.style.cursor = '';

    const pending = pendingDropRef.current;
    const unit = draggingUnitRef.current;
    if (pending && unit) {
      // 时间编码：复用 handleRowClick 的半天 → 1 天跨度
      // 上午起 → 当天下午；下午起 → 次日上午（均为 1 个工作日）
      const startStr = formatLocalISO(pending.date).slice(0, 10);
      const endRaw = pending.isAfternoon ? addDays(pending.date, 1) : pending.date;
      const endStr = formatLocalISO(endRaw).slice(0, 10);
      let startHalf: 'AM' | 'PM' = 'AM';
      let endHalf: 'AM' | 'PM' = 'PM';
      if (pending.isAfternoon) {
        startHalf = 'PM';
        endHalf = 'AM';
      }
      onDrop(unit.unitId, encodeStartFromHalfDay(startStr, startHalf), encodeEndFromHalfDay(endStr, endHalf));
    }

    pendingDropRef.current = null;
    draggingUnitRef.current = null;
    setDraggingUnit(null);
    setGhost(null);
  }, [handleMove, onDrop, setGhost]);

  /** 面板项 mousedown 调用：发起一次拖放 */
  const startDrag = useCallback((unit: AssignableUnit, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    draggingUnitRef.current = unit;
    setDraggingUnit(unit);
    pendingDropRef.current = null;
    document.body.style.cursor = 'grabbing';
    if (overlayRef.current) {
      overlayRef.current.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 12}px)`;
    }
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
  }, [handleMove, handleUp]);

  return { startDrag, draggingUnit, overlayRef };
}
