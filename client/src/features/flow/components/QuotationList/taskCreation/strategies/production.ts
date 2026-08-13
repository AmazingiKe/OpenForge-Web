/**
 * 制作任务创建策略
 * 职责: PRODUCTION 字段语义 + 按制作环节批量展开 (1 镜头 → N 环节任务)
 * 场景: 镜像后端 ProductionDetailService
 * 可替换性: 规则变更只改此处, 机制层与其他业务不受影响
 */
import { generateUUID } from '@/shared/api/client';
import { productionSchema } from '../../dialogs/quotationTaskFormSchema';
import type { TaskStrategy } from '../types';

export const productionStrategy: TaskStrategy = {
  detailCode: 'PRODUCTION',
  schema: productionSchema,

  buildPayloads(form, ctx, baseUnit) {
    // 删除前端预检, 重复由后端 409 为准 (ADR-0008)
    const stepIds = (form.pipelineStepIds ?? []).filter(Boolean);

    // 无环节降级: 仅显式授权的入口 (时间线无环节面板) 产出 1 个不带环节的任务;
    // WorkUnitList 等常规入口不授权 → 空环节仍走机制层「没有可创建的任务」报错
    if (stepIds.length === 0 && form.allowCreateWithoutPipelineStep) {
      const workUnitId = generateUUID();
      return [{
        unit: { ...baseUnit, id: workUnitId },
        detail: {
          type: 'PRODUCTION',
          id: generateUUID(),
          workUnitId,
          semanticKindId: ctx.workKind.id,
          itemName: '', // 渐进废弃, 传空占位 (对齐后端)
          isActive: true,
        },
        timeSpans: ctx.makeTimeSpans(),
      }];
    }

    const payloads = stepIds.map((stepId) => {
      const step = ctx.pipelineSteps.find((s) => s.id === stepId);

      // 任务名后缀: 默认追加环节英文简写, 便于区分同镜头多工序
      let suffix = '';
      if (form.appendStepSuffixToName !== false) {
        const shorten = step?.shorten || step?.code || '';
        suffix = `_${shorten}`;
      }

      const workUnitId = generateUUID();
      return {
        unit: { ...baseUnit, id: workUnitId, name: form.name + suffix },
        detail: {
          type: 'PRODUCTION',
          id: generateUUID(),
          workUnitId,
          semanticKindId: ctx.workKind.id,
          itemName: '', // 渐进废弃, 传空占位 (对齐后端)
          pipelineStepId: stepId,
          isActive: true,
        },
        timeSpans: ctx.makeTimeSpans(), // 每个环节各生成独立时间段, id 不冲突
      };
    });

    return payloads;
  },
};
