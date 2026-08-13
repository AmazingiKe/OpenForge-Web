/**
 * 职责: 整理面板 —— 多归档盘并存管理；每盘一个自洽整理单元（扫描/清扫/迁移/对齐）
 * 场景: /salvage/dir-scan；与归档是两个独立模块，仅借归档盘路径作扫描根，不碰归档业务
 * 可替换性: 容器只负责拉盘列表 + 渲染多 panel + 注入迁移候选；单盘逻辑全在 DirScanPanel
 */
import { useEffect, useMemo, useState } from 'react';
import { Recycle } from 'lucide-react';
import { archiveTargetsApi, SalvageApiError, type ArchiveTarget } from '@/shared/api/salvage';
import DirScanPanel from '@/features/salvage/components/scavenge/DirScanPanel';

function describeError(err: unknown): string {
  if (err instanceof SalvageApiError) {
    return `[${err.status}] ${err.message}`;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

export default function DirScanHome() {
  const [targets, setTargets] = useState<ArchiveTarget[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // 加载启用的归档盘作为整理单元来源
  useEffect(() => {
    void (async () => {
      try {
        const res = await archiveTargetsApi.list();
        setTargets(res.items.filter((t) => t.enabled));
      } catch (err) {
        setError(describeError(err));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // 每盘的迁移候选 = 其他启用盘（排除自身）
  const candidatesByTarget = useMemo(() => {
    const map = new Map<string, ArchiveTarget[]>();
    targets.forEach((t) => {
      map.set(
        t.id,
        targets.filter((o) => o.id !== t.id),
      );
    });
    return map;
  }, [targets]);

  return (
    <div className="p-6 max-w-[1400px] mx-auto flex flex-col gap-5">
      {/* 标题 */}
      <div>
        <h1 className="text-2xl font-bold text-text-base mb-1 flex items-center gap-2">
          <Recycle size={22} className="text-warning" /> 整理面板
        </h1>
        <p className="text-sm text-text-muted">
          管理多个归档盘：逐盘扫描目录占用，按需清理 / 规则删 / 智能删 / 迁移 / 对齐（独立于归档模块，仅整理不归档）
        </p>
      </div>

      {/* 错误 */}
      {error && (
        <div className="px-4 py-3 rounded-lg border border-danger/40 bg-danger/10 text-danger text-sm">
          {error}
        </div>
      )}

      {/* 盘列表 */}
      {loading ? (
        <div className="text-center py-10 text-text-muted text-sm">加载归档盘...</div>
      ) : targets.length === 0 ? (
        <div className="text-center py-10 text-text-muted text-sm">
          尚未配置启用的归档盘，请到设置页添加
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {targets.map((t, idx) => (
            <DirScanPanel
              key={t.id}
              target={t}
              migrateCandidates={candidatesByTarget.get(t.id) ?? []}
              defaultExpanded={idx === 0}
            />
          ))}
        </div>
      )}
    </div>
  );
}
