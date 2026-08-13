/**
 * 附加排期段录入字段
 * 职责: 创建任务时维护首段之外的多段排期草稿（增/改/删），组合现有 DateRangeFieldWithHalfDay
 * 场景: 四类任务创建弹窗的排期区下方（编辑态不展示，多段管理走任务面板 ScheduleCell）
 * 可替换性: 纯受控组件，草稿形态变更只改 TimeSpanDraft；与落库逻辑（buildTimeSpans）解耦
 */
import React from 'react';
import { format, addDays } from 'date-fns';
import { Plus, X } from 'lucide-react';
import { DateRangeFieldWithHalfDay } from '@/shared/components/date/DateRangeFieldWithHalfDay';
import { parseISO } from '@/shared/constants';
import type { TimeSpanDraft } from '../types';

export interface AdditionalSpansFieldProps {
  /** 当前附加段草稿列表（不含首段） */
  spans: TimeSpanDraft[];
  /** 新段默认起点的锚（通常 = 首段 endDate），新段 = 锚与末段中较晚者的次日单天 */
  anchorEndDate: string;
  onChange: (spans: TimeSpanDraft[]) => void;
}

/** 计算新段默认日期：取锚与现有末段中较晚的 endDate，往后顺延一天，单天 AM→PM */
function buildNextDraft(anchorEndDate: string, spans: TimeSpanDraft[]): TimeSpanDraft {
  let latestEnd = anchorEndDate;
  for (const span of spans) {
    if (span.endDate && span.endDate > latestEnd) {
      latestEnd = span.endDate;
    }
  }
  let nextDay = format(new Date(), 'yyyy-MM-dd');
  if (latestEnd) {
    nextDay = format(addDays(parseISO(latestEnd), 1), 'yyyy-MM-dd');
  }
  return { startDate: nextDay, endDate: nextDay, startHalfDay: 'AM', endHalfDay: 'PM' };
}

export const AdditionalSpansField: React.FC<AdditionalSpansFieldProps> = ({
  spans,
  anchorEndDate,
  onChange,
}) => {
  const handleAdd = () => {
    onChange([...spans, buildNextDraft(anchorEndDate, spans)]);
  };

  const handleUpdate = (index: number, draft: TimeSpanDraft) => {
    const next = [...spans];
    next[index] = draft;
    onChange(next);
  };

  const handleRemove = (index: number) => {
    onChange(spans.filter((_, i) => i !== index));
  };

  return (
    <div>
      {spans.length > 0 && (
        <div className="space-y-2 mb-2">
          {spans.map((span, index) => (
            <div key={index} className="flex items-center gap-2">
              <div className="flex-1">
                <DateRangeFieldWithHalfDay
                  value={{
                    start: span.startDate,
                    startHalfDay: span.startHalfDay,
                    end: span.endDate,
                    endHalfDay: span.endHalfDay,
                  }}
                  onChange={(range) => {
                    handleUpdate(index, {
                      startDate: range.start,
                      startHalfDay: range.startHalfDay,
                      endDate: range.end,
                      endHalfDay: range.endHalfDay,
                    });
                  }}
                  startLabel="开始时间"
                  endLabel="结束时间"
                />
              </div>
              <button
                type="button"
                onClick={() => handleRemove(index)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors shrink-0"
                title="删除该段"
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={handleAdd}
        className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
      >
        <Plus size={13} />
        <span>新增一段</span>
      </button>
    </div>
  );
};
