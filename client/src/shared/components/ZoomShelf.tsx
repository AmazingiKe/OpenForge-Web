/**
 * ZoomShelf 通用缩放工具架
 * 职责：把任意条「图标 + 滑轨 + 百分比」缩放控件横向排布成一条常驻工具架
 * 场景：flow Timeline / adflow Gantt 等需要视图缩放滑轨的时间线
 * 可替换性：纯机制控件——不含任何业务 if，缩放区间(min/max/step)与回调全部由
 *           调用方通过 sliders 注入(策略)；容器外观可经 className 覆盖
 *
 * 实现注记：滑轨内部用「整数百分比」驱动(min/max/step 全部 ×100)，
 *           规避 <input type=range> 浮点 step 对不齐导致单方向拖不动的问题
 */
import { memo, type ReactNode } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';

/** 缩放值与百分比互转的基准(0.8 <-> 80) */
const PERCENT_BASE = 100;

/** 单条缩放滑轨的配置(机制层，业务无关) */
export interface ZoomSliderConfig {
  /** 控件语义标签(title / a11y) */
  label: string;
  /** 左侧维度图标(横向 / 纵向等) */
  icon: ReactNode;
  /** 当前缩放值 */
  value: number;
  /** 缩放下限 */
  min: number;
  /** 缩放上限 */
  max: number;
  /** 缩放步进 */
  step: number;
  /** 设值回调(已还原为缩放值) */
  onChange: (value: number) => void;
}

interface ZoomShelfProps {
  /** 滑轨配置列表(顺序即展示顺序，条目间自动插入竖分割线) */
  sliders: ZoomSliderConfig[];
  /** 容器外观覆盖(缺省取 flow 同款灰底工具架) */
  className?: string;
}

/** 默认容器外观：底部常驻灰底工具架 */
const DEFAULT_SHELF_CLASS =
  'shrink-0 flex items-center gap-5 px-4 h-10 border-t border-gray-200 bg-gray-50/80 backdrop-blur';

/** 单条「图标 + 滑轨 + 百分比」控件，纯展示；滑轨以整数百分比工作 */
const ZoomSlider = memo<ZoomSliderConfig>(({ label, icon, value, min, max, step, onChange }) => {
  // 滑轨内部统一用整数百分比，回调时再还原为缩放值
  const toPercent = (v: number): number => Math.round(v * PERCENT_BASE);

  return (
    <div className="flex items-center gap-2" title={label}>
      <span className="text-gray-400 shrink-0">{icon}</span>
      <ZoomOut size={12} className="text-gray-300 shrink-0" />
      <input
        type="range"
        min={toPercent(min)}
        max={toPercent(max)}
        step={toPercent(step)}
        value={toPercent(value)}
        onChange={(e) => onChange(Number(e.target.value) / PERCENT_BASE)}
        className="w-32 h-1.5 accent-blue-500 cursor-pointer"
        aria-label={label}
      />
      <ZoomIn size={12} className="text-gray-300 shrink-0" />
      <span className="min-w-[42px] text-center text-xs font-medium text-gray-700 tabular-nums shrink-0">
        {toPercent(value)}%
      </span>
    </div>
  );
});

ZoomSlider.displayName = 'ZoomSlider';

export const ZoomShelf = memo<ZoomShelfProps>(({ sliders, className }) => {
  return (
    <div className={className ?? DEFAULT_SHELF_CLASS}>
      {sliders.map((cfg, idx) => (
        <div key={cfg.label} className="flex items-center gap-5">
          {idx > 0 ? <div className="w-px h-4 bg-gray-200" /> : null}
          <ZoomSlider {...cfg} />
        </div>
      ))}
    </div>
  );
});

ZoomShelf.displayName = 'ZoomShelf';
