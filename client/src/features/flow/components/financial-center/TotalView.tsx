import React from 'react';
import {
  Wallet, TrendingUp, Activity, Users, Briefcase, Building2, Box,
  BarChart3, Target, CircleDollarSign, History,
} from 'lucide-react';
import { formatCurrency, getProjectHue, formatPercent } from './utils';
import { SectionSeparator } from './SectionSeparator';
import type { TotalViewProps } from './types';
import { QuarterlyRevenueChart } from './charts/QuarterlyRevenueChart';
import { CostCompositionBar } from './charts/CostCompositionBar';
import { CostDonutChart } from './charts/CostDonutChart';
import { CHART_COLORS } from '@/shared/constants/chartColors';

export function TotalView(props: TotalViewProps) {
  const {
    financials,
    annualStats,
    kindNameMap,
    expenseViz,
    viewRangeMode,
    currentYear,
    currentQuarter,
    selectedMonth,
    todayQuarter,
    onSelectProject,
  } = props;

  // 四类型「按项目细分」饼图配置：label/数据/该类型总额一一对应，避免四份重复 JSX
  const typeExpensePies = [
    { key: 'production', label: kindNameMap.PRODUCTION, data: expenseViz.productionPie, total: financials.direct.total.labor },
    { key: 'outsource', label: kindNameMap.OUTSOURCE, data: expenseViz.outsourcePie, total: financials.direct.total.outsource },
    { key: 'internal', label: kindNameMap.INTERNAL, data: expenseViz.internalPie, total: financials.direct.total.general },
    { key: 'extra', label: kindNameMap.EXTRA, data: expenseViz.extraPie, total: financials.direct.total.extra },
  ];

  return (
    <div className="max-w-7xl mx-auto pb-12">
      <section className="animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex items-center gap-2 mb-4">
          <Wallet size={20} className="text-emerald-500" />
          <h3 className="text-lg font-bold text-text-base">总营收</h3>
          <span className="text-xs text-text-muted font-mono ml-auto">资金的总收入与趋势</span>
        </div>

        <div className="bg-surface-elevated rounded-2xl border border-surface-border shadow-sm overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-surface-border">
            <div className="p-8 bg-emerald-50/20 flex flex-col justify-center relative group">
              <div className="absolute top-0 right-0 p-6 opacity-5 group-hover:opacity-10 transition-opacity">
                <Wallet size={100} className="text-emerald-600" />
              </div>
              <div>
                <div className="text-sm font-bold text-emerald-800 uppercase tracking-wider mb-2">周期内项目总营收</div>
                <div className="text-4xl font-bold text-text-base font-mono mb-1">{formatCurrency(financials.income)}</div>
                <div className="text-xs text-text-muted">
                  {viewRangeMode === 'combined'
                    ? `${currentYear - 1} - ${currentYear} Combined View`
                    : (currentQuarter === 'all' ? 'Full Year' : (typeof currentQuarter === 'number' ? `Q${currentQuarter}` : currentQuarter))
                  }
                  {selectedMonth !== 'all' && ` (Month ${(selectedMonth as number) + 1})`}
                </div>
              </div>

              <div className="mt-8">
                <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-3 flex items-center justify-between">
                  <span>主要收入项目</span>
                  {financials.topProjects.length > 0 && (
                    <span className="text-text-muted/70 font-mono normal-case tracking-normal">
                      共 {financials.topProjects.length} 个
                    </span>
                  )}
                </div>
                <div className="space-y-3 max-h-72 overflow-y-auto pr-1 -mr-1 [scrollbar-width:thin]">
                  {financials.topProjects.length > 0 ? (
                    financials.topProjects.map((item) => {
                      const canJump = Boolean(onSelectProject && item.project);
                      if (!canJump) {
                        return (
                          <div key={item.id} className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2 truncate">
                              <div className="w-2 h-2 rounded-full ring-2 ring-white shrink-0" style={{ backgroundColor: `hsl(${getProjectHue(item.project)}, 70%, 50%)` }}></div>
                              <div className="flex flex-col truncate">
                                <span className="font-bold text-text-secondary truncate max-w-[140px]">{item.project?.name || 'Unknown'}</span>
                                {item.isCrossYear && (
                                  <span className="text-[9px] text-orange-500 font-medium flex items-center gap-0.5">
                                    <History size={8} /> 跨年延续
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="font-mono text-emerald-600 font-bold bg-surface-elevated px-1.5 py-0.5 rounded border border-emerald-100">{formatCurrency(item.amount)}</span>
                          </div>
                        );
                      }
                      return (
                        <button
                          type="button"
                          key={item.id}
                          onClick={() => onSelectProject?.(item.project!.id)}
                          className="flex items-center justify-between text-xs w-full text-left rounded-lg px-1 py-0.5 -mx-1 hover:bg-emerald-50/60 transition-colors group"
                          title={`查看 ${item.project?.name} 的项目资金分析`}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <div className="w-2 h-2 rounded-full ring-2 ring-white shrink-0" style={{ backgroundColor: `hsl(${getProjectHue(item.project)}, 70%, 50%)` }}></div>
                            <div className="flex flex-col truncate">
                              <span className="font-bold text-text-secondary truncate max-w-[140px] group-hover:text-emerald-700">{item.project?.name || 'Unknown'}</span>
                              {item.isCrossYear && (
                                <span className="text-[9px] text-orange-500 font-medium flex items-center gap-0.5">
                                  <History size={8} /> 跨年延续
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="font-mono text-emerald-600 font-bold bg-surface-elevated px-1.5 py-0.5 rounded border border-emerald-100">{formatCurrency(item.amount)}</span>
                        </button>
                      );
                    })
                  ) : (
                    <div className="text-xs text-text-muted italic">暂无收入记录</div>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-2 p-6 flex flex-col">
              <div className="flex justify-between items-center mb-6">
                <div className="flex items-center gap-2">
                  <BarChart3 size={18} className="text-text-muted" />
                  <span className="text-sm font-bold text-text-secondary">
                    {viewRangeMode === 'combined' ? '两年对比趋势 (2-Year Trend)' : 'Q1-Q4 营收趋势'}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5 bg-surface-base px-2 py-1 rounded text-[10px] font-bold text-text-muted border border-surface-border">
                    <Target size={12} className="text-emerald-500" />
                    Current: Q{todayQuarter}
                  </div>
                </div>
              </div>

              <div className="flex-1 min-h-[240px]">
                <QuarterlyRevenueChart
                  data={annualStats.chartData}
                  viewRangeMode={viewRangeMode}
                  height={260}
                />
              </div>

              <div className="grid grid-cols-3 gap-4 mt-6 pt-4 border-t border-surface-border">
                <div className="text-center">
                  <div className="text-[10px] text-text-muted uppercase font-bold tracking-wider mb-1">H1 (上半年)</div>
                  <div className="text-lg font-bold text-text-base font-mono">{formatCurrency(annualStats.h1)}</div>
                </div>
                <div className="text-center border-l border-surface-border">
                  <div className="text-[10px] text-text-muted uppercase font-bold tracking-wider mb-1">H2 (下半年)</div>
                  <div className="text-lg font-bold text-text-base font-mono">{formatCurrency(annualStats.h2)}</div>
                </div>
                <div className="text-center border-l border-surface-border bg-surface-base rounded-lg mx-2">
                  <div className="text-[10px] text-text-muted uppercase font-bold tracking-wider mb-1 pt-1">合计</div>
                  <div className="text-lg font-bold text-emerald-600 font-mono pb-1">{formatCurrency(annualStats.total)}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <SectionSeparator />

      <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 delay-100">
        <div className="flex items-center gap-2 mb-4">
          <TrendingUp size={20} className="text-rose-500" />
          <h3 className="text-lg font-bold text-text-base">总支出</h3>
        </div>

        <div className="bg-surface-elevated rounded-2xl border border-surface-border shadow-sm overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-surface-border">
            <div className="p-6 lg:col-span-1 flex flex-col justify-center bg-surface-base/50">
              <h4 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-2 flex items-center gap-1">
                <Activity size={12} /> 已发生的总支出
              </h4>
              <div className="text-3xl font-bold text-text-base font-mono mb-2">
                {formatCurrency(financials.direct.totalActual)}
              </div>
            </div>
            <div className="p-6 lg:col-span-1 flex flex-col justify-center">
              <h4 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-2 flex items-center gap-1">
                <Users size={12} className="text-blue-500" /> {kindNameMap.PRODUCTION}
              </h4>
              <div className="text-xl font-bold text-text-base font-mono mb-1">{formatCurrency(financials.direct.total.labor)}</div>
            </div>
            <div className="p-6 lg:col-span-1 flex flex-col justify-center">
              <h4 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-2 flex items-center gap-1">
                <Briefcase size={12} className="text-purple-500" /> {kindNameMap.OUTSOURCE}
              </h4>
              <div className="text-xl font-bold text-text-base font-mono mb-1">{formatCurrency(financials.direct.total.outsource)}</div>
            </div>
            <div className="p-6 lg:col-span-1 flex flex-col justify-center">
              <h4 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-2 flex items-center gap-1">
                <Building2 size={12} className="text-emerald-500" /> {kindNameMap.INTERNAL}
              </h4>
              <div className="text-xl font-bold text-text-base font-mono mb-1">{formatCurrency(financials.direct.total.general)}</div>
            </div>
            <div className="p-6 lg:col-span-1 flex flex-col justify-center">
              <h4 className="text-xs font-bold text-text-muted uppercase tracking-wider mb-2 flex items-center gap-1">
                <Box size={12} className="text-amber-500" /> {kindNameMap.EXTRA}
              </h4>
              <div className="text-xl font-bold text-text-base font-mono mb-1">{formatCurrency(financials.direct.total.extra)}</div>
            </div>
          </div>

          <div className="px-6 py-6 border-t border-surface-border">
            <div className="text-xs font-bold text-text-secondary mb-3 flex justify-between">
              <span>项目内所有直出构成</span>
              <span className="text-[10px] text-text-muted font-normal hover:text-text-secondary transition-colors cursor-help" title="移入色块查看详情">Mouse over for details</span>
            </div>
            <CostCompositionBar
              segments={[
                { name: kindNameMap.PRODUCTION, value: expenseViz.laborVal, color: CHART_COLORS.production },
                { name: kindNameMap.OUTSOURCE, value: expenseViz.outsourceVal, color: CHART_COLORS.outsource },
                { name: kindNameMap.INTERNAL, value: expenseViz.generalVal, color: CHART_COLORS.internal },
                { name: kindNameMap.EXTRA, value: expenseViz.extraVal, color: CHART_COLORS.extra },
              ]}
            />
          </div>

          <div className="px-6 py-6 border-t border-surface-border">
            <div className="text-xs font-bold text-text-secondary mb-1 flex justify-between">
              <span>各项目支出占比</span>
              <span className="text-[10px] text-text-muted font-normal">按项目维度细分，含非项目消耗</span>
            </div>
            {expenseViz.projectPie.length > 0 ? (
              <CostDonutChart
                data={expenseViz.projectPie}
                height={320}
                centerLabel={{ title: '总支出', value: formatCurrency(financials.direct.totalActual) }}
              />
            ) : (
              <div className="text-xs text-text-muted italic py-8 text-center">暂无支出记录</div>
            )}
          </div>

          <div className="px-6 py-6 border-t border-surface-border">
            <div className="text-xs font-bold text-text-secondary mb-4 flex justify-between">
              <span>各类型支出的项目细分</span>
              <span className="text-[10px] text-text-muted font-normal">每类支出被哪些项目花掉</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
              {typeExpensePies.map((pie) => (
                <div key={pie.key} className="rounded-xl border border-surface-border bg-surface-base/40 p-4">
                  <div className="text-xs font-bold text-text-secondary mb-1 flex justify-between items-baseline">
                    <span>{pie.label}</span>
                    <span className="font-mono text-text-muted text-[11px]">{formatCurrency(pie.total)}</span>
                  </div>
                  {pie.data.length > 0 ? (
                    <CostDonutChart
                      data={pie.data}
                      height={260}
                      centerLabel={{ title: pie.label, value: formatCurrency(pie.total) }}
                    />
                  ) : (
                    <div className="text-xs text-text-muted italic py-12 text-center">暂无{pie.label}支出</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <SectionSeparator />

      <section className="animate-in fade-in slide-in-from-bottom-4 duration-500 delay-200">
        <div className="flex items-center gap-2 mb-4">
          <CircleDollarSign size={20} className="text-blue-600" />
          <h3 className="text-lg font-bold text-text-base">总结果</h3>
        </div>

        <div className="bg-surface-elevated rounded-2xl border border-surface-border shadow-sm overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-surface-border">
            <div className="p-8 flex flex-col justify-center relative overflow-hidden">
              <div className="absolute top-0 right-0 p-6 opacity-5">
                <CircleDollarSign size={80} className="text-blue-600" />
              </div>
              <div className="relative z-10">
                <div className="text-sm font-bold text-text-secondary mb-2 flex items-center gap-2">
                  <Wallet size={16} /> 总毛利
                </div>
                <div className={`text-4xl font-bold font-mono tracking-tight ${financials.result.grossProfit >= 0 ? 'text-blue-600' : 'text-rose-600'}`}>
                  {formatCurrency(financials.result.grossProfit)}
                </div>
              </div>
            </div>

            <div className="p-8 flex flex-col justify-center bg-surface-base/30">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <div className="text-sm font-bold text-text-secondary flex items-center gap-2">
                    <TrendingUp size={16} /> 总毛利率
                  </div>
                </div>
                <div className={`px-2 py-1 rounded text-[10px] font-bold border ${financials.result.grossMargin >= 30 ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-amber-50 text-amber-600 border-amber-100'}`}>
                  Target: 30%
                </div>
              </div>
              <div className={`text-4xl font-bold font-mono tracking-tight mb-4 ${financials.result.grossMargin >= 0 ? 'text-text-base' : 'text-rose-600'}`}>
                {formatPercent(financials.result.grossMargin)}
              </div>
              <div className="w-full bg-surface-border h-2 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-1000 ${financials.result.grossMargin >= 30 ? 'bg-emerald-500' : financials.result.grossMargin > 0 ? 'bg-amber-500' : 'bg-rose-500'}`}
                  style={{ width: `${Math.min(Math.max(financials.result.grossMargin, 0), 100)}%` }}
                ></div>
              </div>
            </div>

            <div className={`p-8 flex flex-col justify-center ${financials.result.grossMargin < 20 ? 'bg-rose-50' : 'bg-surface-elevated'}`}>
              <div className="flex items-center gap-2 mb-4">
                <div className={`p-2 rounded-lg bg-surface-elevated shadow-sm ${financials.result.grossMargin < 20 ? 'text-rose-600' : 'text-text-muted'}`}>
                  <Activity size={20} />
                </div>
                <span className={`text-sm font-bold uppercase tracking-wider ${financials.result.grossMargin < 20 ? 'text-rose-600' : 'text-text-muted'}`}>系统状态评估</span>
              </div>
              <div className={`text-2xl font-bold mb-2 ${financials.result.grossMargin < 20 ? 'text-rose-600' : 'text-text-base'}`}>
                {financials.result.grossMargin < 20 ? '风险 (Risk)' : '正常 (Normal)'}
              </div>
              <p className="text-xs text-text-muted leading-relaxed opacity-90">
                {financials.result.grossMargin < 20
                  ? '毛利率低于20%警戒线，需重点审查直出成本与项目报价。'
                  : '各项指标处于正常区间。'}
              </p>
            </div>
          </div>
        </div>
      </section>

    </div>
  );
}
