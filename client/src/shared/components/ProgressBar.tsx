/**
 * 职责: 通用进度条 —— 提供"百分比可视化"机制
 * 场景: 任务进度 / 配额占用 / 上传 / 任何 0-100 区间
 * 可替换性: 业务通过 variant + label + indeterminate 注入策略，禁止页面内 inline 写 w-[40%]
 */
import type { ReactNode } from "react";
import { cn } from "@/shared/utils/cn";

export type ProgressBarVariant =
  | "primary"
  | "success"
  | "warning"
  | "danger"
  | "muted";

export type ProgressBarSize = "sm" | "md" | "lg";

interface ProgressBarProps {
  /** 0-100，越界自动 clamp */
  percent: number;
  variant?: ProgressBarVariant;
  size?: ProgressBarSize;
  /** true → 不定长扫光动画（units_total 未知阶段） */
  indeterminate?: boolean;
  /** 右侧自定义 label（如 "12 / 47 projects"）；不传不显示 */
  label?: ReactNode;
  /** 不传则不显示百分比数字；与 label 共存时数字在 label 左侧 */
  showPercent?: boolean;
  /** 是否带条纹动效（暗示"正在进行"） */
  animated?: boolean;
  className?: string;
}

const TRACK_HEIGHT: Record<ProgressBarSize, string> = {
  sm: "h-1.5",
  md: "h-2.5",
  lg: "h-3.5",
};

const FILL_COLOR: Record<ProgressBarVariant, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  muted: "bg-text-muted",
};

const LABEL_TEXT_COLOR: Record<ProgressBarVariant, string> = {
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  muted: "text-text-muted",
};

// 把 percent 钳到 [0, 100]，避免越界传值把 UI 撑爆
function clampPercent(raw: number): number {
  if (Number.isNaN(raw)) {
    return 0;
  }
  if (raw < 0) {
    return 0;
  }
  if (raw > 100) {
    return 100;
  }
  return raw;
}

export function ProgressBar(props: ProgressBarProps) {
  const {
    percent,
    variant = "primary",
    size = "md",
    indeterminate = false,
    label,
    showPercent = false,
    animated = false,
    className,
  } = props;

  const safePercent = clampPercent(percent);
  const hasMeta = showPercent || label !== undefined;

  return (
    <div className={cn("w-full", className)}>
      {hasMeta && (
        <div
          className={cn(
            "flex items-center justify-between mb-1 text-xs",
            LABEL_TEXT_COLOR[variant],
          )}
        >
          {label !== undefined && <span className="truncate">{label}</span>}
          {showPercent && (
            <span className="font-medium tabular-nums ml-2">
              {safePercent.toFixed(0)}%
            </span>
          )}
        </div>
      )}

      <div
        role="progressbar"
        aria-valuenow={indeterminate ? undefined : safePercent}
        aria-valuemin={0}
        aria-valuemax={100}
        className={cn(
          "relative w-full rounded-full overflow-hidden bg-surface-base",
          TRACK_HEIGHT[size],
        )}
      >
        {indeterminate && (
          <div
            className={cn(
              "absolute inset-y-0 left-0 w-1/3 rounded-full",
              FILL_COLOR[variant],
              "animate-progress-indeterminate",
            )}
          />
        )}

        {!indeterminate && (
          <div
            className={cn(
              "h-full rounded-full transition-[width] duration-300 ease-out",
              FILL_COLOR[variant],
              animated && "animate-progress-stripes bg-progress-stripes",
            )}
            style={{ width: `${safePercent}%` }}
          />
        )}
      </div>
    </div>
  );
}
