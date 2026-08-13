/**
 * 团队 4 张汇总卡片
 */
import React from 'react';
import { Coffee, Activity, AlertCircle, TrendingUp } from 'lucide-react';
import { STATUS_TYPES } from './constants';

interface AggregateSummary {
  total: number;
  busy: number;
  efficient: number;
  crunch: number;
  relaxed: number;
}

interface TeamSummaryCardsProps {
  aggregateSummary: AggregateSummary;
}

export function TeamSummaryCards({
  aggregateSummary,
}: TeamSummaryCardsProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      <div className="bg-surface-base p-6 rounded-2xl">
        <div className="flex justify-between items-start mb-2">
          <span className="text-xs font-bold text-text-muted uppercase tracking-widest">
            {STATUS_TYPES.LOW}
          </span>
          <Coffee className="text-emerald-500" size={16} />
        </div>
        <div className="text-3xl font-bold text-text-base">
          {Math.round(
            (aggregateSummary.relaxed / (aggregateSummary.total || 1)) * 100
          )}
          %
        </div>

      </div>
      <div className="bg-surface-base p-6 rounded-2xl">
        <div className="flex justify-between items-start mb-2">
          <span className="text-xs font-bold text-text-muted uppercase tracking-widest">
            {STATUS_TYPES.NORMAL}
          </span>
          <Activity className="text-blue-500" size={16} />
        </div>
        <div className="text-3xl font-bold text-text-base">
          {aggregateSummary.busy}{' '}
          <span className="text-sm font-normal text-text-muted">人</span>
        </div>

      </div>
      <div className="bg-surface-base p-6 rounded-2xl">
        <div className="flex justify-between items-start mb-2">
          <span className="text-xs font-bold text-text-muted uppercase tracking-widest">
            {STATUS_TYPES.HIGH}
          </span>
          <TrendingUp className="text-purple-500" size={16} />
        </div>
        <div className="text-3xl font-bold text-text-base">
          {aggregateSummary.efficient}{' '}
          <span className="text-sm font-normal text-text-muted">人</span>
        </div>

      </div>
      <div className="bg-surface-base p-6 rounded-2xl">
        <div className="flex justify-between items-start mb-2">
          <span className="text-xs font-bold text-text-muted uppercase tracking-widest">
            {STATUS_TYPES.EPIC}
          </span>
          <AlertCircle className="text-rose-500" size={16} />
        </div>
        <div className="text-3xl font-bold text-text-base">
          {aggregateSummary.crunch}{' '}
          <span className="text-sm font-normal text-text-muted">人</span>
        </div>

      </div>
    </div>
  );
}
