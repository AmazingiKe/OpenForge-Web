/**
 * AddTagDialog
 * 职责：新增自定义标签的独立浮动弹窗（name + 归属组 code + Lucide 图标 + 颜色）
 * 场景：标签管理弹窗「+ 添加标签」触发，浮于其上
 * 可替换性：自治拿 tags/createTag；归属组/icon/颜色均复用 shared 机制控件
 */
import { useMemo, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { useAdFlow } from '../../AdFlowProvider';
import { useToast } from '@/shared/components/Toast';
import { EmojiPickerField } from '@/shared/components/icon/EmojiPickerField';
import { ColorPickerField } from '@/shared/components/color/ColorPickerField';
import {
  CreatableGroupSelect,
  type GroupOption,
} from '@/shared/components/select/CreatableGroupSelect';
import { ADFLOW_DEFAULT_PROJECT_TYPE, codeLabel } from '../../constants';

// 自定义标签默认色（与旧逻辑一致）
const DEFAULT_TAG_COLOR = '#94a3b8';

interface AddTagDialogProps {
  isOpen: boolean;
  onClose: () => void;
  // 预填归属组（从某个组的 "+" 进入时带入）
  defaultCode?: string | null;
}

export function AddTagDialog({ isOpen, onClose, defaultCode = null }: AddTagDialogProps) {
  const { tags, createTag, currentProject } = useAdFlow();
  const [name, setName] = useState('');
  const [code, setCode] = useState<string | null>(defaultCode);
  const [icon, setIcon] = useState<string | null>(null);
  const [color, setColor] = useState<string>(DEFAULT_TAG_COLOR);
  const [submitting, setSubmitting] = useState(false);
  const toast = useToast();

  const projectType = currentProject?.projectType ?? ADFLOW_DEFAULT_PROJECT_TYPE;

  // 归属组下拉选项：聚合全部已有 code（系统+自定义，公共空间共享），label 翻中文
  const groupOptions = useMemo<GroupOption[]>(() => {
    const counter = new Map<string, number>();
    tags
      .filter((t) => t.code)
      .forEach((t) => counter.set(t.code as string, (counter.get(t.code as string) ?? 0) + 1));
    return Array.from(counter.entries()).map(([value, count]) => ({
      value,
      count,
      label: codeLabel(value, projectType),
    }));
  }, [tags, projectType]);

  if (!isOpen) return null;

  const reset = () => {
    setName('');
    setCode(defaultCode);
    setIcon(null);
    setColor(DEFAULT_TAG_COLOR);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setSubmitting(true);
    try {
      await createTag({
        name: trimmed,
        phase: 'custom',
        projectType: 'common',
        isSystem: false,
        color,
        icon,
        code,
        sort: 999,
      });
      toast.success('已添加');
      handleClose();
    } catch (err) {
      console.error('[AdFlow] 创建标签失败', err);
      toast.error('创建失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-800">添加标签</h3>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X size={18} className="text-slate-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">标签名称</label>
            <input
              autoFocus
              type="text"
              placeholder="标签名称"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-sm focus:ring-2 focus:ring-slate-400 outline-none"
            />
          </div>

          <CreatableGroupSelect
            label="归属组"
            value={code}
            onChange={setCode}
            options={groupOptions}
            placeholder="选已有 / 输入新 code"
          />

          <EmojiPickerField label="图标" value={icon} onChange={setIcon} placeholder="选择图标 emoji" />

          <ColorPickerField label="颜色" value={color} onChange={setColor} showHueSlider />

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="flex-1 px-3 py-2 bg-slate-100 text-slate-600 rounded-lg text-sm hover:bg-slate-200"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="flex-1 px-3 py-2 bg-slate-700 text-white rounded-lg text-sm hover:bg-slate-800 disabled:opacity-50"
            >
              添加
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
