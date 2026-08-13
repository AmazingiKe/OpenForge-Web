/**
 * 时间线顶部栏：日期导航、筛选、视图切换、工具栏、视图设置
 * 无内部业务 state，全部由 props 控制
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { format, addDays } from 'date-fns';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Calendar,
  Check,
  CheckCircle2,
  MousePointer2,
  PlusSquare,
  Scissors,
  Settings2,
  Users,
  CalendarCheck,
  Map,
  Briefcase,
  Rows3,
  Minus,
  Spline,
  Waypoints,
  type LucideIcon,
} from 'lucide-react';
import type { ViewMode } from './types';
import { LINK_STYLES, LINK_STYLE_LABELS, type LinkStyle } from './constants';

/** 连接线样式 → 工具栏图标（UI 层绑定，图标属展示细节故住本地） */
const LINK_STYLE_OPTIONS: { value: LinkStyle; Icon: LucideIcon }[] = [
  { value: LINK_STYLES.straight, Icon: Minus },
  { value: LINK_STYLES.bezier, Icon: Spline },
  { value: LINK_STYLES.orthogonal, Icon: Waypoints },
];

export interface TimelineHeaderProps {
  // 日期与月份选择
  currentStartDate: Date;
  setCurrentStartDate: (d: Date) => void;
  renderStartDate: Date;
  showMonthPicker: boolean;
  setShowMonthPicker: (v: boolean) => void;
  pickerYear: number;
  setPickerYear: (v: number | ((prev: number) => number)) => void;
  onMonthSelect: (date: Date) => void;
  handleBackToToday: () => void;
  // 筛选
  activeFilterDropdown: 'project' | 'status' | null;
  setActiveFilterDropdown: (v: 'project' | 'status' | null) => void;
  toggleFilter: (name: 'project' | 'status') => void;
  selectedStatus: string;
  setSelectedStatus: (v: string) => void;
  // 局部「显示所有项目」：时间线跨项目展示开关
  showAllProjects: boolean;
  setShowAllProjects: (v: boolean) => void;
  getStatusCategory: (id: string) => { name: string; color?: string } | undefined;
  taskStatusCategories: { id: string; name: string; sort: number; color?: string }[];
  departmentCategories: { id: string; nameCn: string; sort?: number; code?: string }[];
  nonSchedulingDeptIds: string[];
  // 视图模式
  viewMode: ViewMode;
  setViewMode: (v: ViewMode) => void;
  // 工具栏
  isAddTimeMode: boolean;
  setIsAddTimeMode: (v: boolean) => void;
  isSplitMode: boolean;
  setIsSplitMode: (v: boolean) => void;
  setDraftTask: (v: null) => void;
  // 视图设置
  isViewSettingsOpen: boolean;
  setIsViewSettingsOpen: (v: boolean) => void;
  showAvatars: boolean;
  setShowAvatars: (v: boolean) => void;
  hiddenDeptIds: string[];
  setHiddenDeptIds: (ids: string[]) => void;
  hideEmptyUsers: boolean;
  setHideEmptyUsers: (v: boolean) => void;
  // WeCom 事件开关
  showWecomApprovals: boolean;
  setShowWecomApprovals: (v: boolean) => void;
  // 小地图显示开关
  isMinimapVisible: boolean;
  setIsMinimapVisible: (v: boolean) => void;
  // 整理选中泳道（选中 ≥2 条时激活）
  selectedCount: number;
  onTidySelectedLanes: () => void;
  // 段间连接线样式（个人配置）
  linkStyle: LinkStyle;
  setLinkStyle: (style: LinkStyle) => void;
  // 样式
  headerBg: string;
  headerText: string;
}

export function TimelineHeader({
  currentStartDate,
  setCurrentStartDate,
  renderStartDate,
  showMonthPicker,
  setShowMonthPicker,
  pickerYear,
  setPickerYear,
  onMonthSelect,
  handleBackToToday,
  activeFilterDropdown,
  setActiveFilterDropdown,
  toggleFilter,
  selectedStatus,
  setSelectedStatus,
  showAllProjects,
  setShowAllProjects,
  getStatusCategory,
  taskStatusCategories,
  departmentCategories,
  nonSchedulingDeptIds,
  viewMode,
  setViewMode,
  isAddTimeMode,
  setIsAddTimeMode,
  isSplitMode,
  setIsSplitMode,
  setDraftTask,
  isViewSettingsOpen,
  setIsViewSettingsOpen,
  showAvatars,
  setShowAvatars,
  hiddenDeptIds,
  setHiddenDeptIds,
  hideEmptyUsers,
  setHideEmptyUsers,
  showWecomApprovals,
  setShowWecomApprovals,
  isMinimapVisible,
  setIsMinimapVisible,
  selectedCount,
  onTidySelectedLanes,
  linkStyle,
  setLinkStyle,
  headerBg,
  headerText,
}: TimelineHeaderProps) {
  // 参与排期的部门（系统级不排期部门永久排除，不进显示部门列表）
  const schedulableDepts = useMemo(
    () => departmentCategories.filter((d) => !nonSchedulingDeptIds.includes(d.id)),
    [departmentCategories, nonSchedulingDeptIds],
  );
  const schedulableDeptIds = useMemo(
    () => schedulableDepts.map((d) => d.id),
    [schedulableDepts],
  );

  /** 滑选目标可见态：mousedown 时取起点项取反，滑过项统一刷成该值；null 表示未在滑选 */
  const paintTargetVisibleRef = useRef<boolean | null>(null);

  /** 设定单个部门可见态（单击与滑选共用）：可见=移出隐藏集，隐藏=加入隐藏集 */
  const applyDeptVisible = (deptId: string, visible: boolean) => {
    if (visible) {
      setHiddenDeptIds(hiddenDeptIds.filter((id) => id !== deptId));
    } else {
      if (hiddenDeptIds.includes(deptId)) {
        return;
      }
      setHiddenDeptIds([...hiddenDeptIds, deptId]);
    }
  };

  // 滑选收尾：设置面板打开期间监听全局松手，结束本轮滑选
  useEffect(() => {
    if (!isViewSettingsOpen) {
      return;
    }
    const clearPaint = () => {
      paintTargetVisibleRef.current = null;
    };
    window.addEventListener('mouseup', clearPaint);
    return () => window.removeEventListener('mouseup', clearPaint);
  }, [isViewSettingsOpen]);

  return (
    <div
      className="h-16 border-b border-neutral-light flex items-center justify-between px-6 shrink-0 z-50 transition-colors"
      style={{ background: headerBg, color: headerText }}
    >
      <div className="flex items-center gap-4">
        <div className="flex items-center bg-neutral-pale p-1 rounded-lg relative">
          <button
            onClick={() => setCurrentStartDate(addDays(currentStartDate, -7))}
            className="p-1.5 hover:bg-white rounded shadow-sm text-text-muted hover:text-text-base transition-all"
          >
            <ChevronLeft size={16} />
          </button>
          <div
            className="relative group"
            onClick={() => {
              if (!showMonthPicker) setPickerYear(currentStartDate.getFullYear());
              setShowMonthPicker(!showMonthPicker);
            }}
          >
            <div className="px-4 text-sm font-semibold text-text-base tabular-nums min-w-[120px] text-center group-hover:bg-white rounded transition-colors cursor-pointer py-1 select-none flex items-center justify-center gap-1">
              {format(renderStartDate, 'yyyy年 MM月')}
            </div>
            {showMonthPicker && (
              <div
                className="absolute top-full left-1/2 -translate-x-1/2 mt-3 bg-white rounded-xl shadow-2xl border border-neutral-pale p-4 z-50 w-64 animate-in fade-in zoom-in-95 duration-200 text-text-base"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex justify-between items-center mb-4 text-text-base">
                  <button
                    onClick={(e) => { e.stopPropagation(); setPickerYear((y) => y - 1); }}
                    className="p-1 hover:bg-neutral-pale rounded-lg transition-colors text-text-secondary"
                    type="button"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <span className="font-bold">{pickerYear}年</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); setPickerYear((y) => y + 1); }}
                    className="p-1 hover:bg-neutral-pale rounded-lg transition-colors text-text-secondary"
                    type="button"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {Array.from({ length: 12 }).map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMonthSelect(new Date(pickerYear, i, 1));
                      }}
                      className={`py-2 text-sm rounded-lg font-medium transition-colors ${
                        i === currentStartDate.getMonth() && pickerYear === currentStartDate.getFullYear()
                          ? 'bg-black text-white shadow-lg shadow-neutral-light'
                          : 'text-text-secondary hover:bg-neutral-pale'
                      }`}
                    >
                      {i + 1}月
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => setCurrentStartDate(addDays(currentStartDate, 7))}
            className="p-1.5 hover:bg-white rounded shadow-sm text-text-muted hover:text-text-base transition-all"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <button
          onClick={handleBackToToday}
          className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 text-xs font-medium text-text-secondary bg-white border border-neutral-light hover:bg-neutral-pale rounded-lg transition-all shadow-sm"
          title="回到今天"
        >
          <Calendar size={14} />
          <span className="hidden lg:inline">回到今天</span>
        </button>

        <div className="h-4 w-px bg-neutral-light mx-1" />

        <div className="flex items-center gap-2">
          <div className="relative">
            <button
              onClick={() => toggleFilter('status')}
              className={`flex items-center gap-2.5 text-[12px] font-medium transition-all px-2 sm:px-3 py-1.5 rounded-lg ${
                activeFilterDropdown === 'status'
                  ? 'bg-black dark:bg-white text-white dark:text-black border-transparent shadow-lg'
                  : 'text-text-secondary dark:text-text-base hover:text-black dark:hover:text-white bg-white dark:bg-surface-elevated hover:bg-neutral-pale dark:hover:bg-surface-overlay border border-neutral-light dark:border-surface-border shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
              }`}
              title="状态筛选"
            >
              <CheckCircle2 size={14} className={activeFilterDropdown === 'status' ? 'text-white/70' : 'text-text-muted'} />
              <span className="truncate max-w-[60px] sm:max-w-[100px] hidden md:inline">{selectedStatus === 'ALL' ? '所有状态' : getStatusCategory(selectedStatus)?.name}</span>
              <ChevronDown size={12} className={`opacity-50 transition-transform ${activeFilterDropdown === 'status' ? 'rotate-180' : ''}`} />
            </button>
            {activeFilterDropdown === 'status' && (
              <div className="absolute top-full left-0 mt-2 w-48 bg-white rounded-xl shadow-2xl border border-neutral-pale py-1 z-50 animate-in fade-in zoom-in-95 origin-top-left text-text-base">
                <div className="px-2 py-1.5 text-[10px] font-bold text-text-muted uppercase tracking-wider">任务状态</div>
                <div className="px-1 space-y-0.5">
                  <button
                    onClick={() => { setSelectedStatus('ALL'); setActiveFilterDropdown(null); }}
                    className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg transition-colors ${selectedStatus === 'ALL' ? 'bg-black text-white font-medium shadow-sm' : 'text-text-secondary hover:bg-neutral-pale'}`}
                  >
                    <span>所有状态 (All)</span>
                    {selectedStatus === 'ALL' && <Check size={12} />}
                  </button>
                  {taskStatusCategories.sort((a, b) => a.sort - b.sort).map((status) => (
                    <button
                      key={status.id}
                      onClick={() => { setSelectedStatus(status.id); setActiveFilterDropdown(null); }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg transition-colors ${selectedStatus === status.id ? 'bg-black text-white font-medium shadow-sm' : 'text-text-secondary hover:bg-neutral-pale'}`}
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-2 h-2 rounded-full" style={{ backgroundColor: status.color }} />
                        <span>{status.name}</span>
                      </div>
                      {selectedStatus === status.id && <Check size={12} />}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => setShowAllProjects(!showAllProjects)}
            className={`flex items-center gap-2.5 text-[12px] font-medium transition-all px-2 sm:px-3 py-1.5 rounded-lg ${
              showAllProjects
                ? 'bg-black dark:bg-white text-white dark:text-black border-transparent shadow-lg'
                : 'text-text-secondary dark:text-text-base hover:text-black dark:hover:text-white bg-white dark:bg-surface-elevated hover:bg-neutral-pale dark:hover:bg-surface-overlay border border-neutral-light dark:border-surface-border shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
            }`}
            title={showAllProjects ? '仅看当前项目' : '显示所有项目'}
          >
            <Briefcase size={14} className={showAllProjects ? 'text-white/70 dark:text-black/70' : 'text-text-muted'} />
            <span className="truncate hidden md:inline">所有项目</span>
          </button>

        </div>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1 sm:gap-2 bg-neutral-pale rounded-lg p-1 mr-2 sm:mr-4">
          <button
            onClick={() => setViewMode('user')}
            className={`px-2 sm:px-3 py-1.5 text-xs font-bold rounded-md transition-all flex items-center gap-1 ${viewMode === 'user' ? 'bg-white text-black shadow-sm' : 'text-text-muted hover:text-text-base'}`}
            title="人员视图"
          >
            <Users size={14} />
            <span className="hidden xl:inline">人员视图</span>
          </button>
          <button
            onClick={() => setViewMode('project')}
            className={`px-2 sm:px-3 py-1.5 text-xs font-bold rounded-md transition-all flex items-center gap-1 ${viewMode === 'project' ? 'bg-white text-black shadow-sm' : 'text-text-muted hover:text-text-base'}`}
            title="项目视图"
          >
            <Briefcase size={14} />
            <span className="hidden xl:inline">项目视图</span>
          </button>
        </div>

        <div className="flex items-center">
          <button
            onClick={() => { setIsAddTimeMode(false); setIsSplitMode(false); setDraftTask(null); }}
            className={`p-1.5 rounded-lg transition-all flex items-center gap-1 mr-2 ${!isAddTimeMode && !isSplitMode ? 'bg-black text-white ring-2 ring-black ring-offset-1' : 'text-text-muted hover:text-text-base hover:bg-neutral-pale'}`}
            title="选择模式 (V)"
          >
            <MousePointer2 size={16} />
          </button>
          <button
            onClick={() => { setIsAddTimeMode(!isAddTimeMode); if (!isAddTimeMode) setIsSplitMode(false); }}
            className={`p-1.5 rounded-lg transition-all flex items-center gap-1 mr-2 ${isAddTimeMode ? 'bg-black text-white ring-2 ring-black ring-offset-1' : 'text-text-muted hover:text-text-base hover:bg-neutral-pale'}`}
            title="添加模式 (A)"
          >
            <PlusSquare size={16} />
          </button>
          <button
            onClick={() => { setIsSplitMode(!isSplitMode); if (!isSplitMode) setIsAddTimeMode(false); }}
            className={`p-1.5 rounded-lg transition-all flex items-center gap-1 mr-2 ${isSplitMode ? 'bg-black text-white ring-2 ring-black ring-offset-1' : 'text-text-muted hover:text-text-base hover:bg-neutral-pale'}`}
            title="剪切模式 (C)"
          >
            <Scissors size={16} />
          </button>
          <button
            onClick={() => setShowWecomApprovals(!showWecomApprovals)}
            className={`p-1.5 rounded-lg transition-all flex items-center gap-1 mr-2 ${showWecomApprovals ? 'bg-[#5B8DEF] text-white ring-2 ring-[#5B8DEF] ring-offset-1' : 'text-text-muted hover:text-text-base hover:bg-neutral-pale'}`}
            title={showWecomApprovals ? '隐藏 WeCom 事件' : '显示 WeCom 事件'}
          >
            <CalendarCheck size={16} />
          </button>
          <button
            onClick={() => setIsMinimapVisible(!isMinimapVisible)}
            className={`p-1.5 rounded-lg transition-all flex items-center gap-1 mr-2 ${isMinimapVisible ? 'bg-indigo-500 text-white ring-2 ring-indigo-400 ring-offset-1' : 'text-text-muted hover:text-text-base hover:bg-neutral-pale'}`}
            title={isMinimapVisible ? '隐藏小地图' : '显示小地图'}
          >
            <Map size={16} />
          </button>
          <button
            onClick={onTidySelectedLanes}
            disabled={selectedCount < 2}
            className={`p-1.5 rounded-lg transition-all flex items-center gap-1 mr-2 ${selectedCount < 2 ? 'text-text-disabled cursor-not-allowed opacity-40' : 'text-text-muted hover:text-text-base hover:bg-neutral-pale'}`}
            title={selectedCount < 2 ? '选中 ≥2 条以整理泳道' : `整理选中泳道 (${selectedCount} 项)`}
          >
            <Rows3 size={16} />
          </button>
          {/* 段间连接线样式：三选一互斥（个人配置，持久化） */}
          <div className="flex items-center gap-0.5 bg-neutral-pale rounded-lg p-1 mr-2">
            {LINK_STYLE_OPTIONS.map(({ value, Icon }) => {
              const isActive = linkStyle === value;
              let stateClass = 'text-text-muted hover:text-text-base';
              if (isActive) {
                stateClass = 'bg-white text-black shadow-sm';
              }
              return (
                <button
                  key={value}
                  onClick={() => setLinkStyle(value)}
                  className={`p-1 rounded-md transition-all ${stateClass}`}
                  title={`连接线：${LINK_STYLE_LABELS[value]}`}
                >
                  <Icon size={14} />
                </button>
              );
            })}
          </div>
          <div className="relative">
            <button
              onClick={() => { setIsViewSettingsOpen(!isViewSettingsOpen); setActiveFilterDropdown(null); }}
              className={`p-1.5 rounded-lg transition-all text-text-muted hover:text-text-base hover:bg-neutral-pale ${isViewSettingsOpen ? 'bg-neutral-pale text-text-base' : ''}`}
              title="显示设置"
            >
              <Settings2 size={16} />
            </button>
            {isViewSettingsOpen && (
              <div
                className="absolute top-full mt-2 right-0 w-56 bg-white rounded-lg shadow-xl border border-neutral-pale z-50 p-2 animate-in fade-in zoom-in-95 text-text-base"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="text-xs font-bold text-text-muted px-2 py-1 uppercase">视图设置</div>
                <label className="flex items-center gap-2 px-2 py-2 hover:bg-neutral-pale rounded cursor-pointer">
                  <input type="checkbox" checked={showAvatars} onChange={(e) => setShowAvatars(e.target.checked)} className="rounded border-neutral-pale text-black focus:ring-black" />
                  <span className="text-sm text-text-secondary">显示头像</span>
                </label>
                <div className="flex items-center justify-between px-2 py-1 mt-1">
                  <span className="text-xs font-bold text-text-muted uppercase">显示部门</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setHiddenDeptIds([])}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-pale text-text-secondary hover:bg-black hover:text-white transition-colors"
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      onClick={() => setHiddenDeptIds(schedulableDeptIds)}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-pale text-text-secondary hover:bg-black hover:text-white transition-colors"
                    >
                      清空
                    </button>
                  </div>
                </div>
                {/* 单击切换；按住左键滑过批量刷成起点项的取反值；hover 出「仅看」solo */}
                {schedulableDepts.map((d) => {
                  const isVisible = !hiddenDeptIds.includes(d.id);
                  return (
                    <div
                      key={d.id}
                      className="group/dept flex items-center gap-2 px-2 py-1.5 hover:bg-neutral-pale rounded cursor-pointer select-none"
                      onMouseDown={(e) => {
                        // 阻止文本拖蓝，滑选体验的前提
                        e.preventDefault();
                        paintTargetVisibleRef.current = !isVisible;
                        applyDeptVisible(d.id, !isVisible);
                      }}
                      onMouseEnter={(e) => {
                        if (e.buttons !== 1) {
                          return;
                        }
                        if (paintTargetVisibleRef.current === null) {
                          return;
                        }
                        applyDeptVisible(d.id, paintTargetVisibleRef.current);
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isVisible}
                        readOnly
                        className="pointer-events-none rounded border-neutral-pale text-black focus:ring-black"
                      />
                      <span className="text-sm text-text-secondary flex-1 truncate">{d.nameCn}</span>
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setHiddenDeptIds(schedulableDeptIds.filter((id) => id !== d.id));
                        }}
                        className="hidden group-hover/dept:inline-flex shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-white border border-neutral-light text-text-secondary hover:bg-black hover:text-white hover:border-black transition-colors"
                      >
                        仅看
                      </button>
                    </div>
                  );
                })}
                <div className="my-1 border-t border-neutral-pale" />
                <label className="flex items-center gap-2 px-2 py-2 hover:bg-neutral-pale rounded cursor-pointer">
                  <input type="checkbox" checked={hideEmptyUsers} onChange={(e) => setHideEmptyUsers(e.target.checked)} className="rounded border-neutral-pale text-black focus:ring-black" />
                  <span className="text-sm text-text-secondary">隐藏无排期人员</span>
                </label>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
