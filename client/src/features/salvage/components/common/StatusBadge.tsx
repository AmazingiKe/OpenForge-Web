/**
 * 职责: 状态徽章 —— 统一渲染 LiveStatus / SalvageStage / JobStatus
 * 场景: 项目卡片 / 任务列表
 * 可替换性: 通过 variant 字典映射，新增类型仅扩展 map
 */
import type { LiveStatus, SalvageStage } from "@/features/salvage/types/project";
import type { JobStatus } from "@/features/salvage/types/archive";

type Variant = "neutral" | "info" | "success" | "warning" | "danger";

interface Props {
  variant?: Variant;
  size?: "sm" | "md";
  className?: string;
  children: React.ReactNode;
}

const VARIANT_CLASS: Record<Variant, string> = {
  neutral: "bg-surface-base text-text-secondary border-surface-border",
  info: "bg-primary-pale text-primary-dark border-primary-light",
  success: "bg-success-light text-success border-success",
  warning: "bg-warning-light text-warning border-warning",
  danger: "bg-danger-light text-danger border-danger",
};

export function Badge({ variant = "neutral", size = "sm", className = "", children }: Props) {
  const sizing =
    size === "sm"
      ? "text-[10px] px-1.5 py-0.5"
      : "text-[12px] px-2 py-1";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded font-medium border ${VARIANT_CLASS[variant]} ${sizing} ${className}`}
    >
      {children}
    </span>
  );
}

const LIVE_STATUS_MAP: Record<
  LiveStatus,
  { label: string; variant: Variant }
> = {
  in_use: { label: "占用中", variant: "danger" },
  active: { label: "活跃", variant: "success" },
  observing: { label: "观察", variant: "warning" },
  idle: { label: "闲置", variant: "neutral" },
};

export function LiveStatusBadge({ status }: { status: LiveStatus }) {
  const cfg = LIVE_STATUS_MAP[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

const SALVAGE_STAGE_MAP: Record<
  SalvageStage,
  { label: string; variant: Variant }
> = {
  untouched: { label: "未处置", variant: "neutral" },
  scavenging: { label: "清扫中", variant: "warning" },
  scavenged: { label: "已清扫", variant: "info" },
  archiving: { label: "归档中", variant: "warning" },
  archived: { label: "已归档", variant: "info" },
  source_deleted: { label: "源已删", variant: "success" },
  failed: { label: "失败", variant: "danger" },
  orphan_lock: { label: "残留锁", variant: "danger" },
};

export function SalvageStageBadge({ stage }: { stage: SalvageStage }) {
  const cfg = SALVAGE_STAGE_MAP[stage];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

const JOB_STATUS_MAP: Record<JobStatus, { label: string; variant: Variant }> = {
  pending: { label: "待启动", variant: "neutral" },
  locked: { label: "已锁定", variant: "info" },
  scanning: { label: "扫描中", variant: "warning" },
  migrating: { label: "迁移中", variant: "warning" },
  verifying: { label: "校验中", variant: "warning" },
  archived: { label: "已归档", variant: "info" },
  source_deleting: { label: "清源中", variant: "warning" },
  source_deleted: { label: "源已删", variant: "success" },
  failed: { label: "失败", variant: "danger" },
  paused: { label: "已暂停", variant: "neutral" },
  cancelled: { label: "已取消", variant: "neutral" },
};

export function JobStatusBadge({ status }: { status: JobStatus }) {
  const cfg = JOB_STATUS_MAP[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
