/**
 * AdFlowGantt
 * 职责：AdFlow 简版甘特（一任务一行 / 拖拽 / 缩放 / 行重排 / 标签 drop / 撤销）
 * 场景：替代旧 iframe 的核心可视化
 * 可替换性：本组件只接收 currentProject + tags + 配色，无外部副作用；
 *           所有 mutation 走 Provider，所有日期换算走 utils/dateMath
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { v4 } from 'uuid';
import { UnfoldHorizontal, UnfoldVertical } from 'lucide-react';
import { useAdFlow } from '../AdFlowProvider';
import { useGanttLayout } from '../hooks/useGanttLayout';
import { useTaskDrag } from '../hooks/useTaskDrag';
import { useMarkerDrag } from '../hooks/useMarkerDrag';
import { useRowDrag } from '../hooks/useRowDrag';
import { useGanttPan } from '../hooks/useGanttPan';
import { hexToRgba, resolveTaskColors } from '../utils/taskColors';
import { ZoomShelf, type ZoomSliderConfig } from '@/shared/components/ZoomShelf';
import {
  ADFLOW_DEFAULT_COLOR_THEME,
  ADFLOW_DEFAULT_PROJECT_TYPE,
  ADFLOW_GANTT_DEFAULT,
  ADFLOW_ZOOM_DEFAULT,
  ADFLOW_ZOOM_LIMITS,
  ADFLOW_ZOOM_PRESET,
  buildPhaseConfig,
  codeLabel,
} from '../constants';
import { addDays, diffDays, parseIsoDate, toIsoDate } from '../utils/dateMath';
import type { AdFlowTask } from '@/shared/types/adflow';


// layout常量
const date_height: number = 30; // 任务条高度




interface AdFlowGanttProps {
  onEditTask: (taskId: string) => void;
  onCreateMarker: (defaultDate: string) => void;
  onEditMarker: (markerId: string) => void;
  onCreateProject: () => void;
}

interface OptimisticPatch {
  startAt: string;
  endAt: string;
}

// 计算行重排后的目标 rowOrder 列表
function computeRowOrderBatch(
  tasks: AdFlowTask[],
  draggedId: string,
  targetId: string,
  insertBefore: boolean,
): Array<{ id: string; rowOrder: number }> {
  const ordered = [...tasks].sort((a, b) => (a.rowOrder ?? 0) - (b.rowOrder ?? 0));
  const remaining = ordered.filter((t) => t.id !== draggedId);
  const targetIdx = remaining.findIndex((t) => t.id === targetId);
  if (targetIdx === -1) return [];
  const insertAt = insertBefore ? targetIdx : targetIdx + 1;
  const dragged = ordered.find((t) => t.id === draggedId);
  if (!dragged) return [];
  remaining.splice(insertAt, 0, dragged);
  return remaining.map((t, idx) => ({ id: t.id, rowOrder: idx }));
}

// 缩放值夹紧到区间（保留两位小数，规避浮点累积漂移）
function clampZoom(min: number, max: number, value: number): number {
  return Math.max(min, Math.min(max, Number(value.toFixed(2))));
}

export function AdFlowGantt({
  onEditTask,
  onCreateMarker,
  onEditMarker,
  onCreateProject,
}: AdFlowGanttProps) {
  const {
    projects,
    currentProject,
    currentProjectId,
    isProjectLoading,
    tags,
    updateTask,
    batchUpdateTasks,
    createTask,
    removeTask,
    updateMarker,
    recordMutation,
  } = useAdFlow();

  // 在已有行追加一条时间条：复用 rowGroupId（或生成新 uuid 并先打给现有 task）
  const handleAddToGroup = useCallback(
    async (firstTask: AdFlowTask, groupKey: string) => {
      if (!currentProject) return;
      let rowGroupId = firstTask.rowGroupId;
      if (!rowGroupId) {
        // 独占行首次扩展：生成新 uuid，先给现有 task 打上
        rowGroupId = v4();
        await updateTask(firstTask.id, { rowGroupId });
      }
      // 默认日期：项目起始 ~ 起始+3天（在项目范围内）
      const projStart = parseIsoDate(currentProject.startDate);
      const projEnd = parseIsoDate(currentProject.endDate);
      const defaultStart = projStart > new Date() ? projStart : new Date();
      const defaultEnd = addDays(defaultStart, 2) > projEnd ? projEnd : addDays(defaultStart, 2);
      const created = await createTask({
        tagId: firstTask.tagId,
        startAt: toIsoDate(defaultStart),
        endAt: toIsoDate(defaultEnd),
        rowGroupId,
        rowOrder: firstTask.rowOrder,
      });
      recordMutation({
        label: '追加同行任务',
        forward: async () => { await createTask({ ...created, id: created.id }); },
        inverse: async () => { await removeTask(created.id); },
      });
      onEditTask(created.id);
    },
    [currentProject, updateTask, createTask, removeTask, recordMutation, onEditTask],
  );

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  // 布局参数用 ref 桥接，避免在 useEffect 中早于 layout 声明使用
  const layoutRef = useRef<{ dayWidth: number; labelWidth: number }>({
    dayWidth: 0,
    labelWidth: 0,
  });

  // 「跳到今天」全局事件：useAdFlowHotkeys (T 键) 派发，由甘特滚动到红线位置
  useEffect(() => {
    const onScrollToToday = () => {
      const sc = scrollContainerRef.current;
      if (!sc) return;
      if (!currentProject) return;
      const start = parseIsoDate(currentProject.startDate);
      const today = new Date();
      const end = parseIsoDate(currentProject.endDate);
      if (today < start || today > end) return;
      const { dayWidth: dw, labelWidth: lw } = layoutRef.current;
      if (dw <= 0) return;
      // 居中：以当天格子的中点为基准减去半个视口
      const leftPx = lw + diffDays(today, start) * dw + dw / 2 - sc.clientWidth / 2;
      sc.scrollTo({ left: Math.max(0, leftPx), behavior: 'smooth' });
    };
    window.addEventListener('adflow:scroll-to-today', onScrollToToday);
    return () => window.removeEventListener('adflow:scroll-to-today', onScrollToToday);
  }, [currentProject]);

  // 监听快捷键删除事件（Delete）：删除当前选中任务，含撤销栈
  useEffect(() => {
    const onDelete = async () => {
      // 通过闭包读最新的 selectedTaskId（useRef 兜底）
      const id = selectedTaskIdRef.current;
      if (!id) return;
      const t = currentProject?.tasks.find((x) => x.id === id);
      if (!t) return;
      const snapshot = {
        id: t.id,
        tagId: t.tagId,
        startAt: t.startAt,
        endAt: t.endAt,
        ownerName: t.ownerName,
        ownerUserId: t.ownerUserId,
        rowOrder: t.rowOrder,
        note: t.note,
      };
      try {
        await removeTask(t.id);
        recordMutation({
          label: '删除任务（快捷键）',
          forward: async () => {
            await removeTask(snapshot.id);
          },
          inverse: async () => {
            await createTask(snapshot);
          },
        });
      } catch (err) {
        console.error('[AdFlow] 快捷键删除失败', err);
      }
    };
    window.addEventListener('adflow:delete-selected-task', onDelete);
    return () => window.removeEventListener('adflow:delete-selected-task', onDelete);
  }, [currentProject, removeTask, createTask, recordMutation]);

  // 乐观补丁：拖拽中的任务起止日临时覆盖（仅本地）
  const [patches, setPatches] = useState<Record<string, OptimisticPatch>>({});
  // 乐观补丁：拖拽中的 marker 日期临时覆盖（id → YYYY-MM-DD，仅本地）
  const [markerPatches, setMarkerPatches] = useState<Record<string, string>>({});
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const selectedTaskIdRef = useRef<string | null>(null);
  selectedTaskIdRef.current = selectedTaskId;

  // 视图缩放（横向时间密度 / 纵向行高），1 = 自适应基准；仅视图态，不落库
  const [zoom, setZoom] = useState<{ horizontal: number; vertical: number }>(
    ADFLOW_ZOOM_DEFAULT,
  );

  // 滚轮缩放：Alt+滚轮 横向时间轴，Shift+滚轮 纵向行高（对齐 flow 时间线）
  // 需 passive:false 才能 preventDefault 阻断默认滚动
  // 依赖用 currentProject?.id（详情到达才有值）而非 currentProjectId（详情前就已设）：
  //   后者在占位渲染阶段 scrollContainer 尚未挂载，effect 早跑且不重跑 → 监听挂不上
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.altKey) {
        e.preventDefault();
        const { min, max, step } = ADFLOW_ZOOM_LIMITS.horizontal;
        let delta: number = step;
        if (e.deltaY > 0) delta = -step;
        setZoom((prev) => ({
          ...prev,
          horizontal: clampZoom(min, max, prev.horizontal + delta),
        }));
      } else if (e.shiftKey) {
        e.preventDefault();
        const { min, max, step } = ADFLOW_ZOOM_LIMITS.vertical;
        // Shift 按下时部分浏览器把 deltaY 映射到 deltaX，取非零者
        let scroll = e.deltaX;
        if (e.deltaY !== 0) scroll = e.deltaY;
        let delta: number = step;
        if (scroll > 0) delta = -step;
        setZoom((prev) => ({
          ...prev,
          vertical: clampZoom(min, max, prev.vertical + delta),
        }));
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [currentProject?.id]);

  // 项目变化时清空补丁
  useEffect(() => {
    setPatches({});
    setMarkerPatches({});
    setSelectedTaskId(null);
  }, [currentProject?.id]);

  const projectType = currentProject?.projectType ?? ADFLOW_DEFAULT_PROJECT_TYPE;
  const colorTheme = currentProject?.colorTheme ?? ADFLOW_DEFAULT_COLOR_THEME;

  const phaseConfig = useMemo(
    () => buildPhaseConfig(colorTheme, projectType),
    [colorTheme, projectType],
  );

  // 合并补丁后的任务列表（按 rowOrder 排序）
  const effectiveTasks = useMemo<AdFlowTask[]>(() => {
    const raw = currentProject?.tasks ?? [];
    return raw
      .map((task) => {
        const patch = patches[task.id];
        if (!patch) return task;
        return { ...task, startAt: patch.startAt, endAt: patch.endAt };
      })
      .sort((a, b) => (a.rowOrder ?? 0) - (b.rowOrder ?? 0));
  }, [currentProject?.tasks, patches]);

  // 合并补丁后的 marker 列表（拖拽中用乐观日期覆盖 markerDate）
  const effectiveMarkers = useMemo(() => {
    const raw = currentProject?.markers ?? [];
    return raw.map((marker) => {
      const nextDate = markerPatches[marker.id];
      if (!nextDate) return marker;
      return { ...marker, markerDate: nextDate };
    });
  }, [currentProject?.markers, markerPatches]);

  // 布局参数（useGanttLayout 返回 callback ref，保证条件渲染切换时也能正确挂载 Observer）
  const { layout, containerRef } = useGanttLayout({
    projectStart: currentProject?.startDate ?? new Date().toISOString(),
    projectEnd:
      currentProject?.endDate ??
      new Date(Date.now() + 60 * 86400000).toISOString(),
    taskCount: effectiveTasks.length,
    labelWidth: ADFLOW_GANTT_DEFAULT.labelWidth,
    zoom,
  });
  // 同步到 ref 供快捷键 / 全局事件使用（避免闭包闯不到最新值）
  layoutRef.current = { dayWidth: layout.dayWidth, labelWidth: layout.labelWidth };

  // 任务拖拽
  const taskDrag = useTaskDrag({
    dayWidth: layout.dayWidth,
    projectStart: currentProject?.startDate ?? '',
    projectEnd: currentProject?.endDate ?? '',
    tasks: effectiveTasks,
    onOptimisticPatch: (taskId, patch) => {
      setPatches((prev) => ({ ...prev, [taskId]: patch }));
    },
    onCommit: async (taskId, next, prev) => {
      try {
        await updateTask(taskId, { startAt: next.startAt, endAt: next.endAt });
        recordMutation({
          label: '调整任务时间',
          forward: async () => {
            await updateTask(taskId, { startAt: next.startAt, endAt: next.endAt });
          },
          inverse: async () => {
            await updateTask(taskId, { startAt: prev.startAt, endAt: prev.endAt });
          },
        });
      } catch (err) {
        console.error('[AdFlow] 提交任务变更失败', err);
      } finally {
        // 落库成功 → currentProject.tasks 已更新，可以清掉补丁
        setPatches((prev) => {
          const next = { ...prev };
          delete next[taskId];
          return next;
        });
      }
    },
  });

  // 标记拖拽（横向改日期；原地点击仍开编辑弹窗）
  const markerDrag = useMarkerDrag({
    dayWidth: layout.dayWidth,
    projectStart: currentProject?.startDate ?? '',
    projectEnd: currentProject?.endDate ?? '',
    markers: effectiveMarkers,
    onOptimisticPatch: (markerId, markerDate) => {
      setMarkerPatches((prev) => ({ ...prev, [markerId]: markerDate }));
    },
    onClick: onEditMarker,
    onCommit: async (markerId, nextDate, prevDate) => {
      try {
        await updateMarker(markerId, { markerDate: nextDate });
        recordMutation({
          label: '调整标记日期',
          forward: async () => {
            await updateMarker(markerId, { markerDate: nextDate });
          },
          inverse: async () => {
            await updateMarker(markerId, { markerDate: prevDate });
          },
        });
      } catch (err) {
        console.error('[AdFlow] 提交标记日期失败', err);
      } finally {
        // 落库成功 → currentProject.markers 已更新，清掉补丁
        setMarkerPatches((prev) => {
          const next = { ...prev };
          delete next[markerId];
          return next;
        });
      }
    },
  });

  // 行重排
  const rowDrag = useRowDrag({
    containerRef: scrollContainerRef,
    onReorder: async (draggedId, targetId, insertBefore) => {
      if (!currentProject) return;
      const batch = computeRowOrderBatch(
        currentProject.tasks,
        draggedId,
        targetId,
        insertBefore,
      );
      if (batch.length === 0) return;
      const prevOrder = currentProject.tasks
        .map((t) => ({ id: t.id, rowOrder: t.rowOrder ?? 0 }));
      try {
        await batchUpdateTasks(batch);
        recordMutation({
          label: '调整任务顺序',
          forward: async () => {
            await batchUpdateTasks(batch);
          },
          inverse: async () => {
            await batchUpdateTasks(prevOrder);
          },
        });
      } catch (err) {
        console.error('[AdFlow] 行重排失败', err);
      }
    },
  });

  // 画布平移：空白区按下拖拽 → 滚动时间线（其余手势已 stopPropagation，互不干扰）
  const pan = useGanttPan({ containerRef: scrollContainerRef });

  // 标签拖入甘特 → 创建任务（含撤销）
  const handleTagDrop = useCallback(
    async (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      const tagId = e.dataTransfer.getData('application/x-adflow-tag');
      if (!tagId || !currentProject) return;
      const gridEl = e.currentTarget;
      const rect = gridEl.getBoundingClientRect();
      // drop 区域包含左侧 labelWidth 标签列，需减去它对齐到实际网格
      const offsetX = e.clientX - rect.left - layout.labelWidth;
      const hoverDay = Math.floor(offsetX / layout.dayWidth);
      // 默认 3 天宽度，鼠标位置作为中心 → 起始日 = hoverDay - 1
      const TASK_DEFAULT_SPAN = 3;
      const startDayIndex = Math.max(
        0,
        Math.min(layout.totalDays - TASK_DEFAULT_SPAN, hoverDay - Math.floor(TASK_DEFAULT_SPAN / 2)),
      );
      const startDate = addDays(layout.viewStart, startDayIndex);
      const endDate = addDays(startDate, TASK_DEFAULT_SPAN - 1);
      const clampedEnd = endDate > layout.viewEnd ? layout.viewEnd : endDate;
      const payload = {
        tagId,
        startAt: toIsoDate(startDate),
        endAt: toIsoDate(clampedEnd),
        rowOrder: currentProject.tasks.length,
      };
      try {
        const created = await createTask(payload);
        recordMutation({
          label: '创建任务',
          forward: async () => {
            // redo：用同一 id 重建（保留 row_order 等元数据）
            await createTask({ ...payload, id: created.id });
          },
          inverse: async () => {
            await removeTask(created.id);
          },
        });
      } catch (err) {
        console.error('[AdFlow] 创建任务失败', err);
      } finally {
        setDropHoverDayIndex(null);
      }
    },
    [currentProject, layout, createTask, removeTask, recordMutation],
  );

  // 拖入标签时高亮目标日列
  const [dropHoverDayIndex, setDropHoverDayIndex] = useState<number | null>(null);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('application/x-adflow-tag')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const rect = e.currentTarget.getBoundingClientRect();
    // 与 handleTagDrop 同步：减去标签列宽 + 居中偏移（鼠标位于 3 天块中心）
    const offsetX = e.clientX - rect.left - layout.labelWidth;
    const hoverDay = Math.floor(offsetX / layout.dayWidth);
    const TASK_DEFAULT_SPAN = 3;
    const startDayIndex = Math.max(
      0,
      Math.min(layout.totalDays - TASK_DEFAULT_SPAN, hoverDay - Math.floor(TASK_DEFAULT_SPAN / 2)),
    );
    setDropHoverDayIndex(startDayIndex);
  };

  const handleDragLeave = () => setDropHoverDayIndex(null);

  // 切项目时不再阻塞渲染：旧甘特保留可见，新数据到达后平滑替换
  // 空态分三种：
  //   1) 详情正在拉取（currentProjectId 已选但 detail 未到）→ 静默占位, 防"新建项目"闪烁
  //   2) 真·无活动项目 → 引导新建
  //   3) 有项目但 currentProjectId 为空（异常态）→ 引导新建兜底
  if (!currentProject) {
    const isFetchingDetail = currentProjectId !== null && isProjectLoading;
    const hasAnyActiveProject = projects.some((p) => p.isActive);
    if (isFetchingDetail || hasAnyActiveProject) {
      // 静默占位 —— 与背景同色, 等待 detail 到达
      return <div className="flex-1 bg-slate-50" />;
    }
    return (
      <div className="flex-1 flex items-center justify-center bg-slate-50">
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-10 py-8 text-center max-w-sm shadow-sm">
          <div className="text-4xl mb-3">📅</div>
          <div className="text-base font-semibold text-slate-700 mb-1">
            还没有项目
          </div>
          <div className="text-xs text-slate-400 mb-5">
            新建一个项目来开始规划广告排期
          </div>
          <button
            type="button"
            onClick={onCreateProject}
            className="px-5 py-2.5 bg-slate-700 text-white rounded-xl text-sm font-medium hover:bg-slate-800 transition-colors"
          >
            + 新建项目
          </button>
        </div>
      </div>
    );
  }

  // ---- 渲染 ----
  const { months, dayWidth, rowHeight, labelWidth, gridWidth, viewStart, viewEnd } = layout;
  const totalWidth = labelWidth + gridWidth;
  const today = new Date();
  const todayInView = today >= viewStart && today <= viewEnd;
  const todayPx = todayInView
    ? labelWidth + diffDays(today, viewStart) * dayWidth + dayWidth / 2
    : -1;

  // 网格竖线渐变：每 dayWidth 一条 1.5px slate-200，铺在各行 grid 区，零 DOM
  const gridLineGradient = `repeating-linear-gradient(to right, transparent 0, transparent ${dayWidth - 1.5}px, #e2e8f0 ${dayWidth - 1.5}px, #e2e8f0 ${dayWidth}px)`;

  // 周末竖带：按 day 索引聚合连续周末段，整块任务区一次性渲染，替代「每行×每天」周末底色 cell
  const weekendBands: Array<{ start: number; end: number }> = [];
  const totalViewDays = diffDays(viewEnd, viewStart) + 1;
  let wkndRunStart = -1;
  for (let d = 0; d < totalViewDays; d++) {
    const dow = addDays(viewStart, d).getDay();
    const isWeekend = dow === 0 || dow === 6;
    if (isWeekend && wkndRunStart === -1) wkndRunStart = d;
    if (!isWeekend && wkndRunStart !== -1) {
      weekendBands.push({ start: wkndRunStart, end: d });
      wkndRunStart = -1;
    }
  }
  if (wkndRunStart !== -1) weekendBands.push({ start: wkndRunStart, end: totalViewDays });

  // 底部缩放工具架配置（机制层 ZoomShelf 注入策略：区间 + 维度图标 + 设值）
  const zoomSliders: ZoomSliderConfig[] = [
    {
      label: '时间缩放',
      icon: <UnfoldHorizontal size={15} />,
      value: zoom.horizontal,
      min: ADFLOW_ZOOM_LIMITS.horizontal.min,
      max: ADFLOW_ZOOM_LIMITS.horizontal.max,
      step: ADFLOW_ZOOM_LIMITS.horizontal.step,
      onChange: (v) => setZoom((prev) => ({ ...prev, horizontal: v })),
    },
    {
      label: '行高缩放',
      icon: <UnfoldVertical size={15} />,
      value: zoom.vertical,
      min: ADFLOW_ZOOM_LIMITS.vertical.min,
      max: ADFLOW_ZOOM_LIMITS.vertical.max,
      step: ADFLOW_ZOOM_LIMITS.vertical.step,
      onChange: (v) => setZoom((prev) => ({ ...prev, vertical: v })),
    },
  ];

  return (
    <div
      ref={containerRef}
      className="flex-1 flex flex-col overflow-hidden min-h-0"
      style={{
        // 轻微渐变背景烘托半透明感（与 flow 一致）
        background:
          'linear-gradient(180deg, rgba(248, 250, 252, 0.6) 0%, rgba(241, 245, 249, 0.4) 100%)',
      }}
    >
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto scrollbar-thin relative"
        onMouseDown={pan.onMouseDown}
        style={{ cursor: pan.isPanning ? 'grabbing' : 'grab' }}
      >
        <div
          style={{ width: totalWidth, minWidth: '100%' }}
          data-adflow-gantt-canvas
        >
          {/* 日期标记行：小棱形 + 9px 标题文字，hover 放大 */}
          <div className="flex bg-white border-b border-slate-100" style={{ height: date_height }}>
            <div
              className="flex-shrink-0 sticky left-0 z-20 flex items-center justify-center bg-white border-r border-slate-200"
              style={{ width: labelWidth, height: date_height }}
            >
              <span className="text-[15px] font-bold text-slate-500 uppercase">日期标记</span>
            </div>
            {/* 高光标记 */}
            <div className="flex-shrink-0 relative" style={{ width: gridWidth, height: date_height }}>
              {effectiveMarkers.map((m) => {
                const md = parseIsoDate(m.markerDate);
                if (md < viewStart || md > viewEnd) return null;
                const centerX = diffDays(md, viewStart) * dayWidth + dayWidth / 2;
                const size = 10;
                const color = m.color || '#dc2626';
                const isDragging = markerDrag.draggingMarkerId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onMouseDown={(e) => markerDrag.startDrag(m.id, e)}
                    title={`${m.label}${m.note ? ` · ${m.note}` : ''}（拖动改日期 / 单击编辑）`}
                    className={`absolute top-1/2 flex items-center gap-1 transition-transform z-10 whitespace-nowrap select-none ${
                      isDragging ? 'cursor-grabbing scale-110' : 'cursor-grab hover:scale-110'
                    }`}
                    style={{
                      // 棱形中心锚定日期格中心（仅按棱形半宽左移），文字靠 gap-1 朝右展开
                      left: centerX,
                      transform: `translate(-${size / 2}px, -50%)`,
                      transformOrigin: 'left center',
                    }}
                    aria-label={m.label}
                  >
                    {/* 棱形 */}
                    <span
                      className="flex-shrink-0 inline-block"
                      style={{
                        width: size,
                        height: size,
                        transform: 'rotate(45deg)',
                        background: color,
                        border: '1.5px solid #fff',
                        boxShadow: '0 1px 2px rgba(0,0,0,0.25)',
                      }}
                    />
                    {/* 标题（9px 极小号，颜色继承自 marker） */}
                    <span
                      className="text-[9px] font-medium leading-none"
                      style={{ color }}
                    >
                      {m.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 月份行（flow 风格 + Liquid Glass：半透明白底 + backdrop-blur）*/}
          <div
            className="flex sticky top-0 z-50 border-b border-surface-border/60"
            style={{
              height: ADFLOW_GANTT_DEFAULT.monthHeaderHeight,
              background: 'rgba(255, 255, 255, 0.75)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
            }}
          >
            <div
              className="flex-shrink-0 sticky left-0 z-[60] border-r border-surface-border/60"
              style={{
                width: labelWidth,
                height: ADFLOW_GANTT_DEFAULT.monthHeaderHeight,
                background: 'rgba(248, 250, 252, 0.85)',
                backdropFilter: 'blur(8px)',
              }}
            />
            <div className="flex-shrink-0 flex relative" style={{ width: gridWidth }}>
              {months.map((m, idx) => {
                const startDayOffset = months.slice(0, idx).reduce((sum, x) => sum + x.days, 0);
                const left = startDayOffset * dayWidth;
                return (
                  <div
                    key={`${m.year}-${m.month}`}
                    className="absolute bottom-1 px-1.5 py-0.5 rounded bg-surface-elevated/80 text-[11px] font-bold text-text-base whitespace-nowrap z-10"
                    style={{ left: left + 4 }}
                  >
                    {m.year}年 {m.month + 1}月
                  </div>
                );
              })}
            </div>
          </div>

          {/* 日期行（flow 风格 + Liquid Glass）*/}
          <div
            className="flex sticky z-50 border-b border-surface-border/60"
            style={{
              top: ADFLOW_GANTT_DEFAULT.monthHeaderHeight,
              height: ADFLOW_GANTT_DEFAULT.dayHeaderHeight,
              background: 'rgba(255, 255, 255, 0.75)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
            }}
          >
            <div
              className="flex-shrink-0 sticky left-0 z-[60] border-r border-surface-border/60"
              style={{
                width: labelWidth,
                height: ADFLOW_GANTT_DEFAULT.dayHeaderHeight,
                background: 'rgba(248, 250, 252, 0.85)',
                backdropFilter: 'blur(8px)',
              }}
            />
            <div className="flex-shrink-0 flex" style={{ width: gridWidth }}>
              {months.map((m) => {
                const cells: ReactNode[] = [];
                // 智能采样策略：dayWidth 越窄，数字密度越稀
                //   ≥25  : 全天显示 + 周名（紧凑）
                //   18-25: 全天显示数字（无周名）
                //   12-18: 每 5 天一个数字（1/6/11/16/21/26）
                //   <12  : 每 10 天一个数字（1/11/21）
                // 1 号始终强制显示并加粗
                const showWeekName = dayWidth >= 25;
                const stride =
                  dayWidth >= 18 ? 1 : dayWidth >= 12 ? 5 : 10;
                for (let d = 1; d <= m.days; d++) {
                  const actualDay = m.startDay + d - 1;
                  const date = new Date(m.year, m.month, actualDay);
                  const dayOfWeek = date.getDay();
                  const isWknd = dayOfWeek === 0 || dayOfWeek === 6;
                  const isToday = date.toDateString() === new Date().toDateString();
                  const isMonthStart = actualDay === 1;
                  // 是否输出数字：在采样步长上 + 月初强制 + 今天强制
                  const showDateNumber =
                    isMonthStart || isToday || (actualDay - 1) % stride === 0;
                  // 字号：低密度时数字可以更大（不会撞）
                  const fontSize = stride === 1
                    ? Math.max(9, Math.min(12, dayWidth / 3.5))
                    : Math.max(10, Math.min(13, dayWidth / 2.2));
                  const dateIso = toIsoDate(date);
                  const weekdayShort = ['日', '一', '二', '三', '四', '五', '六'][dayOfWeek];
                  const weekdayFull = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dayOfWeek];
                  const isKeyDay = isMonthStart || isToday;
                  cells.push(
                    <div
                      key={`${m.year}-${m.month}-${actualDay}`}
                      className={`flex-shrink-0 border-r border-surface-border flex flex-col justify-center items-center select-none transition-colors cursor-context-menu ${
                        isToday
                          ? 'bg-blue-50 text-blue-700'
                          : isWknd
                            ? 'bg-orange-50 text-orange-500'
                            : 'text-text-secondary hover:bg-slate-50'
                      }`}
                      style={{ width: dayWidth, height: ADFLOW_GANTT_DEFAULT.dayHeaderHeight, fontSize: `${fontSize}px` }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onCreateMarker(dateIso);
                      }}
                      title="右键添加日期标记"
                    >
                      {showWeekName && dayWidth >= 60 ? (
                        <span className="font-semibold leading-none mb-0.5">{weekdayFull}</span>
                      ) : showWeekName ? (
                        <span className="font-semibold leading-none mb-0.5">{weekdayShort}</span>
                      ) : null}
                      {showDateNumber ? (
                        <span
                          className={`${isKeyDay ? 'font-bold' : ''} leading-none whitespace-nowrap`}
                          style={isKeyDay ? { color: isToday ? undefined : '#475569' } : undefined}
                        >
                          {actualDay}
                        </span>
                      ) : null}
                    </div>,
                  );
                }
                return cells;
              })}
            </div>
          </div>

          {/* 任务行容器（标签 drop 目标） */}
          <div
            className="relative"
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleTagDrop}
          >
            {/* 拖入预览：高亮当前 hover 的日期列 */}
            {dropHoverDayIndex !== null ? (
              <div
                className="absolute top-0 bottom-0 pointer-events-none border-l-2 border-r-2 border-slate-700/40 bg-slate-700/10 z-10"
                style={{
                  left: labelWidth + dropHoverDayIndex * dayWidth,
                  width: dayWidth * 3, // 默认 3 天宽度，与 handleTagDrop 一致
                }}
              />
            ) : null}
            {effectiveTasks.length === 0 ? (
              <div className="flex items-center justify-center text-xs text-slate-400 py-10">
                从左侧拖入标签即可创建任务
              </div>
            ) : null}

            {(() => {
              // 按 rowGroupId 分组：有 rowGroupId 的合并同行，无的独占一行
              // 保持 rowOrder 顺序：用每组第一个 task 的 rowOrder 代表该组排序
              type TaskGroup = { groupKey: string; tasks: typeof effectiveTasks };
              const groupMap = new Map<string, TaskGroup>();
              const groupOrder: string[] = [];
              effectiveTasks.forEach((task) => {
                const key = task.rowGroupId ?? task.id;
                if (!groupMap.has(key)) {
                  groupMap.set(key, { groupKey: key, tasks: [] });
                  groupOrder.push(key);
                }
                groupMap.get(key)!.tasks.push(task);
              });

              // code 分隔：遍历时跟踪 lastCode，切换时插入一条小分隔（不折叠）；无 code 不分隔
              let lastCode: string | null = null;
              const items: ReactNode[] = [];
              groupOrder.forEach((groupKey) => {
              const { tasks: groupTasks } = groupMap.get(groupKey)!;
              const task = groupTasks[0]; // 行头信息取第一条
              const tag = tags.find((t) => t.id === task.tagId) ?? null;
              const colors = resolveTaskColors({
                tag,
                colorTheme,
                projectType,
              });

              // 时间线按 code 分段：系统 code 取环节色，自定义/未分组回退 custom 色
              const groupCode = tag?.code ?? '';
              const groupCfg = phaseConfig[groupCode as keyof typeof phaseConfig] ?? phaseConfig.custom;
              let rowBg = 'rgba(148, 163, 184, 0.04)';
              if (groupCode) rowBg = `${groupCfg.color}0a`;

              // 行拖拽 hover 状态：用组内第一条 task 的 id 代表整行
              const isRowDragHover =
                rowDrag.state?.targetId === task.id ? rowDrag.state : null;

              // code 切换 → 在该任务前插入小分隔（无 code 不分隔）
              if (groupCode && groupCode !== lastCode) {
                const cfg = groupCfg;
                items.push(
                  <div
                    key={`sep-${task.id}-${groupCode}`}
                    className="flex items-center border-b border-slate-100"
                    style={{
                      height: 18,
                      // 不用 backdrop-filter：它会制造层叠上下文，把内部 z-40 左栏困住，
                      // 导致 z-4 标记虚线盖过整行（连不透明左栏一起）→ 改用不透明白底
                      background: '#ffffff',
                    }}
                  >
                    {/* 左侧 sticky 标签列：纯 3px 色条 + 半透明背景，无文字 */}
                    <div
                      className="flex-shrink-0 sticky left-0 z-40 h-full"
                      style={{
                        width: labelWidth,
                        // 左栏不透明：同行标签，避免虚线透出
                        background: '#ffffff',
                        borderLeft: `3px solid ${cfg.color}`,
                        borderRight: '1px solid rgba(date_height6, 232, 240, 0.6)',
                      }}
                    />
                    {/* 时间线区：phase 名字居中显示 */}
                    <div
                      className="flex-1 h-full flex items-center justify-center gap-2"
                      style={{
                        background: `linear-gradient(90deg, ${cfg.lightColor} 0%, transparent 35%, transparent 65%, ${cfg.lightColor} 100%)`,
                      }}
                    >
                      <span
                        className="text-[10px] leading-none"
                        style={{ color: cfg.darkColor, opacity: 0.7 }}
                      >
                        ▼
                      </span>
                      <span
                        className="text-[11px] font-bold tracking-[0.2em]"
                        style={{ color: cfg.darkColor }}
                      >
                        {codeLabel(groupCode, projectType)}
                      </span>
                      <span
                        className="text-[10px] leading-none"
                        style={{ color: cfg.darkColor, opacity: 0.7 }}
                      >
                        ▼
                      </span>
                    </div>
                  </div>,
                );
              }
              if (groupCode) lastCode = groupCode;

              const isGroupSelected = groupTasks.some((t) => selectedTaskId === t.id);
              items.push(
                <div
                  key={groupKey}
                  data-task-id={task.id}
                  className={`flex border-b-[1.5px] border-slate-200 ${isGroupSelected ? 'task-row-selected' : ''}`}
                  style={{
                    height: rowHeight,
                    background: rowBg,
                    borderTop: isRowDragHover?.insertBefore ? '2px solid #64748b' : undefined,
                    borderBottom: isRowDragHover && !isRowDragHover.insertBefore ? '2px solid #64748b' : undefined,
                  }}
                >
                  {/* 标签列（行拖拽手柄）- flow 风格 + Liquid Glass */}
                  <div
                    className="group/label flex-shrink-0 flex items-center gap-2 px-3 sticky left-0 z-40 cursor-grab border-r border-surface-border/60 transition-colors hover:bg-white"
                    style={{
                      width: labelWidth,
                      height: rowHeight,
                      // 左栏不透明：避免标记虚线/今日线横向滚动到 sticky 标签后透出（玻璃拟态留给顶部表头）
                      background: '#ffffff',
                    }}
                    onMouseDown={(e) => rowDrag.startDrag(task.id, e)}
                  >
                    <div
                      className="w-5 h-5 rounded flex items-center justify-center text-[10px] flex-shrink-0 shadow-sm"
                      style={{ background: colors.light, color: colors.main, border: `1px solid ${colors.main}40` }}
                    >
                      {tag?.icon || '📌'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold truncate text-text-base leading-tight">
                        {tag?.name || '未设置名称'}
                      </div>
                      {task.ownerName ? (
                        <div className="text-[10px] text-text-muted truncate leading-tight">
                          {task.ownerName}
                        </div>
                      ) : null}
                    </div>
                    {/* 追加同行时间条按钮：hover 显现 */}
                    <button
                      type="button"
                      title="在此行追加一条时间条"
                      className="flex-shrink-0 w-4 h-4 rounded flex items-center justify-center opacity-0 group-hover/label:opacity-100 transition-opacity hover:bg-slate-200 text-slate-500 hover:text-slate-700"
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddToGroup(task, groupKey);
                      }}
                    >
                      <span className="text-[11px] font-bold leading-none">+</span>
                    </button>
                  </div>

                  {/* 时间网格 + 任务条 */}
                  {/* 网格竖线用 CSS 渐变铺底，免去「每行×每天」上千个 cell div，纵向缩放才顺 */}
                  <div
                    className="flex-1 relative"
                    style={{ width: gridWidth, backgroundImage: gridLineGradient }}
                  >
                    {/* 同组的多个任务条横排，各自按 start/end 定位 */}
                    {groupTasks.map((t) => {
                      const tStart = parseIsoDate(t.startAt);
                      const tEnd = parseIsoDate(t.endAt);
                      const effStart = tStart < viewStart ? viewStart : tStart;
                      const effEnd = tEnd > viewEnd ? viewEnd : tEnd;
                      const tLeftPx = diffDays(effStart, viewStart) * dayWidth;
                      const tWidthPx = Math.max((diffDays(effEnd, effStart) + 1) * dayWidth, 20);
                      const tIsSelected = selectedTaskId === t.id;
                      const tIsDragging = taskDrag.draggingTaskId === t.id;
                      const tColors = resolveTaskColors({ tag: tags.find((x) => x.id === t.tagId) ?? null, colorTheme, projectType });
                      return (
                        <div
                          key={t.id}
                          className={`absolute rounded-xl flex items-center z-10 group/task box-border hover:z-30 ${
                            tIsSelected ? 'ring-2 ring-blue-500 ring-offset-1 z-30' : ''
                          }`}
                          style={{
                            height: rowHeight - 6,
                            left: tLeftPx,
                            width: tWidthPx,
                            top: 3,
                            backgroundColor: hexToRgba(tColors.main, 0.28),
                            border: `1px solid ${hexToRgba(tColors.main, 0.45)}`,
                            boxShadow: tIsDragging ? '0 4px 10px rgba(0,0,0,0.10)' : '0 2px 6px rgba(0,0,0,0.05)',
                            color: '#27272a',
                            cursor: tIsDragging ? 'grabbing' : 'grab',
                            opacity: tIsDragging ? 0.85 : 1,
                            backdropFilter: 'blur(2px)',
                            overflow: 'visible',
                          }}
                          onMouseDown={(e: ReactMouseEvent) => {
                            setSelectedTaskId(t.id);
                            taskDrag.startDrag(t.id, 'move', e);
                          }}
                          onDoubleClick={() => onEditTask(t.id)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setSelectedTaskId(t.id);
                            onEditTask(t.id);
                          }}
                          title={[
                            `${tags.find((x) => x.id === t.tagId)?.name ?? t.tagId}`,
                            `${t.startAt.slice(0, 10)} → ${t.endAt.slice(0, 10)}`,
                            t.ownerName ? `负责人：${t.ownerName}` : null,
                            t.note ? `备注：${t.note}` : null,
                          ].filter(Boolean).join('\n')}
                        >
                          {/* 左缩放手柄 */}
                          <div
                            className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize flex items-center justify-center z-50"
                            onMouseDown={(e: ReactMouseEvent) => {
                              e.stopPropagation();
                              taskDrag.startDrag(t.id, 'resize-left', e);
                            }}
                          >
                            <div className="w-0.5 h-3 rounded-full bg-black/30 opacity-0 group-hover/task:opacity-60 transition-opacity" />
                          </div>

                          {tWidthPx < 30 ? (
                            // 极窄：只显示居中圆点，不撑开宽度
                            <div className="flex items-center justify-center h-full w-full">
                              <span
                                className="w-2 h-2 rounded-full ring-1 ring-white/80 shadow-sm"
                                style={{ backgroundColor: tColors.dark }}
                              />
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 px-2 h-full" style={{ minWidth: tWidthPx }}>
                              <span
                                className="w-1.5 h-1.5 rounded-full flex-shrink-0 ring-1 ring-white/80 shadow-sm"
                                style={{ backgroundColor: tColors.dark }}
                              />
                              <span
                                className="font-semibold leading-tight text-zinc-800 whitespace-nowrap pointer-events-none"
                                style={{
                                  fontSize: Math.max(9, Math.min(11, (rowHeight - 6) * 0.4)),
                                  textShadow: '0 0 3px rgba(255,255,255,0.95), 0 0 6px rgba(255,255,255,0.7)',
                                }}
                              >
                                {t.ownerName || tags.find((x) => x.id === t.tagId)?.name}
                              </span>
                            </div>
                          )}

                          {/* 右缩放手柄 */}
                          <div
                            className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize flex items-center justify-center z-50"
                            onMouseDown={(e: ReactMouseEvent) => {
                              e.stopPropagation();
                              taskDrag.startDrag(t.id, 'resize-right', e);
                            }}
                          >
                            <div className="w-0.5 h-3 rounded-full bg-black/30 opacity-0 group-hover/task:opacity-60 transition-opacity" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>,
              );
              });
              return items;
            })()}

            {/* 周末竖带：整块任务区一次性渲染，替代每行每天的周末底色 cell（z-1：压在任务条/标签下） */}
            {weekendBands.map((b) => (
              <div
                key={`wknd-${b.start}`}
                className="absolute top-0 bottom-0 pointer-events-none"
                style={{
                  left: labelWidth + b.start * dayWidth,
                  width: (b.end - b.start) * dayWidth,
                  background: 'rgba(0,0,0,0.02)',
                  zIndex: 1,
                }}
              />
            ))}

            {/* 今日竖线（flow 风格蓝色 + 半透明） */}
            {todayPx >= 0 ? (
              <div
                className="absolute top-0 bottom-0 pointer-events-none"
                style={{
                  left: todayPx,
                  width: 2,
                  background: 'rgba(59, 130, 246, 0.55)',
                  boxShadow: '0 0 4px rgba(59, 130, 246, 0.4)',
                  zIndex: 5,
                }}
              />
            ) : null}

            {/* 标记竖线：每个 marker 一条虚线贯穿整个任务区，颜色与 marker 一致 */}
            {effectiveMarkers.map((m) => {
              const md = parseIsoDate(m.markerDate);
              if (md < viewStart || md > viewEnd) return null;
              const centerX = labelWidth + diffDays(md, viewStart) * dayWidth + dayWidth / 2;
              const color = m.color || '#dc2626';
              return (
                <div
                  key={`marker-line-${m.id}`}
                  className="absolute top-0 bottom-0 pointer-events-none"
                  style={{
                    left: centerX,
                    width: 0,
                    borderLeft: `1px dashed ${color}`,
                    opacity: 0.55,
                    zIndex: 4,
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* 底部缩放工具架：位于 canvas 之外（不进截图），预设按钮 + 双滑轨 */}
      <div className="shrink-0 flex items-center gap-4 px-4 h-10 border-t border-slate-200 bg-slate-50/80 backdrop-blur">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setZoom({
                horizontal: ADFLOW_ZOOM_PRESET.fit,
                vertical: ADFLOW_ZOOM_DEFAULT.vertical,
              })
            }
            className="px-2 py-1 text-xs rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-700 transition-colors"
            title="还原到适应容器"
          >
            适应
          </button>
          <button
            type="button"
            onClick={() =>
              setZoom((prev) => ({ ...prev, horizontal: ADFLOW_ZOOM_PRESET.comfortable }))
            }
            className="px-2 py-1 text-xs rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-700 transition-colors"
            title="放大到舒适密度（长项目防拥挤）"
          >
            舒适
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event('adflow:scroll-to-today'))}
            className={`px-2 py-1 text-xs rounded-md transition-colors ${
              todayInView
                ? 'text-blue-600 hover:bg-blue-50 hover:text-blue-700'
                : 'text-slate-400 hover:bg-slate-200 hover:text-slate-600'
            }`}
            title="跳到今天（T）"
          >
            今天
          </button>
        </div>
        <div className="w-px h-4 bg-slate-200" />
        <ZoomShelf sliders={zoomSliders} className="flex items-center gap-5" />
      </div>
    </div>
  );
}
