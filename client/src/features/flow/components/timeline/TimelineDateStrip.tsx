/**
 * 粘性日期条：双行刻度 + 语义缩放（列宽决定档位）
 * 职责：day 档=月+日（逐日格），week 档=月+周（聚合格），month 档=年+月（聚合格）
 * 场景：缩小视图时刻度自动切换粒度，任何缩放级别每格都有可读标签
 * 可替换性：纯展示，无业务 state；档位判定与聚合算法住 calculations.ts
 */
import React, { useMemo } from 'react';
import { format, isSameDay } from 'date-fns';
import {
  HEADER_HEIGHT,
  DAY_HEADER_HEIGHT,
  BUFFER_DAYS,
  WEEK_DAYS_CN,
  WEEK_DAYS_SHORT_CN,
  DAY_NAME_FULL_MIN_COL_WIDTH,
  DAY_NAME_SHORT_MIN_COL_WIDTH,
  DATE_SCALE_TIERS,
  type DateScaleTier,
} from './constants';
import { isWeekend } from './utils';
import {
  computeWeekScaleCells,
  computeMonthScaleCells,
  computeYearScaleCells,
  type DateScaleCell,
} from './calculations';
import type { ViewMode } from './types';

export interface TimelineDateStripProps {
  dates: Date[];
  colWidth: number;
  /** 日期刻度档位（Timeline 由 colWidth 统一计算后注入） */
  tier: DateScaleTier;
  visualTransform: string;
  transitionClass: string;
  viewMode: ViewMode;
  /** 平移层 DOM ref：pan 时由父组件直接改 transform，避免重渲染 */
  transformRef?: React.RefObject<HTMLDivElement | null>;
}

/** 聚合刻度行（周/月/年格通用）：格宽 = spanDays * colWidth，层总宽与逐日格一致 */
function AggregatedScaleRow({
  cells,
  colWidth,
  height,
  transitionClass,
  highlightToday,
}: {
  cells: DateScaleCell[];
  colWidth: number;
  height: number;
  transitionClass: string;
  highlightToday: boolean;
}) {
  return (
    <div className="flex" style={{ height }}>
      {cells.map((cell) => {
        let cellClass = 'text-text-secondary';
        if (highlightToday && cell.containsToday) {
          cellClass = 'bg-blue-50 text-blue-700 font-bold';
        }
        return (
          <div
            key={cell.startIndex}
            className={`shrink-0 border-r border-surface-border flex items-center justify-center select-none overflow-hidden text-xs ${cellClass} ${transitionClass}`}
            style={{ width: cell.spanDays * colWidth }}
          >
            <span className="whitespace-nowrap px-1">{cell.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function TimelineDateStripInner({
  dates,
  colWidth,
  tier,
  visualTransform,
  transitionClass,
  viewMode,
  transformRef,
}: TimelineDateStripProps) {
  let sidebarLabel = '项目 / 周期';
  if (viewMode === 'user') {
    sidebarLabel = '艺术家 / 资源';
  }

  // 聚合刻度（仅 week/month 档计算；dates 引用稳定时 memo 命中）
  const upperCells = useMemo(() => {
    if (tier === DATE_SCALE_TIERS.week) {
      return computeMonthScaleCells(dates, 'yyyy年M月');
    }
    if (tier === DATE_SCALE_TIERS.month) {
      return computeYearScaleCells(dates);
    }
    return [];
  }, [dates, tier]);

  const lowerCells = useMemo(() => {
    if (tier === DATE_SCALE_TIERS.week) {
      return computeWeekScaleCells(dates);
    }
    if (tier === DATE_SCALE_TIERS.month) {
      return computeMonthScaleCells(dates, 'M月');
    }
    return [];
  }, [dates, tier]);

  return (
    <div className="flex sticky top-0 z-40 bg-surface-elevated border-b border-surface-border shadow-sm pointer-events-none">
      <div
        className="sticky left-0 z-50 bg-surface-base border-r border-surface-border flex flex-col justify-end px-6 pb-2 font-bold text-xs text-text-muted uppercase tracking-wider shadow-[4px_0_12px_-4px_rgba(0,0,0,0.05)] shrink-0 transition-all duration-300"
        style={{ width: 260, height: HEADER_HEIGHT }}
      >
        {sidebarLabel}
      </div>

      <div ref={transformRef} className={`will-change-transform flex flex-col ${transitionClass}`} style={{ transform: visualTransform }}>
        {/* 上行：day=月标签（逐日格），week=月格，month=年格 */}
        {tier === DATE_SCALE_TIERS.day && (
          <div className="flex h-[28px] border-b border-surface-border/50">
            {dates.map((date, i) => {
              const isFirstVisible = i === BUFFER_DAYS;
              const isMonthStart = date.getDate() === 1;
              const showMonth = isFirstVisible || isMonthStart;
              return (
                <div key={i} className={`shrink-0 relative ${transitionClass}`} style={{ width: colWidth }}>
                  {showMonth && (
                    <div className="absolute left-1 bottom-1 text-xs font-bold text-text-base whitespace-nowrap z-10 px-1 bg-surface-elevated/50 rounded">
                      {format(date, 'yyyy年 M月')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {tier !== DATE_SCALE_TIERS.day && (
          <div className="border-b border-surface-border/50">
            <AggregatedScaleRow
              cells={upperCells}
              colWidth={colWidth}
              height={28}
              transitionClass={transitionClass}
              highlightToday={false}
            />
          </div>
        )}

        {/* 下行：day=日格（现状），week=周格（周一 M/d），month=月格 */}
        {tier === DATE_SCALE_TIERS.day && (
          <div className="flex h-[36px]">
            {dates.map((date, i) => {
              const isToday = isSameDay(date, new Date());
              const isWknd = isWeekend(date);
              const showFullDayName = colWidth >= DAY_NAME_FULL_MIN_COL_WIDTH;
              const showShortDayName = colWidth >= DAY_NAME_SHORT_MIN_COL_WIDTH && colWidth < DAY_NAME_FULL_MIN_COL_WIDTH;
              const fontSize = Math.max(9, Math.min(13, colWidth / 3.5));
              const dayIndex = date.getDay();

              let toneClass = 'text-text-secondary';
              if (isToday) {
                toneClass = 'bg-blue-50 text-blue-700';
              } else if (isWknd) {
                toneClass = 'bg-orange-50 text-orange-500';
              }
              let dateNumberClass = 'leading-none whitespace-nowrap';
              if (isToday) {
                dateNumberClass = 'font-bold leading-none whitespace-nowrap';
              }

              return (
                <div
                  key={i}
                  className={`shrink-0 border-r border-surface-border flex flex-col justify-center items-center select-none ${toneClass} ${transitionClass} overflow-hidden`}
                  style={{ width: colWidth, height: DAY_HEADER_HEIGHT, fontSize: `${fontSize}px` }}
                >
                  {showFullDayName && (
                    <span className="font-semibold leading-none mb-0.5">{WEEK_DAYS_CN[dayIndex]}</span>
                  )}
                  {showShortDayName && (
                    <span className="font-semibold leading-none mb-0.5">{WEEK_DAYS_SHORT_CN[dayIndex]}</span>
                  )}
                  <span className={dateNumberClass}>{format(date, 'd')}</span>
                </div>
              );
            })}
          </div>
        )}
        {tier !== DATE_SCALE_TIERS.day && (
          <AggregatedScaleRow
            cells={lowerCells}
            colWidth={colWidth}
            height={DAY_HEADER_HEIGHT}
            transitionClass={transitionClass}
            highlightToday={true}
          />
        )}
      </div>
    </div>
  );
}

export const TimelineDateStrip = React.memo(TimelineDateStripInner);
