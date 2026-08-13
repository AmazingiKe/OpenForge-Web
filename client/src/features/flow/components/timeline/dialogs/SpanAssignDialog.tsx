/**
 * 时间段绑定任务对话框（ADR-0009 v2）
 * 职责：把添加模式拖出的时间范围绑定到一个已有任务（搜索选任务 + 微调时间 + 确认排期）
 * 场景：时间线添加模式（A）拖拽/单击结束后弹出；时间线不再建任务，建任务唯一入口在任务面板
 * 可替换性：候选排序策略由 props（anchorUserId/anchorProjectId）注入；写路径走 onConfirm 由外部编排
 */
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { CalendarPlus, X, Search, Hash } from 'lucide-react';
import type { User, Project } from '@/shared/types';
import { DateRangeFieldWithHalfDay, type DateTimeRangeWithHalfDay } from '@/shared/components/date/DateRangeFieldWithHalfDay';
import { encodeStartFromHalfDay, encodeEndFromHalfDay } from '@/shared/time';
import type { AssignableUnit } from '../types';

export interface SpanAssignDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** 候选任务（unit 粒度，含 0 段任务） */
  units: AssignableUnit[];
  /** 项目/人员字典：候选项展示项目名与执行人名 */
  projects: Project[];
  users: User[];
  /** 排序锚：user 视图 = 拖拽行人员；project 视图 = 拖拽行项目 */
  anchorUserId?: string;
  anchorProjectId?: string;
  /** 拖拽预填的时间范围（半天颗粒度） */
  initialRange: DateTimeRangeWithHalfDay;
  /** 确认排期：startAt/endAt 为完整 ISO（与 ScheduleCell 同走 shared/time codec 编码） */
  onConfirm: (unitId: string, span: { startAt: string; endAt: string }) => void;
}

/** 候选排序权重：0 段（待排期）置顶 → 锚定行命中 → 其余 */
function rankUnit(unit: AssignableUnit, anchorUserId?: string, anchorProjectId?: string): number {
  if (unit.spanCount === 0) {
    return 0;
  }
  const hitUser = anchorUserId !== undefined && unit.assigneeId === anchorUserId;
  const hitProject = anchorProjectId !== undefined && unit.projectId === anchorProjectId;
  if (hitUser || hitProject) {
    return 1;
  }
  return 2;
}

export const SpanAssignDialog: React.FC<SpanAssignDialogProps> = ({
  isOpen,
  onClose,
  units,
  projects,
  users,
  anchorUserId,
  anchorProjectId,
  initialRange,
  onConfirm,
}) => {
  const [search, setSearch] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [range, setRange] = useState<DateTimeRangeWithHalfDay>(initialRange);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // 每次打开重置为本次拖拽的预填状态，并聚焦搜索框
  useEffect(() => {
    if (isOpen) {
      setSearch('');
      setSelectedUnitId('');
      setRange(initialRange);
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 50);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [isOpen, initialRange]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleEsc);
    }
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  const projectNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      map.set(p.id, p.name);
    }
    return map;
  }, [projects]);

  const userNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of users) {
      map.set(u.id, u.name);
    }
    return map;
  }, [users]);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    let list = units;
    if (s) {
      list = units.filter((u) => {
        const inName = u.name.toLowerCase().includes(s);
        const inCode = u.code.toLowerCase().includes(s);
        return inName || inCode;
      });
    }
    return [...list]
      .sort((a, b) => {
        const ra = rankUnit(a, anchorUserId, anchorProjectId);
        const rb = rankUnit(b, anchorUserId, anchorProjectId);
        if (ra !== rb) {
          return ra - rb;
        }
        return a.name.localeCompare(b.name);
      })
      .slice(0, 50);
  }, [units, search, anchorUserId, anchorProjectId]);

  const selectedUnit = useMemo(() => {
    return units.find((u) => u.unitId === selectedUnitId);
  }, [units, selectedUnitId]);

  const canConfirm = Boolean(selectedUnitId && range.start && range.end);

  const handleConfirm = () => {
    if (!canConfirm) {
      return;
    }
    onConfirm(selectedUnitId, {
      startAt: encodeStartFromHalfDay(range.start, range.startHalfDay),
      endAt: encodeEndFromHalfDay(range.end, range.endHalfDay),
    });
    onClose();
  };

  if (!isOpen) {
    return null;
  }

  return createPortal(
    <div className="fixed inset-0 z-[110] bg-black/40 flex items-center justify-center p-4 animate-in fade-in duration-200" onClick={onClose}>
      <div
        className="bg-surface-elevated rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-surface-border">
          <h3 className="text-base font-bold text-text-base flex items-center gap-2">
            <CalendarPlus size={18} className="text-text-secondary" />
            新建时间条
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-text-muted hover:text-text-base hover:bg-surface-base transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* 任务选择 */}
          <div>
            <label className="block text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-1.5">
              绑定任务 *
            </label>
            {selectedUnit ? (
              <div className="flex items-center gap-2 bg-surface-base dark:bg-gray-800 rounded-xl px-4 py-2.5">
                <Hash size={14} className="text-text-muted shrink-0" />
                <span className="font-bold text-sm text-text-base truncate">{selectedUnit.name}</span>
                <span className="text-xs text-text-muted truncate">{selectedUnit.code}</span>
                <button
                  onClick={() => {
                    setSelectedUnitId('');
                    window.setTimeout(() => searchInputRef.current?.focus(), 50);
                  }}
                  className="ml-auto p-1 rounded-full text-text-muted hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <div>
                <div className="flex items-center gap-2 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-xl px-4 py-2.5 focus-within:border-gray-400 dark:focus-within:border-gray-500 transition-colors">
                  <Search size={14} className="text-text-muted shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    className="flex-1 bg-transparent outline-none text-sm text-text-base placeholder-text-muted"
                    placeholder="搜索任务名称 / 编码..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-surface-border divide-y divide-surface-border">
                  {filtered.length === 0 && (
                    <div className="px-4 py-6 text-center text-xs text-text-muted">
                      没有匹配的任务，请到任务面板创建
                    </div>
                  )}
                  {filtered.map((u) => {
                    let projectName = '';
                    if (u.projectId) {
                      projectName = projectNameById.get(u.projectId) ?? '';
                    }
                    let assigneeName = '';
                    if (u.assigneeId) {
                      assigneeName = userNameById.get(u.assigneeId) ?? '';
                    }
                    return (
                      <button
                        key={u.unitId}
                        onClick={() => setSelectedUnitId(u.unitId)}
                        className="w-full text-left px-4 py-2.5 hover:bg-surface-base transition-colors flex items-center gap-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-text-base truncate">{u.name}</span>
                            {u.spanCount === 0 && (
                              <span className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">
                                待排期
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-text-muted truncate">
                            {u.code}
                            {projectName && ` · ${projectName}`}
                            {assigneeName && ` · ${assigneeName}`}
                            {u.spanCount > 0 && ` · ${u.spanCount} 段`}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 时间范围（拖拽预填，可微调） */}
          <DateRangeFieldWithHalfDay
            label="时间范围 *"
            value={range}
            onChange={setRange}
          />

          {/* 确认 */}
          <button
            onClick={handleConfirm}
            disabled={!canConfirm}
            className="w-full py-3.5 rounded-2xl font-bold text-sm text-white bg-black dark:bg-white dark:text-black hover:opacity-90 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
          >
            确认排期
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};
