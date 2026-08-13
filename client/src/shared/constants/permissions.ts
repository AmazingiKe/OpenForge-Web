/**
 * 权限码与角色码常量 (前端单一住所)
 *
 * 职责: 集中维护所有权限点 / 角色 code 字符串, 禁止业务代码硬编码字面量
 * 场景: usePermission(PERMISSIONS.FLOW.PROJECTS.EDIT), 按钮隐显, 路由守卫
 * 可替换性: 增删改权限只动本文件 + 后端 modules/auth/seed.py 两处对齐
 *
 * ⚠️ 必须与后端保持镜像一致:
 *   - server/forge_server/modules/auth/seed.py _PERMISSIONS
 *   - server/forge_server/modules/auth/seed.py _ROLES
 *
 * 模型 (v3, 2026-05-25 重构):
 *   - 单一公式: PAGE.{VIEW | EDIT}
 *   - 行级所有权 (是否能改自己/他人的记录) 不进权限层, 由后端 service 按
 *     created_by === current_user 判定; SUPER_ADMIN 跳过.
 *   - ARCHIVE / APPROVE / EXPORT 等"子动作"统一合并进 EDIT, 不预先拆分.
 *   - 旧码全废 (FLOW.PROJECT.READ / WRITE_ANY / ARCHIVE / FINANCIAL.COST.READ /
 *     SETTINGS.USER.* / ASSET.* / DCC.LAUNCH / AI.ANALYSIS.RUN 等), 不做映射兼容.
 */

// ============================================================
// 角色 code (5 个内置; 仅 SUPER_ADMIN 全锁, 其余内置可在矩阵 UI 调权限)
// ============================================================

export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',         // 全部权限
  PROJECT_MANAGER: 'PROJECT_MANAGER', // 项目经理: FLOW + FINANCIAL + ADFLOW
  PRODUCER: 'PRODUCER',               // 制片: FLOW + 看财务
  ARTIST: 'ARTIST',                   // 新注册默认: 状态/时间线/任务只读
  VIEWER: 'VIEWER',                   // 全只读
} as const;

export type RoleCode = typeof ROLES[keyof typeof ROLES];

// ============================================================
// 权限点 (18 个 = 9 页 × {VIEW, EDIT})
// 与后端 seed._PERMISSIONS 一一对应
// ============================================================

export const PERMISSIONS = {
  FLOW: {
    PROJECTS: {
      VIEW: 'FLOW.PROJECTS.VIEW',
      EDIT: 'FLOW.PROJECTS.EDIT',          // 含新建/编辑/归档/删除 (行级 ownership 后端判)
    },
    WORK_UNITS: {
      VIEW: 'FLOW.WORK_UNITS.VIEW',
      EDIT: 'FLOW.WORK_UNITS.EDIT',
    },
    TIMELINE: {
      VIEW: 'FLOW.TIMELINE.VIEW',
      EDIT: 'FLOW.TIMELINE.EDIT',
    },
    VENDORS: {
      VIEW: 'FLOW.VENDORS.VIEW',
      EDIT: 'FLOW.VENDORS.EDIT',           // 价格敏感
    },
    FINANCIAL: {
      VIEW: 'FLOW.FINANCIAL.VIEW',
      EDIT: 'FLOW.FINANCIAL.EDIT',         // 含导出
    },
    TEAM: {
      VIEW: 'FLOW.TEAM.VIEW',              // Flow 业务态: 团队成员页 (非账号管理)
      EDIT: 'FLOW.TEAM.EDIT',
    },
    STATUS: {
      VIEW: 'FLOW.STATUS.VIEW',          // 状态面板·个人视图 (纯展示页, 无 EDIT 码)
    },
    STATUS_TEAM: {
      VIEW: 'FLOW.STATUS_TEAM.VIEW',     // 状态面板·团队视图 (同路由折叠的第二窗口, 单独把门)
    },
  },
  SETTINGS: {
    VIEW: 'SETTINGS.VIEW',                 // 整个设置页 (字典/AI/Salvage/用户/角色/权限 全合)
    EDIT: 'SETTINGS.EDIT',
  },
  ADFLOW: {
    VIEW: 'ADFLOW.VIEW',                   // 项目经理排期工具
    EDIT: 'ADFLOW.EDIT',
  },
} as const;

// 扁平化所有权限码 (用于校验 / Lint)
export const ALL_PERMISSION_CODES: string[] = [
  PERMISSIONS.FLOW.PROJECTS.VIEW,
  PERMISSIONS.FLOW.PROJECTS.EDIT,
  PERMISSIONS.FLOW.WORK_UNITS.VIEW,
  PERMISSIONS.FLOW.WORK_UNITS.EDIT,
  PERMISSIONS.FLOW.TIMELINE.VIEW,
  PERMISSIONS.FLOW.TIMELINE.EDIT,
  PERMISSIONS.FLOW.VENDORS.VIEW,
  PERMISSIONS.FLOW.VENDORS.EDIT,
  PERMISSIONS.FLOW.FINANCIAL.VIEW,
  PERMISSIONS.FLOW.FINANCIAL.EDIT,
  PERMISSIONS.FLOW.TEAM.VIEW,
  PERMISSIONS.FLOW.TEAM.EDIT,
  PERMISSIONS.FLOW.STATUS.VIEW,
  PERMISSIONS.FLOW.STATUS_TEAM.VIEW,
  PERMISSIONS.SETTINGS.VIEW,
  PERMISSIONS.SETTINGS.EDIT,
  PERMISSIONS.ADFLOW.VIEW,
  PERMISSIONS.ADFLOW.EDIT,
];

export type PermissionCode = string;

// ============================================================
// 权限 scope 档位 (role_permissions.scope, 与后端 auth/constants.py 镜像)
// ============================================================

export const PERMISSION_SCOPES = {
  // 全量: 可操作任何人的数据
  ALL: 'ALL',
  // 行级: 仅可操作 owner 是自己的数据 (仅 supportsOwnScope 的 EDIT 权限点可用)
  OWN: 'OWN',
} as const;

export type PermissionScope = (typeof PERMISSION_SCOPES)[keyof typeof PERMISSION_SCOPES];
