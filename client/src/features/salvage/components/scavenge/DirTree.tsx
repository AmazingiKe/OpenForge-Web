/**
 * 职责: 目录扫描结果展示 + 多选 —— 扁平列表 + 层级缩进，含大小 / 文件数 / 扩展名构成
 * 场景: DirScanHome 深/浅扫结果区；选中目录交给父组件发起清扫删除
 * 可替换性: 纯展示 + 受控选择（selected/onToggle 由父注入）；后端已按 depth 升序 + size 倒序排好
 */
import { Folder } from 'lucide-react';
import type { DirNode } from '@/shared/types/salvage';
import { formatBytes, formatTopExts } from '@/features/salvage/utils/format';

interface Props {
  dirs: DirNode[];
  /** 只读模式（弹窗内查看结构）：隐藏全部选择框，纯展示；selected/onToggle 此时可不传 */
  readOnly?: boolean;
  selected?: Set<string>;
  onToggle?: (path: string) => void;
  onToggleAll?: (checked: boolean) => void;
  /** depth 起点：弹窗内按子树根对齐缩进，避免一级目录被推得过深 */
  depthOffset?: number;
}

export default function DirTree({
  dirs,
  readOnly = false,
  selected,
  onToggle,
  onToggleAll,
  depthOffset = 0,
}: Props) {
  if (dirs.length === 0) {
    return (
      <div className="text-center py-10 text-text-muted text-xs">暂无目录数据</div>
    );
  }
  const sel = selected ?? new Set<string>();
  const allChecked = !readOnly && dirs.every((d) => sel.has(d.path));
  // 只读时让出选择框列宽给目录名
  const nameColSpan = readOnly ? 'col-span-6' : 'col-span-5';

  return (
    <div className="bg-surface-elevated rounded-xl border border-surface-border overflow-hidden">
      <div className="grid grid-cols-12 gap-3 px-4 py-2 bg-surface-base text-[11px] uppercase tracking-wider text-text-muted items-center">
        {!readOnly && (
          <div className="col-span-1 flex items-center">
            <input
              type="checkbox"
              checked={allChecked}
              onChange={(e) => onToggleAll?.(e.target.checked)}
              className="accent-warning cursor-pointer"
            />
          </div>
        )}
        <div className={nameColSpan}>目录</div>
        <div className="col-span-2 text-right">大小</div>
        <div className="col-span-1 text-right">文件数</div>
        <div className="col-span-3">构成（前 3）</div>
      </div>
      <div className="flex flex-col">
        {dirs.map((d) => {
          const checked = sel.has(d.path);
          const indent = Math.max(0, d.depth - depthOffset) * 16;
          let rowCls =
            'grid grid-cols-12 gap-3 px-4 py-2 border-b border-surface-border hover:bg-surface-base transition-colors text-sm items-center';
          if (!readOnly && checked) {
            rowCls =
              'grid grid-cols-12 gap-3 px-4 py-2 border-b border-surface-border bg-warning/5 transition-colors text-sm items-center';
          }
          const exts = formatTopExts(d.ext_composition);
          return (
            <div key={d.id} className={rowCls}>
              {!readOnly && (
                <div className="col-span-1 flex items-center">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggle?.(d.path)}
                    className="accent-warning cursor-pointer"
                  />
                </div>
              )}
              <div className={`${nameColSpan} min-w-0 flex items-center gap-1.5`}>
                <span style={{ paddingLeft: `${indent}px` }} className="flex items-center gap-1.5 min-w-0">
                  <Folder size={13} className="text-warning shrink-0" />
                  <span className="truncate font-medium" title={d.path}>{d.name || d.path}</span>
                </span>
              </div>
              <div className="col-span-2 text-right font-mono text-xs">{formatBytes(d.size_bytes)}</div>
              <div className="col-span-1 text-right font-mono text-xs text-text-muted">{d.file_count}</div>
              <div className="col-span-3 text-[11px] text-text-muted font-mono truncate" title={exts}>
                {exts || '—'}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
