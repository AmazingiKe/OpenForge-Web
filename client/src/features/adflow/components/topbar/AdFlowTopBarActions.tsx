/**
 * AdFlowTopBarActions
 * 职责：TopBar right 槽位 —— 导出配置弹窗（分辨率档位 + 水印位置）+ 导出触发
 * 场景：AdFlowShell 通过 useTopBarSlot 注入到 GlobalSwitchBar 右侧（UserMenu 左侧）
 * 可替换性：导出回调由 props 注入（携带水印位置 + 分辨率）；弹窗复用 shared/Dropdown
 *
 * 设计：机制 vs 策略——本组件只负责「选档位 + 选位置 + 触发导出」，
 *       真正的截图/水印/降档守卫在 useExportGantt
 */
import { useState } from 'react';
import { Check } from 'lucide-react';
import { Dropdown } from '@/shared/components/Dropdown';
import { useAdFlow } from '../../AdFlowProvider';
import {
  ADFLOW_DEFAULT_EXPORT_PIXEL_RATIO,
  ADFLOW_DEFAULT_WATERMARK_CORNER,
  ADFLOW_EXPORT_PIXEL_RATIO_KEY,
  ADFLOW_EXPORT_RESOLUTIONS,
  ADFLOW_WATERMARK_CORNER_KEY,
  type AdFlowWatermarkCorner,
} from '../../constants';

interface AdFlowTopBarActionsProps {
  // 携带水印位置 + 分辨率倍率触发导出
  onExport: (corner: AdFlowWatermarkCorner, pixelRatio: number) => void;
}

// 弹窗可选位置（顺序即展示顺序）
const CORNER_OPTIONS: AdFlowWatermarkCorner[] = ['bottom-right', 'bottom-left'];

function cornerLabel(corner: AdFlowWatermarkCorner): string {
  if (corner === 'bottom-left') return '左下角';
  return '右下角';
}

// 读取上次记住的水印位置（非法值回退默认）
function readSavedCorner(): AdFlowWatermarkCorner {
  const saved = localStorage.getItem(ADFLOW_WATERMARK_CORNER_KEY);
  if (saved === 'bottom-left' || saved === 'bottom-right') return saved;
  return ADFLOW_DEFAULT_WATERMARK_CORNER;
}

// 读取上次记住的分辨率倍率（非法 / 非档位值回退默认）
function readSavedPixelRatio(): number {
  const saved = localStorage.getItem(ADFLOW_EXPORT_PIXEL_RATIO_KEY);
  if (saved === null) return ADFLOW_DEFAULT_EXPORT_PIXEL_RATIO;
  const parsed = Number(saved);
  const isValidOption = ADFLOW_EXPORT_RESOLUTIONS.some((r) => r.value === parsed);
  if (isValidOption) return parsed;
  return ADFLOW_DEFAULT_EXPORT_PIXEL_RATIO;
}

export function AdFlowTopBarActions({ onExport }: AdFlowTopBarActionsProps) {
  const { currentProjectId } = useAdFlow();
  const disabled = !currentProjectId;
  const [isOpen, setIsOpen] = useState(false);
  const [corner, setCorner] = useState<AdFlowWatermarkCorner>(readSavedCorner);
  const [pixelRatio, setPixelRatio] = useState<number>(readSavedPixelRatio);

  // 选档位 / 选位置：仅更新偏好并记忆，不关闭、不导出
  const handlePickResolution = (next: number) => {
    localStorage.setItem(ADFLOW_EXPORT_PIXEL_RATIO_KEY, String(next));
    setPixelRatio(next);
  };
  const handlePickCorner = (next: AdFlowWatermarkCorner) => {
    localStorage.setItem(ADFLOW_WATERMARK_CORNER_KEY, next);
    setCorner(next);
  };

  // 触发导出：携带当前两项偏好，关闭弹窗
  const handleExport = () => {
    setIsOpen(false);
    onExport(corner, pixelRatio);
  };

  return (
    <Dropdown
      isOpen={isOpen}
      onClose={() => setIsOpen(false)}
      align="right"
      className="w-52 py-1.5 text-text-base dark:text-text-base"
      trigger={
        <button
          type="button"
          onClick={() => {
            if (disabled) return;
            setIsOpen((v) => !v);
          }}
          disabled={disabled}
          title="导出图片"
          className="p-1.5 rounded-md text-text-base hover:bg-neutral-light disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
            />
          </svg>
        </button>
      }
    >
      {/* 分辨率档位 */}
      <div className="px-3 py-1.5 text-[10px] font-bold text-text-muted uppercase tracking-wider">
        分辨率
      </div>
      <div className="px-1 space-y-0.5">
        {ADFLOW_EXPORT_RESOLUTIONS.map((r) => (
          <button
            key={r.value}
            type="button"
            onClick={() => handlePickResolution(r.value)}
            className="w-full flex items-center justify-between px-3 py-2 text-xs rounded-md text-text-muted hover:bg-neutral-pale hover:text-text-base transition-colors"
          >
            <span>{r.label}</span>
            {pixelRatio === r.value ? <Check size={12} /> : null}
          </button>
        ))}
      </div>

      <div className="my-1.5 h-px bg-neutral-pale dark:bg-surface-border" />

      {/* 水印位置 */}
      <div className="px-3 py-1.5 text-[10px] font-bold text-text-muted uppercase tracking-wider">
        水印位置
      </div>
      <div className="px-1 space-y-0.5">
        {CORNER_OPTIONS.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => handlePickCorner(c)}
            className="w-full flex items-center justify-between px-3 py-2 text-xs rounded-md text-text-muted hover:bg-neutral-pale hover:text-text-base transition-colors"
          >
            <span>{cornerLabel(c)}</span>
            {corner === c ? <Check size={12} /> : null}
          </button>
        ))}
      </div>

      <div className="my-1.5 h-px bg-neutral-pale dark:bg-surface-border" />

      {/* 导出触发 */}
      <div className="px-1">
        <button
          type="button"
          onClick={handleExport}
          className="w-full px-3 py-2 text-xs font-semibold rounded-md bg-slate-700 text-white hover:bg-slate-800 transition-colors"
        >
          导出图片
        </button>
      </div>
    </Dropdown>
  );
}
