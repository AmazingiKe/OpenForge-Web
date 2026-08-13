/**
 * 任务创建 · 机制与策略的契约
 * 职责: 定义机制层与各业务策略之间的接口
 * 场景: 前端镜像后端 BaseDetailService / DetailService 分层
 * 可替换性: 新增业务类型只加一个 TaskStrategy, 机制层不动
 */
import type { ZodTypeAny } from 'zod';
import type { WorkUnit, WorkKindCategory, PipelineStep } from '@/shared/types';
import type { TimeSpanCreateInput } from '@/shared/api/client';
import type { TaskFormData } from '../dialogs';

/** 明细表识别码, 与后端 detail_table_code 对齐 */
export type DetailTableCode = 'PRODUCTION' | 'OUTSOURCE' | 'INTERNAL' | 'EXTRA';

/** 机制传给策略的上下文: 已解析好的通用依赖, 策略不再自己查 */
export interface BuildCtx {
  workKind: WorkKindCategory;
  projectId?: string;
  pipelineSteps: PipelineStep[];
  /** 时间段工厂: 每调一次都 generateUUID 出独立 id, 供每个任务各自绑定(批量不撞主键) */
  makeTimeSpans: () => TimeSpanCreateInput[] | undefined;
}

/** 一个待创建任务的完整 payload (unit + detail + 可选时间) */
export interface TaskPayload {
  unit: WorkUnit;
  detail: Record<string, unknown>;
  timeSpans?: TimeSpanCreateInput[];
}

/**
 * 任务创建策略
 * 职责: 定义单一业务类型的创建规则 (字段语义 + 批量展开)
 * 场景: 镜像后端 DetailService, 每业务一份
 * 可替换性: 新增业务只加一个 strategy, 注册进 STRATEGIES 即可
 */
export interface TaskStrategy {
  detailCode: DetailTableCode;
  schema: ZodTypeAny;
  /** 把一份表单展开为 N 个待创建任务 (如 Production 按环节 1→N) */
  buildPayloads(form: TaskFormData, ctx: BuildCtx, baseUnit: WorkUnit): TaskPayload[];
}
