import {
  WorkUnit,
  WorkKindCategory,
  TimeSpan,
  WorkUnitView,
  ProductionDetail,
  OutsourceDetail,
  InternalDetail,
  ExtraDetail,
  User,
  Project,
  BasicCategory,
} from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// =========================================================================
// Mappers
// =========================================================================

function mapUserFromApi(data: any): User {
  // 后端直接使用 is_active (boolean) 字段
  // 修复：直接读取 data.is_active，默认为 true（兼容旧数据）
  const isActive = typeof data.is_active === 'boolean' ? data.is_active : true;

  return {
    id: data.id,
    name: data.name,
    nickname: data.nickname,
    email: data.email,
    phone: data.phone,
    avatar: data.avatar,
    departmentId: data.department_id,
    levelId: data.level_id,
    isActive: isActive,
    typeId: data.type_id,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapBasicCategoryFromApi(data: any): BasicCategory {
  return {
    id: data.id,
    domain: data.domain as BasicCategory['domain'],
    code: data.code,
    name: data.name,
    nameEn: data.name_en,
    shortName: data.short_name,
    note: data.note,
    sort: data.sort,
    isActive: data.is_active,
    color: data.color,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapProjectFromApi(data: any): Project {
  return {
    id: data.id,
    name: data.name,
    code: data.code,
    oaCode: data.oa_code,
    isActive: data.is_active,
    colorTheme: data.color_theme,
    startDate: data.start_date,
    deliveryDate: data.delivery_date,
    pmLeadIds: data.pm_lead_ids || [],
    pdLeadIds: data.pd_lead_ids || [],
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapWorkUnitFromApi(data: any): WorkUnit {
  return {
    id: data.id,
    name: data.name,
    code: data.code,
    note: data.note,
    workKindId: data.work_kind_id,
    statusId: data.status_id,
    projectId: data.project_id,
    ownerId: data.owner_id,
    assigneeId: data.assignee_id,
    isActive: data.is_active,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapWorkKindCategoryFromApi(data: any): WorkKindCategory {
  return {
    id: data.id,
    name: data.name,
    nameEn: data.name_en,
    shortName: data.short_name,
    code: data.code,
    parentId: data.parent_id,
    isGroup: data.is_group,
    materializedPath: data.materialized_path,
    depth: data.depth,
    sort: data.sort,
    requiresTimeSpan: data.requires_time_span,
    allowsTimeSpan: data.allows_time_span,
    requiresProject: data.requires_project,
    requiresAssignee: data.requires_assignee,
    isBillable: data.is_billable,
    detailTableCode: data.detail_table_code,
    note: data.note,
    color: data.color,
    icon: data.icon,
    defaultDurationDays: data.default_duration_days,
    isSystem: data.is_system,
    isActive: data.is_active,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

function mapWorkKindCategoryToApi(kind: Partial<WorkKindCategory> & { id: string; name: string; code: string; materializedPath: string; depth: number }): any {
  return {
    id: kind.id,
    name: kind.name,
    name_en: kind.nameEn,
    short_name: kind.shortName,
    code: kind.code,
    parent_id: kind.parentId,
    is_group: kind.isGroup,
    materialized_path: kind.materializedPath,
    depth: kind.depth,
    sort: kind.sort,
    requires_time_span: kind.requiresTimeSpan,
    allows_time_span: kind.allowsTimeSpan,
    requires_project: kind.requiresProject,
    requires_assignee: kind.requiresAssignee,
    is_billable: kind.isBillable,
    detail_table_code: kind.detailTableCode,
    note: kind.note,
    color: kind.color,
    icon: kind.icon,
    default_duration_days: kind.defaultDurationDays,
    is_system: kind.isSystem,
    is_active: kind.isActive,
  };
}

function mapTimeSpanFromApi(data: any): TimeSpan {
  return {
    id: data.id,
    startAt: data.start_at,
    endAt: data.end_at,
    isActive: data.is_active,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

/** 创建时用的 TimeSpan 数据（不含 createdAt/updatedAt） */
export interface TimeSpanCreateInput {
  id: string;
  startAt: string;  // ISO 字符串
  endAt: string;    // ISO 字符串
  isActive?: boolean;
}

// Detail 数据映射到 API 格式（将驼峰转为下划线）
function mapDetailToApi(detail: any): any {
  if (!detail) return undefined;

  const apiDetail: any = {};

  // ✅ 通用字段映射（所有 Detail 类型共有）
  if (detail.id !== undefined) apiDetail.id = detail.id;
  if (detail.workUnitId !== undefined) apiDetail.work_unit_id = detail.workUnitId;
  if (detail.semanticKindId !== undefined) apiDetail.semantic_kind_id = detail.semanticKindId;
  if (detail.isActive !== undefined) apiDetail.is_active = detail.isActive;

  // ProductionDetail 字段
  if (detail.itemName !== undefined) apiDetail.item_name = detail.itemName;
  // ✅ 修复：确保这些字段始终被发送（即使是 undefined -> null）
  if (detail.pipelineStepId !== undefined) {
    apiDetail.pipeline_step_id = detail.pipelineStepId || null;
  }
  if (detail.priority !== undefined) apiDetail.priority = detail.priority;
  if (detail.targetVersion !== undefined) {
    apiDetail.target_version = detail.targetVersion || null;
  }

  // OutsourceDetail 字段 - outsourceCategoryId 为必填字段
  if (detail.type === 'OUTSOURCE') {
    if (!detail.outsourceCategoryId) {
      console.error('OutsourceDetail requires outsourceCategoryId');
    }
    apiDetail.outsource_category_id = detail.outsourceCategoryId || null;
  }
  // 兼容其他 detail 类型的可选字段
  else if (detail.outsourceCategoryId !== undefined) {
    apiDetail.outsource_category_id = detail.outsourceCategoryId;
  }
  if (detail.vendorId !== undefined) apiDetail.vendor_id = detail.vendorId;
  if (detail.quantity !== undefined) apiDetail.quantity = detail.quantity;
  if (detail.unitPrice !== undefined) apiDetail.unit_price = detail.unitPrice;
  // totalPrice 已移除 - 前端实时计算
  if (detail.currency !== undefined) apiDetail.currency = detail.currency;
  if (detail.contractId !== undefined) apiDetail.contract_id = detail.contractId;

  // InternalDetail 字段（排期时间由 time_spans 承载）
  if (detail.location !== undefined) apiDetail.location = detail.location;
  if (detail.attendeeIds !== undefined) apiDetail.attendee_ids = detail.attendeeIds;

  // ExtraDetail 字段（时间由 time_spans 承载）
  if (detail.quantity !== undefined) apiDetail.quantity = detail.quantity;
  if (detail.unitPrice !== undefined) apiDetail.unit_price = detail.unitPrice;
  if (detail.currency !== undefined) apiDetail.currency = detail.currency;
  if (detail.supplier !== undefined) apiDetail.supplier = detail.supplier;
  if (detail.categoryCode !== undefined) apiDetail.category_code = detail.categoryCode;
  if (detail.invoice !== undefined) apiDetail.invoice = detail.invoice;

  return apiDetail;
}

// Detail 数据从 API 格式映射（将下划线转为驼峰）
// R1: 优先使用后端返回的 type 字段识别 Detail 类型
function mapDetailFromApi(detail: any): any {
  if (!detail) return undefined;

  const mappedDetail: any = {
    id: detail.id,
    workUnitId: detail.work_unit_id,
    semanticKindId: detail.semantic_kind_id,
    isActive: detail.is_active,
  };

  // R1: 优先使用后端返回的显式 type 字段
  const detailType = detail.type;

  if (detailType === 'OUTSOURCE') {
    // OutsourceDetail 字段
    mappedDetail.type = 'OUTSOURCE';
    if (detail.outsource_category_id !== undefined) mappedDetail.outsourceCategoryId = detail.outsource_category_id;
    mappedDetail.vendorId = detail.vendor_id;
    if (detail.quantity !== undefined) mappedDetail.quantity = detail.quantity;
    if (detail.unit_price !== undefined) mappedDetail.unitPrice = detail.unit_price;
    if (detail.currency !== undefined) mappedDetail.currency = detail.currency;
    if (detail.contract_id !== undefined) mappedDetail.contractId = detail.contract_id;
  } else if (detailType === 'PRODUCTION') {
    // ProductionDetail 字段
    mappedDetail.type = 'PRODUCTION';
    mappedDetail.itemName = detail.item_name;
    if (detail.pipeline_step_id !== undefined) mappedDetail.pipelineStepId = detail.pipeline_step_id;
    if (detail.priority !== undefined) mappedDetail.priority = detail.priority;
    if (detail.target_version !== undefined) mappedDetail.targetVersion = detail.target_version;
  } else if (detailType === 'INTERNAL') {
    // InternalDetail 字段（排期时间由 time_spans 承载）
    mappedDetail.type = 'INTERNAL';
    if (detail.location !== undefined) mappedDetail.location = detail.location;
    mappedDetail.attendeeIds = detail.attendee_ids || [];
  } else if (detailType === 'EXTRA') {
    // ExtraDetail 字段（时间由 time_spans 承载）
    mappedDetail.type = 'EXTRA';
    if (detail.quantity !== undefined) mappedDetail.quantity = detail.quantity;
    if (detail.unit_price !== undefined) mappedDetail.unitPrice = detail.unit_price;
    if (detail.currency !== undefined) mappedDetail.currency = detail.currency;
    if (detail.supplier !== undefined) mappedDetail.supplier = detail.supplier;
    if (detail.category_code !== undefined) mappedDetail.categoryCode = detail.category_code;
    if (detail.invoice !== undefined) mappedDetail.invoice = detail.invoice;
  } else {
    // 兼容旧数据：后端未返回 type 时，按字段存在性推断（fallback）
    const isOutsource =
      detail.vendor_id !== undefined ||
      detail.quantity !== undefined ||
      detail.unit_price !== undefined ||
      (detail.outsource_category_id && detail.outsource_category_id.length > 0);
    if (isOutsource) {
      mappedDetail.type = 'OUTSOURCE';
      if (detail.outsource_category_id !== undefined) mappedDetail.outsourceCategoryId = detail.outsource_category_id;
      mappedDetail.vendorId = detail.vendor_id;
      if (detail.quantity !== undefined) mappedDetail.quantity = detail.quantity;
      if (detail.unit_price !== undefined) mappedDetail.unitPrice = detail.unit_price;
      if (detail.currency !== undefined) mappedDetail.currency = detail.currency;
      if (detail.contract_id !== undefined) mappedDetail.contractId = detail.contract_id;
    } else if (detail.item_name !== undefined) {
      mappedDetail.type = 'PRODUCTION';
      mappedDetail.itemName = detail.item_name;
      if (detail.pipeline_step_id !== undefined) mappedDetail.pipelineStepId = detail.pipeline_step_id;
      if (detail.priority !== undefined) mappedDetail.priority = detail.priority;
      if (detail.target_version !== undefined) mappedDetail.targetVersion = detail.target_version;
    } else if (detail.attendee_ids !== undefined) {
      mappedDetail.type = 'INTERNAL';
      if (detail.location !== undefined) mappedDetail.location = detail.location;
      mappedDetail.attendeeIds = detail.attendee_ids;
    } else if (detail.amount !== undefined) {
      mappedDetail.type = 'EXTRA';
      mappedDetail.amount = detail.amount;
      if (detail.currency !== undefined) mappedDetail.currency = detail.currency;
      if (detail.supplier !== undefined) mappedDetail.supplier = detail.supplier;
      if (detail.category_code !== undefined) mappedDetail.categoryCode = detail.category_code;
      if (detail.invoice !== undefined) mappedDetail.invoice = detail.invoice;
    }
  }

  // 时间字段
  if (detail.created_at !== undefined) mappedDetail.createdAt = detail.created_at;
  if (detail.updated_at !== undefined) mappedDetail.updatedAt = detail.updated_at;

  return mappedDetail;
}

function mapWorkUnitViewFromApi(data: any): WorkUnitView {
  return {
    unit: mapWorkUnitFromApi(data.unit),
    kind: data.kind ? mapWorkKindCategoryFromApi(data.kind) : ({} as WorkKindCategory),
    // 后端 LinkedTimeSpanResponse：span 嵌在 time_span，link 布局平铺在外层（ADR-0009）
    // 兜底过滤软删段：link/span 任一 is_active=false 不进视图，防止「幽灵时间条」复活
    timeSpans: (data.time_spans || []).filter((item: any) => {
      if (item.link_is_active === false) {
        return false;
      }
      const spanData = item.time_span ?? item;
      if (spanData?.is_active === false) {
        return false;
      }
      return true;
    }).map((item: any) => ({
      span: mapTimeSpanFromApi(item.time_span ?? item),
      link: {
        id: item.link_id,
        workUnitId: item.work_unit_id,
        timeSpanId: (item.time_span ?? item)?.id,
        isActive: item.link_is_active ?? true,
        rowIndex: item.row_index ?? null,
        isPinned: item.is_pinned ?? false,
        isHidden: item.is_hidden ?? false,
        version: item.version ?? 1,
      },
    })),
    project: data.project ? mapProjectFromApi(data.project) : undefined,
    owner: data.owner ? mapUserFromApi(data.owner) : undefined,
    assignee: data.assignee ? mapUserFromApi(data.assignee) : undefined,
    status: data.status ? mapBasicCategoryFromApi(data.status) : undefined,
    detail: mapDetailFromApi(data.detail), // ✅ 修复：使用映射函数转换字段名
  };
}

function mapWorkUnitToApi(
  unit: Partial<WorkUnit> & { id: string; name: string; workKindId: string; statusId: string },
  detail?: any,
  timeSpans?: TimeSpanCreateInput[]
): any {
  const apiData: any = {
    id: unit.id,
    name: unit.name,
    code: unit.code,
    note: unit.note,
    work_kind_id: unit.workKindId,
    status_id: unit.statusId,
    project_id: unit.projectId,
    owner_id: unit.ownerId,
    assignee_id: unit.assigneeId,
    is_active: unit.isActive,
  };

  if (detail) {
    apiData.detail = mapDetailToApi(detail);
  }

  if (timeSpans && timeSpans.length > 0) {
    apiData.time_spans = timeSpans.map((ts) => ({
      id: ts.id,
      start_at: ts.startAt,
      end_at: ts.endAt,
      is_active: ts.isActive ?? true,
    }));
  }

  return apiData;
}

// =========================================================================
// API 对象
// =========================================================================

export const workUnitsApi = {
  /**
   * 获取工作单元聚合视图列表 (含关联数据和 Detail)
   *
   * @param projectId - 可选的项目 ID 过滤
   * @returns WorkUnitView[] - 包含 unit、kind、detail 等完整信息
   */
  getAll: async (projectId?: string): Promise<WorkUnitView[]> => {
    const url = projectId
      ? `${BASE_API}/flow/work-units?project_id=${projectId}`
      : `${BASE_API}/flow/work-units`;
    const data = await fetchJson<any[]>(url);
    return data.map(mapWorkUnitViewFromApi);
  },

  /**
   * 创建工作单元（支持联合创建 Detail）
   *
   * @param unit - WorkUnit 基础数据
   * @param detail - 可选的 Detail 扩展数据（根据 work_kind_id 自动解析类型）
   * @returns WorkUnit - 创建的工作单元
   *
   * @example
   * // 创建制作类任务
   * await workUnitsApi.create({
   *   id: generateUUID(),
   *   name: 'SC01 镜头动画',
   *   workKindId: 'kind_production_001',
   *   statusId: 'status_pending'
   * }, {
   *   itemName: 'SC01_010',
   *   priority: 4
   * });
   *
   * @example
   * // 创建外包类任务
   * await workUnitsApi.create({
   *   id: generateUUID(),
   *   name: '外包建模任务',
   *   workKindId: 'kind_outsource_001',
   *   statusId: 'status_pending'
   * }, {
   *   vendorId: 'vendor_xxx',
   *   quantity: 10,
   *   unitPrice: 500
   * });
   */
  create: async (
    unit: WorkUnit,
    detail?: ProductionDetail | OutsourceDetail | InternalDetail | ExtraDetail | Partial<any>,
    timeSpans?: TimeSpanCreateInput[]
  ): Promise<WorkUnit> => {
    const payload = mapWorkUnitToApi(unit, detail, timeSpans);

    const data = await fetchJson<any>(`${BASE_API}/flow/work-units`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return mapWorkUnitFromApi(data);
  },

  /**
   * 更新工作单元（支持联合更新 Detail）
   *
   * @param id - WorkUnit ID
   * @param unit - 要更新的 WorkUnit 字段（部分更新）
   * @param detail - 要更新的 Detail 字段（部分更新，upsert 逻辑）
   * @returns WorkUnit - 更新后的工作单元
   *
   * @example
   * // 只更新 WorkUnit 基础字段
   * await workUnitsApi.update('unit_001', { name: '新名称' });
   *
   * @example
   * // 联合更新 WorkUnit 和 Detail
   * await workUnitsApi.update('unit_001',
   *   { name: '更新后的名称' },
   *   { priority: 5, itemName: 'SC01_020' }
   * );
   */
  update: async (
    id: string,
    unit: Partial<WorkUnit>,
    detail?: Partial<ProductionDetail | OutsourceDetail | InternalDetail | ExtraDetail | any>,
    timeSpans?: TimeSpanCreateInput[]
  ): Promise<WorkUnit> => {
    const apiData: any = {};

    // 只发送非 undefined 的字段
    if (unit.name !== undefined) apiData.name = unit.name;
    if (unit.code !== undefined) apiData.code = unit.code;
    if (unit.note !== undefined) apiData.note = unit.note;
    if (unit.workKindId !== undefined) apiData.work_kind_id = unit.workKindId;
    if (unit.statusId !== undefined) apiData.status_id = unit.statusId;
    if (unit.projectId !== undefined) apiData.project_id = unit.projectId;
    if (unit.ownerId !== undefined) apiData.owner_id = unit.ownerId;
    if (unit.assigneeId !== undefined) apiData.assignee_id = unit.assigneeId;
    if (unit.isActive !== undefined) apiData.is_active = unit.isActive;

    // 如果提供了 detail，添加到请求中
    if (detail !== undefined) {
      apiData.detail = mapDetailToApi(detail);
    }

    // 如果提供了 timeSpans，添加到请求中（使用前端提供的 UUID）
    if (timeSpans && timeSpans.length > 0) {
      apiData.time_spans = timeSpans.map((ts) => ({
        id: ts.id,
        start_at: ts.startAt,
        end_at: ts.endAt,
        is_active: ts.isActive ?? true,
      }));
    }

    const data = await fetchJson<any>(`${BASE_API}/flow/work-units/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(apiData),
    });
    return mapWorkUnitFromApi(data);
  },

  /**
   * 给已有任务追加一段时间（切割 / 多段入口）
   *
   * 按 spanId 幂等 upsert：已存在则恢复并更新时刻（支持 redo），不存在则新建 span+link。
   * rowIndex 必填确定行号（绝不传 null）。改时间走 timeSpans.update，本接口只管「增段」。
   */
  addTimeSpan: async (
    unitId: string,
    params: { spanId: string; startAt: string; endAt: string; rowIndex: number }
  ): Promise<void> => {
    await fetchJson(`${BASE_API}/flow/work-units/${unitId}/time-spans`, {
      method: 'POST',
      body: JSON.stringify({
        span_id: params.spanId,
        start_at: params.startAt,
        end_at: params.endAt,
        row_index: params.rowIndex,
      }),
    });
  },

  /**
   * 更新一条 bar(link) 的 UI 布局：行号/置顶/隐藏（ADR-0009）
   *
   * 按 (workUnitId, timeSpanId) 定位 link —— 复合身份即一条 bar。
   * 只动 link 布局，不碰 TimeSpan 时刻，与改时间写路径解耦。
   */
  updateLinkLayout: async (params: {
    workUnitId: string;
    timeSpanId: string;
    rowIndex?: number | null;
    isPinned?: boolean;
    isHidden?: boolean;
  }): Promise<void> => {
    const body: any = {
      work_unit_id: params.workUnitId,
      time_span_id: params.timeSpanId,
    };
    if (params.rowIndex !== undefined) body.row_index = params.rowIndex;
    if (params.isPinned !== undefined) body.is_pinned = params.isPinned;
    if (params.isHidden !== undefined) body.is_hidden = params.isHidden;
    await fetchJson(`${BASE_API}/flow/work-units/links/layout`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  /**
   * 删除工作单元（会级联删除关联的 Detail 和排期）
   *
   * @param id - WorkUnit ID
   */
  delete: async (id: string): Promise<void> => {
    await fetchJson(`${BASE_API}/flow/work-units/${id}`, { method: 'DELETE' });
  },
};
