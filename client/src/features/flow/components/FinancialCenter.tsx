import React, { useState, useEffect, useMemo, memo } from 'react';
import { ChevronLeft, ChevronRight, Target, LayoutDashboard, CalendarRange } from 'lucide-react';
import { getMonth } from 'date-fns';
import { useOutsourceCategories } from '@/shared/hooks/useOutsourceCategories';

import type { FinancialCenterProps, TabView } from './financial-center/types';
import { TotalView } from './financial-center/TotalView';
import { ProjectView } from './financial-center/ProjectView';
import { useFinancialPeriod } from './financial-center/hooks/useFinancialPeriod';
import { useWorkKinds } from './financial-center/hooks/useWorkKinds';
import { computeFinancials } from './financial-center/engine/computeFinancials';
import { computeAnnualStats } from './financial-center/engine/computeAnnualStats';
import { computeExpenseViz } from './financial-center/engine/computeExpenseViz';
import { computeProjectAnalysis } from './financial-center/engine/computeProjectAnalysis';

/**
 * 职责: 资金管理容器——组合时间/AI/工种 Hook 与计算引擎，分发到总资金 / 项目资金视图。
 * 场景: /flow/financial 页面主入口。
 * 可替换性: 纯组装层，计算逻辑全在 engine/，状态逻辑全在 hooks/，视图在 *View，三者可独立替换。
 */
export const FinancialCenter = memo<FinancialCenterProps>(({
  workUnitViews,
  projects,
  users,
  userRates,
  selectedProjectId,
  activeTab: activeTabProp,
  onTabChange,
  onSelectProject,
  onJumpToShot,
}) => {
  const { getCategoryById } = useOutsourceCategories();

  // --- Tab 状态（与路由双向同步）---
  const [activeTab, setActiveTab] = useState<TabView>(activeTabProp || 'total');
  useEffect(() => {
    if (activeTabProp && activeTabProp !== activeTab) {
      setActiveTab(activeTabProp);
    }
  }, [activeTabProp]);
  const handleTabChange = (tab: TabView) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  // --- Hook: 时间控制 / 工种数据 ---
  const period = useFinancialPeriod();
  const { categories: workKindCategories, kindNameMap } = useWorkKinds();

  // --- 计算引擎（纯函数，useMemo 包裹）---
  const financials = useMemo(
    () => computeFinancials({ workUnitViews, projects, users, userRates, dateRange: period.dateRange }),
    [workUnitViews, projects, users, userRates, period.dateRange]
  );
  const annualStats = useMemo(
    () =>
      computeAnnualStats({
        workUnitViews,
        projects,
        users,
        userRates,
        currentYear: period.currentYear,
        currentQuarter: period.currentQuarter,
        viewRangeMode: period.viewRangeMode,
      }),
    [workUnitViews, projects, users, userRates, period.currentYear, period.currentQuarter, period.viewRangeMode]
  );
  const expenseViz = useMemo(() => computeExpenseViz(financials), [financials]);
  const projectAnalysis = useMemo(
    () =>
      computeProjectAnalysis({
        selectedProjectId,
        projects,
        users,
        userRates,
        workUnitViews,
        workKindCategories,
        getCategoryById,
      }),
    [selectedProjectId, projects, users, userRates, workUnitViews, workKindCategories, getCategoryById]
  );

  return (
    <div className="flex-1 flex flex-col bg-gray-50/50 overflow-hidden font-sans min-h-0">
      {/* 顶部: 标题 + 时间控制 + Tab */}
      <div className="px-8 py-4 border-b border-gray-100 bg-white shrink-0 flex flex-col gap-4">
        <div className="flex items-center gap-4 w-full">
          {/* 主 Tab 切换 */}
          <div className="flex items-center gap-2 bg-gray-100 p-1 rounded-xl shrink-0">
            <button
              onClick={() => handleTabChange('total')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'total' ? 'bg-white text-black shadow-sm' : 'text-gray-500 hover:text-gray-900'}`}
            >
              <LayoutDashboard size={16} /> 总资金走向
            </button>
            <button
              onClick={() => handleTabChange('project')}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-bold transition-all ${activeTab === 'project' ? 'bg-white text-black shadow-sm' : 'text-gray-500 hover:text-gray-900'}`}
            >
              <Target size={16} /> 项目资金分析
            </button>
          </div>

          {/* 时间控制（仅总资金视图）*/}
          {activeTab === 'total' && (
            <>
              <div className="flex items-center gap-2 bg-gray-100 p-1 rounded-xl shadow-inner shrink-0">
                <div className="flex items-center bg-white rounded-lg shadow-sm px-2 py-1">
                  <button onClick={() => period.setCurrentYear((y) => y - 1)} className="p-1 text-gray-400 hover:text-black hover:bg-gray-50 rounded transition-colors"><ChevronLeft size={16} /></button>
                  <span className="text-sm font-bold text-gray-900 px-2 font-mono tabular-nums">{period.currentYear}</span>
                  <button onClick={() => period.setCurrentYear((y) => y + 1)} className="p-1 text-gray-400 hover:text-black hover:bg-gray-50 rounded transition-colors"><ChevronRight size={16} /></button>
                </div>

                <div className="flex gap-1 border-l border-gray-200 pl-2">
                  <button
                    onClick={() => { period.setCurrentQuarter('all'); period.setSelectedMonth('all'); }}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${period.currentQuarter === 'all' ? 'bg-black text-white shadow-md' : 'text-gray-500 hover:bg-white hover:text-gray-900'}`}
                  >
                    全年
                  </button>
                  <button
                    onClick={() => { period.setCurrentQuarter('H1'); period.setSelectedMonth('all'); }}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${period.currentQuarter === 'H1' ? 'bg-black text-white shadow-md' : 'text-gray-500 hover:bg-white hover:text-gray-900'}`}
                  >
                    H1
                  </button>
                  <button
                    onClick={() => { period.setCurrentQuarter('H2'); period.setSelectedMonth('all'); }}
                    className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${period.currentQuarter === 'H2' ? 'bg-black text-white shadow-md' : 'text-gray-500 hover:bg-white hover:text-gray-900'}`}
                  >
                    H2
                  </button>
                  {[1, 2, 3, 4].map((q) => (
                    <button
                      key={q}
                      onClick={() => { period.setCurrentQuarter(q); period.setSelectedMonth('all'); }}
                      className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all ${period.currentQuarter === q ? 'bg-black text-white shadow-md' : 'text-gray-500 hover:bg-white hover:text-gray-900'}`}
                    >
                      Q{q}
                    </button>
                  ))}
                </div>
              </div>

              {/* 跨年开关 */}
              <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl p-1 shadow-sm shrink-0">
                <button
                  onClick={() => period.setViewRangeMode((m) => (m === 'single' ? 'combined' : 'single'))}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${period.viewRangeMode === 'combined' ? 'bg-indigo-50 text-indigo-700 border border-indigo-100' : 'text-gray-500 hover:bg-gray-50'}`}
                >
                  <CalendarRange size={14} className={period.viewRangeMode === 'combined' ? 'text-indigo-500' : 'text-gray-400'} />
                  {period.viewRangeMode === 'combined' ? '包含上一年' : '仅看当年'}
                </button>
              </div>

              <div className="hidden h-8 w-px bg-gray-200 sm:block shrink-0"></div>

              <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-1 sm:pb-0 flex-1">
                <button
                  onClick={() => period.setSelectedMonth('all')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors border whitespace-nowrap shrink-0 ${period.selectedMonth === 'all' ? 'bg-gray-800 text-white border-gray-800' : 'bg-white text-gray-500 border-gray-200 hover:border-gray-300'}`}
                >
                  All {period.currentQuarter === 'all' ? 'Year' : (typeof period.currentQuarter === 'string' ? period.currentQuarter : 'Quarter')}
                </button>
                {period.monthsInQuarter.map((m) => {
                  const isCurrent = m === getMonth(new Date());
                  return (
                    <button
                      key={m}
                      onClick={() => period.setSelectedMonth(m)}
                      className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors border flex items-center gap-1.5 whitespace-nowrap shrink-0 ${period.selectedMonth === m ? 'bg-blue-600 text-white border-blue-600 shadow-sm' : 'bg-white border-gray-200 text-gray-600 hover:border-gray-300'}`}
                    >
                      {m + 1}月
                      {isCurrent && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse ring-2 ring-white/20"></span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-8">
        {activeTab === 'total' && (
          <TotalView
            financials={financials}
            annualStats={annualStats}
            kindNameMap={kindNameMap}
            expenseViz={expenseViz}
            viewRangeMode={period.viewRangeMode}
            currentYear={period.currentYear}
            currentQuarter={period.currentQuarter}
            selectedMonth={period.selectedMonth}
            monthsInQuarter={period.monthsInQuarter}
            todayQuarter={period.todayQuarter}
            onSelectProject={onSelectProject}
          />
        )}
        {activeTab === 'project' && (
          <ProjectView
            projectAnalysis={projectAnalysis}
            kindNameMap={kindNameMap}
            onJumpToShot={
              selectedProjectId && onJumpToShot
                ? (code) => onJumpToShot(selectedProjectId, code)
                : undefined
            }
          />
        )}
      </div>
    </div>
  );
});
