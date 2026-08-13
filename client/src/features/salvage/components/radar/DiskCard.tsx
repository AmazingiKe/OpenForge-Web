/**
 * 职责: 通用磁盘卡片（机制：渲染容量/在线状态；策略：调用方传 props）
 * 场景: 活动盘横排 / 归档盘横排共用一套视觉
 * 可替换性: 与具体数据源无关；不知道 active/archive 业务语义，全靠 accent + props 区分
 */
import { HardDrive, Wifi, WifiOff } from "lucide-react";
import { formatBytes } from "@/features/salvage/utils/format";

// 容量条阈值：< 70% 安全 / 70~90% 警告 / > 90% 危险
const USAGE_WARN_RATIO = 0.7;
const USAGE_DANGER_RATIO = 0.9;

export interface DiskCardProps {
  path: string;
  label?: string | null;
  online?: boolean;
  totalBytes?: number;
  freeBytes?: number;
  usedBytes?: number;
  projectCount?: number;
  // 卡片色调：active=活动盘强调主色 / archive=归档盘强调中性
  accent: "active" | "archive";
}

// 根据使用率挑选容量条颜色 token
function pickUsageColor(ratio: number): string {
  if (ratio >= USAGE_DANGER_RATIO) {
    return "bg-danger";
  }
  if (ratio >= USAGE_WARN_RATIO) {
    return "bg-warning";
  }
  return "bg-primary";
}

export function DiskCard(props: DiskCardProps) {
  const {
    path,
    label,
    online,
    totalBytes,
    freeBytes,
    usedBytes,
    projectCount,
    accent,
  } = props;

  // online undefined 时视为未知态，按在线渲染但不显示徽章
  const isOnline = online ?? true;
  const isUnknownOnline = online === undefined;

  // 用量计算：优先 used，没有则 total-free 推
  let computedUsed: number | undefined;
  if (usedBytes !== undefined) {
    computedUsed = usedBytes;
  } else if (totalBytes !== undefined && freeBytes !== undefined) {
    computedUsed = Math.max(0, totalBytes - freeBytes);
  }

  const hasCapacity = totalBytes !== undefined && totalBytes > 0 && computedUsed !== undefined;
  let usageRatio = 0;
  if (hasCapacity) {
    usageRatio = Math.min(1, (computedUsed ?? 0) / (totalBytes ?? 1));
  }
  const usagePercent = Math.round(usageRatio * 100);
  const usageColor = pickUsageColor(usageRatio);

  const accentBorder = accent === "active" ? "border-primary/30" : "border-surface-border";
  const iconColor = accent === "active" ? "text-primary" : "text-text-muted";
  const opacityClass = isOnline ? "" : "opacity-60";

  return (
    <div
      className={`bg-surface-elevated rounded-xl border ${accentBorder} p-4 min-w-[280px] flex-1 ${opacityClass}`}
    >
      {/* 顶部：图标 + 路径 + 在线状态 */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <HardDrive size={18} className={iconColor} />
          <div className="min-w-0">
            {label && (
              <div className="text-sm font-medium text-text-base truncate">{label}</div>
            )}
            <div className="text-xs font-mono text-text-muted truncate" title={path}>
              {path}
            </div>
          </div>
        </div>
        {!isUnknownOnline && (
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-md flex items-center gap-1 ${
              isOnline
                ? "bg-primary/10 text-primary border border-primary/30"
                : "bg-danger/10 text-danger border border-danger/30"
            }`}
          >
            {isOnline ? <Wifi size={10} /> : <WifiOff size={10} />}
            {isOnline ? "在线" : "离线"}
          </span>
        )}
      </div>

      {/* 容量条 */}
      {hasCapacity ? (
        <div className="mb-2">
          <div className="flex items-center justify-between text-[11px] text-text-muted mb-1">
            <span>{formatBytes(computedUsed ?? 0)} / {formatBytes(totalBytes ?? 0)}</span>
            <span className="font-medium text-text-base">{usagePercent}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-surface-border/50 overflow-hidden">
            <div
              className={`h-full ${usageColor} transition-all`}
              style={{ width: `${usagePercent}%` }}
            />
          </div>
        </div>
      ) : (
        <div className="mb-2 text-[11px] text-text-muted">容量数据未知</div>
      )}

      {/* 底部 metadata 标签行 */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-muted">
        {projectCount !== undefined && (
          <span>{projectCount} 个项目</span>
        )}
        {freeBytes !== undefined && (
          <span>剩余 {formatBytes(freeBytes)}</span>
        )}
      </div>
    </div>
  );
}
