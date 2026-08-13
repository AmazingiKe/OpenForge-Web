/**
 * AI 状态建议卡片
 */
import React from 'react';
import { BrainCircuit } from 'lucide-react';

interface PersonalStatsFallback {
  aiTone?: 'positive' | 'neutral' | 'warning';
  aiAdvice?: string;
}

interface AIInsightCardProps {
  statusAdviceResults: Array<{ content: string; tone: string }>;
  statusAdviceLoading: boolean;
  statusAdviceError: string | null;
  personalStats: PersonalStatsFallback | null;
}

export function AIInsightCard({
  statusAdviceResults,
  statusAdviceLoading,
  statusAdviceError,
  personalStats,
}: AIInsightCardProps) {
  const latest = statusAdviceResults[0];
  const displayTone =
    latest?.tone ?? personalStats?.aiTone ?? 'positive';
  const displayContent =
    latest?.content ??
    personalStats?.aiAdvice ??
    '本周节奏整体健康，继续保持现在的推进方式就很好。';
  const hasAiResult = !!latest;

  return (
    <div
      className={`rounded-3xl p-6 border shadow-sm flex items-start gap-4 ${
        displayTone === 'warning'
          ? 'bg-rose-50 border-rose-100 dark:bg-rose-900/10 dark:border-rose-800'
          : displayTone === 'neutral'
          ? 'bg-amber-50 border-amber-100 dark:bg-amber-900/10 dark:border-amber-800'
          : 'bg-emerald-50 border-emerald-100 dark:bg-emerald-900/10 dark:border-emerald-800'
      }`}
    >
      <div
        className={`p-3 rounded-2xl shrink-0 ${
          displayTone === 'warning'
            ? 'bg-rose-200 text-rose-700'
            : displayTone === 'neutral'
            ? 'bg-amber-200 text-amber-700'
            : 'bg-emerald-200 text-emerald-700'
        }`}
      >
        <BrainCircuit size={24} />
      </div>
      <div className="min-w-0 flex-1">
        <h4
          className={`font-bold text-lg mb-1 ${
            displayTone === 'warning'
              ? 'text-rose-800 dark:text-rose-200'
              : displayTone === 'neutral'
              ? 'text-amber-800 dark:text-amber-200'
              : 'text-emerald-800 dark:text-emerald-200'
          }`}
        >
          AI 状态分析与建议
        </h4>
        {statusAdviceLoading ? (
          <p className="text-sm text-text-muted">加载中…</p>
        ) : statusAdviceError ? (
          <p className="text-sm text-rose-600">{statusAdviceError}</p>
        ) : (
          <p
            className={`text-sm leading-relaxed ${
              displayTone === 'warning'
                ? 'text-rose-700 dark:text-rose-300'
                : displayTone === 'neutral'
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {displayContent}
          </p>
        )}
        {!statusAdviceLoading && !statusAdviceError && !hasAiResult && (
          <p className="text-xs text-text-muted mt-2">
            AI 建议将每 12 小时自动更新
          </p>
        )}
      </div>
    </div>
  );
}
