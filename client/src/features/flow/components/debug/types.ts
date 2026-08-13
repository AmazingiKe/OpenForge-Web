import type React from 'react';

/**
 * 职责：DebugPanel（组件文档页）的本地类型契约。
 * 场景：左栏大纲与右栏文档的两级分类（公用·按类型 / 业务·按页面 / 调试工具）。
 * 可替换性：仅本模块消费；新增控件只扩 registry 数据，无需改这些类型。
 */

/** 顶层分类：公用（通用控件库）/ 业务（页面专属）/ 调试工具 */
export type DebugKind = '公用' | '业务' | '调试工具';

/** 顶层分类的固定渲染顺序 */
export const DEBUG_KIND_ORDER: readonly DebugKind[] = ['公用', '业务', '调试工具'] as const;

/**
 * 各 kind 下的子分组顺序：
 * - 公用 → 按控件类型
 * - 业务 → 按所属页面（对齐 topbar：时间/外包/任务/资金/项目/团队，空 section 不渲染）
 * - 调试工具 → 单组
 */
export const DEBUG_SECTION_ORDER: Record<DebugKind, readonly string[]> = {
  公用: ['选择器', '日期与时间', '反馈确认'],
  业务: ['时间', '外包', '任务', '资金', '项目', '团队'],
  调试工具: ['调试工具'],
};

/** 单个控件的文档条目：左栏锚点与右栏文档的唯一数据源 */
export interface ComponentDoc {
  /** 锚点 id（kebab-case，全局唯一），如 `user-select` */
  id: string;
  /** 组件名（英文），如 `UserSelect` */
  name: string;
  /** 中文名（左栏大纲主显示），如 `人员选择` */
  cnName: string;
  /** 顶层分类 */
  kind: DebugKind;
  /** 子分组：公用=控件类型；业务=页面名；调试=`调试工具` */
  section: string;
  /** 一句话职责（中文） */
  description: string;
  /** 自包含 live demo 组件（自管 state） */
  Demo: React.FC;
}
