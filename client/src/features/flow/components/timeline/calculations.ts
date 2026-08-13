/**
 * Timeline 计算逻辑
 * 职责：行处理（用户/镜头/环节/平铺）、日期区间、分组等纯计算
 * 场景：供 Timeline 组件 useMemo 调用，便于单测与维护
 */

import { addDays, addHours, format, isSameDay } from 'date-fns';
import { parseISO, NON_SCHEDULING_DEPT_IDS } from '@/shared/constants';
import type { User, DepartmentCategory, Project } from '@/shared/types';
import type { Task, ProcessedRow, RowType, ViewMode } from './types';
import { startOfDay, getTaskDuration } from './utils';
import {
  BUFFER_DAYS,
  ROW_PADDING,
  SIDEBAR_WIDTH,
  TASK_GAP,
  DATE_SCALE_DAY_MIN_COL_WIDTH,
  DATE_SCALE_WEEK_MIN_COL_WIDTH,
  DATE_SCALE_TIERS,
  type DateScaleTier,
} from './constants';

export interface ProcessedRowsParams {
  optimisticTasks: Task[];
  users: User[];
  projects: Project[];
  soloProjectId: string | null;
  selectedStatus: string;
  viewMode: ViewMode;
  isCompactMode: boolean;
  currentTaskHeight: number;
  stableTimelineRange: { start: Date; end: Date };
  departmentCategories: DepartmentCategory[];
  hiddenDeptIds: string[];   // 个人偏好：用户主动隐藏的部门 ID 集合
  hideEmptyUsers: boolean;
  maxLanes: number;          // 系统配置：单行泳池最大泳道数硬上限
}

/** 计算可视列数（天数） */
export function computeDaysToShow(viewportWidth: number, colWidth: number): number {
  return Math.ceil((viewportWidth - SIDEBAR_WIDTH) / colWidth) + 4;
}

/** 计算当前渲染的日期数组 */
export function computeDates(renderStartDate: Date, daysToShow: number): Date[] {
  const startMidnight = startOfDay(renderStartDate);
  const start = addDays(startMidnight, -BUFFER_DAYS);
  return Array.from({ length: daysToShow + BUFFER_DAYS * 2 }).map((_, i) => addDays(start, i));
}

/** 计算稳定时间区间（仅依赖 currentStartDate，pan 时不变） */
export function computeStableTimelineRange(
  currentStartDate: Date,
  daysToShow: number
): { start: Date; end: Date } {
  const startMidnight = startOfDay(currentStartDate);
  const start = addDays(startMidnight, -BUFFER_DAYS);
  const arr = Array.from({ length: daysToShow + BUFFER_DAYS * 2 }).map((_, i) => addDays(start, i));
  return { start: arr[0], end: arr[arr.length - 1] };
}

/** 由列宽决定日期刻度档位：日档（月+日，现状）/ 周档（月+周）/ 月档（年+月） */
export function computeDateScaleTier(colWidth: number): DateScaleTier {
  if (colWidth >= DATE_SCALE_DAY_MIN_COL_WIDTH) {
    return DATE_SCALE_TIERS.day;
  }
  if (colWidth >= DATE_SCALE_WEEK_MIN_COL_WIDTH) {
    return DATE_SCALE_TIERS.week;
  }
  return DATE_SCALE_TIERS.month;
}

/**
 * 聚合刻度格（周/月/年档用）
 * 职责：以 dates 下标表达一段连续区间，渲染层按 spanDays * colWidth 求格宽
 * 场景：dates 数组保持逐日不动（pan/缓冲/拖拽数学零影响），仅渲染层聚合
 */
export interface DateScaleCell {
  startIndex: number;    // 在 dates 中的起始下标
  spanDays: number;      // 覆盖天数（首尾被 dates 范围裁剪）
  label: string;
  containsToday: boolean;
}

/** 按「是否开新格」谓词聚合 dates：首格强制开格，之后由 shouldOpen 判定 */
function aggregateDates(
  dates: Date[],
  shouldOpen: (date: Date) => boolean,
  makeLabel: (date: Date) => string,
): DateScaleCell[] {
  const cells: DateScaleCell[] = [];
  const today = startOfDay(new Date());
  for (let i = 0; i < dates.length; i++) {
    const date = dates[i];
    if (cells.length === 0 || shouldOpen(date)) {
      cells.push({ startIndex: i, spanDays: 0, label: makeLabel(date), containsToday: false });
    }
    const current = cells[cells.length - 1];
    current.spanDays += 1;
    if (isSameDay(date, today)) {
      current.containsToday = true;
    }
  }
  return cells;
}

/** 周档下行：周一开格，标签 = 该周真实周一日期 M/d（首格被裁剪时周一可在 dates 范围外，仅作标签） */
export function computeWeekScaleCells(dates: Date[]): DateScaleCell[] {
  return aggregateDates(
    dates,
    (date) => date.getDay() === 1,
    (date) => {
      const offsetToMonday = (date.getDay() + 6) % 7;
      const monday = addDays(date, -offsetToMonday);
      return format(monday, 'M/d');
    },
  );
}

/** 月格：每月 1 号开格；labelPattern 由档位注入（周档上行 'yyyy年M月'，月档下行 'M月'） */
export function computeMonthScaleCells(dates: Date[], labelPattern: string): DateScaleCell[] {
  return aggregateDates(
    dates,
    (date) => date.getDate() === 1,
    (date) => format(date, labelPattern),
  );
}

/** 年格（月档上行）：每年 1 月 1 日开格 */
export function computeYearScaleCells(dates: Date[]): DateScaleCell[] {
  return aggregateDates(
    dates,
    (date) => date.getMonth() === 0 && date.getDate() === 1,
    (date) => `${date.getFullYear()}年`,
  );
}

/** 时间重叠判定：两条 bar 在时间轴上是否相交（含异常耗时） */
export function tasksOverlap(
  a: Task & { duration: number },
  b: Task & { duration: number }
): boolean {
  const aStart = parseISO(a.startDate);
  const aEnd = addHours(aStart, (a.duration + (a.abnormalDuration || 0)) * 24);
  const bStart = parseISO(b.startDate);
  const bEnd = addHours(bStart, (b.duration + (b.abnormalDuration || 0)) * 24);
  return aStart < bEnd && aEnd > bStart;
}

/**
 * 泳池排布：绝对行号 + 冲突下推（ADR-0009 统一策略）
 * 职责：laneIndex 作「期望行号」，bar 尽量待在拖到的那一行；同行时间重叠则顺延到下一无重叠行
 * 场景：项目/用户视图共用，杜绝同号同行重叠互争（修「两条 row_index=2 强制重叠」缺陷）
 * 可替换性：排布策略变更只改此处；compact 模式仍全压第 0 行
 */
function packByPreferredLane<T extends Task & { duration: number }>(
  tasks: T[],
  maxLanes: number
): { tasksWithLayout: (T & { laneIndex: number })[]; laneCount: number } {
  const lanes: T[][] = [];
  const result: (T & { laneIndex: number })[] = [];
  // 硬上限：泳道索引钳到 [0, capIndex]，防脏 row_index 撑出过多空行
  const capIndex = Math.max(0, maxLanes - 1);

  // 从 startLane 起向下找第一个无时间重叠的泳道放入，返回落定行号
  // 触顶（capIndex）后强制落定，宁可同行视觉重叠也不再撑高（极深真实重叠的罕见边界）
  const placeFrom = (task: T, startLane: number): number => {
    let i = startLane < 0 ? 0 : startLane;
    if (i > capIndex) {
      i = capIndex;
    }
    while (true) {
      while (lanes.length <= i) lanes.push([]);
      const collide = lanes[i].some((other) => tasksOverlap(task, other));
      if (!collide || i >= capIndex) {
        lanes[i].push(task);
        return i;
      }
      i += 1;
    }
  };

  // 有期望行号的先放（按 laneIndex 升序、同号 startAt、再 id 兜底），抢占其绝对行
  const withLane = tasks
    .filter((t) => t.laneIndex !== undefined && t.laneIndex !== null)
    .sort((a, b) => {
      if (a.laneIndex !== b.laneIndex) {
        return (a.laneIndex as number) - (b.laneIndex as number);
      }
      const startDelta = parseISO(a.startDate).getTime() - parseISO(b.startDate).getTime();
      if (startDelta !== 0) {
        return startDelta;
      }
      // 终极稳定键：id 全局唯一且不变，杜绝同号同时刻 bar 跨刷新换行（闪动）
      return a.id.localeCompare(b.id);
    });
  // 无期望行号的后放，从第 0 行自动向下（同样 id 兜底定序）
  const withoutLane = tasks
    .filter((t) => t.laneIndex === undefined || t.laneIndex === null)
    .sort((a, b) => {
      const startDelta = parseISO(a.startDate).getTime() - parseISO(b.startDate).getTime();
      if (startDelta !== 0) {
        return startDelta;
      }
      return a.id.localeCompare(b.id);
    });

  withLane.forEach((task) => {
    const lane = placeFrom(task, task.laneIndex as number);
    result.push({ ...task, laneIndex: lane });
  });
  withoutLane.forEach((task) => {
    const lane = placeFrom(task, 0);
    result.push({ ...task, laneIndex: lane });
  });

  return { tasksWithLayout: result, laneCount: Math.max(1, lanes.length) };
}

/** 将任务打包到车道：compact 全压第 0 行，否则按「绝对行号 + 冲突下推」排布 */
function packTasksIntoLanes<T extends Task & { duration: number }>(
  tasksWithDuration: T[],
  isCompactMode: boolean,
  currentTaskHeight: number,
  rowPadding: number,
  taskGap: number,
  maxLanes: number,
  baseRowHeightCompact: number = 36,
  extraHeight: number = 0
): { tasksWithLayout: (T & { laneIndex: number })[]; laneCount: number; rowHeight: number } {
  if (isCompactMode) {
    const tasksWithLayout = tasksWithDuration.map((t) => ({ ...t, laneIndex: 0 }));
    return { tasksWithLayout, laneCount: 1, rowHeight: baseRowHeightCompact };
  }
  const { tasksWithLayout, laneCount } = packByPreferredLane(tasksWithDuration, maxLanes);
  const rowHeight =
    laneCount * (currentTaskHeight + taskGap) + rowPadding * 2 - taskGap + extraHeight;
  return { tasksWithLayout, laneCount, rowHeight };
}

/** 用户视图：与项目视图共用同一套「绝对行号 + 冲突下推」泳池 */
function packUserLanes(
  userTasks: (Task & { duration: number })[],
  isCompactMode: boolean,
  _currentTaskHeight: number,
  maxLanes: number
): { tasksWithLayout: (Task & { duration: number; laneIndex: number })[]; laneCount: number } {
  if (isCompactMode) {
    const tasksWithLayout = userTasks.map((t) => ({ ...t, laneIndex: 0 }));
    return { tasksWithLayout, laneCount: 1 };
  }
  return packByPreferredLane(userTasks, maxLanes);
}

/** 计算处理后的行数据（用户/镜头/环节/平铺） */
export function computeProcessedRows(params: ProcessedRowsParams): ProcessedRow[] {
  const {
    optimisticTasks,
    users,
    projects,
    soloProjectId,
    selectedStatus,
    viewMode,
    isCompactMode,
    currentTaskHeight,
    stableTimelineRange,
    departmentCategories,
    hiddenDeptIds,
    hideEmptyUsers,
    maxLanes,
  } = params;

  const activeProjectIds = new Set(projects.filter((p) => p.isActive).map((p) => p.id));
  const relevantTasks = optimisticTasks.filter((t) => {
    // 企微审批事件（请假/出差等）不参与项目和状态过滤
    if (t.type === 'wecom-approval') return true;

    if (soloProjectId) {
      if (t.projectId !== soloProjectId) return false;
    } else {
      if (!activeProjectIds.has(t.projectId!)) return false;
    }
    if (selectedStatus !== 'ALL' && t.status !== selectedStatus) return false;
    return true;
  });

  if (viewMode === 'project') {
    return projects
      .filter((p) => p.isActive)
      .sort((a, b) => (a.code || a.name).localeCompare(b.code || b.name))
      .map((project) => {
        // 构造表示项目周期的伪任务
        const projectTasks: Task[] = [];
        if (project.startDate && project.deliveryDate) {
          const start = parseISO(project.startDate);
          const end = parseISO(project.deliveryDate);
          if (!isNaN(start.getTime()) && !isNaN(end.getTime()) && start <= end) {
            const duration = Math.max(1, (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
            projectTasks.push({
              id: `proj-duration-${project.id}`,
              name: project.name,
              startDate: project.startDate,
              endDate: project.deliveryDate,
              status: 'PROJECT', // 特殊状态，用于渲染不同样式
              type: 'group', // 视为组类型，禁止普通拖拽逻辑干扰
              projectId: project.id,
              duration,
              code: project.code,
            } as Task);
          }
        }

        // 也可选择展示该项目下的所有任务（作为子任务）
        // 但根据需求“看见所有时间的一个进度”，优先展示项目整体进度条
        // 如果需要展示子任务，逻辑会类似 Shot 视图

        const tasksWithDuration = projectTasks.map((t) => ({
          ...t,
          duration: t.duration || getTaskDuration(t),
        }));

        const { tasksWithLayout, laneCount, rowHeight } = packTasksIntoLanes(
          tasksWithDuration,
          isCompactMode,
          currentTaskHeight,
          ROW_PADDING,
          TASK_GAP,
          maxLanes,
          36,
          0
        );

        return {
          id: project.id,
          type: 'project' as RowType,
          data: project,
          tasks: tasksWithLayout,
          rowHeight: Math.max(rowHeight, 40), // 保证最小高度
          laneCount,
        };
      });
  }

  // --- USER VIEW ---
  const activeUserIds = new Set(relevantTasks.map((t) => t.userId));
  const visibleUsers = users.filter((u) => {
    // 系统规则：永远不参与排期的部门，不受个人偏好控制
    if (NON_SCHEDULING_DEPT_IDS.includes(u.departmentId)) return false;
    // 个人偏好：用户主动隐藏的部门
    if (hiddenDeptIds.includes(u.departmentId)) return false;
    if (hideEmptyUsers && !activeUserIds.has(u.id)) return false;
    return u.isActive !== false || activeUserIds.has(u.id);
  });

  return visibleUsers.map((user) => {
    const userTasks = relevantTasks.filter(
      (t) => t.userId === user.id && t.type !== 'group'
    );
    const tasksWithDuration = userTasks
      .map((t) => ({ ...t, duration: getTaskDuration(t) }))
      .sort((a, b) => parseISO(a.startDate).getTime() - parseISO(b.startDate).getTime());
    const { tasksWithLayout, laneCount } = packUserLanes(
      tasksWithDuration,
      isCompactMode,
      currentTaskHeight,
      maxLanes
    );
    let rowHeight = 36;
    if (!isCompactMode) {
      rowHeight = laneCount * (currentTaskHeight + TASK_GAP) + ROW_PADDING * 2 - TASK_GAP + 20;
    }

    return {
      id: user.id,
      type: 'user' as RowType,
      data: user,
      tasks: tasksWithLayout,
      rowHeight,
      laneCount,
    };
  });
}

export interface GroupedProcessedRowsParams {
  processedRows: ProcessedRow[];
  viewMode: ViewMode;
  departmentCategories: DepartmentCategory[];
}

/** 按部门/视图分组行（仅 user 视图按部门分组） */
export function computeGroupedProcessedRows(
  params: GroupedProcessedRowsParams
): Record<string, ProcessedRow[]> {
  const { processedRows, viewMode, departmentCategories } = params;
  if (viewMode === 'project') return { Projects: processedRows };

  const groups: Record<string, ProcessedRow[]> = {};
  processedRows.forEach((row) => {
    const u = row.data as User;
    if (!groups[u.departmentId]) groups[u.departmentId] = [];
    groups[u.departmentId].push(row);
  });
  const sortedGroupKeys = Object.keys(groups).sort((a, b) => {
    const catA = departmentCategories.find((c) => c.id === a);
    const catB = departmentCategories.find((c) => c.id === b);
    return (catA?.sort ?? 999) - (catB?.sort ?? 999);
  });
  const sortedGroups: Record<string, ProcessedRow[]> = {};
  sortedGroupKeys.forEach((key) => (sortedGroups[key] = groups[key]));
  return sortedGroups;
}

/** 计算可见行总数（考虑折叠） */
export function computeTotalRowCount(
  groupedProcessedRows: Record<string, ProcessedRow[]>,
  collapsedDepts: Set<string>,
  viewMode: ViewMode
): number {
  return (Object.entries(groupedProcessedRows) as [string, ProcessedRow[]][]).reduce(
    (acc, [groupId, rows]) =>
      acc + (collapsedDepts.has(groupId) && viewMode === 'user' ? 0 : rows.length),
    0
  );
}
