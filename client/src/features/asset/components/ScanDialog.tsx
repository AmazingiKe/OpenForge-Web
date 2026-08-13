import { useState, useEffect, useCallback } from 'react';
import {
  X, Plus, Trash2, FolderSearch, Loader2, Power, AlertTriangle, CheckCircle2,
} from 'lucide-react';
import type { AssetScanProjectSummary, AssetScanRoot } from '@/shared/types/asset';
import api from '@/shared/api/client';
import { ColorClasses } from '../tokens';

// ─── ScanDialog（扫描根管理 + 触发扫描） ────────────────────────────────────

export default function ScanDialog({
  onClose, onScanned,
}: {
  onClose: () => void;
  onScanned: () => void;      // 扫描完成后通知父级刷新资产列表
}) {
  const [roots, setRoots] = useState<AssetScanRoot[]>([]);
  const [rootsLoading, setRootsLoading] = useState(false);
  const [newPath, setNewPath] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [summaries, setSummaries] = useState<AssetScanProjectSummary[] | null>(null);

  const loadRoots = useCallback(async () => {
    setRootsLoading(true);
    try {
      setRoots(await api.asset.getScanRoots());
    } catch {
      setRoots([]);
    } finally {
      setRootsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRoots();
  }, [loadRoots]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  const handleAdd = useCallback(async () => {
    const path = newPath.trim();
    if (!path) {
      return;
    }
    setAddError(null);
    try {
      await api.asset.createScanRoot(path);
      setNewPath('');
      await loadRoots();
    } catch (err: any) {
      if (err?.status === 409) {
        setAddError('该路径已登记');
      } else {
        setAddError('登记失败，检查路径格式');
      }
    }
  }, [newPath, loadRoots]);

  const handleToggle = useCallback(async (root: AssetScanRoot) => {
    await api.asset.updateScanRoot(root.id, { isActive: !root.isActive });
    await loadRoots();
  }, [loadRoots]);

  const handleDelete = useCallback(async (rootId: string) => {
    await api.asset.deleteScanRoot(rootId);
    await loadRoots();
  }, [loadRoots]);

  const handleScan = useCallback(async () => {
    setScanning(true);
    setScanError(null);
    setSummaries(null);
    try {
      const result = await api.asset.scan({ budgetSec: 600 });
      setSummaries(result);
      onScanned();
    } catch (err: any) {
      if (err?.body?.detail) {
        setScanError(String(err.body.detail));
      } else {
        setScanError('扫描失败');
      }
    } finally {
      setScanning(false);
    }
  }, [onScanned]);

  const activeCount = roots.filter(r => r.isActive).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className={`w-[560px] max-h-[80vh] ${ColorClasses.bgCard} border ${ColorClasses.borderDefault} rounded-xl shadow-2xl flex flex-col overflow-hidden`}
        onClick={e => e.stopPropagation()}
      >
        {/* header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#242528]">
          <div className="flex items-center gap-2">
            <FolderSearch className="w-4 h-4 text-[#0ea5e9]" />
            <span className="text-sm font-bold text-white">扫描导入</span>
            <span className="text-[10px] text-gray-600">
              已登记 <span className="font-mono text-gray-400">{roots.length}</span> 条路径，启用 <span className="font-mono text-gray-400">{activeCount}</span> 条
            </span>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* 添加路径 */}
          <div className="space-y-1.5">
            <div className="text-[10px] text-gray-500">
              登记扫描根路径：项目根（如 <span className="font-mono">P:\lnpv2604</span>）或含多个项目的父目录（如 <span className="font-mono">P:\</span>），扫描时自动识别
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newPath}
                onChange={e => setNewPath(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    handleAdd();
                  }
                }}
                placeholder="P:\lnpv2604"
                className={`flex-1 ${ColorClasses.bgHover} border ${ColorClasses.borderLight} rounded px-3 py-2 text-[11px] text-white font-mono outline-none placeholder:text-gray-600 focus:border-[#0ea5e9]/50 transition-colors`}
              />
              <button
                onClick={handleAdd}
                disabled={!newPath.trim()}
                className="flex items-center gap-1.5 text-[10px] px-3 py-2 rounded bg-[#0ea5e9]/15 text-[#0ea5e9] hover:bg-[#0ea5e9]/25 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" />
                登记
              </button>
            </div>
            {addError && (
              <div className="text-[10px] text-[#ef4444]">{addError}</div>
            )}
          </div>

          {/* 路径列表 */}
          <div className={`rounded border ${ColorClasses.borderDefault} overflow-hidden`}>
            {rootsLoading && (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="w-4 h-4 animate-spin text-gray-600" />
              </div>
            )}
            {!rootsLoading && roots.length === 0 && (
              <div className="py-6 text-center text-[10px] text-gray-600">
                尚未登记任何路径
              </div>
            )}
            {!rootsLoading && roots.map(root => (
              <div
                key={root.id}
                className={`flex items-center gap-3 px-3 py-2.5 border-b last:border-b-0 ${ColorClasses.borderDefault} ${root.isActive ? '' : 'opacity-50'}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${root.isActive ? 'bg-[#10b981]' : 'bg-gray-600'}`} />
                <span className="flex-1 text-[11px] font-mono text-gray-300 truncate">{root.path}</span>
                <button
                  onClick={() => handleToggle(root)}
                  className="text-gray-600 hover:text-gray-300 transition-colors"
                  title={root.isActive ? '停用（扫描时跳过）' : '启用'}
                >
                  <Power className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDelete(root.id)}
                  className="text-gray-600 hover:text-[#ef4444] transition-colors"
                  title="删除配置（已入库资产不受影响）"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>

          {/* 扫描结果 */}
          {scanError && (
            <div className="flex items-center gap-2 text-[10px] text-[#ef4444] bg-[#ef4444]/8 border border-[#ef4444]/20 rounded px-3 py-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {scanError}
            </div>
          )}
          {summaries && (
            <div className={`rounded border ${ColorClasses.borderDefault} overflow-hidden`}>
              <div className={`flex items-center gap-2 px-3 py-2 ${ColorClasses.bgSecondary} border-b ${ColorClasses.borderDefault}`}>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#10b981]" />
                <span className="text-[10px] text-gray-400">
                  扫描完成，共 <span className="font-mono text-gray-200">{summaries.length}</span> 个项目
                </span>
              </div>
              <div className="max-h-40 overflow-y-auto">
                {summaries.map(s => (
                  <div key={s.projectCode} className={`flex items-center gap-3 px-3 py-1.5 text-[10px] border-b last:border-b-0 ${ColorClasses.borderDefault}`}>
                    <span className="w-24 font-mono text-gray-300 truncate shrink-0">{s.projectCode}</span>
                    <span className="text-gray-500">新增 <span className="text-[#10b981] font-mono">{s.created}</span></span>
                    <span className="text-gray-500">更新 <span className="text-gray-300 font-mono">{s.updated}</span></span>
                    <span className="text-gray-500">跳过 <span className="text-gray-500 font-mono">{s.skipped}</span></span>
                    <div className="flex-1" />
                    {s.partial && <span className="text-[#f59e0b]">超预算截断</span>}
                    {s.errors.length > 0 && (
                      <span className="text-[#ef4444]" title={s.errors.join('\n')}>{s.errors.length} 错误</span>
                    )}
                    <span className="text-gray-600 font-mono">{s.elapsedSec}s</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* footer */}
        <div className="flex items-center justify-between px-5 py-4 border-t border-[#242528]">
          <span className="text-[9px] text-gray-600">
            重扫幂等：已入库的按唯一键更新，不会重复；总预算 600s，超时下次接着补
          </span>
          <button
            onClick={handleScan}
            disabled={scanning || activeCount === 0}
            className="flex items-center gap-2 font-extrabold text-[11px] tracking-widest px-5 py-2.5 rounded-lg uppercase transition-all bg-[#0ea5e9] hover:bg-[#2faaff] text-black disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FolderSearch className="w-3.5 h-3.5" />}
            {scanning ? '扫描中…' : '立即扫描'}
          </button>
        </div>
      </div>
    </div>
  );
}
