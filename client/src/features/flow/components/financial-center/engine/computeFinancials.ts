import type { Project, User, UserRate, WorkUnitView } from '@/shared/types';
import { parseISO } from '@/shared/constants';
import { isWithinInterval, safeAdd, getWorkUnitCost } from '../utils';
import { amortizeBudgetToRange } from './amortize';
import { classifyCost, classifyCompanyCost } from './classifyCost';
import type { TotalViewFinancials, ProjectKindExpense } from '../types';

/** 区间财务汇总入参 */
export interface ComputeFinancialsInput {
  workUnitViews: WorkUnitView[];
  projects: Project[];
  users: User[];
  userRates: UserRate[];
  dateRange: { start: Date; end: Date };
}

/** 完整区间财务结果（含 TotalView 所需字段 + 项目/公司明细） */
export interface FinancialsResult extends TotalViewFinancials {
  direct: TotalViewFinancials['direct'] & {
    project: {
      total: number;
      labor: { actual: number; planned: number };
      outsource: number;
      general: number;
      extra: number;
    };
    company: {
      total: number;
      general: number;
      extra: number;
    };
  };
}

/**
 * 职责: 按时间区间聚合营收（项目预算摊销）与四类支出，产出毛利/净利。
 * 场景: 总资金走向视图的核心数据引擎。
 * 可替换性: 纯函数无 React 依赖，输入全显式，可单测、可替换营收/成本口径。
 */
export function computeFinancials(input: ComputeFinancialsInput): FinancialsResult {
  const { workUnitViews, projects, users, userRates, dateRange } = input;
  const range = { start: dateRange.start, end: dateRange.end };

  // 按时间段（或 createdAt 回退）过滤落在区间内的工作单元
  const activeWorkUnits = workUnitViews.filter((wuv) => {
    if (wuv.timeSpans.length > 0) {
      return wuv.timeSpans.some(({ span }) => isWithinInterval(parseISO(span.startAt), range));
    }
    return isWithinInterval(parseISO(wuv.unit.createdAt), range);
  });

  let income = 0;
  // 营收口径包含归档项目: 归档不影响历史营收事实
  const projectRevenueMap: Record<string, number> = {};
  const revenueProjects = projects;

  // 营收: 项目预算按工期天数摊销到区间(与 computeAnnualStats 共用 amortizeBudgetToRange 口径)
  revenueProjects.forEach((p) => {
    projectRevenueMap[p.id] = 0;

    if (!p.startDate || !p.deliveryDate) {
      return;
    }
    const pStart = parseISO(p.startDate);
    const pEnd = parseISO(p.deliveryDate);

    const revenuePart = amortizeBudgetToRange(p.budget || 0, pStart, pEnd, range.start, range.end);
    if (revenuePart > 0) {
      // 每项目 round 到分；income 与 map 同源，单区间内 income === Σ各项目营收(自洽闭合)
      income = safeAdd(income, revenuePart);
      projectRevenueMap[p.id] = safeAdd(projectRevenueMap[p.id], revenuePart);
    }
  });

  let actualProjectLabor = 0;
  let plannedProjectLabor = 0;
  let actualProjectOutsource = 0;
  let actualProjectGeneral = 0;
  let actualProjectExtra = 0;

  let actualCompanyLabor = 0;
  let actualCompanyGeneral = 0;
  let actualCompanyExtra = 0;

  // 项目级支出按 projectId × 四桶累加，用于「总支出」按类型的项目细分
  const projectExpenseByKind: Record<string, ProjectKindExpense> = {};
  // 惰性初始化某项目的四桶账本（避免每次访问写三元）
  const ensureKindBucket = (projectId: string): ProjectKindExpense => {
    if (!projectExpenseByKind[projectId]) {
      projectExpenseByKind[projectId] = { labor: 0, outsource: 0, general: 0, extra: 0 };
    }
    return projectExpenseByKind[projectId];
  };

  // 成本累加（仅支出）
  activeWorkUnits.forEach((wuv) => {
    const { actual, planned } = getWorkUnitCost(wuv, users, userRates);

    if (wuv.unit.projectId) {
      // 项目级: 四桶归类, 同步记入该项目对应桶
      const projBucket = ensureKindBucket(wuv.unit.projectId);
      const bucket = classifyCost(wuv);
      if (bucket === 'outsource') {
        actualProjectOutsource = safeAdd(actualProjectOutsource, actual);
        projBucket.outsource = safeAdd(projBucket.outsource, actual);
      } else if (bucket === 'extra') {
        actualProjectExtra = safeAdd(actualProjectExtra, actual);
        projBucket.extra = safeAdd(projBucket.extra, actual);
      } else if (bucket === 'general') {
        actualProjectGeneral = safeAdd(actualProjectGeneral, actual);
        projBucket.general = safeAdd(projBucket.general, actual);
      } else {
        actualProjectLabor = safeAdd(actualProjectLabor, actual);
        plannedProjectLabor = safeAdd(plannedProjectLabor, planned);
        projBucket.labor = safeAdd(projBucket.labor, actual);
      }
    } else {
      // 公司级: 独立三桶策略（默认 general）
      const bucket = classifyCompanyCost(wuv);
      if (bucket === 'extra') {
        actualCompanyExtra = safeAdd(actualCompanyExtra, actual);
      } else if (bucket === 'labor') {
        actualCompanyLabor = safeAdd(actualCompanyLabor, actual);
      } else {
        actualCompanyGeneral = safeAdd(actualCompanyGeneral, actual);
      }
    }
  });

  // 汇总四大全局桶（用于「总支出」展示）
  const totalLabor = safeAdd(actualProjectLabor, actualCompanyLabor);
  const totalOutsource = actualProjectOutsource;
  const totalGeneral = safeAdd(actualProjectGeneral, actualCompanyGeneral);
  const totalExtra = safeAdd(actualProjectExtra, actualCompanyExtra);

  const totalProjectDirect = safeAdd(
    safeAdd(actualProjectLabor, actualProjectOutsource),
    safeAdd(actualProjectGeneral, actualProjectExtra)
  );
  const totalCompanyDirect = safeAdd(
    safeAdd(actualCompanyLabor, actualCompanyGeneral),
    actualCompanyExtra
  );
  const totalOutflow = safeAdd(totalProjectDirect, totalCompanyDirect);

  const projectGrossProfit = income - totalProjectDirect;
  const projectGrossMargin = income > 0 ? (projectGrossProfit / income) * 100 : 0;
  const netProfit = projectGrossProfit - totalCompanyDirect;
  const netProfitMargin = income > 0 ? (netProfit / income) * 100 : 0;

  // 主要收入项目: 当前周期内所有有营收的项目, 按金额降序
  const topProjects = Object.entries(projectRevenueMap)
    .filter(([, amount]) => amount > 0)
    .map(([id, amount]) => {
      const project = projects.find((p) => p.id === id);
      const startDate = project?.startDate ? parseISO(project.startDate) : new Date();
      const isCrossYear = startDate < dateRange.start;
      return { id, project, amount, isCrossYear };
    })
    .sort((a, b) => b.amount - a.amount);

  // 各项目支出明细: 四桶 + 合计, 按合计降序（供「总支出」总览及按类型的项目饼图共用）
  const projectExpenseDetail = Object.entries(projectExpenseByKind)
    .map(([id, kinds]) => {
      const project = projects.find((p) => p.id === id);
      const total = safeAdd(safeAdd(kinds.labor, kinds.outsource), safeAdd(kinds.general, kinds.extra));
      return { id, project, labor: kinds.labor, outsource: kinds.outsource, general: kinds.general, extra: kinds.extra, total };
    })
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total);

  return {
    income,
    topProjects,
    direct: {
      total: {
        labor: totalLabor,
        outsource: totalOutsource,
        general: totalGeneral,
        extra: totalExtra,
      },
      byProject: projectExpenseDetail,
      // 非项目消耗（公司级）按桶拆分；外包无公司级，故不含 outsource
      companyByKind: { labor: actualCompanyLabor, general: actualCompanyGeneral, extra: actualCompanyExtra },
      project: {
        total: totalProjectDirect,
        labor: { actual: actualProjectLabor, planned: plannedProjectLabor },
        outsource: actualProjectOutsource,
        general: actualProjectGeneral,
        extra: actualProjectExtra,
      },
      company: {
        total: totalCompanyDirect,
        general: actualCompanyGeneral,
        extra: actualCompanyExtra,
      },
      totalActual: totalOutflow,
    },
    result: {
      grossProfit: projectGrossProfit,
      grossMargin: projectGrossMargin,
      netProfit: netProfit,
      netMargin: netProfitMargin,
    },
  };
}
