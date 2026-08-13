/**
 * 本地 WorkUnitView 拼装工厂 (创建后即时更新, 零网络重读)
 * 职责: 用「提交材料 + 已解析 lookups」拼一份与后端结构对齐的 WorkUnitView
 * 场景: 创建任务成功后, 用提交数据本地 append 进列表, 取代「create 后全量 getAll」反模式
 * 可替换性: 字段结构变更只改此处; 调用方 (FlowProvider.handleAddWorkUnit) 不感知拼装细节
 */
import { generateUUID } from '@/shared/api/client';
import type { TimeSpanCreateInput } from '@/shared/api/workUnits';
import type {
  WorkUnit,
  WorkUnitView,
  WorkKindCategory,
  BasicCategory,
  Project,
  User,
  TimeSpan,
  WorkTimeLink,
  ProductionDetail,
  OutsourceDetail,
  InternalDetail,
  ExtraDetail,
} from '@/shared/types';

/** 拼装入参: unit 用 create() 返回值 (后端权威); 其余为已 find 出的关联对象 */
export interface LocalWorkUnitViewSeed {
  unit: WorkUnit;
  kind: WorkKindCategory;
  detail?: ProductionDetail | OutsourceDetail | InternalDetail | ExtraDetail;
  timeSpans?: TimeSpanCreateInput[];
  status?: BasicCategory;
  project?: Project;
  owner?: User;
  assignee?: User;
}

export function buildLocalWorkUnitView(seed: LocalWorkUnitViewSeed): WorkUnitView {
  // 时间戳基准: 优先沿用 unit 的服务端时间, 缺失才用当前时刻兜底
  const nowIso = seed.unit.createdAt || seed.unit.updatedAt || new Date().toISOString();

  const timeSpans = (seed.timeSpans || []).map((input) => {
    const span: TimeSpan = {
      id: input.id,
      startAt: input.startAt,
      endAt: input.endAt,
      isActive: input.isActive ?? true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const link: WorkTimeLink = {
      id: generateUUID(),
      workUnitId: seed.unit.id,
      timeSpanId: input.id,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    return { span, link };
  });

  return {
    unit: seed.unit,
    kind: seed.kind,
    timeSpans,
    detail: seed.detail,
    project: seed.project,
    owner: seed.owner,
    assignee: seed.assignee,
    status: seed.status,
  };
}
