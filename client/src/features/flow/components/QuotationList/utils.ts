/**
 * WorkUnitList 纯函数工具
 */
import type { WorkUnitView, WorkKindCategory, ExtraDetail } from '@/shared/types';
import { isOutsourceDetail } from '@/shared/types';
import { inferStartHalfDay, inferEndHalfDay, spanDaysFromIso } from '@/shared/time';
import type { WorkUnitCategory } from '@/routes/constants';
import type { TaskCategory, DisplayTask } from './types';
import { CATEGORY_CONFIG } from './constants';

/** URL category (小写) → TaskCategory 映射 */
export function urlCategoryToTaskCategory(cat: WorkUnitCategory): TaskCategory {
  switch (cat) {
    case 'production': return 'Production';
    case 'outsource': return 'Outsource';
    case 'general': return 'General';
    case 'extra': return 'Extra';
    default: return 'Production';
  }
}

/** TaskCategory → URL category (小写) 映射 */
export function taskCategoryToUrlCategory(cat: TaskCategory): WorkUnitCategory {
  return cat.toLowerCase() as WorkUnitCategory;
}

/** detailTableCode → TaskCategory 映射 */
export function mapDetailTableCodeToCategory(code: string | null | undefined): TaskCategory {
  switch (code) {
    case 'PRODUCTION': return 'Production';
    case 'OUTSOURCE': return 'Outsource';
    case 'INTERNAL': return 'General';
    case 'EXTRA': return 'Extra';
    default: return 'Production';
  }
}

/** TaskCategory → detailTableCode 映射 */
export function mapCategoryToDetailTableCode(cat: TaskCategory): string {
  switch (cat) {
    case 'Production': return 'PRODUCTION';
    case 'Outsource': return 'OUTSOURCE';
    case 'General': return 'INTERNAL';
    case 'Extra': return 'EXTRA';
    default: return 'PRODUCTION';
  }
}

/**
 * 按 TaskCategory 从 work_kind_categories 主类解析显示名；找不到时回退为 CATEGORY_CONFIG 的 label。
 */
export function getCategoryLabel(cat: TaskCategory, workKindCategories: WorkKindCategory[] | undefined): string {
  const code = mapCategoryToDetailTableCode(cat);
  const main = (workKindCategories || []).find(
    (k) => k.detailTableCode === code && k.parentId == null
  );
  return main?.name ?? CATEGORY_CONFIG[cat].label;
}

/**
 * 聚合一个任务的全部时间段为「范围 + 段数」
 * 职责：取 min(startAt)→max(endAt) 与段数，供排期列收起态显示（时间是任务的附加集合）
 * 可替换性：聚合口径变更只改此处；空集合返回 count=0
 */
export function summarizeTimeSpans(
  timeSpans: WorkUnitView['timeSpans'] | undefined,
): { minStart: string; maxEnd: string; count: number } {
  const spans = (timeSpans ?? []).filter((ts) => ts?.span);
  if (spans.length === 0) {
    return { minStart: '', maxEnd: '', count: 0 };
  }
  let minStart = spans[0].span.startAt;
  let maxEnd = spans[0].span.endAt;
  for (const ts of spans) {
    if (ts.span.startAt < minStart) minStart = ts.span.startAt;
    if (ts.span.endAt > maxEnd) maxEnd = ts.span.endAt;
  }
  return { minStart, maxEnd, count: spans.length };
}

/** 从 WorkUnitView 转为 DisplayTask */
export function workUnitViewToDisplayTask(view: WorkUnitView, resolveOutsourceLabel: (id: string) => string): DisplayTask {
  const { unit, kind, timeSpans, detail } = view;
  const code = kind?.detailTableCode;
  const category = mapDetailTableCodeToCategory(code);

  // 1:N 投影：日期取全部段聚合范围（min→max），工时取逐段求和——禁止只看 timeSpans[0]
  const schedule = summarizeTimeSpans(timeSpans);
  const startAt = schedule.minStart || unit.createdAt || '';
  const endAt = schedule.maxEnd || startAt || '';
  const startDate = startAt ? (startAt.slice(0, 10) || startAt) : '';
  const endDate = endAt ? (endAt.slice(0, 10) || endAt) : '';
  const startHalfDay = inferStartHalfDay(startAt);
  const endHalfDay = inferEndHalfDay(endAt);

  let duration = 1;
  let _explicitCost: number | undefined;
  let subCategory = kind?.shortName || kind?.name || '';
  let name = unit.name;
  let userId: string | undefined = unit.assigneeId;

  if (isOutsourceDetail(detail)) {
    duration = detail.quantity;
    userId = detail.vendorId;
    _explicitCost = detail.quantity * detail.unitPrice;
    const stageIds = Array.isArray(detail.outsourceCategoryId)
      ? detail.outsourceCategoryId
      : detail.outsourceCategoryId ? [detail.outsourceCategoryId] : [];
    const labels = stageIds.map(resolveOutsourceLabel);
    subCategory = labels[0] || '外包';
    name = unit.name || labels.join(', ') || '外包流水';
  } else if (detail && (detail as any).type === 'EXTRA') {
    const d = detail as ExtraDetail;
    duration = d.quantity ?? 1;
    _explicitCost = (d.quantity ?? 1) * (d.unitPrice ?? 0);
  } else if (schedule.count > 0) {
    // 逐段算天后求和（段是独立计费/排期单元）；天数一律走 shared/time 槽位制（ADR-0014）
    // 工期按时间段真实跨度计（休息日已由时间线手动裁剪，不再二次自动剔除）
    let totalDays = 0;
    (timeSpans ?? []).forEach((ts) => {
      if (!ts?.span) return;
      if (!ts.span.startAt || !ts.span.endAt) return;
      totalDays += spanDaysFromIso(ts.span.startAt, ts.span.endAt);
    });
    duration = totalDays;
  }

  return {
    id: unit.id,
    name,
    code: unit.code,
    category,
    subCategory,
    kindCode: kind?.code ?? '',
    createdAt: unit.createdAt ?? '',
    updatedAt: unit.updatedAt,
    projectId: unit.projectId,
    userId,
    startDate,
    endDate,
    startHalfDay,
    endHalfDay,
    duration,
    baseDuration: duration,
    status: unit.statusId,
    _explicitCost,
    scheduleSummary: schedule,
    workUnitView: view,
  };
}
