/**
 * ProjectList 计算逻辑
 * 职责：项目成本、人天等计算逻辑
 */

import { isOutsourceDetail, type Project, type WorkUnitView, type User, type UserRate } from '@/shared/types';
import { getWorkUnitCostBreakdown } from '@/features/flow/shared/costing';
import type { ProjectCosts } from './types';

/** 计算项目成本 */
export function calculateProjectCosts(params: {
    project: Project;
    projectWorkUnits: WorkUnitView[];
    users: User[];
    userRates: UserRate[];
}): ProjectCosts {
    const { projectWorkUnits, users, userRates } = params;

    // 与后端一致：PRODUCTION + INTERNAL 参与内部成本
    const laborUnits = projectWorkUnits.filter(
        v => v.kind?.detailTableCode === 'PRODUCTION' || v.kind?.detailTableCode === 'INTERNAL'
    );

    // ADR-0007：成本按各任务自身排期工期独立计费，叠加不去重
    // ADR-0012：逐段计费 × 该段开始日费率——唯一实现住 costing，此处只求和
    const internalCost = laborUnits.reduce((acc, v) => {
        const spanCost = getWorkUnitCostBreakdown(v, users, userRates)
            .reduce((spanAcc, item) => spanAcc + item.cost, 0);
        return acc + spanCost;
    }, 0);

    const externalCost = projectWorkUnits
        .filter(v => v.kind?.detailTableCode === 'OUTSOURCE' && v.detail)
        .reduce((acc, v) => {
            if (v.detail && isOutsourceDetail(v.detail)) {
                return acc + (v.detail.quantity * v.detail.unitPrice);
            }
            return acc;
        }, 0);

    const displaySpent = internalCost + externalCost;
    // 财务字段仅持 FINANCIAL.VIEW 时被 merge 注入, 缺省视为无预算
    const projectBudget = params.project.budget ?? 0;
    let percentUsed: number;
    if (projectBudget > 0) {
        percentUsed = (displaySpent / projectBudget) * 100;
    } else {
        percentUsed = 0;
    }

    return {
        internalCost,
        externalCost,
        displaySpent,
        percentUsed
    };
}
