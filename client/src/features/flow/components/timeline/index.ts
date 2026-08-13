/**
 * Timeline 功能模块入口
 * 对外导出 Timeline 组件及类型，便于从 components/Timeline 或 components/timeline 统一引用
 * 当前实现仍在 ../Timeline.tsx，后续可迁入 timeline/ 内子组件 + useTimeline 后改由此目录导出
 */

export { Timeline } from '../Timeline';
export type { Task, TimelineProps, TaskFormState, ProcessedRow, ViewMode } from './types';
export {
  computeDaysToShow,
  computeDates,
  computeStableTimelineRange,
  computeProcessedRows,
  computeGroupedProcessedRows,
  computeTotalRowCount,
} from './calculations';
export type { ProcessedRowsParams, GroupedProcessedRowsParams } from './calculations';
export { getProject, getDeptName, getDeptColorDot, getProjectStyles } from './styleHelpers';
export type { DepartmentLike, ProjectStylesResult } from './styleHelpers';
export { isDragDebugEnabled, emitDragDebug } from './debug';
export { TimelineShelf } from './TimelineShelf';
