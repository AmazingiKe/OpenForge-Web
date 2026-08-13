/**
 * 时间段构建 (唯一实现)
 * 职责: 从表单的日期/半天/单日字段构建 TimeSpanCreateInput，支持首段 + 附加段多段输出
 * 场景: 创建任务时按业务类型生成排期时间段；production 1→N 展开时每 unit 调用一次（id 各自独立）
 * 可替换性: 时间构建规则变更只改此处；时刻编码一律走 shared/time codec（ADR-0014）
 */
import { format, addDays } from 'date-fns';
import { generateUUID, type TimeSpanCreateInput } from '@/shared/api/client';
import { parseISO } from '@/shared/constants';
import { encodeStartFromHalfDay, encodeEndFromHalfDay } from '@/shared/time';
import type { TaskFormData } from '../dialogs';
import type { TimeSpanDraft, HalfDay } from '../dialogs/types';
import type { DetailTableCode } from './types';

/** 单段草稿 → 落库输入；每次调用生成新 id，保证多 unit 间不撞 id */
function draftToInput(
  startDate: string,
  endDate: string,
  startHalf: HalfDay,
  endHalf: HalfDay,
): TimeSpanCreateInput {
  return {
    id: generateUUID(),
    startAt: encodeStartFromHalfDay(startDate, startHalf),
    endAt: encodeEndFromHalfDay(endDate, endHalf),
    isActive: true,
  };
}

/** 附加段是否完整可用（残缺草稿静默跳过，完整性由 Zod 在提交前拦截） */
function isValidDraft(draft: TimeSpanDraft): boolean {
  return Boolean(draft.startDate && draft.endDate);
}

/** 附加段批量转换（首段之外的多段录入） */
function buildAdditionalSpans(form: TaskFormData): TimeSpanCreateInput[] {
  const drafts = form.additionalTimeSpans ?? [];
  return drafts
    .filter(isValidDraft)
    .map((draft) => draftToInput(draft.startDate, draft.endDate, draft.startHalfDay, draft.endHalfDay));
}

export function buildTimeSpans(
  form: TaskFormData,
  detailCode: DetailTableCode,
): TimeSpanCreateInput[] | undefined {
  const endDate = form.endDate || format(addDays(parseISO(form.startDate), 1), 'yyyy-MM-dd');

  // EXTRA: 支持单日(point)与区间(range)两种发生模式
  if (detailCode === 'EXTRA') {
    if (form.extraOccurrenceMode === 'range') {
      if (!form.startDate || !endDate) return undefined;
      return [
        draftToInput(form.startDate, endDate, form.startHalfDay || 'AM', form.endHalfDay || 'PM'),
        ...buildAdditionalSpans(form),
      ];
    }
    // point 模式保持单日输出（整天 = 上半天起 ～ 下半天止），附加段不参与
    const day = (form.occurredAt || '').trim() || format(new Date(), 'yyyy-MM-dd');
    return [{
      id: generateUUID(),
      startAt: encodeStartFromHalfDay(day, 'AM'),
      endAt: encodeEndFromHalfDay(day, 'PM'),
      isActive: true,
    }];
  }

  // 其余: 首段(起止日期 + 半天精度) + 附加段
  if (!form.startDate || !endDate) return undefined;
  return [
    draftToInput(form.startDate, endDate, form.startHalfDay || 'AM', form.endHalfDay || 'PM'),
    ...buildAdditionalSpans(form),
  ];
}
