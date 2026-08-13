import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { format, addDays } from 'date-fns';
import { CalendarRange, Pencil, Check, Plus, X } from 'lucide-react';
import type { WorkUnitView } from '@/shared/types';
import {
  DateRangeFieldWithHalfDay,
  type DateTimeRangeWithHalfDay,
} from '@/shared/components/date/DateRangeFieldWithHalfDay';
import {
  decodeSpanStart,
  decodeSpanEnd,
  slotToHalfDay,
  encodeStartFromHalfDay,
  encodeEndFromHalfDay,
} from '@/shared/time';

/** 排期聚合摘要（与 DisplayTask.scheduleSummary 同构） */
interface ScheduleSummary {
  minStart: string;
  maxEnd: string;
  count: number;
}

interface ScheduleCellProps {
  /** 该任务的全量时间段（附加集合） */
  timeSpans: NonNullable<WorkUnitView['timeSpans']>;
  /** 聚合摘要：收起态显示 min→max·N段 */
  summary?: ScheduleSummary;
  /** 新增一段（startAt/endAt 为完整 ISO） */
  onAddSpan: (startAt: string, endAt: string) => void;
  /** 改某段时刻 */
  onUpdateSpan: (spanId: string, startAt: string, endAt: string) => void;
  /** 删某段（软删） */
  onRemoveSpan: (spanId: string) => void;
}

/**
 * 排期单元格：聚合范围 + 容器式可视化下拉
 * 职责：收起态显示 min→max·N段；展开「容器卡片」逐段陈列、可改/删/增（时间是任务的附加集合）
 * 场景：WorkUnitList 等任务面板的「排期」列；所有任务类型通用
 * 可替换性：机制层，增删改规则全由 props 注入，组件内不写死任何业务 if；视觉照搬「任务容器」
 */
export const ScheduleCell: React.FC<ScheduleCellProps> = ({
  timeSpans,
  summary,
  onAddSpan,
  onUpdateSpan,
  onRemoveSpan,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  // 当前正在编辑哪一段（null = 全展示态）
  const [editingSpanId, setEditingSpanId] = useState<string | null>(null);
  // 浮层 fixed 坐标（Portal 到 body，避开祖先 overflow 裁切）
  const triggerRef = useRef<HTMLDivElement>(null);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  // 按触发器位置算浮层坐标：默认下方，底部空间不足翻上方；右溢出则右对齐
  const updatePanelPos = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const PANEL_W = 320;
    const PANEL_H = 360;
    let top = rect.bottom + 8;
    if (window.innerHeight - rect.bottom < PANEL_H && rect.top > PANEL_H) {
      top = rect.top - PANEL_H - 8;
    }
    let left = rect.left;
    if (left + PANEL_W > window.innerWidth - 12) {
      left = window.innerWidth - 12 - PANEL_W;
    }
    if (left < 12) left = 12;
    setPanelPos({ top, left });
  };

  useEffect(() => {
    if (!isOpen) return;
    updatePanelPos();
    const onReflow = () => updatePanelPos();
    window.addEventListener('scroll', onReflow, true);
    window.addEventListener('resize', onReflow);
    return () => {
      window.removeEventListener('scroll', onReflow, true);
      window.removeEventListener('resize', onReflow);
    };
  }, [isOpen]);

  const spans = timeSpans.filter((ts) => ts?.span);
  let count = spans.length;
  if (summary) count = summary.count;

  // 某段 → 编辑器初值（日期 + 半天）：经唯一 codec 解码，日期与半天必然一致
  const spanToRange = (startAt: string, endAt: string): DateTimeRangeWithHalfDay => {
    const startPoint = decodeSpanStart(startAt);
    const endPoint = decodeSpanEnd(endAt);
    return {
      start: startPoint.date,
      startHalfDay: slotToHalfDay(startPoint.slot),
      end: endPoint.date,
      endHalfDay: slotToHalfDay(endPoint.slot),
    };
  };

  const handleChange = (spanId: string, range: DateTimeRangeWithHalfDay) => {
    if (!range.start || !range.end) return;
    const startAt = encodeStartFromHalfDay(range.start, range.startHalfDay);
    const endAt = encodeEndFromHalfDay(range.end, range.endHalfDay);
    onUpdateSpan(spanId, startAt, endAt);
    // 选完即应用并退出编辑态，无需再点确认
    setEditingSpanId(null);
  };

  const handleAdd = () => {
    // 默认范围：现有最晚结束的次日起一天；无段则今天
    let baseDate = new Date();
    if (summary && summary.maxEnd) {
      baseDate = addDays(new Date(summary.maxEnd), 1);
    }
    const day = format(baseDate, 'yyyy-MM-dd');
    onAddSpan(encodeStartFromHalfDay(day, 'AM'), encodeEndFromHalfDay(day, 'PM'));
  };

  // 收起态文案
  const renderCollapsed = () => {
    if (count === 0) {
      return <span className="text-sky-500 dark:text-sky-400">＋ 添加排期</span>;
    }
    let minStart = spans[0].span.startAt;
    let maxEnd = spans[0].span.endAt;
    if (summary) {
      minStart = summary.minStart;
      maxEnd = summary.maxEnd;
    }
    return (
      <span className="inline-flex items-center">
        {format(new Date(minStart), 'MM-dd')}
        <span className="mx-1 text-gray-300">→</span>
        {format(new Date(maxEnd), 'MM-dd')}
        {count > 1 && (
          <span className="ml-1.5 px-1 rounded text-[10px] font-bold bg-indigo-50 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-300">
            ·{count}段
          </span>
        )}
      </span>
    );
  };

  // 单段条目行：展示态（日期直接可见 + ✎/✕）/ 编辑态（弹日历 + ✓）
  const renderSpanRow = (ts: (typeof spans)[number], index: number) => {
    const span = ts.span;
    const isEditing = editingSpanId === span.id;

    if (isEditing) {
      return (
        <div
          key={span.id}
          className="flex items-center gap-2 px-4 py-2.5 border-b border-gray-50 dark:border-gray-700/50"
        >
          <div className="flex-1 min-w-0">
            <DateRangeFieldWithHalfDay
              value={spanToRange(span.startAt, span.endAt)}
              onChange={(range) => handleChange(span.id, range)}
              startLabel="开始"
              endLabel="结束"
              defaultOpen
              onClose={() => setEditingSpanId(null)}
            />
          </div>
          <button
            type="button"
            onClick={() => setEditingSpanId(null)}
            className="shrink-0 p-1.5 rounded-lg text-gray-300 hover:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
            title="取消"
          >
            <X size={14} />
          </button>
        </div>
      );
    }

    return (
      <div
        key={span.id}
        className="group flex items-center gap-3 px-4 py-2.5 border-b border-gray-50 dark:border-gray-700/50 hover:bg-gray-50 dark:hover:bg-gray-700/40 transition-colors"
      >
        <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
        <span className="text-[10px] text-gray-400 font-bold tabular-nums shrink-0">#{index + 1}</span>
        {/* 日期范围：展示态直接可见，非输入框 */}
        <span className="flex-1 font-mono text-xs text-gray-600 dark:text-gray-300 whitespace-nowrap">
          {format(new Date(span.startAt), 'MM-dd')}
          <span className="mx-1.5 text-gray-300">→</span>
          {format(new Date(span.endAt), 'MM-dd')}
        </span>
        <button
          type="button"
          onClick={() => setEditingSpanId(span.id)}
          className="shrink-0 p-1.5 rounded-lg text-gray-300 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 opacity-0 group-hover:opacity-100 transition-all"
          title="编辑此段"
        >
          <Pencil size={13} />
        </button>
        <button
          type="button"
          onClick={() => onRemoveSpan(span.id)}
          className="shrink-0 p-1.5 rounded-lg text-gray-300 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 opacity-0 group-hover:opacity-100 transition-all"
          title="删除此段"
        >
          <X size={13} />
        </button>
      </div>
    );
  };

  return (
    <div className="relative">
      {/* 触发器：收起态显示聚合范围 */}
      <div
        ref={triggerRef}
        className="font-mono text-xs text-gray-500 dark:text-gray-400 cursor-pointer whitespace-nowrap"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
      >
        {renderCollapsed()}
      </div>

      {/* 展开层：Portal 到 body + fixed 定位，避开表格/任务容器 overflow 裁切；自管开关避免与日历 portal 打架 */}
      {isOpen && createPortal(
        <div
          style={{ position: 'fixed', top: panelPos.top, left: panelPos.left, zIndex: 9999 }}
          className="w-[320px] bg-white dark:bg-gray-800 rounded-xl shadow-xl border border-gray-100 dark:border-gray-700 overflow-hidden animate-in fade-in zoom-in-95"
          onClick={(e) => e.stopPropagation()}
        >
          {/* 容器头：仿「[Box] 任务容器 / N环节」 */}
          <div className="flex items-center justify-between px-4 py-3 bg-gray-50/60 dark:bg-gray-800/40 border-b border-gray-100 dark:border-gray-700">
            <div className="flex items-center gap-3">
              <div className="w-6 h-6 rounded bg-indigo-100 dark:bg-indigo-900/30 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
                <CalendarRange size={14} />
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest leading-none mb-1">
                  排期容器
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black text-gray-700 dark:text-gray-200">排期</span>
                  <span className="text-[10px] bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-400 px-1.5 py-0.5 rounded-full font-bold">
                    {count} 段
                  </span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg text-gray-400 hover:text-indigo-500 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
              title="完成"
            >
              <Check size={15} />
            </button>
          </div>

          {/* 条目区：逐段陈列 */}
          <div className="max-h-[280px] overflow-y-auto">
            {spans.map((ts, index) => renderSpanRow(ts, index))}
            {count === 0 && (
              <div className="px-4 py-4 text-center text-xs text-gray-400">暂无排期，点下方新增</div>
            )}
          </div>

          {/* 底部：新增一段 */}
          <button
            type="button"
            onClick={handleAdd}
            className="w-full flex items-center justify-center gap-1 px-4 py-2.5 text-xs text-sky-500 hover:bg-sky-50 dark:hover:bg-sky-900/20 border-t border-gray-100 dark:border-gray-700 transition-colors"
          >
            <Plus size={14} /> 新增一段
          </button>
        </div>,
        document.body
      )}
    </div>
  );
};
