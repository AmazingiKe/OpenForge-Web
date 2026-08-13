/**
 * SettingFormModal - 设置项新建/编辑弹窗（form state 自管版）
 *
 * 职责: 提供"名称 + 颜色 + 业务扩展字段 + 保存/取消"的通用编辑表单弹窗，
 *       内部维护自己的 formData，确保用户打字不会触发外层 BaseSettingManager
 *       的表格区重渲染。
 * 场景: 所有走 BaseSettingManager 的设置管理器（外包/部门/制作环节/业务分类/
 *       项目类型/任务状态/AI Provider 等）。
 * 可替换性: 默认渲染「名称 + 颜色」基础字段，其余业务字段通过 renderExtraFields
 *           注入；不直接持有业务领域类型，泛型 T 由调用方决定。
 *
 * ─── 输入参数 (Props) ──────────────────────────────────────────────────────
 *   isOpen               boolean              是否展开（由父级控制，配合外层条件挂载使用）
 *   title                string               标题（"编辑XXX" / "新建XXX"，由父级拼）
 *   editingItem          T | null             编辑态原始数据；null = 新建态
 *   buildInitialFormData () => Partial<T>     新建态默认值工厂（每次挂载执行一次，
 *                                             保证拿到最新 items 算出来的 sort 等默认值）
 *   items                T[]                  当前清单（用于业务扩展字段的关联选择）
 *   renderExtraFields?   (props) => ReactNode 业务额外字段渲染器
 *
 * ─── 输出回调 (Callbacks) ──────────────────────────────────────────────────
 *   onClose()            用户取消 / ESC / X 关闭
 *   onConfirm(formData)  用户点保存；调用方负责落库、刷新列表、关闭弹窗
 *
 * ─── 关键设计 ─────────────────────────────────────────────────────────────
 *   1. formData state 内置：打字只重渲本组件，不连累表格
 *   2. 父级建议条件挂载（{isOpen && <SettingFormModal />}）+ key 重挂模式：
 *      key={editingItem?.id ?? '__create__'}，确保编辑切换/关闭后再开都拿到干净状态
 */

import React, { useCallback, useState } from 'react';
import { BaseItem, DESIGN_TOKENS } from '../types';
import { BaseFormModal } from './BaseFormModal';
import { ColorPickerField } from './ColorPickerField';
import { DEFAULT_COLORS } from '@/shared/constants/defaultColors';

interface SettingFormModalProps<T extends BaseItem> {
  isOpen: boolean;
  title: string;
  editingItem: T | null;
  buildInitialFormData: () => Partial<T>;
  items: T[];
  onClose: () => void;
  onConfirm: (formData: Partial<T>) => Promise<void> | void;
  renderExtraFields?: (props: {
    formData: Partial<T>;
    onChange: (data: Partial<T>) => void;
    items: T[];
    editingItem?: T;
  }) => React.ReactNode;
}

export function SettingFormModal<T extends BaseItem>({
  isOpen,
  title,
  editingItem,
  buildInitialFormData,
  items,
  onClose,
  onConfirm,
  renderExtraFields,
}: SettingFormModalProps<T>) {
  // formData 内置：编辑态用原始数据，新建态用工厂生成默认值（lazy init 仅首次挂载执行）
  const [formData, setFormData] = useState<Partial<T>>(() =>
    editingItem ? ({ ...editingItem } as Partial<T>) : buildInitialFormData()
  );
  const [submitting, setSubmitting] = useState(false);

  const updateFormData = useCallback((data: Partial<T>) => {
    setFormData((prev) => ({ ...prev, ...data }));
  }, []);

  const handleConfirm = useCallback(async () => {
    if (submitting) return;
    try {
      setSubmitting(true);
      await onConfirm(formData);
    } finally {
      setSubmitting(false);
    }
  }, [formData, onConfirm, submitting]);

  return (
    <BaseFormModal
      isOpen={isOpen}
      title={title}
      confirmText="保存"
      cancelText="取消"
      confirmLoading={submitting}
      onClose={onClose}
      onConfirm={handleConfirm}
    >
      <div className="space-y-4">
        {/* 名称 */}
        <div>
          <label className="block text-xs font-bold text-text-muted uppercase mb-1">
            名称 <span className="text-danger">*</span>
          </label>
          <input
            type="text"
            required
            value={(formData as any).name || ''}
            onChange={(e) =>
              updateFormData({ name: e.target.value } as Partial<T>)
            }
            className={`${DESIGN_TOKENS.input.base} ${DESIGN_TOKENS.input.rounded} px-3 py-2 text-sm`}
            placeholder="请输入名称"
          />
        </div>

        {/* 颜色 */}
        <ColorPickerField
          label="颜色"
          value={(formData as any).color || DEFAULT_COLORS.itemColor}
          onChange={(color) => updateFormData({ color } as Partial<T>)}
        />

        {/* 业务扩展字段 */}
        {renderExtraFields?.({
          formData,
          onChange: updateFormData,
          items,
          editingItem: editingItem || undefined,
        })}
      </div>
    </BaseFormModal>
  );
}
