/**
 * 职责: 规则删除表单弹窗 —— 收集 DeleteRuleSpec（名正则/大小区间/闲置天数）
 * 场景: DirScanPanel 触发；提交后由父发起 deleteDirs(mode="rule", rule_spec)
 * 可替换性: 纯受控表单 + 校验，机制（弹层/确认）固定，策略（提交逻辑）由父注入 onSubmit
 */
import { useEffect, useState } from 'react';
import { FilterX, AlertTriangle } from 'lucide-react';
import type { DeleteRuleSpec } from '@/shared/types/salvage';

interface Props {
  open: boolean;
  rootPath: string;
  submitting: boolean;
  onSubmit: (spec: DeleteRuleSpec) => void;
  onClose: () => void;
}

// GB ↔ 字节换算基数，避免散落魔法值
const BYTES_PER_GB = 1024 * 1024 * 1024;

// 把可空 GB 文本转字节；空串返回 undefined 表示该边界不限制
function parseGbToBytes(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') {
    return undefined;
  }
  const gb = Number(trimmed);
  if (Number.isNaN(gb) || gb < 0) {
    return undefined;
  }
  return Math.round(gb * BYTES_PER_GB);
}

// 把可空整数文本转数字；空串返回 undefined
function parseIntOrUndefined(text: string): number | undefined {
  const trimmed = text.trim();
  if (trimmed === '') {
    return undefined;
  }
  const n = Number(trimmed);
  if (Number.isNaN(n) || n < 0) {
    return undefined;
  }
  return Math.floor(n);
}

export default function RuleDeleteDialog({ open, rootPath, submitting, onSubmit, onClose }: Props) {
  const [namePattern, setNamePattern] = useState('');
  const [minGb, setMinGb] = useState('');
  const [maxGb, setMaxGb] = useState('');
  const [idleDays, setIdleDays] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  // 关闭时复位，避免下次复用残留
  useEffect(() => {
    if (!open) {
      setNamePattern('');
      setMinGb('');
      setMaxGb('');
      setIdleDays('');
      setLocalError(null);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const handleSubmit = () => {
    const spec: DeleteRuleSpec = {};
    const name = namePattern.trim();
    if (name !== '') {
      // 正则可编译性校验，避免把非法表达式发给后端
      try {
        new RegExp(name);
      } catch {
        setLocalError('目录名正则非法，请检查表达式');
        return;
      }
      spec.name_pattern = name;
    }
    const min = parseGbToBytes(minGb);
    if (min !== undefined) {
      spec.min_size_bytes = min;
    }
    const max = parseGbToBytes(maxGb);
    if (max !== undefined) {
      spec.max_size_bytes = max;
    }
    if (spec.min_size_bytes !== undefined && spec.max_size_bytes !== undefined) {
      if (spec.min_size_bytes > spec.max_size_bytes) {
        setLocalError('大小下限不能大于上限');
        return;
      }
    }
    const idle = parseIntOrUndefined(idleDays);
    if (idle !== undefined) {
      spec.idle_days = idle;
    }
    if (Object.keys(spec).length === 0) {
      setLocalError('至少填写一个匹配条件');
      return;
    }
    setLocalError(null);
    onSubmit(spec);
  };

  return (
    <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4">
      <div className="bg-surface-elevated rounded-2xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
        <div className="p-6">
          <div className="flex items-center gap-2 mb-1">
            <FilterX size={18} className="text-warning" />
            <h3 className="text-lg font-bold text-text-base">规则删除</h3>
          </div>
          <p className="text-xs text-text-muted mb-5 font-mono truncate" title={rootPath}>
            {rootPath}
          </p>

          <div className="flex flex-col gap-4">
            <div>
              <label className="block text-xs text-text-secondary mb-1.5">目录名正则（匹配 name，非全路径）</label>
              <input
                type="text"
                value={namePattern}
                onChange={(e) => setNamePattern(e.target.value)}
                placeholder="如 ^temp_ 或 _v\\d+$"
                className="w-full bg-surface-base border border-surface-border rounded-lg px-3 py-2 text-sm font-mono focus:border-primary focus:outline-none transition-colors"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-text-secondary mb-1.5">大小下限（GB）</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={minGb}
                  onChange={(e) => setMinGb(e.target.value)}
                  placeholder="不限"
                  className="w-full bg-surface-base border border-surface-border rounded-lg px-3 py-2 text-sm font-mono focus:border-primary focus:outline-none transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs text-text-secondary mb-1.5">大小上限（GB）</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={maxGb}
                  onChange={(e) => setMaxGb(e.target.value)}
                  placeholder="不限"
                  className="w-full bg-surface-base border border-surface-border rounded-lg px-3 py-2 text-sm font-mono focus:border-primary focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-text-secondary mb-1.5">闲置天数（最近修改早于 N 天前）</label>
              <input
                type="number"
                min={0}
                step="1"
                value={idleDays}
                onChange={(e) => setIdleDays(e.target.value)}
                placeholder="不限"
                className="w-full bg-surface-base border border-surface-border rounded-lg px-3 py-2 text-sm font-mono focus:border-primary focus:outline-none transition-colors"
              />
            </div>
          </div>

          <div className="mt-4 px-3 py-2 rounded-lg bg-warning/5 border border-warning/30 text-[11px] text-text-secondary flex items-start gap-2">
            <AlertTriangle size={13} className="text-warning shrink-0 mt-0.5" />
            <span>多条件按「与」组合匹配；命中目录走软删（可恢复），删前仍过后端护栏。</span>
          </div>

          {localError && (
            <div className="mt-3 px-3 py-2 rounded-lg border border-danger/40 bg-danger/10 text-danger text-xs">
              {localError}
            </div>
          )}

          <div className="flex gap-3 mt-6">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 border border-surface-border text-text-secondary rounded-xl hover:bg-surface-base font-semibold text-sm transition-colors"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl font-semibold text-sm bg-warning text-text-inverse hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-lg"
            >
              按规则删除
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
