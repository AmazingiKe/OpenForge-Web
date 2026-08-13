/**
 * 项目改期 → 任务等比缩放
 * 职责：项目起止日变化时，根据百分比保留所有任务在项目内的相对位置
 * 场景：项目设置弹窗保存路径
 * 可替换性：仅依赖任务的 startAt/endAt 字段，可被替换为更智能的调度算法
 */
import type { AdFlowTask, AdFlowTaskUpdateInput } from '@/shared/types/adflow';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toIsoDate(d: Date): string {
  return d.toISOString().split('T')[0];
}

export interface RescheduleArgs {
  oldStart: string;
  oldEnd: string;
  newStart: string;
  newEnd: string;
  tasks: AdFlowTask[];
}

export function buildRescheduleBatch(
  args: RescheduleArgs,
): Array<AdFlowTaskUpdateInput & { id: string }> {
  const oldStart = new Date(args.oldStart);
  const oldEnd = new Date(args.oldEnd);
  const newStart = new Date(args.newStart);
  const newEnd = new Date(args.newEnd);

  const oldTotalMs = oldEnd.getTime() - oldStart.getTime();
  const newTotalMs = newEnd.getTime() - newStart.getTime();

  // 旧区间为 0 时无法等比，退化为不调整
  if (oldTotalMs <= 0) {
    return [];
  }

  return args.tasks.map((task) => {
    const taskStart = new Date(task.startAt).getTime();
    const taskEnd = new Date(task.endAt).getTime();
    const startPct = (taskStart - oldStart.getTime()) / oldTotalMs;
    const endPct = (taskEnd - oldStart.getTime()) / oldTotalMs;
    const newTaskStart = new Date(newStart.getTime() + startPct * newTotalMs);
    const newTaskEnd = new Date(newStart.getTime() + endPct * newTotalMs);
    return {
      id: task.id,
      startAt: toIsoDate(newTaskStart),
      endAt: toIsoDate(newTaskEnd),
    };
  });
}
