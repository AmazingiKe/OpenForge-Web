/**
 * 泳道整理：把选中条压实归一，避让未选条（ADR-0011）
 * 职责：仅重排「选中」的 bar，从第 0 行贪心压实；碰撞检测对照全集（含未选条），不压未选头上
 * 场景：用户手动「整理选中泳道」工具，消除拖拽留下的空行/错乱，结果稳定可撤销
 * 可替换性：纯函数无副作用，只产出「行号变了」的最小变更集，写回链路由调用方注入
 */

import { parseISO } from '@/shared/constants';
import { tasksOverlap } from './calculations';
import type { Task } from './types';

export interface LaneChange {
  id: string;        // 复合身份 encodeTaskKey(unitId, spanId)
  newLane: number;   // 整理后的目标行号
}

type PoolTask = Task & { duration: number };

/**
 * 整理单个泳池：未选条保持原行不动，选中条从第 0 行压实并避让全集
 * @param poolTasks 同一泳池（同一行/用户/项目）内的全部 bar（laneIndex 为当前渲染行）
 * @param selectedIds 选中条的复合 id 集合
 * @param maxLanes 泳道硬上限（来自系统配置）
 * @returns 仅包含「行号发生变化」的选中条变更
 */
export function tidyPoolLanes(
  poolTasks: PoolTask[],
  selectedIds: Set<string>,
  maxLanes: number
): LaneChange[] {
  const capIndex = Math.max(0, maxLanes - 1);
  const lanes: PoolTask[][] = [];

  // 触顶后强制落定，宁可同行视觉重叠也不再撑高
  const placeFrom = (task: PoolTask, startLane: number): number => {
    let i = startLane < 0 ? 0 : startLane;
    if (i > capIndex) {
      i = capIndex;
    }
    while (true) {
      while (lanes.length <= i) {
        lanes.push([]);
      }
      const collide = lanes[i].some((other) => tasksOverlap(task, other));
      if (!collide || i >= capIndex) {
        lanes[i].push(task);
        return i;
      }
      i += 1;
    }
  };

  // 未选条先按当前行号锚定（不动），作为选中条压实时的避让障碍
  const unselected = poolTasks.filter((t) => !selectedIds.has(t.id));
  unselected.forEach((task) => {
    const lane = task.laneIndex === undefined || task.laneIndex === null ? 0 : task.laneIndex;
    const clamped = lane > capIndex ? capIndex : lane;
    while (lanes.length <= clamped) {
      lanes.push([]);
    }
    lanes[clamped].push(task);
  });

  // 选中条按 (当前行号, startAt, id) 稳定定序，从第 0 行贪心压实
  const selected = poolTasks
    .filter((t) => selectedIds.has(t.id))
    .sort((a, b) => {
      const aLane = a.laneIndex ?? 0;
      const bLane = b.laneIndex ?? 0;
      if (aLane !== bLane) {
        return aLane - bLane;
      }
      const startDelta = parseISO(a.startDate).getTime() - parseISO(b.startDate).getTime();
      if (startDelta !== 0) {
        return startDelta;
      }
      return a.id.localeCompare(b.id);
    });

  const changes: LaneChange[] = [];
  selected.forEach((task) => {
    const newLane = placeFrom(task, 0);
    const oldLane = task.laneIndex ?? 0;
    if (newLane !== oldLane) {
      changes.push({ id: task.id, newLane });
    }
  });

  return changes;
}
