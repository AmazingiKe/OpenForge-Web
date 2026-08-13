/**
 * 额外支出任务创建策略
 * 职责: EXTRA 字段语义 (数量 / 单价 / 币种 / 供应商 / 类别 / 发票); 时间支持单日/区间
 * 场景: 镜像后端 ExtraDetailService
 * 可替换性: 规则变更只改此处, 机制层与其他业务不受影响
 */
import { generateUUID } from '@/shared/api/client';
import { extraSchema } from '../../dialogs/quotationTaskFormSchema';
import type { TaskStrategy } from '../types';

export const extraStrategy: TaskStrategy = {
  detailCode: 'EXTRA',
  schema: extraSchema,

  buildPayloads(form, ctx, baseUnit) {
    const supplier = (form.supplier || '').trim();
    const categoryCode = (form.categoryCode || '').trim();
    const invoice = (form.invoice || '').trim();

    const detail: Record<string, unknown> = {
      type: 'EXTRA',
      id: generateUUID(),
      workUnitId: baseUnit.id,
      semanticKindId: ctx.workKind.id,
      quantity: form.quantity || 1,
      unitPrice: form.amount || 0,
      currency: form.currency || 'CNY',
      isActive: true,
    };
    // 供应商/类别/发票均可选: 留空则不带该键
    if (supplier) detail.supplier = supplier;
    if (categoryCode) detail.categoryCode = categoryCode;
    if (invoice) detail.invoice = invoice;

    return [{ unit: baseUnit, detail, timeSpans: ctx.makeTimeSpans() }];
  },
};
