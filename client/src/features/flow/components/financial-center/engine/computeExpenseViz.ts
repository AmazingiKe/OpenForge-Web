import type { TotalViewExpenseViz, ProjectExpenseRow } from '../types';
import type { DonutDatum } from '../charts/CostDonutChart';
import type { FinancialsResult } from './computeFinancials';
import { getProjectHue } from '../utils';
import { CHART_COLORS } from '@/shared/constants/chartColors';

// 项目环形图的展示策略常量（避免魔法值）
const TOP_EXPENSE_PROJECT_LIMIT = 8;            // 独立扇区的项目数上限，超出归「其他」
const OTHER_PROJECTS_LABEL = '其他项目';         // 长尾项目聚合扇区
const NON_PROJECT_EXPENSE_LABEL = '非项目消耗';  // 公司级支出（无归属项目）

// 项目色：与营收侧「主要收入项目」同口径（按项目名 hash 取色）
function projectColor(project: ProjectExpenseRow['project']): string {
  return `hsl(${getProjectHue(project)}, 70%, 50%)`;
}

/**
 * 机制: 把「各项目某一桶金额」组装成环形图段 —— Top N 项目 + 「其他」聚合 + 「非项目消耗」。
 * 策略由入参注入: pickAmount 决定取哪一桶, companyAmount 为该桶公司级消耗（无则传 0）。
 */
function buildProjectPie(
  rows: ProjectExpenseRow[],
  pickAmount: (row: ProjectExpenseRow) => number,
  companyAmount: number,
): DonutDatum[] {
  const sorted = rows
    .map((row) => ({ project: row.project, amount: pickAmount(row) }))
    .filter((item) => item.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  const pie: DonutDatum[] = [];
  sorted.slice(0, TOP_EXPENSE_PROJECT_LIMIT).forEach((item) => {
    pie.push({ name: item.project?.name || 'Unknown', value: item.amount, color: projectColor(item.project) });
  });

  const restAmount = sorted.slice(TOP_EXPENSE_PROJECT_LIMIT).reduce((sum, item) => sum + item.amount, 0);
  if (restAmount > 0) {
    pie.push({ name: OTHER_PROJECTS_LABEL, value: restAmount, color: CHART_COLORS.muted });
  }

  if (companyAmount > 0) {
    pie.push({ name: NON_PROJECT_EXPENSE_LABEL, value: companyAmount, color: CHART_COLORS.nonProject });
  }

  return pie;
}

/**
 * 职责: 把四类支出绝对值换算成占总支出的百分比，并产出按项目维度的多组环形图数据。
 * 场景: 总资金走向视图的支出结构（类型构成条 + 总项目环 + 制作/外包/内部/额外四类型项目环）。
 * 可替换性: 纯函数，占比口径与 Top N 阈值单点可改；饼图组装走 buildProjectPie 机制。
 */
export function computeExpenseViz(financials: FinancialsResult): TotalViewExpenseViz {
  const total = financials.direct.total;
  const totalActual = financials.direct.totalActual || 1; // 避免除零
  const rows = financials.direct.byProject;
  const company = financials.direct.companyByKind;
  const companyTotal = company.labor + company.general + company.extra;

  return {
    laborPct: (total.labor / totalActual) * 100,
    outsourcePct: (total.outsource / totalActual) * 100,
    generalPct: (total.general / totalActual) * 100,
    extraPct: (total.extra / totalActual) * 100,

    laborVal: total.labor,
    outsourceVal: total.outsource,
    generalVal: total.general,
    extraVal: total.extra,

    projectPie: buildProjectPie(rows, (row) => row.total, companyTotal),
    productionPie: buildProjectPie(rows, (row) => row.labor, company.labor),
    outsourcePie: buildProjectPie(rows, (row) => row.outsource, 0),
    internalPie: buildProjectPie(rows, (row) => row.general, company.general),
    extraPie: buildProjectPie(rows, (row) => row.extra, company.extra),
  };
}
