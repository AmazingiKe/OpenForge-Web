import type { Project, User, UserRate, WorkUnitView } from '@/shared/types';
import { isOutsourceDetail } from '@/shared/types';
import { parseISO, UNCODED_SHOT_LABEL } from '@/shared/constants';
import { differenceInDays } from 'date-fns';
import { safeAdd, getWorkUnitCost, getWorkUnitCostBreakdown, getColorHex } from '../utils';
import { classifyCost } from './classifyCost';
import { CHART_COLORS } from '@/shared/constants/chartColors';
import type { ProjectAnalysisResult } from '../types';

/** 外包分类元数据（来自 work_kind_categories 或 organization outsource_categories） */
interface CategoryMeta {
  id: string;
  name: string;
  color?: string;
  parentId?: string | null;
}

/** 项目资金分析入参 */
export interface ComputeProjectAnalysisInput {
  selectedProjectId?: string;
  projects: Project[];
  users: User[];
  userRates: UserRate[];
  workUnitViews: WorkUnitView[];
  /** 工种分类（含外包语义分类），用于外包两级图表解析 */
  workKindCategories: CategoryMeta[];
  /** organization 外包分类回退查询 */
  getCategoryById: (id: string) => CategoryMeta | undefined;
}

/** 制作子类匹配（基于 kind 名称） */
function matchProductionType(kindName: string): 'Shots' | 'Assets' | 'Concept' | 'Other' {
  if (kindName.includes('镜头') || kindName.includes('动画') || kindName.includes('Shot')) {
    return 'Shots';
  }
  if (
    kindName.includes('资产') ||
    kindName.includes('建模') ||
    kindName.includes('场景') ||
    kindName.includes('Asset')
  ) {
    return 'Assets';
  }
  if (kindName.includes('概念') || kindName.includes('美术') || kindName.includes('Concept')) {
    return 'Concept';
  }
  return 'Other';
}

/**
 * 职责: 针对单个项目，拆分制作/外包/事务/额外成本，产出毛利、预测与战术建议。
 * 场景: 项目资金分析视图（战术层）。
 * 可替换性: 纯函数，外部分类数据经入参注入，可单测、可替换。
 */
export function computeProjectAnalysis(
  input: ComputeProjectAnalysisInput
): ProjectAnalysisResult | null {
  const { selectedProjectId, projects, users, userRates, workUnitViews, workKindCategories, getCategoryById } =
    input;

  if (!selectedProjectId) {
    return null;
  }
  const project = projects.find((p) => p.id === selectedProjectId);
  if (!project) {
    return null;
  }

  const pmLeads = (project.pmLeadIds?.map((id) => users.find((u) => u.id === id)).filter(Boolean) as User[]) || [];
  const pdLeads = (project.pdLeadIds?.map((id) => users.find((u) => u.id === id)).filter(Boolean) as User[]) || [];

  const projWorkUnits = workUnitViews.filter((wuv) => wuv.unit.projectId === selectedProjectId);

  const income = project.budget || 0;

  const productionStats = { Shots: 0, Assets: 0, Concept: 0, Other: 0 };

  let laborActual = 0;
  let laborPlanned = 0;
  let outsourceActual = 0;
  let generalActual = 0;
  let extraActual = 0;

  projWorkUnits.forEach((wuv) => {
    const { actual, planned } = getWorkUnitCost(wuv, users, userRates);
    const bucket = classifyCost(wuv);

    if (bucket === 'outsource') {
      outsourceActual = safeAdd(outsourceActual, actual);
    } else if (bucket === 'extra') {
      extraActual = safeAdd(extraActual, actual);
    } else if (bucket === 'general') {
      generalActual = safeAdd(generalActual, actual);
    } else {
      // labor: 含 PRODUCTION 与默认
      laborActual = safeAdd(laborActual, actual);
      laborPlanned = safeAdd(laborPlanned, planned);

      const type = matchProductionType(wuv.kind?.name || '');
      productionStats[type] = safeAdd(productionStats[type], actual);
    }
  });

  // 制作成本按「镜头」(unit.code) 聚合：同 code 的所有环节成本加总，code 缺省归「未编号」
  const shotCostMap = new Map<string, { code: string; cost: number; taskCount: number }>();
  projWorkUnits
    .filter((wuv) => classifyCost(wuv) === 'labor')
    .forEach((wuv) => {
      const { actual } = getWorkUnitCost(wuv, users, userRates);
      const code = wuv.unit.code?.trim() || UNCODED_SHOT_LABEL;
      const prev = shotCostMap.get(code);
      if (prev) {
        prev.cost = safeAdd(prev.cost, actual);
        prev.taskCount += 1;
      } else {
        shotCostMap.set(code, { code, cost: actual, taskCount: 1 });
      }
    });
  const productionShotsDetail = Array.from(shotCostMap.values()).sort((a, b) => b.cost - a.cost);

  // 外包工作单元
  const outsourceWorkUnits = projWorkUnits
    .filter((wuv) => wuv.detail && isOutsourceDetail(wuv.detail))
    .map((wuv) => {
      const detail = wuv.detail as { vendorId?: string; semanticKindId?: string; quantity: number; unitPrice: number };
      return {
        id: wuv.unit.id,
        name: wuv.unit.name,
        vendorId: detail.vendorId,
        semanticKindId: detail.semanticKindId,
        quantity: detail.quantity,
        unitPrice: detail.unitPrice,
        totalPrice: detail.quantity * detail.unitPrice,
      };
    });

  // 外包两级图表（分类 + 子类）
  const outCats: Record<string, number> = {};
  const outSubs: Array<{
    key: string;
    name: string;
    value: number;
    colorName: string;
    category: string;
    catLabel: string;
  }> = [];

  outsourceWorkUnits.forEach((ou) => {
    const cost = ou.totalPrice;
    if (cost <= 0) {
      return;
    }

    const subKey = ou.semanticKindId || 'UNKNOWN';

    let catKey = 'OTHER';
    let catLabel = '其他';
    let catColor = 'gray';
    let subLabel = subKey;

    const kindItem = workKindCategories.find((k) => k.id === subKey);
    if (kindItem) {
      subLabel = kindItem.name;
      const parent = kindItem.parentId ? workKindCategories.find((k) => k.id === kindItem.parentId) : null;
      if (parent) {
        catKey = parent.id;
        catLabel = parent.name;
        catColor = parent.color || 'gray';
      } else {
        catKey = kindItem.id;
        catLabel = kindItem.name;
        catColor = kindItem.color || 'gray';
      }
    } else {
      // 回退: 兼容来自 organization outsource_categories 的 id
      const subItem = getCategoryById(subKey);
      if (subItem) {
        subLabel = subItem.name;
        if (subItem.parentId) {
          const parent = getCategoryById(subItem.parentId);
          if (parent) {
            catKey = parent.id;
            catLabel = parent.name;
            catColor = parent.color || 'gray';
          }
        } else {
          catKey = subItem.id;
          catLabel = subItem.name;
          catColor = subItem.color || 'gray';
        }
      }
    }

    outCats[catKey] = (outCats[catKey] || 0) + cost;

    const existingSub = outSubs.find((s) => s.key === subKey);
    if (existingSub) {
      existingSub.value += cost;
    } else {
      outSubs.push({
        key: subKey,
        name: subLabel,
        value: cost,
        colorName: catColor,
        category: catKey,
        catLabel,
      });
    }
  });

  const sortedCatKeys = Object.keys(outCats).sort((a, b) => outCats[b] - outCats[a]);
  const categoryData = sortedCatKeys.map((k) => {
    const kindMeta = workKindCategories.find((c) => c.id === k);
    const meta = kindMeta || getCategoryById(k) || { name: '其他', color: 'gray' };
    const name = kindMeta ? kindMeta.name : meta.name || '其他';
    const color = kindMeta ? kindMeta.color || 'gray' : meta.color || 'gray';
    return { name, value: outCats[k], color: getColorHex(color) };
  });

  outSubs.sort((a, b) => {
    const catIdxA = sortedCatKeys.indexOf(a.category);
    const catIdxB = sortedCatKeys.indexOf(b.category);
    if (catIdxA !== catIdxB) {
      return catIdxA - catIdxB;
    }
    return b.value - a.value;
  });

  const subtypeData = outSubs.map((s) => ({
    name: s.name,
    value: s.value,
    color: getColorHex(s.colorName),
    opacity: 0.8,
  }));

  const outsourceTopItems = [...outSubs].sort((a, b) => b.value - a.value).slice(0, 20);

  const totalDirect = safeAdd(safeAdd(laborActual, outsourceActual), safeAdd(generalActual, extraActual));
  const grossProfit = income - totalDirect;
  const grossMargin = income > 0 ? (grossProfit / income) * 100 : 0;

  // 状态判定
  let status: 'Normal' | 'Warning' | 'Risk' = 'Normal';
  if (grossMargin < 15 || totalDirect > income * 0.95) {
    status = 'Risk';
  } else if (grossMargin < 25 || totalDirect > income * 0.8) {
    status = 'Warning';
  }

  // --- 结果预测：燃尽外推 + 已排期底线，双口径取保守(较大)值 ---
  // 背景: totalDirect 含未来已排期的段, 直接 ÷ 时间进度会重复放大未来成本;
  //       改为「已发生」外推捕捉消耗超速, 「已排期」作硬承诺底线兜底
  const now = new Date();
  const startDate = project.startDate ? parseISO(project.startDate) : new Date();
  const deliveryDate = project.deliveryDate ? parseISO(project.deliveryDate) : new Date();

  const totalDays = Math.max(differenceInDays(deliveryDate, startDate), 0);
  const elapsedDays = Math.min(Math.max(differenceInDays(now, startDate), 0), totalDays);
  let timeProgress = 0;
  if (totalDays > 0) {
    timeProgress = elapsedDays / totalDays;
  }

  // 已发生成本: 人力类按时间段开始日归属(段开始 <= 今天 计入); 外包/额外一经登记即视为已发生
  let incurredCost = 0;
  projWorkUnits.forEach((wuv) => {
    const bucket = classifyCost(wuv);
    if (bucket === 'outsource' || bucket === 'extra') {
      const { actual } = getWorkUnitCost(wuv, users, userRates);
      incurredCost = safeAdd(incurredCost, actual);
    } else {
      getWorkUnitCostBreakdown(wuv, users, userRates).forEach((span) => {
        if (parseISO(span.startAt) <= now) {
          incurredCost = safeAdd(incurredCost, span.cost);
        }
      });
    }
  });

  // 已排期总成本: 全部已登记 + 已排期(含未来段)的直出, 是最终成本的硬底线
  const committedCost = totalDirect;

  let dailyBurn = 0;
  if (elapsedDays > 0) {
    dailyBurn = incurredCost / elapsedDays;
  }

  // 燃尽外推: 已发生 ÷ 时间进度; 未开始回退到已排期口径, 已结束用实际已发生
  let burnForecastCost = committedCost;
  if (timeProgress > 0 && timeProgress < 1) {
    burnForecastCost = incurredCost / timeProgress;
  } else if (timeProgress >= 1) {
    burnForecastCost = incurredCost;
  }

  // 预测总成本 = 两口径取较大者(保守): 燃尽捕捉超速, 已排期兜底不低估
  const forecastCost = Math.max(committedCost, burnForecastCost);

  // 预测最终毛利(额)与毛利率统一由 forecastCost 派生, 口径单点可控
  const forecastProfit = income - forecastCost;
  const forecastMargin = income > 0 ? (forecastProfit / income) * 100 : 0;

  return {
    project,
    leads: { pm: pmLeads, pd: pdLeads },
    income,
    budget: income,
    remainingBudget: income - totalDirect,
    spent: totalDirect,
    production: {
      total: laborActual,
      breakdown: [
        { name: '镜头 (Shots)', value: productionStats.Shots, color: CHART_COLORS.primary },
        { name: '资产 (Assets)', value: productionStats.Assets, color: CHART_COLORS.income },
        { name: '前期 (Concept)', value: productionStats.Concept, color: CHART_COLORS.budget },
        { name: '其他 (Other)', value: productionStats.Other, color: CHART_COLORS.accent },
      ].filter((d) => d.value > 0),
    },
    productionShotsDetail,
    outsource: {
      total: outsourceActual,
      pctOfDirect: totalDirect > 0 ? (outsourceActual / totalDirect) * 100 : 0,
      categoryData,
      subtypeData,
      topItems: outsourceTopItems,
    },
    generalExtra: {
      total: generalActual + extraActual,
      breakdown: [
        { name: '事务 (General)', value: generalActual, color: CHART_COLORS.income },
        { name: '额外 (Extra)', value: extraActual, color: CHART_COLORS.budget },
      ].filter((d) => d.value > 0),
    },
    costBreakdown: {
      production: laborActual,
      outsource: outsourceActual,
      general: generalActual,
      extra: extraActual,
    },
    currentMargin: grossMargin,
    forecastMargin,
    forecastProfit,
    forecast: {
      committedCost,
      incurredCost,
      elapsedDays,
      totalDays,
      timeProgress,
      dailyBurn,
      burnForecastCost,
      forecastCost,
    },
    status,
  };
}
