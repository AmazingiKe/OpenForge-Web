/**
 * 职责: 成本价格分布弹窗（机制）—— 放大 treemap + 完整明细表(金额/占比)，看清每一项价格
 * 场景: 点击项目资金分析的成本 treemap 热力图后展开，查看被聚合/裁切掉的全部明细
 * 可替换性: 标题与数据全由 props(策略)注入，浮层机制(遮罩/居中/ESC)与项目现有 dialog 一致
 */
import { useEffect, useMemo } from 'react';
import { X } from 'lucide-react';
import { formatCurrency, safeAdd } from '../utils';
import { CostTreemap, type TreemapDatum } from './CostTreemap';

export interface CostDistributionDialogProps {
  title: string;
  data: TreemapDatum[]; // 完整明细（不截断、不聚合），弹窗内自行排序
  onClose: () => void;
  /** 明细行点击回调（如跳转任务面板）；提供后行渲染为可点按钮 */
  onItemClick?: (name: string) => void;
  /** 行点击的悬停提示文案 */
  itemClickHint?: string;
}

export function CostDistributionDialog({ title, data, onClose, onItemClick, itemClickHint }: CostDistributionDialogProps) {
  // ESC 关闭
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const { sorted, total } = useMemo(() => {
    const desc = [...data].sort((a, b) => b.value - a.value);
    let sum = 0;
    desc.forEach((d) => {
      sum = safeAdd(sum, d.value);
    });
    return { sorted: desc, total: sum };
  }, [data]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-start justify-center p-4 pt-[8vh]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-3xl bg-surface-elevated rounded-2xl shadow-2xl overflow-hidden animate-in fade-in slide-in-from-top-4 duration-200 flex flex-col max-h-[84vh]">
        {/* 标题 */}
        <div className="px-5 py-4 flex items-center gap-2 border-b border-surface-border shrink-0">
          <h3 className="font-semibold text-text-base flex-1">{title}</h3>
          <span className="text-xs text-text-muted font-mono">
            共 {sorted.length} 项 · 合计 {formatCurrency(total)}
          </span>
          <button onClick={onClose} className="text-text-muted hover:text-text-secondary ml-2">
            <X size={18} />
          </button>
        </div>

        {/* 放大 treemap */}
        <div className="px-5 pt-4 shrink-0">
          <div className="h-[280px]">
            <CostTreemap data={sorted} height={280} />
          </div>
        </div>

        {/* 完整明细表：名称 + 附加 + 金额 + 占比条 */}
        <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4 space-y-1.5 min-h-0">
          {sorted.map((d) => {
            const pct = total > 0 ? (d.value / total) * 100 : 0;
            const rowContent = (
              <>
                <div className="flex flex-col min-w-0 flex-1 text-left">
                  <span className="font-mono font-medium text-text-secondary truncate" title={d.name}>{d.name}</span>
                  {d.extra && <span className="text-[10px] text-text-muted">{d.extra}</span>}
                </div>
                <div className="w-24 h-1.5 rounded-full bg-surface-border overflow-hidden shrink-0">
                  <div className="h-full bg-blue-500" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-12 text-right font-mono text-text-muted shrink-0">{pct.toFixed(1)}%</span>
                <span className="w-20 text-right font-mono font-bold text-text-base shrink-0">{formatCurrency(d.value)}</span>
              </>
            );
            if (onItemClick) {
              return (
                <button
                  type="button"
                  key={d.name}
                  onClick={() => onItemClick(d.name)}
                  title={itemClickHint}
                  className="w-full flex items-center gap-3 text-xs py-1.5 border-b border-surface-border/60 last:border-0 rounded-md px-1 -mx-1 hover:bg-blue-50/60 transition-colors cursor-pointer"
                >
                  {rowContent}
                </button>
              );
            }
            return (
              <div key={d.name} className="flex items-center gap-3 text-xs py-1.5 border-b border-surface-border/60 last:border-0">
                {rowContent}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
