/**
 * 外包任务创建策略
 * 职责: OUTSOURCE 字段语义 (供应商 / 数量 / 单价); 多分类 1→N 展开交后端 expand_create
 * 场景: 镜像后端 OutsourceDetailService
 * 可替换性: 规则变更只改此处, 机制层与其他业务不受影响
 */
import { outsourceSchema } from '../../dialogs/quotationTaskFormSchema';
import { buildOutsourceDetail } from '@/shared/utils/buildOutsourceDetail';
import type { TaskStrategy } from '../types';

export const outsourceStrategy: TaskStrategy = {
  detailCode: 'OUTSOURCE',
  schema: outsourceSchema,

  buildPayloads(form, ctx, baseUnit) {
    return [{
      // 外包负责人语义是供应商, 不占用 assignee 字段
      unit: { ...baseUnit, assigneeId: undefined },
      detail: { ...buildOutsourceDetail({
        workUnitId: baseUnit.id,
        semanticKindId: ctx.workKind.id,
        vendorId: form.userId || '',
        quantity: form.quantity || 1,
        unitPrice: form.amount || 0,
      }) },
      timeSpans: ctx.makeTimeSpans(),
    }];
  },
};
