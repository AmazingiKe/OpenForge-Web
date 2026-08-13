import { v4 as uuidv4 } from 'uuid';

// 重新导出所有 API 对象
import { usersApi, userRatesApi } from './users';
import { vendorsApi } from './vendors';
import { projectsApi } from './projects';
import { workUnitsApi } from './workUnits';
import { timeSpansApi } from './timeSpans';
import { workKindsApi } from './workKinds';
import { pipelineStepsApi } from './pipelineSteps';
import { pipelineTemplatesApi } from './pipelineTemplates';
import { projectTypeCategoriesApi } from './projectTypeCategories';
import {
  basicCategoriesApi,
  rolesApi,
  careerLevelsApi,
  departmentsApi,
} from './categories';
import { outsourceCategoriesApi } from './outsourceCategories';
import { aiConfigApi, aiChatApi } from './ai';
import { holidaysApi } from './holidays';
import { wecomApprovalsApi, vacationApi } from './wecom';
import { healthApi, timelineLayoutPrefsApi } from './health';
import { kidooApi } from './kidoo';
import { assetApi } from './asset';

// 重新导出接口
export type { WecomApprovalTimelineItem } from './wecom';
export type { TimeSpanCreateInput } from './workUnits';

/**
 * UUID 生成函数
 */
export function generateUUID(): string {
  return uuidv4();
}

// =========================================================================
// 统一 API 聚合对象（保持原有的命名空间结构）
// =========================================================================

export const api = {
  users: usersApi,

  userRates: userRatesApi,

  vendors: vendorsApi,

  projects: projectsApi,

  projectTypeCategories: projectTypeCategoriesApi,

  // =========================================================================
  // [V2] Work Units - 工作单元 API
  // =========================================================================
  workUnits: workUnitsApi,

  // =========================================================================
  // [V2] TimeSpans - 时间片 API
  // =========================================================================
  timeSpans: timeSpansApi,

  // =========================================================================
  // [V2] Work Kinds - 业务类型 API
  // =========================================================================
  workKinds: workKindsApi,

  // =========================================================================
  // [V2] Pipeline Steps - 制作环节 API
  // =========================================================================
  pipelineSteps: pipelineStepsApi,

  // =========================================================================
  // [V2] Pipeline Templates - 制作环节预设 API（全局共享）
  // =========================================================================
  pipelineTemplates: pipelineTemplatesApi,

  // =========================================================================
  // Categories - 各类分类 API
  // =========================================================================
  categories: {
    basic: basicCategoriesApi,
    roles: rolesApi,
    careerLevels: careerLevelsApi,
    departments: departmentsApi,
    outsource: outsourceCategoriesApi,
  },

  // =========================================================================
  // AI 经营分析
  // =========================================================================
  ai: {
    getProviders: aiConfigApi.getProviders,
    providers: aiConfigApi,
    getStatusAdviceResults: aiChatApi.getStatusAdviceResults,
  },

  // =========================================================================
  // Calendar Holidays - 节假日日历 API（休/班日唯一事实源）
  // =========================================================================
  holidays: holidaysApi,

  // =========================================================================
  // Health Check
  // =========================================================================
  health: healthApi,

  // =========================================================================
  // 时间线布局偏好 API（团队共享，支持乐观锁）
  // =========================================================================
  timelineLayoutPrefs: timelineLayoutPrefsApi,

  // ========== 企业微信审批时间线模块 ==========
  wecomApprovals: wecomApprovalsApi,

  // ========== 企业微信假期模块 ==========
  vacation: vacationApi,

  // ========== Kidoo 外部生产库（只读） ==========
  kidoo: kidooApi,

  // ========== ForgeAsset 资产库 ==========
  asset: assetApi,
};

export default api;
