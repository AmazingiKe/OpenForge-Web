/**
 * StatusPanel 顶部：标题、Tab、汇总图例、日期导航
 */
import React from 'react';
import { format, addDays } from 'date-fns';
import {
  Heart,
  User as UserIcon,
  Users,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { StatusDatePicker } from './StatusDatePicker';
import { STATUS_TYPES } from './constants';
import type { Project } from '@/shared/types';

interface AggregateSummary {
  total: number;
  busy: number;
  efficient: number;
  crunch: number;
  relaxed: number;
}

interface StatusPanelHeaderProps {
  mode: 'me' | 'team';
  setMode: (m: 'me' | 'team') => void;
  canViewTeam: boolean;
  projects: Project[];
  statusProjectId: string;
  setStatusProjectId: (id: string) => void;
  viewedUserId: string;
  setViewedUserId: (id: string) => void;
  initialUserId: string;
  currentWeekStart: Date;
  setCurrentWeekStart: (d: Date) => void;
  isDatePickerOpen: boolean;
  setIsDatePickerOpen: (v: boolean) => void;
  pickerDate: Date;
  setPickerDate: (d: Date) => void;
  datePickerRef: React.RefObject<HTMLDivElement | null>;
  calendarDays: Date[];
  aggregateSummary: AggregateSummary;
}

export function StatusPanelHeader({
  mode,
  setMode,
  canViewTeam,
  projects,
  statusProjectId,
  setStatusProjectId,
  viewedUserId,
  setViewedUserId,
  initialUserId,
  currentWeekStart,
  setCurrentWeekStart,
  isDatePickerOpen,
  setIsDatePickerOpen,
  pickerDate,
  setPickerDate,
  datePickerRef,
  calendarDays,
  aggregateSummary,
}: StatusPanelHeaderProps) {
  return (
    <div className="px-8 h-18 border-b border-neutral-pale dark:border-surface-border flex flex-wrap justify-between items-center bg-text-inverse dark:bg-surface-base shrink-0 gap-4">
      <div className="flex items-center self-stretch gap-10">
        <div className="flex flex-col justify-center">
          <h2 className="text-2xl font-bold text-text-base dark:text-text-inverse tracking-tight flex items-center gap-2 select-none">
            <Heart
              className="text-rose-500 fill-rose-500 pointer-events-none"
              size={24}
            />
            人员状态看板
          </h2>
        </div>

        <div className="flex items-center h-full gap-8">
          <button
            onClick={() => {
              setMode('me');
              if (viewedUserId === '') setViewedUserId(initialUserId);
            }}
            className={`flex items-center gap-2 px-1 h-full text-sm font-bold transition-all border-b-2 ${
              mode === 'me'
                ? 'text-text-base dark:text-text-inverse border-text-base dark:border-text-inverse'
                : 'text-text-muted dark:text-text-muted hover:text-text-base dark:hover:text-text-inverse border-transparent'
            }`}
          >
            <UserIcon size={16} /> 个人
          </button>
          {canViewTeam && (
            <button
              onClick={() => setMode('team')}
              className={`flex items-center gap-2 px-1 h-full text-sm font-bold transition-all border-b-2 ${
                mode === 'team'
                  ? 'text-text-base dark:text-text-inverse border-text-base dark:border-text-inverse'
                  : 'text-text-muted dark:text-text-muted hover:text-text-base dark:hover:text-text-inverse border-transparent'
              }`}
            >
              <Users size={16} /> 团队
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4">
        {mode === 'team' && (
          <select
            value={statusProjectId}
            onChange={(e) => setStatusProjectId(e.target.value)}
            className="px-3 py-1.5 text-xs font-bold bg-neutral-light dark:bg-surface-elevated border border-neutral-pale dark:border-surface-border rounded-lg text-text-secondary dark:text-text-secondary hover:text-text-base focus:outline-none cursor-pointer max-w-44 truncate"
            title="按项目聚合成员 (ADR-0013)"
          >
            <option value="">全部项目</option>
            {projects
              .filter((p) => p.isActive !== false)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        )}
        {mode === 'team' && (
          <div className="hidden xl:flex items-center gap-4 px-4 py-2 bg-neutral-light dark:bg-surface-elevated border border-neutral-pale dark:border-surface-border rounded-2xl shadow-sm">
            <div className="flex items-center gap-1.5 border-r border-neutral-pale dark:border-surface-border pr-4 mr-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                {STATUS_TYPES.LOW}: {aggregateSummary.relaxed}
              </span>
            </div>
            <div className="flex items-center gap-1.5 border-r border-neutral-pale dark:border-surface-border pr-4 mr-2">
              <span className="w-2 h-2 rounded-full bg-blue-500"></span>
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                {STATUS_TYPES.NORMAL}: {aggregateSummary.busy}
              </span>
            </div>
            <div className="flex items-center gap-1.5 border-r border-neutral-pale dark:border-surface-border pr-4 mr-2">
              <span className="w-2 h-2 rounded-full bg-purple-500"></span>
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                {STATUS_TYPES.HIGH}: {aggregateSummary.efficient}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
                {STATUS_TYPES.EPIC}: {aggregateSummary.crunch}
              </span>
            </div>
          </div>
        )}

        <div className="relative" ref={datePickerRef}>
          <div className="flex items-center gap-1 bg-neutral-light dark:bg-surface-elevated border border-neutral-pale dark:border-surface-border rounded-lg p-1">
            <button
              onClick={() => setCurrentWeekStart(addDays(currentWeekStart, -7))}
              className="p-1 hover:bg-text-inverse dark:hover:bg-surface-overlay rounded transition-colors text-text-muted dark:text-text-muted hover:text-text-base dark:hover:text-text-inverse"
            >
              <ChevronLeft size={16} />
            </button>

            <button
              onClick={() => {
                setPickerDate(currentWeekStart);
                setIsDatePickerOpen(!isDatePickerOpen);
              }}
              className={`px-3 text-xs font-bold tabular-nums rounded transition-colors py-1 ${
                isDatePickerOpen
                  ? 'bg-text-base text-text-inverse'
                  : 'text-text-secondary dark:text-text-secondary hover:bg-text-inverse dark:hover:bg-surface-overlay hover:text-text-base dark:hover:text-text-inverse'
              }`}
            >
              {format(currentWeekStart, 'yyyy年M月d日')} -{' '}
              {format(addDays(currentWeekStart, 6), 'M月d日')}
            </button>

            <button
              onClick={() => setCurrentWeekStart(addDays(currentWeekStart, 7))}
              className="p-1 hover:bg-text-inverse dark:hover:bg-surface-overlay rounded transition-colors text-text-muted dark:text-text-muted hover:text-text-base dark:hover:text-text-inverse"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <StatusDatePicker
            isOpen={isDatePickerOpen}
            pickerDate={pickerDate}
            onPickerDateChange={setPickerDate}
            currentWeekStart={currentWeekStart}
            onWeekSelect={(d) => {
              setCurrentWeekStart(d);
              setIsDatePickerOpen(false);
            }}
            onClose={() => setIsDatePickerOpen(false)}
            calendarDays={calendarDays}
          />
        </div>
      </div>
    </div>
  );
}
