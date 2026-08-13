
/**
 * =============================================================================
 * FORGE FLOW SYSTEM - CORE TYPE DEFINITIONS (V2)
 * =============================================================================
 * 
 * 此文件定义了 Forge Flow 系统全站通用的 TypeScript 接口。
 * 核心架构基于 [V2] 排期优先 (Timeline-First) 理念，支持跨项目、跨类型的任务编排。
 */

// LinkStyle 唯一住所在 timeline 常量文件，此处 type-only 引用避免运行时循环依赖
import type { LinkStyle } from '@/features/flow/components/timeline/constants';

/**
 * [业务枚举] 分类域分类
 */
export type CategoryDomain =
  | 'USER_TYPE'      // 用户类型 (正式/实习等)
  | 'VENDOR_TYPE'    // 供应商类型 (公司/个人)
  | 'TASK_STATUS';   // 任务状态 (待处理/进行中/完成等)

/**
 * [业务枚举] 通用币种
 */
export type Currency = 'CNY' | 'USD' | 'JPY' | 'EUR';

/**
 * [基础配置] 统一分类字典接口 (基本字典表)
 */
export interface BasicCategory {
  id: string;              // 唯一标识 (UUID)
  domain: CategoryDomain;  // 业务域 (USER_TYPE / VENDOR_TYPE / TASK_STATUS)
  code?: string;           // 业务硬编码标识 (例: STATUS_PENDING)
  name: string;            // 展示名称 (UI 显示)
  nameEn?: string;         // 英文名称
  shortName?: string;      // 简称
  note?: string;           // 备注说明
  sort: number;            // 排序权重 (数值越小越靠前)
  isActive: boolean;       // 是否启用状态
  color?: string;          // 关联 UI 颜色 (标签/状态色)
  createdAt?: string;      // 创建时间 (ISO 字符串)
  updatedAt?: string;      // 最后更新时间 (ISO 字符串)
}

/**
 * [基础配置] 权限角色定义
 */
export interface RoleAuthority {
  id: string;              // 唯一标识 (UUID)
  code?: string;           // 权限编码 (例: TASK_EDIT)
  name: string;            // 角色/权限名称
  nameEn?: string;         // 英文名称
  shortName?: string;      // 简称
  note?: string;           // 角色描述
  sort: number;            // 排序权重
  isActive: boolean;       // 是否启用
  isSystem: boolean;       // 是否系统内置 (不可删除)
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/**
 * [基础配置] 职级分类
 */
export interface CareerLevelCategory {
  id: string;              // 唯一标识 (UUID)
  code?: string;           // 职级编码
  name: string;            // 职级名称
  nameEn?: string;         // 英文名称
  shortName?: string;      // 简称
  note?: string;           // 职级说明
  sort: number;            // 排序权重 (职级高低)
  isActive: boolean;       // 是否启用
  color?: string;          // 关联 UI 颜色
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/**
 * [基础配置] 部门架构
 */
export interface DepartmentCategory {
  id: string;              // 唯一标识 (UUID)
  parentId: string | null; // 父级部门 ID (顶层为 null)
  isGroup: boolean;        // 是否为分组节点
  code: string;            // 部门编码 (唯一)
  nameCn: string;          // 中文全称
  nameEn: string;          // 英文全称
  shortEn?: string;        // 英文简称 (UI 表格显示)
  pinyin?: string;         // 拼音索引 (用于搜索)
  color?: string;          // 部门主题色
  sort: number;            // 排序权重
  isActive: boolean;       // 是否启用
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/**
 * [核心实体] 用户信息
 */
export interface User {
  id: string;              // 唯一标识 (UUID)
  name: string;            // 真实姓名
  nickname?: string;       // 昵称 / 花名
  email?: string;          // 电子邮箱
  phone?: string;          // 联系电话
  avatar?: string;         // 头像 URL
  departmentId: string;    // 所属部门 ID (FK to department_categories)
  levelId: string;         // 职级 ID (FK to career_level_categories)
  isActive: boolean;       // 账号激活状态 (true=活跃, false=归档)
  // v3: 角色绑定走 user_role_assignments 表, 后端聚合后填这一个 active 角色 ID
  roleId?: string | null;  // 当前 active 角色 ID (FK to role_authorities); null=未挂角色
  isPendingApproval?: boolean; // 待审批 (候选人), 应当不出现在团队列表里; 前端二次过滤防御
  typeId: string;          // 用户类型 ID (FK to basic_categories.USER_TYPE)
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/**
 * [核心实体] 用户的薪资/内部成本率 历史记录
 */
export interface UserRate {
  id: string;              // 唯一标识 (UUID)
  userId: string;          // 关联用户 ID (FK)
  rate: number;            // 成本金额
  currency: Currency;      // 币种
  rateUnit: 'HOUR' | 'DAY' | 'MONTH' | 'YEAR' | 'FIXED'; // 计费单位
  effectiveFrom: string;   // 生效日期 (YYYY-MM-DD)
  effectiveTo?: string | null; // 失效日期 (null 代表当前生效)
  note?: string;           // 变更备注
  isActive: boolean;       // 是否当前有效
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/**
 * [核心实体] 外部供应商 / 外包方
 */
export interface Vendor {
  id: string;              // 唯一标识 (UUID)
  name: string;            // 供应商名称/公司全称
  nickname?: string;       // 供应商简称 / 负责人备注
  vendorTypeId: string;    // 供应商类型 ID (FK)
  isActive: boolean;       // 是否启用
  categories?: string[];   // 技术领域 ID 列表
  note?: string;           // 综合备注
  avatar?: string;         // 企业 Logo / 头像
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/**
 * [团队战力] 统一资源联合类型 - 用于同时展示内部团队和外部供应商
 */
export interface UnifiedResource {
  // 通用字段
  id: string;
  name: string;
  nickname?: string;
  isActive: boolean;
  avatar?: string;

  // 类型标识
  resourceType: 'user' | 'vendor';

  // 原始数据引用
  data: User | Vendor;

  // 归一化显示字段
  displayGroup: string;       // 部门名称 或 供应商类型名称
  displayGroupId: string;     // 部门ID 或 供应商类型ID
  displayGroupColor?: string; // 视觉颜色
  displaySubInfo: string;     // 用户邮箱 或 供应商简称

  // 搜索优化
  searchableText: string;     // 预拼接的搜索字符串
}

/**
 * [核心实体] 项目主体
 */
export interface Project {
  id: string;              // 唯一标识 (UUID)
  projectTypeId?: string;  // 项目类型 ID
  name: string;            // 项目名称
  code: string;            // 项目唯一编码
  oaCode?: string;         // OA 系统对接编码
  isActive: boolean;       // 是否活跃 (false 代表已归档)
  budget?: number;         // 项目总预算 (财务字段, 仅持 FINANCIAL.VIEW 时由 financials 读端 merge 注入)
  colorTheme?: string;     // 项目 UI 主题色
  startDate?: string;      // 项目启动日期
  deliveryDate?: string;   // 项目交付日期
  pmLeadIds?: string[];    // PM 负责人 ID 列表
  pdLeadIds?: string[];    // 制片负责人 ID 列表
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/**
 * [外部系统] Kidoo 只读项目（生产库 project 表子集）
 * 字段沿用 Kidoo 库 schema（snake_case 保真）：非 FORGE 资源，不做 camelCase 映射
 */
export interface KidooProject {
  id: string;
  name: string;
  code: string;
  created_at: string;
}

/**
 * [外部系统] Kidoo 只读镜头（生产库 shot + shot_info 子集）
 * 帧范围/序列/集可能缺省，故均为可空
 */
export interface KidooShot {
  id: string;
  name: string;
  shot_type: string | null;
  episode_name: string | null;
  sequence_name: string | null;
  frame_start: number | null;
  frame_end: number | null;
}

/**
 * [核心实体] 项目财务字段
 * 由 FINANCIAL.VIEW 把门的独立读端返回, 持权者在 FlowProvider 中按 id merge 回 Project
 */
export interface ProjectFinancials {
  id: string;              // 项目 ID
  budget: number;          // 项目总预算 (参考值)
}

/**
* [制作配置] 制作环节定义（Pipeline Step）
*
* 设计原则：
* - 树结构即主分类 / 子分类（不需要额外 scope）
* - code：稳定英文全称（系统硬编码，不可修改）
* - shortName：英文缩写（用于 UI / 文件夹名，例如：ANI / COMP / FX）* - isGroup：父集 / 分组节点，不可直接创建任务
* - 文件夹结构、项目模板：由独立系统管理，不在此定义
*/
export interface PipelineStep {
id: string; // 唯一标识
parentId: string | null; // 父节点 ID（主分类 / 子分类结构）
code: string; // 稳定英文全称（不可变，例如：ANIMATION / COMPOSITING）
shorten?: string; // 英文缩写（用于 UI / 文件夹名，例如：ANI / COMP / FX）
name: string; // 展示名称（中文）
nameEn?: string; // 可选英文展示名（不是 code）
materializedPath: string; // 物化路径（用于层级快速查询）
isGroup: boolean; // 是否为分组节点（true=结构分组，不可创建任务）
isActive: boolean; // 是否启用
isSystem: boolean; // 是否系统内置（不可删除 / 不可改 code）
color?: string; // UI 标识色
icon?: string; // 图标标识（icon key，例如：lucide:clapperboard）
note?: string; // 制作说明 / 标准 / 备注
sort: number; // 排序权重（同级节点顺序）
createdAt?: string; // 创建时间
updatedAt?: string; // 更新时间
}


// ============================================================================
// 制作环节预设（一组有序环节的具名组合，供批量新建套用 · 全局共享）
// ============================================================================
export interface PipelineTemplate {
  id: string;            // 唯一标识
  name: string;          // 预设展示名
  stepIds: string[];     // 有序环节 id 列表（引用 PipelineStep.id）
  isActive: boolean;     // 是否启用
  sort: number;          // 预设自身排序
  createdAt?: string;
  updatedAt?: string;
}



// ============================================================================
// 外包任务类型分类
// ============================================================================
export interface OutsourceCategory {
  id: string;              // 稳定主键 ID
  parentId: string | null; // 父级分类 ID
  isGroup: boolean;        // 是否为分组节点
  code: string;            // 程序编码
  name: string;            // 展示名称
  nameEn?: string;         // 英文名称
  shortName?: string;      // 简称
  materializedPath: string; // 物化路径（层级查询）
  depth: number;           // 层级深度
  sort: number;            // 排序权重
  color?: string;          // UI 颜色
  note?: string;           // 备注说明
  isActive: boolean;       // 是否启用
  isSystem: boolean;       // 是否系统保护
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}


/**
 * =============================================================================
 * [V2] TASK SYSTEM CORE - 排期与任务原子化模型
 * =============================================================================
 */

/** 业务明细扩展表名映射 */
export const DETAIL_TABLE_MAP = {
  'PRODUCTION': 'work_production_details', // 内部制作类明细
  'OUTSOURCE': 'work_outsource_details',   // 外部外包类明细
  'INTERNAL': 'work_internal_details',     // 行政/会议类明细
  'EXTRA': 'work_extra_details',           // 额外支出类明细
} as const;

export type DetailTableCode = keyof typeof DETAIL_TABLE_MAP;

/**
 * [V2] 业务原子分类：定义任务的"性格"与扩展表映射
 */
export interface WorkKindCategory {
  id: string;              // 唯一标识 (UUID)
  name: string;            // 业务分类名称 (例: VFX 镜头制作)
  nameEn?: string;         // 英文名称
  shortName?: string;      // 简称
  code: string;            // 硬编码标识 (例: SHOT_VFX)
  parentId: string | null; // 父分类 ID
  isGroup: boolean;        // 是否为分组节点
  materializedPath: string; // 物化路径 (层级检索)
  depth: number;           // 树深度
  sort: number;            // 排序值

  // 核心行为控制
  requiresTimeSpan: boolean; // 是否必须具备排期时间
  allowsTimeSpan: boolean;   // 是否允许在时间轴上展示
  requiresProject: boolean;  // 是否必须关联项目
  requiresAssignee: boolean; // 是否必须分配执行人
  isBillable: boolean;       // 是否参与财务核算

  // 明细数据映射
  detailTableCode: DetailTableCode | null; // 关联的扩展详情表类型

  note?: string;           // 业务规范说明
  color?: string;          // 视图展示颜色
  icon?: string;           // 子业务图标标识（如 lucide 图标名）
  defaultDurationDays?: number;  // 新建该类型任务时的默认排期天数
  isSystem: boolean;       // 是否系统核心分类
  isActive: boolean;       // 是否启用
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/**
 * [V2] 工作单元 (实体)：描述“做什么”，任务的基础容器
 */
export interface WorkUnit {
  id: string;              // 唯一标识 (UUID)
  name: string;            // 任务简述/标题
  code?: string;           // 业务编码 (例: SC01_010)
  note?: string;           // 详细描述/备注
  workKindId: string;      // 业务分类 ID (FK)
  statusId: string;        // 任务状态 ID (FK)
  projectId?: string;      // 关联项目 ID (FK)
  ownerId?: string;        // 责任人 ID (FK)
  assigneeId?: string;     // 主要执行人 ID (FK)
  isActive: boolean;       // 任务是否有效 (软删除)
  createdAt: string;       // 创建时间
  updatedAt: string;       // 更新时间
}

/**
 * [V2] 时间跨度 (原子时间)：描述“在何时”，任务的时间片
 */
export interface TimeSpan {
  id: string;              // 唯一标识 (UUID)
  startAt: string;         // 开始时间 (ISO 字符串)
  endAt: string;           // 结束时间 (ISO 字符串)
  isActive: boolean;       // 时间片是否有效
  createdAt: string;       // 创建时间
  updatedAt: string;       // 更新时间
}

/**
 * [V2] 排期关联：将“业务容器”与“时间片”通过多对多解耦连结
 */
export interface WorkTimeLink {
  id: string;              // 唯一标识 (UUID)
  workUnitId: string;      // 关联工作单元 ID (FK)
  timeSpanId: string;      // 关联时间跨度 ID (FK)
  isActive: boolean;       // 关联是否有效
  // --- UI 布局（ADR-0009 下沉自 TimelineLayoutPref，一条 link = 一条 bar）---
  rowIndex?: number | null; // 持久化行号；空则前端兜底排布
  isPinned?: boolean;       // 置顶
  isHidden?: boolean;       // 隐藏
  version?: number;         // 布局写入乐观锁
  createdAt?: string;       // 创建时间
  updatedAt?: string;       // 更新时间
}

/** 节假日日历：一天的休/班性质（与后端 HolidayDayType 枚举对齐） */
export type HolidayDayType = 'PUBLIC_HOLIDAY' | 'ADJUSTED_OFF' | 'MAKEUP_WORKDAY';

/**
 * 节假日日历中的一天（后端 calendar_holiday_days，休/班日唯一事实源）
 */
export interface HolidayDay {
  id: string;              // 稳定标识 (如 cn_legal_20261001)
  date: string;            // 日期 'YYYY-MM-DD'
  name: string;            // 展示名 (国庆节 / 春节调休补班)
  dayType: HolidayDayType; // 休/班性质
  holidayType: string;     // 日历来源 (CN_LEGAL；扩展位)
  year: number;            // 所属年份
  note?: string | null;    // 备注
  isActive: boolean;       // 是否有效 (软删除)
}

/**
 * [V2] UI 布局偏好：记录任务在时间轴视图上的交互状态
 */
export interface TimelineLayoutPref {
  id: string;              // 唯一标识 (UUID)
  workUnitId: string;      // 关联工作单元 ID (FK, Unique)
  rowIndex?: number;       // 视图所在的行索引
  isPinned: boolean;       // 是否在视图中置顶固定
  isHidden: boolean;       // 是否在视图中隐藏
  isActive: boolean;       // 此偏好设置是否启用
  note?: string;           // 备注信息
  version: number;         // 乐观锁版本号
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/**
 * =============================================================================
 * [V2] DOMAIN DETAILS - 业务扩展明细表
 * =============================================================================
 */

/** [明细] 制作类业务扩展数据 */

export interface ProductionDetail {
  type: 'PRODUCTION';
  id: string;              // 唯一标识 (UUID)
  workUnitId: string;      // 关联工作单元 ID (FK)
  semanticKindId: string;  // 子分类语义 ID
  itemName: string;        // 制作对象标识（渐进废弃，新建传空占位）
  pipelineStepId?: string; // 关联的制作环节 (FK) - 每条记录一对一
  priority?: number;       // 业务优先级 (1-5)
  targetVersion?: string;  // 预期交付版本
  isActive: boolean;       // 数据是否有效
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}



/** [明细] 外包类业务扩展数据 */

export interface OutsourceDetail {
  type: 'OUTSOURCE';
  id: string;                  // 唯一标识 (UUID)
  workUnitId: string;          // 关联工作单元 ID (FK)
  semanticKindId: string;      // 业务大类 ID (指向 work_kind_categories)
  outsourceCategoryId?: string | string[]; // 外包制作环节 ID - 支持单值或数组（创建时多选）
  vendorId: string;            // 关联供应商 ID (FK)
  quantity: number;            // 外包工程量
  unitPrice: number;           // 外包单价
  currency: Currency;          // 支付币种
  contractId?: string;         // 关联合同文本 ID
  isActive: boolean;       // 数据是否有效
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}



/** [明细] 内部事务/会议类扩展数据 */

export interface InternalDetail {
  type: 'INTERNAL';
  id: string;              // 唯一标识 (UUID)
  workUnitId: string;      // 关联工作单元 ID (FK)
  semanticKindId: string;  // 子分类语义 ID
  location?: string;       // 地点/会议室（排期时间由 time_spans 承载）
  attendeeIds?: string[];  // 参与人员 ID 列表
  isActive: boolean;       // 数据是否有效
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}



/** [明细] 额外收支类扩展数据 */
export interface ExtraDetail {
  type: 'EXTRA';
  id: string;              // 唯一标识 (UUID)
  workUnitId: string;      // 关联工作单元 ID (FK)
  semanticKindId: string;  // 子分类语义 ID
  quantity?: number;       // 数量
  unitPrice: number;       // 单价
  currency: Currency;      // 币种
  supplier?: string;       // 收支对象名称
  categoryCode?: string;   // 财务科目编码
  invoice?: string;        // 发票/凭证
  isActive: boolean;       // 数据是否有效（时间由 time_spans 承载）
  createdAt?: string;      // 创建时间
  updatedAt?: string;      // 更新时间
}

/** [业务扩展] 四类任务详情联合 (唯一定义, 各处 import 复用) */
export type WorkUnitDetail = ProductionDetail | OutsourceDetail | InternalDetail | ExtraDetail;

/**
 * =============================================================================
 * [V2] VIEW MODELS - 视图聚合与展示模型
 * =============================================================================
 */

/**
 * 工作单元复合视图：用于 UI 组件的一次性数据绑定
 */
export interface WorkUnitView {
  unit: WorkUnit;          // 基础任务信息
  kind: WorkKindCategory;  // 任务属性分类
  timeSpans: Array<{       // 解耦的时间排期列表
    span: TimeSpan;
    link: WorkTimeLink;
  }>;
  layout?: TimelineLayoutPref; // UI 布局偏好
  detail?: WorkUnitDetail; // 业务扩展详情
  project?: Project;       // 关联项目对象
  owner?: User;            // 责任人对象
  assignee?: User;         // 执行人对象
  status?: BasicCategory;  // 状态详情对象
}

/**
 * 时间轴全局快照模型
 */
export interface TimelineView {
  projectId?: string;      // 筛选的项目范围
  dateRange: {             // 展示的时间窗口
    start: string;
    end: string;
  };
  items: WorkUnitView[];   // 该范围内的聚合任务列表
}

/**
 * =============================================================================
 * UTILITIES & TYPE GUARDS - 运行时类型守卫
 * =============================================================================
 */

/** 是否为根级分类 */
export function isRootWorkKind(category: WorkKindCategory): boolean {
  return category.parentId === null;
}

/** 判断是否为制作类详情 */
export function isProductionDetail(detail: any): detail is ProductionDetail {
  return detail && detail.type === 'PRODUCTION';
}

/** 判断是否为外包类详情 */
export function isOutsourceDetail(detail: any): detail is OutsourceDetail {
  return detail && detail.type === 'OUTSOURCE';
}

/** 判断是否为内部事务类详情 */
export function isInternalDetail(detail: any): detail is InternalDetail {
  return detail && detail.type === 'INTERNAL';
}

/** 判断是否为额外收支类详情 */
export function isExtraDetail(detail: any): detail is ExtraDetail {
  return detail && detail.type === 'EXTRA';
}

/** 判断 UnifiedResource 是否为 User 类型 */
export function isUnifiedUser(resource: UnifiedResource): resource is UnifiedResource & { data: User } {
  return resource.resourceType === 'user';
}

/** 判断 UnifiedResource 是否为 Vendor 类型 */
export function isUnifiedVendor(resource: UnifiedResource): resource is UnifiedResource & { data: Vendor } {
  return resource.resourceType === 'vendor';
}

/**
 * =============================================================================
 * TREE STRUCTURE UTILITIES - 树形结构通用类型
 * =============================================================================
 */

/** 树形节点扩展（带层级信息） */
export interface TreeNodeWithLevel<T> extends Record<string, any> {
  level: number;
}

/** 树形分类基础接口 */
export interface TreeCategory {
  id: string;
  parentId: string | null;
  name: string;
  sort: number;
  isGroup: boolean;
  isActive: boolean;
}

/** 树形节点构建选项 */
export interface TreeBuildOptions {
  idKey?: string;
  parentKey?: string;
  sortKey?: string;
}

/**
 * =============================================================================
 * FORM DATA TYPES - 表单数据类型
 * =============================================================================
 */

/** 基础分类表单数据 */
export type BasicCategoryFormData = Partial<BasicCategory>;

/** 部门分类表单数据 */
export type DepartmentCategoryFormData = Partial<DepartmentCategory>;

/** 外包分类表单数据 */
export type OutsourceCategoryFormData = Partial<OutsourceCategory>;

/** 制作环节表单数据 */
export type PipelineStepFormData = Partial<PipelineStep>;

/** 工作单元表单数据 */
export type WorkUnitFormData = Partial<WorkUnit>;

/**
 * =============================================================================
 * API RESPONSE TYPES - API 响应类型
 * =============================================================================
 */

/** 通用 API 响应包装 */
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  error?: string;
}

/** 分页响应 */
export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * [AI 配置] 通用模型配置项
 * 可供 llm / multimodal / tts / image-gen 等能力复用。
 */
export interface AIProviderConfig {
  id: string;
  name: string;
  code?: string;
  note?: string;
  tag?: string[];
  protocol: string;
  apiBase?: string;
  apiKeyMasked?: string;
  hasApiKey: boolean;
  defaultModel: string;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * =============================================================================
 * COLOR SYSTEM - 颜色系统
 * =============================================================================
 */

/** 预设颜色配置 */
export interface PresetColor {
  name: string;
  hex: string;
}

/** Badge 样式属性 */
export interface BadgeStyleProps {
  backgroundColor: string;
  color: string;
  borderColor: string;
}

// ─── 用户偏好 value schemas ───────────────────────────────────────────────────
// 每个 PREF_KEY 对应一个 interface，策略层强类型，机制层存 JSONB

/** timeline.hiddenDepartments */
export interface TimelineHiddenDepartmentsPref {
  hiddenDeptIds: string[]
}

/** minimap 浮动面板位置：锚定右下角的偏移（px） */
export interface MinimapPosition {
  right: number
  bottom: number
}

/** timeline.viewSettings — 时间线视图设置聚合；minimapPosition 为 null 表示默认右下角停靠 */
export interface TimelineViewSettingsPref {
  minimapVisible: boolean
  minimapPosition: MinimapPosition | null
  linkStyle: LinkStyle
}

// ─── 系统公用偏好 value schemas ───────────────────────────────────────────────
// 每个 SYSTEM_PREF_KEY 对应一个 interface，策略层强类型，机制层存 JSONB

/** timeline.maxLanes — 单行泳池最大泳道数硬上限 */
export interface TimelineMaxLanesPref {
  maxLanes: number
}

/** ai.defaultProvider — AI 全局默认 provider（名称，null=未设置走后端 is_default 兜底） */
export interface SystemAiProviderPref {
  provider: string | null
}

// ─────────────────────────────────────────────────────────────────────────────

// ─── 预算驱动排期（scheduleByBudget 引擎） ────────────────────────────────────
// 机制/策略分离：引擎只消费结构化约束，自然语言收集与解释交给上层 Agent。

/** 投入曲线策略键：even 均摊 / frontLoaded 前重 / backLoaded 后重 */
export type WeightCurveKey = 'even' | 'frontLoaded' | 'backLoaded';

/** 排期约束：Agent 收集 → 引擎消费；引擎不碰自然语言、不碰金额自由计算 */
export interface ScheduleConstraints {
  milestoneCount: number; // 切几段里程碑
  weightCurve: WeightCurveKey; // 投入曲线策略
  start: string; // 项目起始日 YYYY-MM-DD
  end: string; // 项目结束日 YYYY-MM-DD
}

/** 单个里程碑：金额分制闭合(Σamount === totalCost)，日期首尾对齐项目区间 */
export interface Milestone {
  index: number; // 0-based 段序
  name: string; // 里程碑名（默认「阶段 N」）
  amount: number; // 分摊金额(元)
  weight: number; // 该段相对权重
  start: string; // 段起始日 YYYY-MM-DD
  end: string; // 段结束日 YYYY-MM-DD
  days: number; // 段工期(天)
}

/** AI 助手单轮展示（浮窗 UI 与会话快照共用）；tool = 工具调用完成的记录条 */
export interface AiConversationTurn {
  role: 'user' | 'assistant' | 'error' | 'tool';
  text: string;
  milestones?: Milestone[];
}

/** AI 会话整包快照：turns 供 UI 重现，agentMessages 供 AG-UI 模型续聊上下文 */
export interface AiConversationSnapshot {
  turns: AiConversationTurn[];
  agentMessages: unknown[];
}

/** AI 会话列表项（历史下拉，不带快照） */
export interface AiConversationSummary {
  id: string;
  title: string;
  projectId?: string | null;
  updatedAt?: string | null;
}

/** AI 会话完整记录（恢复续聊用） */
export interface AiConversationDetail extends AiConversationSummary {
  messages: AiConversationSnapshot;
}

/** 预设色卡（统一定义，避免重复） */
export const PRESET_COLORS: PresetColor[] = [
  { name: 'gray', hex: '#808080' },
  { name: 'red', hex: '#ef4444' },
  { name: 'orange', hex: '#f97316' },
  { name: 'yellow', hex: '#eab308' },
  { name: 'green', hex: '#22c55e' },
  { name: 'blue', hex: '#3b82f6' },
  { name: 'purple', hex: '#a855f7' },
  { name: 'pink', hex: '#ec4899' },
];
