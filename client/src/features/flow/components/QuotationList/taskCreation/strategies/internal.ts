/**
 * 内部事务任务创建策略
 * 职责: INTERNAL 字段语义 (语义子类 / 工作地点)
 * 场景: 镜像后端 InternalDetailService
 * 可替换性: 规则变更只改此处, 机制层与其他业务不受影响
 */
import { generateUUID } from '@/shared/api/client';
import { internalSchema } from '../../dialogs/quotationTaskFormSchema';
import type { TaskStrategy } from '../types';

export const internalStrategy: TaskStrategy = {
  detailCode: 'INTERNAL',
  schema: internalSchema,

  buildPayloads(form, ctx, baseUnit) {
    const location = (form.location || '').trim();
    const detail: Record<string, unknown> = {
      type: 'INTERNAL',
      id: generateUUID(),
      workUnitId: baseUnit.id,
      semanticKindId: ctx.workKind.id,
      isActive: true,
    };
    // 工作地点可选: 留空则不带该键
    if (location) detail.location = location;

    return [{ unit: baseUnit, detail, timeSpans: ctx.makeTimeSpans() }];
  },
};
