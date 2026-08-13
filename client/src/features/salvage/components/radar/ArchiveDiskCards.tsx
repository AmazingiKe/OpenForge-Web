/**
 * 职责: 横排展示所有归档盘（archive_targets）
 * 场景: 雷达页 Section 4，底部归档落地视图
 * 可替换性: 数据源走 archiveTargetsApi.list；DiskCard 只做渲染
 */
import { useEffect, useState } from "react";
import { archiveTargetsApi, SalvageApiError } from "@/shared/api/salvage";
import type { ArchiveTarget } from "@/shared/api/salvage";
import { DiskCard } from "./DiskCard";

export function ArchiveDiskCards() {
  const [items, setItems] = useState<ArchiveTarget[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await archiveTargetsApi.list(true);
        if (!cancelled) {
          setItems(res.items);
        }
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof SalvageApiError ? err.message : err instanceof Error ? err.message : String(err);
        setError(msg);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="mt-8">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-semibold text-text-base">归档盘</h2>
        <span className="text-xs text-text-muted">{items.length} 个归档落地目标</span>
      </div>
      {error && (
        <div className="mb-3 px-3 py-2 rounded-lg border border-danger/40 bg-danger/10 text-danger text-xs">
          加载归档盘失败：{error}
        </div>
      )}
      {loading && items.length === 0 ? (
        <div className="text-sm text-text-muted">加载中...</div>
      ) : items.length === 0 ? (
        <div className="text-sm text-text-muted">尚未配置归档盘</div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {items.map((target) => (
            <DiskCard
              key={target.id}
              path={target.path}
              label={target.label}
              online={target.online}
              totalBytes={target.total_bytes}
              freeBytes={target.free_bytes}
              usedBytes={target.used_bytes}
              projectCount={target.project_count}
              accent="archive"
            />
          ))}
        </div>
      )}
    </section>
  );
}
