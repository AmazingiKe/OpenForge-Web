/**
 * 职责: 横排展示所有活动盘（active_roots）
 * 场景: 雷达页 Section 2，居于控制台和项目网格之间
 * 可替换性: 数据源走 activeRootsApi.list；DiskCard 只做渲染
 */
import { useEffect, useState } from "react";
import { activeRootsApi, SalvageApiError } from "@/shared/api/salvage";
import type { ActiveRoot } from "@/shared/api/salvage";
import { DiskCard } from "./DiskCard";

export function ActiveDiskCards() {
  const [items, setItems] = useState<ActiveRoot[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await activeRootsApi.list(true);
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
    <section className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-semibold text-text-base">活动盘</h2>
        <span className="text-xs text-text-muted">{items.length} 个在线扫描根</span>
      </div>
      {error && (
        <div className="mb-3 px-3 py-2 rounded-lg border border-danger/40 bg-danger/10 text-danger text-xs">
          加载活动盘失败：{error}
        </div>
      )}
      {loading && items.length === 0 ? (
        <div className="text-sm text-text-muted">加载中...</div>
      ) : items.length === 0 ? (
        <div className="text-sm text-text-muted">尚未配置活动盘</div>
      ) : (
        <div className="flex flex-wrap gap-3">
          {items.map((root) => (
            <DiskCard
              key={root.id}
              path={root.path}
              label={root.label}
              online={root.online}
              totalBytes={root.total_bytes}
              freeBytes={root.free_bytes}
              usedBytes={root.used_bytes}
              accent="active"
            />
          ))}
        </div>
      )}
    </section>
  );
}
