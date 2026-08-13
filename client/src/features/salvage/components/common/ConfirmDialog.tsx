/**
 * 职责: Salvage 模块通用确认对话框（受控组件）
 * 场景: 取消任务等破坏性操作的二次确认；文案/语气由调用方注入
 * 可替换性: 机制（弹层 + 确认/取消）固定，策略（标题/描述/按钮/语气）全部 props 注入，
 *           不在组件内写死任何业务分支
 */
import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

export type ConfirmTone = 'danger' | 'default';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  /** 高危二次确认：非空时须输入与之完全一致的文本才能确认（如目标目录名） */
  requireText?: string;
  /** 输入框上方提示文案（requireText 启用时展示） */
  requireHint?: string;
  onConfirm: () => void;
  onClose: () => void;
}

// 语气 → 视觉 token 映射：策略放数据，机制放渲染
const TONE_STYLES: Record<ConfirmTone, { icon: string; confirmBtn: string }> = {
  danger: {
    icon: 'bg-danger-light text-danger',
    confirmBtn: 'bg-danger text-text-inverse hover:opacity-90',
  },
  default: {
    icon: 'bg-primary-light text-primary',
    confirmBtn: 'bg-primary text-text-inverse hover:opacity-90',
  },
};

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '确认',
  cancelLabel = '取消',
  tone = 'default',
  requireText,
  requireHint,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const [input, setInput] = useState('');

  // 弹窗关闭时清空输入，避免下次复用残留
  useEffect(() => {
    if (!open) {
      setInput('');
    }
  }, [open]);

  if (!open) {
    return null;
  }
  const toneStyle = TONE_STYLES[tone];
  const needText = requireText !== undefined && requireText !== '';
  const confirmDisabled = needText && input !== requireText;

  return (
    <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface-elevated rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200 p-7 text-center">
        <div
          className={`w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4 ${toneStyle.icon}`}
        >
          <AlertTriangle size={28} />
        </div>
        <h3 className="text-lg font-bold text-text-base mb-2">{title}</h3>
        {description && (
          <p className="text-sm text-text-secondary mb-6 leading-relaxed">{description}</p>
        )}
        {needText && (
          <div className="mb-6 text-left">
            {requireHint && (
              <p className="text-xs text-text-muted mb-1.5">{requireHint}</p>
            )}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={requireText}
              autoFocus
              className="w-full bg-surface-base border border-surface-border rounded-lg px-3 py-2 text-sm font-mono focus:border-danger focus:outline-none transition-colors"
            />
          </div>
        )}
        <div className="flex gap-3 mt-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 border border-surface-border text-text-secondary rounded-xl hover:bg-surface-base font-semibold text-sm transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={confirmDisabled}
            className={`flex-1 py-3 rounded-xl font-semibold text-sm transition-all shadow-lg disabled:opacity-40 disabled:cursor-not-allowed ${toneStyle.confirmBtn}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
