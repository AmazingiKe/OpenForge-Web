/**
 * 职责: 归档发起弹窗 —— 展示项目身份、选择目标归档盘、确认后回调
 * 场景: ArchiveDashboard Section A/B 点击「归档」按钮触发
 * 可替换性: 数据通过 props 注入；目标盘列表自拉 archiveTargetsApi（保持独立可换源）
 */
import { useEffect, useMemo, useState } from "react";
import { X, HardDrive, Loader2 } from "lucide-react";
import type { ProjectEntry } from "@/features/salvage/types/project";
import {
  archiveTargetsApi,
  type ArchiveTarget,
} from "@/shared/api/salvage/archiveTargets";
import { formatBytes } from "@/features/salvage/utils/format";

interface Props {
  project: ProjectEntry | null;
  onClose: () => void;
  /** 确认后回调选中的归档盘（调用方取 target.path 作为 target_root 发起任务） */
  onConfirm: (target: ArchiveTarget) => Promise<void>;
}

export function ArchiveDialog({ project, onClose, onConfirm }: Props) {
  const [targets, setTargets] = useState<ArchiveTarget[]>([]);
  const [loadingTargets, setLoadingTargets] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // 打开即拉目标盘
  useEffect(() => {
    if (!project) {
      return;
    }
    let cancelled = false;
    setLoadingTargets(true);
    setLoadError(null);
    archiveTargetsApi
      .list(true)
      .then((res) => {
        if (cancelled) {
          return;
        }
        setTargets(res.items);
        // 默认选中第一个 enabled & online 的
        const firstUsable = res.items.find(
          (t) => t.enabled && t.online !== false,
        );
        if (firstUsable) {
          setSelectedTargetId(firstUsable.id);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        setLoadError(msg);
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingTargets(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [project]);

  const selectedTarget = useMemo(() => {
    if (!selectedTargetId) {
      return null;
    }
    return targets.find((t) => t.id === selectedTargetId) ?? null;
  }, [selectedTargetId, targets]);

  if (!project) {
    return null;
  }

  async function handleConfirm() {
    if (!selectedTarget) {
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      await onConfirm(selectedTarget);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setSubmitError(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-surface-base rounded-xl border border-surface-border w-[min(560px,92vw)] shadow-xl">
        {/* 头部 */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-surface-border">
          <h2 className="text-base font-semibold text-text-base">发起归档</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-text-muted hover:text-text-base"
            aria-label="关闭"
          >
            <X size={16} />
          </button>
        </div>

        {/* 项目信息 */}
        <div className="px-5 py-4 border-b border-surface-border space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-text-muted">项目</span>
            <span className="font-semibold text-text-base">{project.code}</span>
          </div>
          <div
            className="text-[11px] font-mono text-text-muted truncate"
            title={project.path}
          >
            {project.path}
          </div>
          <div className="flex items-center gap-3 text-xs text-text-secondary">
            <span>占用 {formatBytes(project.size_bytes)}</span>
            <span>· {project.file_count} 文件</span>
          </div>
        </div>

        {/* 目标盘 */}
        <div className="px-5 py-4 space-y-2">
          <div className="flex items-center gap-2 text-sm text-text-base">
            <HardDrive size={14} />
            <span>选择归档盘</span>
          </div>

          {loadingTargets && (
            <div className="flex items-center gap-2 text-xs text-text-muted py-3">
              <Loader2 size={14} className="animate-spin" /> 加载归档盘…
            </div>
          )}

          {loadError && (
            <div className="px-3 py-2 rounded-lg border border-danger/40 bg-danger/10 text-danger text-xs">
              拉取归档盘失败：{loadError}
            </div>
          )}

          {!loadingTargets && !loadError && targets.length === 0 && (
            <div className="text-xs text-text-muted py-3">
              暂无可用归档盘，请先在「设置 → 归档目标」中添加。
            </div>
          )}

          {targets.length > 0 && (
            <div className="space-y-1.5 max-h-[240px] overflow-y-auto">
              {targets.map((t) => {
                const offline = t.online === false;
                const free =
                  typeof t.free_bytes === "number" ? formatBytes(t.free_bytes) : null;
                const total =
                  typeof t.total_bytes === "number"
                    ? formatBytes(t.total_bytes)
                    : null;
                const checked = selectedTargetId === t.id;
                return (
                  <label
                    key={t.id}
                    className={`flex items-start gap-2 px-3 py-2 rounded-lg border cursor-pointer transition-colors ${
                      offline
                        ? "border-surface-border bg-surface-base/50 opacity-60 cursor-not-allowed"
                        : checked
                          ? "border-primary bg-primary/10"
                          : "border-surface-border hover:border-primary-light bg-surface-elevated"
                    }`}
                  >
                    <input
                      type="radio"
                      name="archive-target"
                      className="mt-1"
                      disabled={offline}
                      checked={checked}
                      onChange={() => setSelectedTargetId(t.id)}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-text-base truncate">
                          {t.label || t.path}
                        </span>
                        {t.is_default && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary-pale text-primary-dark border border-primary-light">
                            默认
                          </span>
                        )}
                        {offline && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-danger-light text-danger border border-danger">
                            离线
                          </span>
                        )}
                      </div>
                      <div
                        className="text-[11px] font-mono text-text-muted truncate"
                        title={t.path}
                      >
                        {t.path}
                      </div>
                      {(free || total) && (
                        <div className="text-[11px] text-text-secondary mt-0.5">
                          {free && <>剩余 {free}</>}
                          {free && total && <> / </>}
                          {total && <>总容量 {total}</>}
                        </div>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {submitError && (
          <div className="mx-5 mb-3 px-3 py-2 rounded-lg border border-danger/40 bg-danger/10 text-danger text-xs">
            归档失败：{submitError}
          </div>
        )}

        {/* 底部按钮 */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-surface-border">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-3 py-1.5 rounded-lg text-sm text-text-muted hover:text-text-base disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={!selectedTarget || submitting}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-text-inverse text-sm hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting && <Loader2 size={14} className="animate-spin" />}
            确认归档
          </button>
        </div>
      </div>
    </div>
  );
}
