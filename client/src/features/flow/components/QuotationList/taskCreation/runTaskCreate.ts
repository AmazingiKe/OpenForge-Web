/**
 * 任务创建机制 (业务无关)
 * 职责: 校验 → 解析依赖 → 行为开关 → 策略展开 → 提交 → 错误冒泡 → 收尾
 * 场景: 各业务 Dialog 提交时调用; 业务规则由 strategy 注入, 本函数不含 if(业务)
 * 可替换性: 新增业务只加 strategy, 本机制不动
 */
import { generateUUID, type TimeSpanCreateInput } from '@/shared/api/client';
import type { WorkUnit, WorkKindCategory, WorkUnitDetail } from '@/shared/types';
import type { PipelineStep } from '@/shared/types';
import type { TaskFormData } from '../dialogs';
import type { TaskFormErrors } from '../dialogs/quotationTaskFormSchema';
import type { TaskCategory } from '../types';
import { STRATEGIES } from './strategies';
import { buildTimeSpans } from './buildTimeSpans';

interface TaskStatusLike {
  id: string;
  code?: string;
}

/** 机制运行所需的外部依赖 (由 WorkUnitList 注入) */
export interface RunDeps {
  currentCategory: TaskCategory;
  workKindCategories?: WorkKindCategory[];
  taskStatusCategories?: TaskStatusLike[];
  selectedProjectId?: string;
  pipelineSteps: PipelineStep[];
}

/** 机制的副作用出口 (提交/报错/成功收尾) */
export interface RunCallbacks {
  onAddWorkUnit: (unit: WorkUnit, detail: WorkUnitDetail, timeSpans?: TimeSpanCreateInput[]) => Promise<void> | void;
  setErrors: (errors: TaskFormErrors) => void;
  onSuccess: () => void;
}

/** 初始状态判定: TODO 或 进行中 */
function isTodoStatus(code?: string): boolean {
  const upper = (code || '').toUpperCase();
  if (upper === 'TODO') return true;
  if (upper === 'WORK_IN_PROGRESS') return true;
  return false;
}

/** 把后端/网络错误翻成给用户看的中文 */
function toMessage(error: unknown): string {
  const e = error as { status?: number; body?: string };
  const body = e?.body || '';
  if (typeof body === 'string' && body.includes('DUPLICATE_TASK')) {
    return '该编码 + 环节已存在，请修改任务编码或所选环节';
  }
  if (e?.status === 409) return '该任务已存在（编码 + 环节重复）';
  if (e?.status === 400) return '提交校验未通过，请检查必填项';
  return '创建失败，请重试；若持续失败请联系管理员';
}

export async function runTaskCreate(
  form: TaskFormData,
  deps: RunDeps,
  cb: RunCallbacks,
): Promise<void> {
  const strategy = STRATEGIES[deps.currentCategory];
  if (!strategy) {
    cb.setErrors({ _form: `暂不支持的任务类型：${deps.currentCategory}` });
    return;
  }

  // ① 校验 (唯一一处)
  const parsed = strategy.schema.safeParse(form);
  if (!parsed.success) {
    const errors: TaskFormErrors = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? '');
      if (key && !errors[key]) errors[key] = issue.message;
    }
    cb.setErrors(errors);
    return;
  }

  // ② 解析通用依赖 —— 缺失给明确提示, 不再静默 return (修 executeTaskSubmit:817 的 bug)
  const workKind = deps.workKindCategories?.find((c) => c.id === form.workKindId);
  const todoStatus = deps.taskStatusCategories?.find((s) => isTodoStatus(s.code));
  if (!workKind) {
    cb.setErrors({ _form: '业务子类无效，请重新选择业务子类' });
    return;
  }
  // 初始状态: 表单显式指定且命中分类时优先 (时间线创建带状态选择), 否则回落默认 TODO
  let initialStatus = todoStatus;
  if (form.statusId) {
    const specified = deps.taskStatusCategories?.find((s) => s.id === form.statusId);
    if (specified) {
      initialStatus = specified;
    }
  }
  if (!initialStatus) {
    cb.setErrors({ _form: '缺少初始状态（TODO），请联系管理员配置' });
    return;
  }

  // ③ 行为开关驱动时间 (ADR-0008): 用工厂而非成品, 让每个任务拿到独立 id 的时间段
  const allowsTime = workKind.allowsTimeSpan !== false;
  const makeTimeSpans = (): TimeSpanCreateInput[] | undefined => {
    if (!allowsTime) return undefined;
    return buildTimeSpans(form, strategy.detailCode);
  };
  // requiresTimeSpan 校验: 探针调一次判断能否排期, 结果丢弃不进 payload
  if (workKind.requiresTimeSpan) {
    const probe = makeTimeSpans();
    if (!probe || probe.length === 0) {
      cb.setErrors({ startDate: '该类型任务必须填写排期' });
      return;
    }
  }

  // ④ 通用 projectId 规则: 非项目支出强制置空; 否则项目必填
  //   - Production/Outsource 无 isNonProjectExpense UI (恒 false) → 项目必填
  //   - General/Extra 勾选「非项目支出」→ 项目可空
  let projectId: string | undefined = undefined;
  if (!form.isNonProjectExpense) {
    if (deps.selectedProjectId && deps.selectedProjectId !== 'ALL') {
      projectId = deps.selectedProjectId;
    } else if ((form.projectId || '').trim()) {
      projectId = form.projectId;
    }
    if (!projectId) {
      cb.setErrors({ projectId: '请选择所属项目' });
      return;
    }
  }

  // ⑤ 通用 baseUnit 骨架 (策略会基于它派生 N 份)
  const baseUnit: WorkUnit = {
    id: generateUUID(),
    name: form.name,
    code: (form.code || '').trim(),
    workKindId: workKind.id,
    statusId: initialStatus.id,
    projectId,
    assigneeId: form.userId || undefined,
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // ⑥ 策略展开
  const payloads = strategy.buildPayloads(
    form,
    { workKind, projectId, pipelineSteps: deps.pipelineSteps, makeTimeSpans },
    baseUnit,
  );
  if (payloads.length === 0) {
    cb.setErrors({ _form: '没有可创建的任务，请检查所选环节' });
    return;
  }

  // ⑦ 逐个提交, 错误冒泡可见 (依赖 handleAddWorkUnit 失败 throw)
  try {
    for (const p of payloads) {
      // 策略产出的 detail 是业务无关的松散结构, 在机制出口窄化为四类详情联合
      await cb.onAddWorkUnit(p.unit, p.detail as unknown as WorkUnitDetail, p.timeSpans);
    }
  } catch (error) {
    cb.setErrors({ _form: toMessage(error) });
    return;
  }

  cb.onSuccess();
}
