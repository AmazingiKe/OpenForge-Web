import React, { useState } from 'react';
import {
  ShieldAlert, Target, Clapperboard, Briefcase, Box,
  ListFilter, LineChart, Calculator,
} from 'lucide-react';
import { formatCurrency, formatPercent, safeAdd } from './utils';
import { UNCODED_SHOT_LABEL } from '@/shared/constants';
import type { ProjectViewProps, ProjectAnalysisResult } from './types';
import { CHART_COLORS } from '@/shared/constants/chartColors';
import { CostDonutChart } from './charts/CostDonutChart';
import { CostTreemap, type TreemapDatum } from './charts/CostTreemap';
import { CostDistributionDialog } from './charts/CostDistributionDialog';
import { OutsourceNestedPie } from './charts/OutsourceNestedPie';

// 镜头成本 treemap 最多显示的独立镜头块数，超出部分聚合为「其他 N 个」以免碎块
// 卡片仅做概览，块数过多标签会挤成省略号；全量明细走点击弹窗
const SHOT_TOP_LIMIT = 12;

// 单条明细 → treemap 数据项（弹窗全量 / 卡片 treemap 共用同一映射，杜绝口径分叉）
function shotToDatum(shot: ProjectAnalysisResult['productionShotsDetail'][number]): TreemapDatum {
  return { name: shot.code, value: shot.cost, extra: `${shot.taskCount} 环节` };
}
function outsourceItemToDatum(item: ProjectAnalysisResult['outsource']['topItems'][number]): TreemapDatum {
  return { name: item.name, value: item.value, extra: item.catLabel };
}

// 镜头明细 → treemap 数据：Top N 独立成块，剩余按 safeAdd 聚合为「其他」块（面积守恒）
function buildShotTreemapData(
  shots: ProjectAnalysisResult['productionShotsDetail'],
  limit: number,
): TreemapDatum[] {
  const data: TreemapDatum[] = shots.slice(0, limit).map(shotToDatum);
  const rest = shots.slice(limit);
  if (rest.length > 0) {
    let restCost = 0;
    let restTasks = 0;
    rest.forEach((shot) => {
      restCost = safeAdd(restCost, shot.cost);
      restTasks += shot.taskCount;
    });
    data.push({ name: `其他 ${rest.length} 个`, value: restCost, extra: `${restTasks} 环节` });
  }
  return data;
}

export function ProjectView({ projectAnalysis, kindNameMap, onJumpToShot }: ProjectViewProps) {
  // 成本分布弹窗：点击 treemap 热力图展开查看全量明细；kind 区分镜头/外包(仅镜头行可跳任务)
  const [distribution, setDistribution] = useState<{ title: string; data: TreemapDatum[]; kind: 'shot' | 'outsource' } | null>(null);

  // 镜头明细行点击 → 按 code 跳任务面板；「未编号」不是真实 code，不可跳
  const handleShotItemClick = (code: string) => {
    if (!onJumpToShot || code === UNCODED_SHOT_LABEL) {
      return;
    }
    onJumpToShot(code);
  };

  return (
    <div className="max-w-7xl mx-auto pb-12 animate-in fade-in zoom-in-95 duration-300">
      <div className="mb-8">
        <div className="flex items-center gap-2">
          <Target size={20} className="text-indigo-500" />
          <h3 className="text-lg font-bold text-text-base">项目资金分析</h3>
          <span className="text-xs text-text-muted font-mono ml-auto">单项目预算执行与健康度深度扫描</span>
        </div>
      </div>

      {projectAnalysis ? (
        <div className="space-y-8">
          <section className="bg-surface-elevated rounded-2xl border border-surface-border shadow-sm p-6">
            <div className="flex items-center gap-2 mb-6 border-b border-surface-border pb-4">
              <ShieldAlert className="text-text-muted" size={18} />
              <h3 className="text-lg font-bold text-text-base">项目资金与结果概览</h3>
              <div className={`ml-auto px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-2 ${projectAnalysis.status === 'Risk' ? 'bg-rose-50 text-rose-600 border-rose-100' : projectAnalysis.status === 'Warning' ? 'bg-amber-50 text-amber-600 border-amber-100' : 'bg-emerald-50 text-emerald-600 border-emerald-100'}`}>
                <span className={`w-2 h-2 rounded-full ${projectAnalysis.status === 'Risk' ? 'bg-rose-500' : projectAnalysis.status === 'Warning' ? 'bg-amber-500' : 'bg-emerald-500'}`}></span>
                {projectAnalysis.status === 'Risk' ? '风险 (Risk)' : projectAnalysis.status === 'Warning' ? '警告 (Warning)' : '正常 (Normal)'}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <div className="flex flex-col justify-center">
                <span className="text-xs font-bold text-text-muted uppercase tracking-widest mb-1">总预算 / 合同额</span>
                <div className="text-4xl font-bold font-mono text-text-base">{formatCurrency(projectAnalysis.budget)}</div>
              </div>

              <div className="flex flex-col justify-center space-y-3">
                <div className="flex items-start gap-2">
                  <span className="text-[10px] font-bold text-text-muted w-6 pt-1">PM</span>
                  <div className="flex flex-wrap gap-2">
                    {projectAnalysis.leads.pm.length > 0 ? (
                      projectAnalysis.leads.pm.map((u) => (
                        <div key={u.id} className="flex items-center gap-1 bg-surface-base rounded-full pr-2 pl-1 py-0.5 border border-surface-border">
                          <img src={u.avatar} className="w-4 h-4 rounded-full" alt={u.name} />
                          <span className="text-xs font-medium text-text-secondary">{u.name}</span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[10px] text-text-disabled italic pt-1">Unassigned</span>
                    )}
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-[10px] font-bold text-text-muted w-6 pt-1">PD</span>
                  <div className="flex flex-wrap gap-2">
                    {projectAnalysis.leads.pd.length > 0 ? (
                      projectAnalysis.leads.pd.map((u) => (
                        <div key={u.id} className="flex items-center gap-1 bg-surface-base rounded-full pr-2 pl-1 py-0.5 border border-surface-border">
                          <img src={u.avatar} className="w-4 h-4 rounded-full" alt={u.name} />
                          <span className="text-xs font-medium text-text-secondary">{u.name}</span>
                        </div>
                      ))
                    ) : (
                      <span className="text-[10px] text-text-disabled italic pt-1">Unassigned</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-col col-span-2 justify-center">
                <div className="flex justify-between items-end mb-3">
                  <div>
                    <div className="text-xs font-bold text-text-muted uppercase tracking-widest mb-1">已消耗 (Spent)</div>
                    <div className="text-3xl font-bold font-mono text-text-base">{formatCurrency(projectAnalysis.spent)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-bold text-text-muted uppercase tracking-widest mb-1">剩余预算 (Remaining)</div>
                    <div className={`text-3xl font-bold font-mono ${projectAnalysis.remainingBudget < 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                      {formatCurrency(projectAnalysis.remainingBudget)}
                    </div>
                  </div>
                </div>
                <div className="w-full bg-surface-border h-3 rounded-full overflow-hidden flex">
                  <div className="h-full bg-blue-500" title={kindNameMap.PRODUCTION} style={{ width: `${((projectAnalysis.budget ? projectAnalysis.costBreakdown.production / projectAnalysis.budget : 0) * 100)}%` }}></div>
                  <div className="h-full bg-purple-500" title={kindNameMap.OUTSOURCE} style={{ width: `${((projectAnalysis.budget ? projectAnalysis.costBreakdown.outsource / projectAnalysis.budget : 0) * 100)}%` }}></div>
                  <div className="h-full bg-emerald-500" title={kindNameMap.INTERNAL} style={{ width: `${((projectAnalysis.budget ? projectAnalysis.costBreakdown.general / projectAnalysis.budget : 0) * 100)}%` }}></div>
                  <div className="h-full bg-amber-500" title={kindNameMap.EXTRA} style={{ width: `${((projectAnalysis.budget ? projectAnalysis.costBreakdown.extra / projectAnalysis.budget : 0) * 100)}%` }}></div>
                </div>
                <div className="flex gap-4 mt-2 justify-start overflow-x-auto no-scrollbar">
                  <div className="flex items-center gap-1 text-[9px] font-bold text-text-muted whitespace-nowrap">
                    <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div> {kindNameMap.PRODUCTION}
                  </div>
                  <div className="flex items-center gap-1 text-[9px] font-bold text-text-muted whitespace-nowrap">
                    <div className="w-1.5 h-1.5 rounded-full bg-purple-500"></div> {kindNameMap.OUTSOURCE}
                  </div>
                  <div className="flex items-center gap-1 text-[9px] font-bold text-text-muted whitespace-nowrap">
                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div> {kindNameMap.INTERNAL}
                  </div>
                  <div className="flex items-center gap-1 text-[9px] font-bold text-text-muted whitespace-nowrap">
                    <div className="w-1.5 h-1.5 rounded-full bg-amber-500"></div> {kindNameMap.EXTRA}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section>
            <div className="flex items-center gap-2 mb-6">
              <LineChart size={20} className="text-indigo-500" />
              <h3 className="text-lg font-bold text-text-base">项目资金流转分析</h3>
              <span className="text-xs text-text-muted font-mono ml-auto">资金流向构成明细</span>
            </div>

            <div className="flex flex-col gap-6">
              <div className="bg-surface-elevated rounded-2xl border border-surface-border shadow-sm p-8">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2">
                    <Clapperboard className="text-blue-500" size={18} />
                    <h3 className="font-bold text-gray-900">{kindNameMap.PRODUCTION}类资金</h3>
                  </div>
                  <span className="text-xs text-gray-400 font-mono">强关联直出细节</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                  <div className="h-[300px]">
                    <CostDonutChart
                      data={projectAnalysis.production.breakdown}
                      centerLabel={{ title: 'Total', value: formatCurrency(projectAnalysis.production.total) }}
                      height={300}
                    />
                  </div>
                  <div className="bg-surface-base rounded-xl border border-surface-border p-4 h-[300px] flex flex-col">
                    <div className="flex justify-between items-center mb-3 pb-2 border-b border-surface-border">
                      <span className="text-xs font-bold text-text-muted uppercase tracking-wider flex items-center gap-1"><ListFilter size={12} /> 镜头成本占比</span>
                      <span className="text-[10px] text-text-muted">块越大越贵 · 点击看全部</span>
                    </div>
                    <div className="flex-1 min-h-0">
                      {projectAnalysis.productionShotsDetail.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setDistribution({
                              title: '镜头成本分布',
                              data: projectAnalysis.productionShotsDetail.map(shotToDatum),
                              kind: 'shot',
                            })
                          }
                          className="w-full h-full cursor-pointer rounded-lg hover:ring-2 hover:ring-blue-200 transition-shadow flex flex-col justify-center"
                          title="点击查看全部镜头价格分布"
                        >
                          <CostTreemap
                            data={buildShotTreemapData(projectAnalysis.productionShotsDetail, SHOT_TOP_LIMIT)}
                            height={220}
                          />
                        </button>
                      ) : (
                        <div className="text-center py-10 text-text-muted text-xs italic">暂无制作镜头成本数据</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-surface-elevated rounded-2xl border border-surface-border shadow-sm p-8">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2">
                    <Briefcase className="text-purple-500" size={18} />
                    <h3 className="font-bold text-text-base">外包投入</h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-xs font-bold text-purple-600 bg-purple-50 px-2 py-1 rounded">
                      占直出 {projectAnalysis.outsource.pctOfDirect.toFixed(1)}%
                    </div>
                    <span className="text-xs text-text-muted font-mono">外部产能采购</span>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                  <div className="h-[300px]">
                    <OutsourceNestedPie
                      categoryData={projectAnalysis.outsource.categoryData}
                      subtypeData={projectAnalysis.outsource.subtypeData}
                      height={300}
                    />
                  </div>
                  <div className="bg-surface-base rounded-xl border border-surface-border p-4 h-[300px] flex flex-col">
                    <div className="flex justify-between items-center mb-3 pb-2 border-b border-surface-border">
                      <span className="text-xs font-bold text-text-muted uppercase tracking-wider flex items-center gap-1"><ListFilter size={12} /> 外包成本占比</span>
                      <span className="text-[10px] text-text-muted">块越大越贵 · 点击看全部</span>
                    </div>
                    <div className="flex-1 min-h-0">
                      {projectAnalysis.outsource.topItems.length > 0 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setDistribution({
                              title: '外包成本分布',
                              data: projectAnalysis.outsource.topItems.map(outsourceItemToDatum),
                              kind: 'outsource',
                            })
                          }
                          className="w-full h-full cursor-pointer rounded-lg hover:ring-2 hover:ring-purple-200 transition-shadow flex flex-col justify-center"
                          title="点击查看全部外包价格分布"
                        >
                          <CostTreemap
                            data={projectAnalysis.outsource.topItems.map(outsourceItemToDatum)}
                            height={220}
                          />
                        </button>
                      ) : (
                        <div className="text-center py-10 text-text-muted text-xs italic">暂无外包投入数据</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-surface-elevated rounded-2xl border border-surface-border shadow-sm p-8">
                <div className="flex items-center gap-2 mb-4">
                  <Box className="text-emerald-500" size={18} />
                  <h3 className="font-bold text-gray-900">{kindNameMap.INTERNAL} 与 {kindNameMap.EXTRA}</h3>
                </div>
                <div className="flex items-center gap-8">
                  <div className="h-32 w-32 shrink-0">
                    <CostDonutChart
                      data={[
                        { name: kindNameMap.INTERNAL, value: projectAnalysis.costBreakdown.general, color: CHART_COLORS.income },
                        { name: kindNameMap.EXTRA, value: projectAnalysis.costBreakdown.extra, color: CHART_COLORS.budget },
                      ].filter((d) => d.value > 0)}
                      radius={['50%', '78%']}
                      showLegend={false}
                      height={128}
                    />
                  </div>
                  <div className="flex-1 space-y-4">
                    <div className="flex justify-between items-center border-b border-gray-50 pb-2">
                      <span className="text-xs font-bold text-gray-500 uppercase tracking-wider">总计 (Total)</span>
                      <span className="text-xl font-bold font-mono text-gray-900">{formatCurrency(projectAnalysis.generalExtra.total)}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      {[
                        { name: kindNameMap.INTERNAL, value: projectAnalysis.costBreakdown.general, color: CHART_COLORS.income },
                        { name: kindNameMap.EXTRA, value: projectAnalysis.costBreakdown.extra, color: CHART_COLORS.budget },
                      ]
                        .filter((d) => d.value > 0)
                        .map((item) => (
                          <div key={item.name} className="flex justify-between items-center text-xs bg-surface-base p-2 rounded-lg border border-surface-border">
                            <span className="flex items-center gap-2 text-text-secondary font-medium">
                              <div className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }}></div>
                              {item.name}
                            </span>
                            <span className="font-mono font-bold text-text-base">{formatCurrency(item.value)}</span>
                          </div>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-surface-base rounded-2xl border border-surface-border p-6">
            <div className="flex items-center gap-2 mb-6">
              <Target className="text-text-base" size={18} />
              <h3 className="font-bold text-text-base">结果预测</h3>
              <span className="text-xs text-text-muted font-mono ml-auto">如果不调整，最终会怎样？</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div className="bg-surface-elevated rounded-xl p-5 border border-surface-border shadow-sm flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-text-muted uppercase tracking-widest mb-1">当前实际毛利率</div>
                  <div className={`text-3xl font-bold font-mono ${projectAnalysis.currentMargin >= 0 ? 'text-text-base' : 'text-rose-600'}`}>
                    {formatPercent(projectAnalysis.currentMargin)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold text-text-muted uppercase tracking-widest mb-1">已确认毛利</div>
                  <div className="text-lg font-bold font-mono text-text-secondary">{formatCurrency(projectAnalysis.income - projectAnalysis.spent)}</div>
                </div>
              </div>
              <div className={`rounded-xl p-5 border shadow-sm flex items-center justify-between relative overflow-hidden ${projectAnalysis.forecastMargin < 0 ? 'bg-rose-50 border-rose-100' : 'bg-blue-50 border-blue-100'}`}>
                <div className="relative z-10">
                  <div className={`text-xs font-bold uppercase tracking-widest mb-1 flex items-center gap-1 ${projectAnalysis.forecastMargin < 0 ? 'text-rose-400' : 'text-blue-400'}`}>
                    <LineChart size={12} /> 完结预测毛利率
                  </div>
                  <div className={`text-3xl font-bold font-mono ${projectAnalysis.forecastMargin < 0 ? 'text-rose-600' : 'text-blue-600'}`}>
                    {formatPercent(projectAnalysis.forecastMargin)}
                  </div>
                </div>
                <div className="relative z-10 text-right">
                  <div className={`text-xs font-bold uppercase tracking-widest mb-1 ${projectAnalysis.forecastMargin < 0 ? 'text-rose-400' : 'text-blue-400'}`}>预测最终毛利</div>
                  <div className={`text-lg font-bold font-mono ${projectAnalysis.forecastMargin < 0 ? 'text-rose-600' : 'text-blue-600'}`}>
                    {formatCurrency(projectAnalysis.forecastProfit)}
                  </div>
                </div>
              </div>
            </div>

            {/* 计算明细: 展示预测总成本的完整推导, 消除"黑盒数字"感 */}
            <div className="mt-6 bg-surface-elevated rounded-xl p-5 border border-surface-border shadow-sm">
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <Calculator size={14} className="text-text-muted" />
                <span className="text-xs font-bold text-text-muted uppercase tracking-wider">计算明细</span>
                <span className="text-[10px] text-text-muted font-mono ml-auto">预测总成本 = max(已排期总成本, 已发生 ÷ 时间进度)</span>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div>
                  <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1">时间进度</div>
                  <div className="text-lg font-bold font-mono text-text-base">{(projectAnalysis.forecast.timeProgress * 100).toFixed(1)}%</div>
                  <div className="text-[10px] text-text-muted font-mono">{projectAnalysis.forecast.elapsedDays} / {projectAnalysis.forecast.totalDays} 天</div>
                  <div className="mt-1.5 h-1 rounded-full bg-surface-border overflow-hidden">
                    <div className="h-full bg-blue-500" style={{ width: `${Math.min(projectAnalysis.forecast.timeProgress * 100, 100)}%` }} />
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1">已发生成本</div>
                  <div className="text-lg font-bold font-mono text-text-base">{formatCurrency(projectAnalysis.forecast.incurredCost)}</div>
                  <div className="text-[10px] text-text-muted">人力按时间段归属 · 外包/额外登记即发生</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1">已排期总成本</div>
                  <div className="text-lg font-bold font-mono text-text-base">{formatCurrency(projectAnalysis.forecast.committedCost)}</div>
                  <div className="text-[10px] text-text-muted">含未来排期，最终成本硬底线</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1">日均消耗</div>
                  <div className="text-lg font-bold font-mono text-text-base">{formatCurrency(projectAnalysis.forecast.dailyBurn)}</div>
                  <div className="text-[10px] text-text-muted">已发生 ÷ 已过天数</div>
                </div>
              </div>

              <div className="mt-4 pt-3 border-t border-surface-border flex flex-wrap items-center gap-2 text-xs">
                <span className={`px-2 py-1 rounded-md border font-mono ${projectAnalysis.forecast.burnForecastCost >= projectAnalysis.forecast.committedCost ? 'bg-blue-50 text-blue-700 border-blue-100 font-bold' : 'bg-surface-base text-text-muted border-surface-border'}`}>
                  燃尽外推 {formatCurrency(projectAnalysis.forecast.burnForecastCost)}
                </span>
                <span className="text-text-muted">vs</span>
                <span className={`px-2 py-1 rounded-md border font-mono ${projectAnalysis.forecast.committedCost > projectAnalysis.forecast.burnForecastCost ? 'bg-blue-50 text-blue-700 border-blue-100 font-bold' : 'bg-surface-base text-text-muted border-surface-border'}`}>
                  已排期 {formatCurrency(projectAnalysis.forecast.committedCost)}
                </span>
                <span className="text-text-muted">→ 取较大者</span>
                <span className="px-2 py-1 rounded-md bg-gray-900 text-white font-mono font-bold">
                  预测总成本 {formatCurrency(projectAnalysis.forecast.forecastCost)}
                </span>
                <span className="text-text-muted">→</span>
                <span className={`px-2 py-1 rounded-md border font-mono font-bold ${projectAnalysis.forecastProfit < 0 ? 'bg-rose-50 text-rose-700 border-rose-100' : 'bg-emerald-50 text-emerald-700 border-emerald-100'}`}>
                  预测毛利 = 合同额 {formatCurrency(projectAnalysis.income)} − 预测成本 = {formatCurrency(projectAnalysis.forecastProfit)}
                </span>
              </div>
            </div>
          </section>

        </div>
      ) : (
        <div className="text-center py-20 text-text-muted bg-surface-base rounded-2xl border border-dashed border-surface-border">
          <Target size={48} className="mx-auto mb-4 opacity-20" />
          <p>请选择上方的一个项目以查看详情</p>
        </div>
      )}

      {distribution && (
        <CostDistributionDialog
          title={distribution.title}
          data={distribution.data}
          onClose={() => setDistribution(null)}
          onItemClick={distribution.kind === 'shot' && onJumpToShot ? handleShotItemClick : undefined}
          itemClickHint={distribution.kind === 'shot' ? '点击跳转到该镜头的制作任务' : undefined}
        />
      )}
    </div>
  );
}
