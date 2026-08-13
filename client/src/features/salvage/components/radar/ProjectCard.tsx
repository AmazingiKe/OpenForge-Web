/**
 * 职责: 项目雷达卡片 —— 单个项目的状态快照 + 操作入口
 * 场景: ProjectRadar 网格列表
 * 可替换性: 通过 onAction 回调暴露动作，业务编排可注入
 */
import { useState } from "react";
import {
  HardDrive,
  Files,
  Clock,
  ArchiveIcon,
  ExternalLink,
  ScanSearch,
  Zap,
  Ban,
  Lock,
  Unlock,
  AlertTriangle,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { Dropdown } from "@/shared/components/Dropdown";
import type { ProjectEntry } from "@/features/salvage/types/project";
import type { CompositionScanKind } from "@/shared/api/salvage";
import {
  LiveStatusBadge,
  SalvageStageBadge,
} from "@/features/salvage/components/common/StatusBadge";
import { formatBytes, formatRelative } from "@/features/salvage/utils/format";
import { SIZE_STOP_REASON_LABELS } from "@/shared/constants/salvage";

// 「未测全」徽章提示：体积仅为下界 + 具体截断原因（引导调对应预算或深扫）
function buildSizeIncompleteTip(stopReason: string | null): string {
  const base = "体积未完整测量，数值可能偏小。";
  if (stopReason === null) {
    return base + "建议对该项目执行深度扫描获取精确大小";
  }
  const reasonText = SIZE_STOP_REASON_LABELS[stopReason];
  if (reasonText === undefined) {
    return base + `截断原因：${stopReason}`;
  }
  return base + reasonText;
}

interface Props {
  project: ProjectEntry;
  onArchive: (p: ProjectEntry) => void;
  onOpen: (p: ProjectEntry) => void;
  // 机制：卡片只发"扫某项目 + 深度"，策略（路由/提示）由页面注入
  onScanComposition: (p: ProjectEntry, kind: CompositionScanKind) => void;
  onMarkNonProject: (p: ProjectEntry) => void;
  // 强制锁定 / 解锁：按 project.is_locked 决定方向，策略在页面侧 handleToggleLock
  onToggleLock: (p: ProjectEntry) => void;
  // 删除活动项目（移入回收站）：确认框与后端护栏（需深扫凭证）在页面侧
  onDelete: (p: ProjectEntry) => void;
}

const LANE_BAR_STYLE: Record<string, string> = {
  archive: "bg-lane-archive",
  scavenge: "bg-lane-scavenge",
  untouched: "bg-surface-border",
};

function topBarColor(p: ProjectEntry): string {
  if (p.salvage_stage.startsWith("archiv")) return LANE_BAR_STYLE.archive;
  if (p.salvage_stage.startsWith("scaveng")) return LANE_BAR_STYLE.scavenge;
  if (p.salvage_stage === "failed" || p.salvage_stage === "orphan_lock")
    return "bg-danger";
  if (p.salvage_stage === "source_deleted") return "bg-success";
  return LANE_BAR_STYLE.untouched;
}

export function ProjectCard({ project, onArchive, onOpen, onScanComposition, onMarkNonProject, onToggleLock, onDelete }: Props) {
  // 操作下拉菜单开合（卡片本地态，互不影响）
  const [menuOpen, setMenuOpen] = useState(false);
  const isLocked = project.is_locked === true;
  const canArchive =
    project.live_status !== "in_use" &&
    project.salvage_stage === "untouched";

  // 锁定项目卡片加视觉标记：警示色边框（与归档/清扫色条区分）
  let cardBorderClass = "border-surface-border hover:border-primary-light";
  if (isLocked) {
    cardBorderClass = "border-warning/60 hover:border-warning";
  }

  return (
    // 注意：根元素不能 overflow-hidden，操作下拉菜单要溢出卡片展示；顶部色条自带圆角
    <div className={`bg-surface-elevated rounded-xl border transition-all duration-300 flex flex-col relative group hover:shadow-xl ${cardBorderClass}`}>
      {/* 顶部 lane 色条 */}
      <div className={`h-1.5 w-full rounded-t-xl transition-all group-hover:h-2 ${topBarColor(project)}`} />

      <div className="p-5 flex-1 flex flex-col gap-4">
        {/* 标题区 */}
        <div className="flex justify-between items-start gap-2">
          <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onOpen(project)}>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <h3
                className="font-bold text-text-base text-lg truncate hover:text-primary transition-colors"
                title={project.code}
              >
                {project.code}
              </h3>
              <span className="text-[10px] font-mono text-text-secondary bg-surface-base px-1.5 py-0.5 rounded shrink-0">
                CODE
              </span>
            </div>
            <div className="text-[10px] font-mono text-text-muted truncate" title={project.path}>
              {project.path}
            </div>
          </div>
        </div>

        {/* 状态徽章组 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <LiveStatusBadge status={project.live_status} />
          <SalvageStageBadge stage={project.salvage_stage} />
          {isLocked && (
            <span
              className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-warning-light text-warning border border-warning/40"
              title={project.lock_reason ? `强制锁定：${project.lock_reason}` : "强制锁定"}
            >
              <Lock size={10} /> 已锁定
            </span>
          )}
        </div>

        {/* 元数据 grid */}
        <div className="grid grid-cols-2 gap-y-3 gap-x-4 text-xs">
          <div>
            <div className="text-[10px] text-text-muted mb-0.5 uppercase">大小</div>
            <div className="font-medium text-text-secondary flex items-center gap-1.5">
              <HardDrive size={11} className="text-text-muted" />
              {formatBytes(project.size_bytes, 1)}
              {project.size_complete === false && (
                <span
                  className="inline-flex items-center gap-0.5 text-[9px] font-medium px-1 py-0.5 rounded bg-warning-light text-warning border border-warning/40"
                  title={buildSizeIncompleteTip(project.size_stop_reason)}
                >
                  <AlertTriangle size={9} /> 未测全
                </span>
              )}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-text-muted mb-0.5 uppercase">文件数</div>
            <div className="font-medium text-text-secondary flex items-center gap-1.5">
              <Files size={11} className="text-text-muted" />
              {project.file_count.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-text-muted mb-0.5 uppercase">最后修改</div>
            <div className="font-medium text-text-secondary flex items-center gap-1.5">
              <Clock size={11} className="text-text-muted" />
              {formatRelative(project.latest_mtime)}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-text-muted mb-0.5 uppercase">最近扫描</div>
            <div className="font-medium text-text-secondary flex items-center gap-1.5">
              <Clock size={11} className="text-text-muted" />
              {formatRelative(project.last_scanned_at)}
            </div>
          </div>
        </div>

        {/* 操作区 */}
        <div className="flex items-center gap-2 pt-2 border-t border-surface-border mt-auto">
          <button
            disabled={!canArchive}
            onClick={() => onArchive(project)}
            className="flex-1 flex items-center justify-center gap-1.5 text-[12px] font-medium px-3 py-1.5 rounded-lg bg-primary text-text-inverse hover:bg-primary-dark transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <ArchiveIcon size={12} /> 归档
          </button>
          {/* 次要操作收进下拉：图标 + 文字，危险动作标红 */}
          <Dropdown
            isOpen={menuOpen}
            onClose={() => setMenuOpen(false)}
            align="right"
            className="w-44 py-1"
            trigger={
              <button
                onClick={() => setMenuOpen(!menuOpen)}
                className={`p-1.5 rounded-lg transition-colors hover:bg-surface-base ${
                  menuOpen ? "text-primary bg-surface-base" : "text-text-muted hover:text-primary"
                }`}
                title="更多操作"
              >
                <MoreHorizontal size={14} />
              </button>
            }
          >
            <button
              onClick={() => { setMenuOpen(false); onScanComposition(project, "shallow"); }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-text-secondary hover:text-primary hover:bg-surface-base transition-colors"
              title="盘符级：项目大小 + 时间，构成浅扫"
            >
              <Zap size={13} /> 快速扫描
            </button>
            <button
              onClick={() => { setMenuOpen(false); onScanComposition(project, "deep"); }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-text-secondary hover:text-primary hover:bg-surface-base transition-colors"
              title="全量递归构成分析"
            >
              <ScanSearch size={13} /> 深度扫描
            </button>
            <button
              onClick={() => { setMenuOpen(false); onOpen(project); }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-text-secondary hover:text-primary hover:bg-surface-base transition-colors"
            >
              <ExternalLink size={13} /> 详情
            </button>
            <div className="my-1 border-t border-surface-border" />
            {/* 强制锁定 / 解锁：按 is_locked 切换图标与文案 */}
            <button
              onClick={() => { setMenuOpen(false); onToggleLock(project); }}
              className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs transition-colors hover:bg-surface-base ${
                isLocked ? "text-warning" : "text-text-secondary hover:text-warning"
              }`}
            >
              {isLocked ? <Unlock size={13} /> : <Lock size={13} />}
              {isLocked ? "解除锁定" : "强制锁定"}
            </button>
            <button
              onClick={() => { setMenuOpen(false); onMarkNonProject(project); }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-danger hover:bg-danger-light transition-colors"
              title="加入黑名单，从雷达隐藏"
            >
              <Ban size={13} /> 标记为非项目
            </button>
            <button
              onClick={() => { setMenuOpen(false); onDelete(project); }}
              className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-danger hover:bg-danger-light transition-colors"
              title="移入活动盘回收站；需先完成深度扫描"
            >
              <Trash2 size={13} /> 删除项目
            </button>
          </Dropdown>
        </div>
      </div>
    </div>
  );
}
