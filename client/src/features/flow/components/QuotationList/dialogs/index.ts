/**
 * 弹窗组件统一入口
 * 职责: Barrel export 统一入口，简化父组件导入
 * 场景: 父组件通过此文件导入所有弹窗
 * 可替换性: 单个弹窗路径变更只需修改此文件
 */

export { BatchEditDialog } from './BatchEditDialog';
export type { BatchEditDialogProps } from './types';
export type { BatchUpdateData } from './types';

export { BatchDeleteConfirmDialog } from './BatchDeleteConfirmDialog';
export type { BatchDeleteConfirmDialogProps } from './types';

export { BulkEditValueDialog } from './BulkEditValueDialog';
export type { BulkEditValueDialogProps, BulkEditField } from './types';

export { ProductionTaskDialog } from './ProductionTaskDialog';
export { InternalTaskDialog } from './InternalTaskDialog';
export { ExtraTaskDialog } from './ExtraTaskDialog';
export { OutsourceTaskDialog } from './OutsourceTaskDialog';
export { createInitialTaskForm } from './shared';
export type { TaskFormDialogProps, TaskFormDialogPropsBase, TaskFormData } from './types';

export { NonProjectConfirmDialog } from './NonProjectConfirmDialog';
export type { NonProjectConfirmDialogProps } from './types';

export type { BaseDialogProps, ConfirmDialogProps } from './types';
