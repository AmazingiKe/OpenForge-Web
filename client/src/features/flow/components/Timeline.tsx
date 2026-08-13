import React, { useMemo, useState, useEffect, useRef, useCallback, memo } from 'react';
import { createPortal } from 'react-dom';
import { format, addDays, addHours } from 'date-fns';
import { User, UserRate, Project, DepartmentCategory, type TimelineViewSettingsPref } from '@/shared/types';
import { THEME_CONFIG, parseISO, NON_SCHEDULING_DEPT_IDS } from '@/shared/constants';
import { PREF_KEYS } from '@/shared/constants/preferences';
import { useUserPreference } from '@/shared/hooks/useUserPreference';
import { SYSTEM_PREF_KEYS, TIMELINE_MAX_LANES_DEFAULT } from '@/shared/constants/system';
import { useSystemPreference } from '@/shared/hooks/useSystemPreference';
import { ChevronRight, ChevronDown, Clock, Trash2, Edit, Rows3, CalendarX2, Film } from 'lucide-react';
import { useCategories } from '@/shared/context/CategoryContext';
import api, { generateUUID, type WecomApprovalTimelineItem } from '@/shared/api/client';
import { decodeTaskKey } from '@/shared/utils/taskKey';
import {
  SLOTS_PER_DAY,
  encodeStartFromHalfDay,
  encodeEndFromHalfDay,
  encodeSpanStart,
  encodeSpanEnd,
  decodeSpanStart,
  decodeSpanEnd,
  unitIndex,
  pointFromUnitIndex,
  shiftHalfDayPoint,
  slotToHalfDay,
  type HalfDay,
  type Slot,
} from '@/shared/time';

import type { Task, TimelineProps, TaskFormState, ViewMode } from './timeline/types';
import { TimelineMinimap, type MinimapRow, type MinimapHandle } from './timeline/TimelineMinimap';
import { BASE_TASK_HEIGHT, TASK_GAP, ROW_PADDING, SIDEBAR_WIDTH, BUFFER_DAYS, MINIMAP_GROUP_HEADER_HEIGHT, ZOOM_LIMITS, DEFAULT_TIMELINE_VIEW_SETTINGS, DATE_SCALE_TIERS, TODAY_LINE_WIDTH, HALF_DAY_GUIDE_MIN_COL_WIDTH, HEADER_HEIGHT, ASSET_PANEL_WIDTH } from './timeline/constants';
import { startOfDay, isWeekend, formatLocalISO, diffInDaysRaw, getTaskDuration } from './timeline/utils';
import {
  computeDaysToShow,
  computeDates,
  computeStableTimelineRange,
  computeProcessedRows,
  computeGroupedProcessedRows,
  computeDateScaleTier,
} from './timeline/calculations';
import { tidyPoolLanes } from './timeline/tidyLanes';
import { getProject, getDeptName, getDeptColorDot, getProjectStyles } from './timeline/styleHelpers';
import { useTimelineSelectionBox, type SelectionTarget } from './timeline/hooks/useTimelineSelectionBox';
import { useTimelineHoverCursor } from './timeline/hooks/useTimelineHoverCursor';
import { emitDragDebug, shouldEmitDragDebug } from './timeline/debug';
import { TimelineDateStrip } from './timeline/TimelineDateStrip';
import { SpanAssignDialog } from './timeline/dialogs/SpanAssignDialog';
import type { DateTimeRangeWithHalfDay } from '@/shared/components/date/DateRangeFieldWithHalfDay';
import { TaskFormDialog } from './timeline/dialogs/TaskFormDialog';
import { TaskDeleteDialog, type TaskDeleteMode } from './timeline/dialogs/TaskDeleteDialog';
import { TimelineHeader } from './timeline/TimelineHeader';
import { TimelineRow } from './timeline/TimelineRow';
import { TimelineShelf } from './timeline/TimelineShelf';
import { AssetLibraryPanel } from './timeline/AssetLibraryPanel';
import { useTimelineAssetDrag } from './timeline/hooks/useTimelineAssetDrag';
import { PageLoader } from '@/shared/components/Loading';

export const Timeline = memo<TimelineProps>(({ users, userRates, tasks, projects, currentUserAuthority, startDate: initialStartDate, onUpdateTask, assignableUnits, onAddTimeSpan, onDeleteTask, onRemoveTimeSpan, onSplitTask, onTrimHolidaySpans, soloProjectId, setSoloProjectId }) => {
    const { departmentCategories, taskStatusCategories, getStatusCategory, workKindCategories } = useCategories();
    const [currentStartDate, setCurrentStartDate] = useState(() => {
        // 初始化时让今天居中显示
        const today = startOfDay(initialStartDate);
        const containerWidth = window.innerWidth - SIDEBAR_WIDTH;
        const visibleDays = Math.floor(containerWidth / (60 * 1)); // 默认 zoomLevel = 1
        const centerOffset = Math.floor(visibleDays / 2);
        return addDays(today, -centerOffset);
    });
    const [viewMode, setViewMode] = useState<ViewMode>('user');
    const [selectedStatus, setSelectedStatus] = useState<string | 'ALL'>('ALL');
    // 局部「看全部」：开启时忽略全局当前项目，时间线跨项目展示（复用 soloProjectId=null 路径）
    const [showAllProjects, setShowAllProjects] = useState(false);
    let effectiveSoloProjectId: string | null = soloProjectId;
    if (showAllProjects) {
      effectiveSoloProjectId = null;
    }
    const [activeFilterDropdown, setActiveFilterDropdown] = useState<'project' | 'status' | null>(null);
    const [showMonthPicker, setShowMonthPicker] = useState(false);
    const [pickerYear, setPickerYear] = useState(initialStartDate.getFullYear());
    const [isViewSettingsOpen, setIsViewSettingsOpen] = useState(false);
    // 镜头库抽屉开关（默认收起，绝对定位不挤占主区宽度）
    const [isAssetPanelOpen, setIsAssetPanelOpen] = useState(false);

    const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; taskIds: string[]; mode: TaskDeleteMode }>({
        isOpen: false,
        taskIds: [],
        mode: 'span'
    });

    /** 时间段绑定任务弹窗（添加模式出口）：anchorRowId 为拖拽行（候选排序锚），range 为拖拽预填时间 */
    const [spanAssign, setSpanAssign] = useState<{ isOpen: boolean; anchorRowId: string; range: DateTimeRangeWithHalfDay }>({
        isOpen: false,
        anchorRowId: '',
        range: { start: '', startHalfDay: 'AM', end: '', endHalfDay: 'PM' }
    });

    const defaultWorkKindId = useMemo(() => {
        return workKindCategories.find(k => k.detailTableCode === 'PRODUCTION' && !k.isGroup)?.id || '';
    }, [workKindCategories]);

    // OPTIMIZATION: Default showAvatars to false for better performance
    const [showAvatars, setShowAvatars] = useState(false);
    const [{ hiddenDeptIds }, setHiddenDeptsPref, prefLoading] = useUserPreference(
        PREF_KEYS.TIMELINE_HIDDEN_DEPARTMENTS,
        { hiddenDeptIds: [] },
    );
    // 个人配置聚合：minimap 显隐/位置 + 段间连接线样式
    const [viewSettings, setViewSettings, viewSettingsLoading] = useUserPreference<TimelineViewSettingsPref>(
        PREF_KEYS.TIMELINE_VIEW_SETTINGS,
        DEFAULT_TIMELINE_VIEW_SETTINGS,
    );
    const { minimapVisible, minimapPosition, linkStyle } = viewSettings;
    // 局部 patch：函数式合并，规避 debounce 窗口内多字段连改互相覆盖
    const patchViewSettings = useCallback((patch: Partial<TimelineViewSettingsPref>) => {
        setViewSettings(prev => ({ ...prev, ...patch }));
    }, [setViewSettings]);
    // 系统偏好：单行泳池最大泳道数硬上限（全局，DB 缺省时兜底默认值）
    const [{ maxLanes }] = useSystemPreference(
        SYSTEM_PREF_KEYS.TIMELINE_MAX_LANES,
        { maxLanes: TIMELINE_MAX_LANES_DEFAULT },
    );
    const [hideEmptyUsers, setHideEmptyUsers] = useState(false);
    // WeCom 审批事件开关（默认关闭，点击顶栏按钮开启）
    const [showWecomApprovals, setShowWecomApprovals] = useState(false);
    // WeCom 审批事件数据（从 Forge API 拉取）
    const [wecomApprovalTasks, setWecomApprovalTasks] = useState<Task[]>([]);
    const [viewportWidth, setViewportWidth] = useState(1200);
    // Minimap：命令式 handle ref，避免 scroll 触发 React 重渲染
    const minimapRef = useRef<MinimapHandle>(null);

    const [collapsedDepts, setCollapsedDepts] = useState<Set<string>>(new Set());

    // Global Tooltip State for Dragging (Fixed Position)
    const [dragTooltip, setDragTooltip] = useState<{ x: number; y: number; startDate: Date; endDate: Date } | null>(null);

    useEffect(() => {
        if (typeof window !== "undefined") {
            setViewportWidth(window.innerWidth);
            const handleResize = () => setViewportWidth(window.innerWidth);
            window.addEventListener('resize', handleResize);
            return () => window.removeEventListener('resize', handleResize);
        }
    }, []);


    const [zoomLevel, setZoomLevel] = useState(1);

    // 监听视图切换，自动调整缩放级别
    useEffect(() => {
        if (viewMode === 'project') {
            setZoomLevel(0.15); // 项目视图默认按月显示（宏观视角）
        } else {
            setZoomLevel(1); // 其他视图恢复按天显示
        }
    }, [viewMode]);

    const [verticalZoom, setVerticalZoom] = useState(1);
    const [isSplitMode, setIsSplitMode] = useState(false);
    const [isAddTimeMode, setIsAddTimeMode] = useState(false);
    const [splitHover, setSplitHover] = useState<{ taskId: string; x: number } | null>(null);
    const [dragOffset, setDragOffset] = useState(0);
    const [isPanning, setIsPanning] = useState(false);

    const [ghostTask, setGhostTask] = useState<{ rowId: string; date: Date; left: number; top: number; width: number; height: number } | null>(null);
    const [draftTask, setDraftTask] = useState<{ rowId: string; startDate: Date; duration: number; top?: number } | null>(null);
    const creationStartRef = useRef<{ rowId: string; date: Date; x: number; top: number } | null>(null);

    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const panStartX = useRef<number | null>(null);
    const panStartY = useRef<number | null>(null);
    const panStartOffset = useRef<number>(0);
    const panStartScrollTop = useRef<number>(0);
    const ignoreClickRef = useRef(false);
    const rafRef = useRef<number | null>(null);
    /** 记录最近一次鼠标移动事件，RAF 每帧消费最新输入，避免快速移动时丢帧 */
    const latestMouseMoveEventRef = useRef<MouseEvent | null>(null);
    /** 平移过程中仅存于 ref，不触发 setState；松手时再同步到 dragOffset */
    const panLiveOffsetRef = useRef<number>(0);
    /** 平移层 DOM：pan 时直接改 transform，避免整树重渲染 */
    const panDateStripRef = useRef<HTMLDivElement | null>(null);
    const panGridRef = useRef<HTMLDivElement | null>(null);
    /** 行平移层 DOM 按 rowId 键控：行 memo 跳过重渲时旧 ref 回调仍指向正确行（数组下标会因折叠错位） */
    const panRowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
    /** hover 游标线（平移层内，内容坐标）与日期气泡（fixed 视口坐标），均由 hook ref 直改 */
    const hoverLineRef = useRef<HTMLDivElement | null>(null);
    const hoverBubbleRef = useRef<HTMLDivElement | null>(null);
    /** 拖拽期间自动滚动累积偏移量，用于补偿 currentDragX */
    const autoScrollAccumRef = useRef<number>(0);
    /** 乐观更新待确认标志：防止清空拖拽状态时 useEffect 用旧 tasks 覆盖乐观数据 */
    // 乐观更新计数器：每次乐观更新 +1，每次服务器响应同步 -1
    // 只有计数器归零时才允许 tasks prop 覆盖 optimisticTasks
    const pendingOptimisticRef = useRef(0);
    /** 拖拽调试日志节流 */
    const dragDebugLastTsRef = useRef(0);
    /** 拖拽期间冻结的 daysShift 和 renderStartDate，避免跨列时网格回弹 */
    const frozenDaysShiftRef = useRef<number | null>(null);
    const frozenRenderStartDateRef = useRef<Date | null>(null);
    /** 左侧 resize 状态 */
    const resizingLeftIdRef = useRef<string | null>(null);

    const emitDragDebugWithRef = (stage: string, payload: Record<string, unknown>, force = false) => {
        emitDragDebug(stage, payload, force, dragDebugLastTsRef);
    };
    /**
     * 高频路径短路：mousemove 每帧调用前先判断 throttle，避免无谓的 payload / toISOString 分配
     */
    const shouldEmitDragDebugWithRef = (force = false): boolean =>
        shouldEmitDragDebug(dragDebugLastTsRef, force);

    const [taskModal, setTaskModal] = useState<{
        isOpen: boolean;
        mode: 'create' | 'edit';
        rowId: string | null; // Generic Row ID (User ID or Shot ID)
        date: Date | null;
        taskId?: string;
    }>({ isOpen: false, mode: 'create', rowId: null, date: null });

    const [taskFormData, setTaskFormData] = useState<TaskFormState>({
        projectId: '',
        workKindId: '',
        name: '',
        code: '',
        startDate: '',
        startHalfDay: 'AM',
        endDate: '',
        endHalfDay: 'PM',
        status: 'TODO',
        collaboratorIds: []
    });

    useEffect(() => {
        if (defaultWorkKindId && !taskFormData.workKindId) {
            setTaskFormData(prev => ({ ...prev, workKindId: defaultWorkKindId }));
        }
    }, [defaultWorkKindId]);

    const [optimisticTasks, setOptimisticTasks] = useState<Task[]>(tasks);
    const [draggingTaskId, setDraggingTaskId] = useState<string | null>(null);
    const [resizingTaskId, setResizingTaskId] = useState<string | null>(null);

    // 多选状态
    const [selectedTaskIds, setSelectedTaskIds] = useState<Set<string>>(new Set());
    const draggingSelectionRef = useRef<string[] | null>(null);
    const [resizingLeftTaskId, setResizingLeftTaskId] = useState<string | null>(null);

    const isAnyInteracting = !!(draggingTaskId || resizingTaskId || resizingLeftTaskId);

    const [currentDragX, setCurrentDragX] = useState(0);
    const [currentDragY, setCurrentDragY] = useState(0);

    // 右键上下文菜单状态
    const [contextMenu, setContextMenu] = useState<{ x: number; y: number; taskId: string; taskIds?: string[] } | null>(null);

    // 框选机制：状态机/window 监听/命中全封装在 hook，业务仅注入启动条件/命中目标/容差/回调（机制 vs 策略）
    const selectionBoxApi = useTimelineSelectionBox({
        // 启动：shift + 左键，且未落在任务条上
        shouldStart: useCallback((e: React.MouseEvent) => {
            if (e.button !== 0) return false;
            if (!e.shiftKey) return false;
            if ((e.target as HTMLElement).closest('.group\\/task')) return false;
            return true;
        }, []),
        // 命中目标：容器内所有任务条的 viewport 矩形
        getTargets: useCallback((): SelectionTarget[] => {
            const container = scrollContainerRef.current;
            if (!container) return [];
            const targets: SelectionTarget[] = [];
            container.querySelectorAll('[data-task-bar]').forEach((el) => {
                const id = el.getAttribute('data-task-id');
                if (!id) return;
                const r = el.getBoundingClientRect();
                targets.push({ id, rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom } });
            });
            return targets;
        }, []),
        // 垂直容差：补偿 bar 行内边距盲区，取泳道间隙之半以不串相邻泳道
        verticalTolerance: TASK_GAP / 2,
        onSelectionChange: useCallback((ids: Set<string>) => {
            setSelectedTaskIds(ids);
        }, []),
    });




    // 选择操作（引用稳定：传入 memo 化的 TimelineRow，行比较函数不比较函数 props）
    const handleTaskSelect = useCallback((taskId: string, isMultiSelect: boolean) => {
        setSelectedTaskIds(prev => {
            const next = new Set(prev);
            if (isMultiSelect) {
                // Ctrl/Cmd + 点击：切换选中状态
                if (next.has(taskId)) {
                    next.delete(taskId);
                } else {
                    next.add(taskId);
                }
            } else {
                // 单击：清空其他选中，只选中当前
                next.clear();
                next.add(taskId);
            }
            return next;
        });
    }, []);

    // 清空选中
    const clearSelection = useCallback(() => setSelectedTaskIds(new Set()), []);

    // 右键菜单：点击其他区域关闭
    useEffect(() => {
        const handleClick = () => setContextMenu(null);
        window.addEventListener('click', handleClick);
        return () => window.removeEventListener('click', handleClick);
    }, []);

    // 右键菜单：右击任务条触发（稳定引用，状态从 latestDataRef 读，防 stale closure）
    const handleTaskContextMenu = useCallback((e: React.MouseEvent, task: Task) => {
        e.preventDefault();
        e.stopPropagation();
        const { selectedTaskIds: latestSelectedIds } = latestDataRef.current;
        // 若右键的任务在选中集合中，操作整个选中集合
        const isInSelection = latestSelectedIds.has(task.id);
        let targetTaskIds = [task.id];
        if (isInSelection) {
            targetTaskIds = Array.from(latestSelectedIds);
        }
        setContextMenu({ x: e.clientX, y: e.clientY, taskId: task.id, taskIds: targetTaskIds });
    }, []);

    useEffect(() => {
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setTaskModal(prev => ({ ...prev, isOpen: false }));
                setActiveFilterDropdown(null);
                setShowMonthPicker(false);
                setIsViewSettingsOpen(false);
                setIsSplitMode(false);
                setIsAddTimeMode(false);
                setDraftTask(null);
                setIsAssetPanelOpen(false); // Esc 收回镜头库抽屉
                clearSelection();
            }
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, []);

    // Shortcut Listener
    useEffect(() => {
        const handleShortcuts = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable) {
                return;
            }
            const key = e.key.toLowerCase();

            // Ctrl/Cmd + A：全选
            if ((e.ctrlKey || e.metaKey) && key === 'a') {
                e.preventDefault();
                setSelectedTaskIds(new Set(optimisticTasks.map(t => t.id)));
                return;
            }

            // Delete：移除选中时间段（段语义——任务本体保留）
            if (key === 'delete' && selectedTaskIds.size > 0) {
                e.preventDefault();
                setDeleteModal({ isOpen: true, taskIds: Array.from(selectedTaskIds), mode: 'span' });
                return;
            }

            if (key === 'a') { setIsAddTimeMode(true); setIsSplitMode(false); setDraftTask(null); }
            else if (key === 'c') { setIsSplitMode(true); setIsAddTimeMode(false); setDraftTask(null); }
            else if (key === 'v') { setIsSplitMode(false); setIsAddTimeMode(false); setDraftTask(null); }
        };
        window.addEventListener('keydown', handleShortcuts);
        return () => window.removeEventListener('keydown', handleShortcuts);
    }, [selectedTaskIds, optimisticTasks]);

    // Wheel Zoom Listener
    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container) return;

        const onWheel = (e: WheelEvent) => {
            // Shift + Wheel: Vertical Zoom（纵向行高，限制读 ZOOM_LIMITS）
            if (e.shiftKey) {
                e.preventDefault();
                const { min, max, step } = ZOOM_LIMITS.vertical;
                // 多数浏览器按住 Shift 时会把 deltaY 映射到 deltaX，二者取非零的那个，否则只会单向放大
                const scroll = e.deltaY !== 0 ? e.deltaY : e.deltaX;
                const delta = scroll > 0 ? -step : step;
                setVerticalZoom(prev => Math.max(min, Math.min(max, Number((prev + delta).toFixed(1)))));
            }
            // Alt + Wheel: Horizontal (Time) Zoom（横向时间轴，限制读 ZOOM_LIMITS）
            else if (e.altKey) {
                e.preventDefault();
                const { min, max, step } = ZOOM_LIMITS.horizontal;
                const delta = e.deltaY > 0 ? -step : step;
                setZoomLevel(prev => Math.max(min, Math.min(max, Number((prev + delta).toFixed(2)))));
            }
        };

        // Use passive: false to allow preventDefault
        container.addEventListener('wheel', onWheel, { passive: false });
        return () => container.removeEventListener('wheel', onWheel);
    }, []);

    useEffect(() => {
        if (!draggingTaskId && !resizingTaskId) {
            if (pendingOptimisticRef.current > 0) {
                // 还有未完成的乐观更新，消耗一次计数但不覆盖本地状态
                pendingOptimisticRef.current--;
                return;
            }
            setOptimisticTasks(tasks);
        }
    }, [tasks, draggingTaskId, resizingTaskId]);

    // 拉取 WeCom 审批事件：仅当开关开启时触发，随视窗日期范围变化
    useEffect(() => {
        if (!showWecomApprovals) {
            setWecomApprovalTasks([]);
            return;
        }
        const startDate = format(addDays(currentStartDate, -7), 'yyyy-MM-dd');
        const endDate   = format(addDays(currentStartDate, 120), 'yyyy-MM-dd');

        api.wecomApprovals.getTimeline({ start_date: startDate, end_date: endDate })
            .then((items: WecomApprovalTimelineItem[]) => {
                const mapped: Task[] = items.map((a) => {
                    // 后端已保证 start_time / end_time 有值（fallback 到 apply_time）
                    const startIso = a.start_time ?? '';
                    const endIso   = a.end_time   ?? '';
                    // 计算持续天数（最少 1 天）
                    const durationDays = startIso && endIso
                        ? Math.max(1, Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 86400000))
                        : 1;
                    return {
                        id:                   `wecom-${a.sp_no}`,
                        name:                 a.sp_name,
                        startDate:            startIso,
                        endDate:              endIso || undefined,
                        userId:               a.forge_user_id,
                        projectId:            undefined,
                        status:               'WECOM_APPROVAL',
                        duration:             durationDays,
                        type:                 'wecom-approval' as const,
                        wecomApprovalType:    a.sp_type,
                        wecomApprovalStatus:  a.sp_status,
                    };
                });
                setWecomApprovalTasks(mapped);
            })
            .catch(() => setWecomApprovalTasks([]));
    // currentStartDate 作为视窗锚点，改变时重新拉取
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showWecomApprovals, currentStartDate]);

    const interactionStartRef = useRef<{
        x: number,
        y: number,
        initialDate: Date,
        initialDuration: number,
        initialFeedbackDuration: number,
        hasMoved: boolean
    } | null>(null);

    const draggingIdRef = useRef<string | null>(null);
    const resizingIdRef = useRef<string | null>(null);
    const isPanningRef = useRef(false);
    /** minimap 导航期间守卫标志，防止 scroll handler 双重冲突 */
    const isMinimapNavigatingRef = useRef(false);

    const colWidth = 60 * zoomLevel;
    const currentTaskHeight = BASE_TASK_HEIGHT * verticalZoom;
    const isCompactMode = verticalZoom <= 0.6;
    // 日期刻度档位：列宽驱动语义缩放（day=月+日，week=月+周，month=年+月）
    const dateScaleTier = useMemo(() => computeDateScaleTier(colWidth), [colWidth]);

    /**
     * 清理所有拖动/交互状态
     * 用于：mouseup、窗口失焦、切换标签页等场景
     */
    const cleanupDragState = () => {
        if (rafRef.current) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        latestMouseMoveEventRef.current = null;
        // 取消操作不触发 API，安全归零；防止计数器永久 > 0 导致 UI 不同步
        pendingOptimisticRef.current = 0;
        draggingIdRef.current = null;
        resizingIdRef.current = null;
        resizingLeftIdRef.current = null;
        isPanningRef.current = false;
        interactionStartRef.current = null;
        panStartX.current = null;
        panStartY.current = null;
        autoScrollAccumRef.current = 0;
        creationStartRef.current = null;
        setDraggingTaskId(null);
        setResizingTaskId(null);
        setResizingLeftTaskId(null);
        setCurrentDragX(0);
        setCurrentDragY(0);
        frozenDaysShiftRef.current = null;
        frozenRenderStartDateRef.current = null;
        setIsPanning(false);
        setDragTooltip(null);
        setGhostTask(null);
        setDraftTask(null);
        document.body.style.cursor = '';
    };

    /** pan 时用实时偏移参与渲染，避免重渲染时用旧 state 覆盖 DOM 导致回弹/卡顿 */
    const effectiveOffset = isPanning ? panLiveOffsetRef.current : dragOffset;
    // 拖拽/pan期间使用冻结的基准，避免跨列回弹
    const useFrozenBaseline = !!(draggingTaskId || resizingTaskId || resizingLeftTaskId || isPanning) && frozenDaysShiftRef.current !== null;
    const daysShift = useFrozenBaseline ? frozenDaysShiftRef.current! : -Math.floor(effectiveOffset / colWidth);
    // useMemo 保证引用稳定：裸 addDays 每次 render 产生新 Date，曾导致 dates → timelineStart
    // 身份永变、所有 TimelineRow memo 击穿（任何 setState 全板重渲）
    const renderStartDate = useMemo(() => {
        if (useFrozenBaseline) {
            return frozenRenderStartDateRef.current!;
        }
        return addDays(currentStartDate, daysShift);
    }, [useFrozenBaseline, currentStartDate, daysShift]);
    const renderDragOffset = effectiveOffset + (daysShift * colWidth);

    const daysToShow = useMemo(
        () => computeDaysToShow(viewportWidth, colWidth),
        [viewportWidth, colWidth]
    );

    const dates = useMemo(
        () => computeDates(renderStartDate, daysToShow),
        [renderStartDate, daysToShow]
    );

    const timelineStart = dates[0];

    const stableTimelineRange = useMemo(
        () => computeStableTimelineRange(currentStartDate, daysToShow),
        [currentStartDate, daysToShow]
    );

    const latestDataRef = useRef({
        tasks: optimisticTasks,
        users,
        userRates,
        colWidth,
        currentTaskHeight,
        onUpdateTask,
        dragOffset,
        daysShift,
        renderStartDate,
        renderDragOffset,
        currentStartDate,
        panStartOffset: panStartOffset.current,
        panStartScrollTop: panStartScrollTop.current,
        panStartX: panStartX.current,
        panStartY: panStartY.current,
        isAddTimeMode,
        setTaskModal,
        setTaskFormData,
        setDraftTask,
        projects,
        soloProjectId: effectiveSoloProjectId,
        setDragTooltip,
        scrollContainer: scrollContainerRef.current,
        setDragOffset,
        viewMode,
        setSelectedTaskIds,
        // —— 行级 handler 稳定化（useCallback([])）后统一从此处读取，杜绝 stale closure ——
        dates,
        timelineStart,
        isCompactMode,
        ghostTask,
        selectedTaskIds,
        isSplitMode,
        isPanning,
        draggingTaskId,
        resizingTaskId,
        resizingLeftTaskId,
        departmentCategories,
        onSplitTask,
        setSpanAssign,
        setGhostTask,
        setContextMenu,
        setSplitHover,
    });

    useEffect(() => {
        latestDataRef.current = {
            tasks: optimisticTasks,
            users,
            userRates,
            colWidth,
            currentTaskHeight,
            onUpdateTask,
            dragOffset,
            daysShift,
            renderStartDate,
            renderDragOffset,
            currentStartDate,
            panStartOffset: panStartOffset.current,
            panStartScrollTop: panStartScrollTop.current,
            panStartX: panStartX.current,
            panStartY: panStartY.current,
            isAddTimeMode,
            setTaskModal,
            setTaskFormData,
            setDraftTask,
            projects,
            soloProjectId: effectiveSoloProjectId,
            setDragTooltip,
            scrollContainer: scrollContainerRef.current,
            setDragOffset,
            viewMode,
            setSelectedTaskIds,
            dates,
            timelineStart,
            isCompactMode,
            ghostTask,
            selectedTaskIds,
            isSplitMode,
            isPanning,
            draggingTaskId,
            resizingTaskId,
            resizingLeftTaskId,
            departmentCategories,
            onSplitTask,
            setSpanAssign,
            setGhostTask,
            setContextMenu,
            setSplitHover,
        };
    });

    // 合并普通任务与 WeCom 审批事件（wecom 不参与拖拽/编辑，只读）
    const displayTasks = useMemo(
        () => showWecomApprovals ? [...optimisticTasks, ...wecomApprovalTasks] : optimisticTasks,
        [optimisticTasks, wecomApprovalTasks, showWecomApprovals]
    );

    const processedRows = useMemo(
        () => {
            // 偏好（隐藏部门）未就绪前不产出行：避免先全量渲染再过滤的闪屏与白渲染
            if (prefLoading) {
                return [];
            }
            return computeProcessedRows({
                optimisticTasks: displayTasks,
                users,
                projects,
                soloProjectId: effectiveSoloProjectId,
                selectedStatus,
                viewMode,
                isCompactMode,
                currentTaskHeight,
                stableTimelineRange,
                departmentCategories,
                hiddenDeptIds,
                hideEmptyUsers,
                maxLanes,
            });
        },
        [
            prefLoading,
            users,
            displayTasks,
            effectiveSoloProjectId,
            projects,
            selectedStatus,
            isCompactMode,
            stableTimelineRange.start,
            stableTimelineRange.end,
            viewMode,
            currentTaskHeight,
            departmentCategories,
            hiddenDeptIds,
            hideEmptyUsers,
            maxLanes,
        ]
    );

    const groupedProcessedRows = useMemo(
        () =>
            computeGroupedProcessedRows({
                processedRows,
                viewMode,
                departmentCategories,
            }),
        [processedRows, viewMode, departmentCategories]
    );

    // 镜头库 → 时间线 拖放排期（机制 hook，落点写入复用 onAddTimeSpan）
    const assetDrag = useTimelineAssetDrag({
        getContext: useCallback(() => {
            const d = latestDataRef.current;
            return {
                colWidth: d.colWidth,
                renderDragOffset: d.renderDragOffset,
                dates: d.dates,
                timelineStart: d.timelineStart,
                currentTaskHeight: d.currentTaskHeight,
            };
        }, []),
        setGhost: setGhostTask,
        onDrop: useCallback((unitId: string, startAt: string, endAt: string) => {
            onAddTimeSpan?.(unitId, { startAt, endAt });
        }, [onAddTimeSpan]),
    });

    // 整理选中泳道：逐泳池压实归一 + 避让未选条，复用拖拽的乐观+撤销链路
    const handleTidySelectedLanes = useCallback(() => {
        if (!onUpdateTask || selectedTaskIds.size === 0) return;

        // 逐行（泳池）计算变更，selectedTaskIds 跨泳池也各自归一
        const changeLaneById = new Map<string, number>();
        processedRows.forEach((row) => {
            const changes = tidyPoolLanes(row.tasks, selectedTaskIds, maxLanes);
            changes.forEach((c) => changeLaneById.set(c.id, c.newLane));
        });
        if (changeLaneById.size === 0) return;

        // 乐观更新：一次 setState 批量改 laneIndex，无中间态闪烁
        setOptimisticTasks((prev) =>
            prev.map((t) => {
                const newLane = changeLaneById.get(t.id);
                if (newLane === undefined) return t;
                return { ...t, laneIndex: newLane };
            })
        );
        // 计数器匹配 API 调用次数：每条各调一次 onUpdateTask → 各触发一次 getAll
        pendingOptimisticRef.current += changeLaneById.size;

        // 逐条提交（与拖拽单任务路径一致，各自进 undo 栈）
        const taskById = new Map<string, Task>(
            processedRows.flatMap((row) => row.tasks).map((t): [string, Task] => [t.id, t])
        );
        changeLaneById.forEach((newLane, id) => {
            const task = taskById.get(id);
            if (!task) return;
            onUpdateTask({ ...task, laneIndex: newLane });
        });

        clearSelection();
    }, [onUpdateTask, selectedTaskIds, processedRows, maxLanes]);

    /** Minimap 用：可见行列表（含 Y 偏移）及总内容高度 */
    const { minimapRows, minimapTotalContentHeight } = useMemo(() => {
        const rows: MinimapRow[] = [];
        let y = 0;
        (Object.entries(groupedProcessedRows) as [string, typeof processedRows][]).forEach(([groupId, groupRows]) => {
            // 部门视图有分组头部
            if (viewMode === 'user') y += MINIMAP_GROUP_HEADER_HEIGHT;
            const isCollapsed = collapsedDepts.has(groupId) && viewMode === 'user';
            if (!isCollapsed) {
                groupRows.forEach(row => {
                    rows.push({ row, y });
                    y += row.rowHeight;
                });
            }
        });
        return { minimapRows: rows, minimapTotalContentHeight: y };
    }, [groupedProcessedRows, collapsedDepts, viewMode]);

    const toggleDept = (deptId: string) => {
        const newSet = new Set(collapsedDepts);
        if (newSet.has(deptId)) newSet.delete(deptId);
        else newSet.add(deptId);
        setCollapsedDepts(newSet);
    };

    const toggleFilter = (name: 'project' | 'status') => {
        if (activeFilterDropdown === name) {
            setActiveFilterDropdown(null);
        } else {
            setActiveFilterDropdown(name);
            setIsViewSettingsOpen(false);
        }
    };

    const handleRowMouseDown = useCallback((e: React.MouseEvent, rowId: string, laneCount: number) => {
        const {
            isAddTimeMode: latestIsAddTimeMode,
            colWidth: latestColWidth,
            renderDragOffset: latestRenderDragOffset,
            isCompactMode: latestIsCompactMode,
            currentTaskHeight: latestTaskHeight,
            dates: latestDates,
        } = latestDataRef.current;
        if (latestIsAddTimeMode) {
            e.stopPropagation();
            e.preventDefault();

            const rect = e.currentTarget.getBoundingClientRect();
            const clickX = e.clientX - rect.left;
            const clickY = e.clientY - rect.top;

            const visualOffset = -(BUFFER_DAYS * latestColWidth) + latestRenderDragOffset;
            const pixelOffsetFromStart = clickX - visualOffset;

            // 按半天单位对齐（0.5天）
            const halfDayIndex = Math.round((pixelOffsetFromStart / latestColWidth) * 2);
            const dateIndex = Math.floor(halfDayIndex / 2);
            const isAfternoon = halfDayIndex % 2 === 1;

            let top = ROW_PADDING;
            if (!latestIsCompactMode) {
                const rawLaneIndex = Math.floor((clickY - ROW_PADDING) / (latestTaskHeight + TASK_GAP));
                const laneIndex = Math.max(0, rawLaneIndex);

                top = ROW_PADDING + (laneIndex * (latestTaskHeight + TASK_GAP));
            } else {
                top = (36 - 12) / 2;
            }

            if (dateIndex >= 0 && dateIndex < latestDates.length) {
                const date = new Date(latestDates[dateIndex]);
                // 根据半天位置设置时间（上午 00:00，下午 12:00）
                date.setHours(isAfternoon ? 12 : 0, 0, 0, 0);
                creationStartRef.current = { rowId, date, x: e.clientX, top };
                setDraftTask({ rowId, startDate: date, duration: 0.5, top });
            }
            return;
        }
    }, []);

    const handleRowMouseMove = useCallback((e: React.MouseEvent, rowId: string, laneCount: number) => {
        const {
            isAddTimeMode: latestIsAddTimeMode,
            isPanning: latestIsPanning,
            draggingTaskId: latestDraggingId,
            resizingTaskId: latestResizingId,
            isSplitMode: latestIsSplitMode,
            ghostTask: latestGhostTask,
            colWidth: latestColWidth,
            renderDragOffset: latestRenderDragOffset,
            dates: latestDates,
            timelineStart: latestTimelineStart,
            isCompactMode: latestIsCompactMode,
            currentTaskHeight: latestTaskHeight,
        } = latestDataRef.current;
        if (!latestIsAddTimeMode || latestIsPanning || latestDraggingId || latestResizingId || latestIsSplitMode || creationStartRef.current) {
            if (latestGhostTask) setGhostTask(null);
            return;
        }

        const rect = e.currentTarget.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;
        const visualOffset = -(BUFFER_DAYS * latestColWidth) + latestRenderDragOffset;
        const pixelOffsetFromStart = clickX - visualOffset;

        // 按半天单位对齐（0.5天）
        const halfDayIndex = Math.round((pixelOffsetFromStart / latestColWidth) * 2);
        const dateIndex = Math.floor(halfDayIndex / 2);
        const isAfternoon = halfDayIndex % 2 === 1;

        if (dateIndex >= 0 && dateIndex < latestDates.length) {
            const date = new Date(latestDates[dateIndex]);
            // 根据半天位置设置时间（上午 00:00，下午 12:00）
            date.setHours(isAfternoon ? 12 : 0, 0, 0, 0);

            const relativeLeft = diffInDaysRaw(date, latestTimelineStart) * latestColWidth;
            let top = ROW_PADDING;
            let height = latestTaskHeight;

            if (latestIsCompactMode) {
                top = (36 - 12) / 2;
                height = 12;
            } else {
                const rawLaneIndex = Math.floor((clickY - ROW_PADDING) / (latestTaskHeight + TASK_GAP));
                const laneIndex = Math.max(0, rawLaneIndex);

                top = ROW_PADDING + (laneIndex * (latestTaskHeight + TASK_GAP));
            }

            if (
                !latestGhostTask ||
                latestGhostTask.rowId !== rowId ||
                latestGhostTask.date.getTime() !== date.getTime() ||
                Math.abs(latestGhostTask.top - top) > 1
            ) {
                setGhostTask({ rowId, date, left: relativeLeft, top, width: latestColWidth / 2, height });
            }
        } else {
            if (latestGhostTask) setGhostTask(null);
        }
    }, []);

    const handleRowMouseLeave = useCallback(() => {
        setGhostTask(null);
    }, []);

    const handleTaskMouseDown = useCallback((e: React.MouseEvent, task: Task, type: 'move' | 'resize' | 'resize-left') => {
        const {
            selectedTaskIds: latestSelectedIds,
            daysShift: latestDaysShift,
            renderStartDate: latestRenderStartDate,
            colWidth: latestColWidth,
            dragOffset: latestDragOffset,
            renderDragOffset: latestRenderDragOffset,
            timelineStart: latestTimelineStart,
        } = latestDataRef.current;
        e.preventDefault();
        e.stopPropagation();
        ignoreClickRef.current = false;

        // 如果拖动的任务在选中集合中，则拖动整个选中集合
        const isDraggingSelection = type === 'move' && latestSelectedIds.has(task.id) && latestSelectedIds.size > 1;

        if (isDraggingSelection) {
            // 批量拖动逻辑
            draggingIdRef.current = task.id;  // 主拖动任务
            draggingSelectionRef.current = Array.from(latestSelectedIds);  // 选中集合
        } else {
            // 单任务拖动逻辑
            if (type === 'move') draggingIdRef.current = task.id;
            if (type === 'resize') resizingIdRef.current = task.id;
            if (type === 'resize-left') resizingLeftIdRef.current = task.id;
        }

        setCurrentDragX(0);
        setCurrentDragY(0);
        autoScrollAccumRef.current = 0;
        // 冻结当前基准，避免拖拽期间跨列导致网格回弹
        frozenDaysShiftRef.current = latestDaysShift;
        frozenRenderStartDateRef.current = latestRenderStartDate;
        emitDragDebugWithRef('drag_start', {
            taskId: task.id,
            action: type,
            isDraggingSelection,
            selectionCount: isDraggingSelection ? latestSelectedIds.size : 1,
            clientX: e.clientX,
            clientY: e.clientY,
            colWidth: latestColWidth,
            dragOffset: latestDragOffset,
            daysShift: latestDaysShift,
            renderDragOffset: latestRenderDragOffset,
            timelineStartISO: latestTimelineStart.toISOString(),
            frozenDaysShift: frozenDaysShiftRef.current,
            frozenRenderStartDateISO: frozenRenderStartDateRef.current?.toISOString()
        }, true);

        const rawDate = parseISO(task.startDate);
        // 规范化到最近的半天（00:00 或 12:00）
        const hours = rawDate.getHours();
        const initialDate = new Date(rawDate);
        if (hours < 6) {
            initialDate.setHours(0, 0, 0, 0);
        } else if (hours < 18) {
            initialDate.setHours(12, 0, 0, 0);
        } else {
            initialDate.setHours(0, 0, 0, 0);
            initialDate.setDate(initialDate.getDate() + 1);
        }
        const taskDuration = getTaskDuration(task);

        setDragTooltip({
            x: e.clientX,
            y: e.clientY - 40,
            startDate: initialDate,
            endDate: addHours(initialDate, taskDuration * 24),
        });

        interactionStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            initialDate,
            initialDuration: taskDuration,
            initialFeedbackDuration: task.abnormalDuration || 0,
            hasMoved: false
        };
        document.body.style.cursor = type === 'move' ? 'grabbing' : 'col-resize';
        setGhostTask(null);
    }, []);

    const handleTaskMouseEnter = useCallback((e: React.MouseEvent, task: Task) => {
        // 预留 hover 行为入口：当前无副作用，固化为稳定引用避免行重渲
    }, []);

    const handleTaskMouseLeave = useCallback(() => {
        if (latestDataRef.current.isSplitMode) setSplitHover(null);
    }, []);

    // 切割时间条：只负责「算切点 + 解析复合身份」，落库/撤销/乐观全交 onSplitTask（机制下沉 FlowProvider）
    const handleSplitTask = useCallback((task: Task, e: React.MouseEvent) => {
        const { onSplitTask: latestOnSplitTask, colWidth: latestColWidth } = latestDataRef.current;
        e.stopPropagation();
        if (!latestOnSplitTask) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const taskDuration = getTaskDuration(task);
        const splitDayOffset = Math.round((clickX / latestColWidth) * 2) / 2;

        // 边界保护：距离边缘太近则忽略
        if (splitDayOffset <= 0.2 || splitDayOffset >= taskDuration - 0.2) return;

        // 切点 = 起始单元平移 N 个半天单元，编码为右半段的标准起点暗号（ADR-0014）
        const splitUnitOffset = Math.round(splitDayOffset * SLOTS_PER_DAY);
        const splitPoint = shiftHalfDayPoint(decodeSpanStart(task.startDate), splitUnitOffset);

        // 复合身份解析：切的是「时间条」，落到同一 unit 下的 span（不新增任务、不改名）
        const decoded = decodeTaskKey(task.id);
        let unitId = decoded.unitId;
        if (task.unitId) unitId = task.unitId;
        let spanId = decoded.spanId;
        if (task.spanId) spanId = task.spanId;
        if (!spanId) return; // 占位条（无段）不可切

        // 行号：两段落同一行，取当前渲染行作确定值（绝不传 null）
        let rowIndex = 0;
        if (task.laneIndex !== undefined) rowIndex = task.laneIndex;

        latestOnSplitTask(unitId, spanId, encodeSpanStart(splitPoint.date, splitPoint.slot), rowIndex);
    }, []);

    const handleCanvasMouseDown = (e: React.MouseEvent) => {
        if (isAddTimeMode) return;
        if ((e.target as HTMLElement).closest('.group\\/task')) return;

        if (e.button === 0) {
            // Shift + 左键：交给框选 hook（机制）接管；返回 true 表示已进入框选流程
            if (selectionBoxApi.onMouseDown(e, selectedTaskIds)) {
                // 框选路径必须忽略后续 click：浏览器在小幅拖动后会补派 click，
                // 若不拦截会触发 handleRowClick 的 clearSelection，导致刚框选的结果被清空
                ignoreClickRef.current = true;
                return;
            }

            // 左键（无 Shift）：平移画布
            // 注意：此处不预设 ignoreClickRef，纯点击（未拖动）需保留 click 以触发取消选择；
            // 真正发生拖动时由 mousemove(:1279 阈值判定) 置 ignoreClickRef，届时才忽略 click
            e.preventDefault();
            isPanningRef.current = true;
            setIsPanning(true);

            panStartX.current = e.clientX;
            panStartY.current = e.clientY;
            panStartOffset.current = dragOffset;
            panLiveOffsetRef.current = dragOffset;
            // 冻结当前基准，避免 pan 期间跨列导致网格回弹
            frozenDaysShiftRef.current = daysShift;
            frozenRenderStartDateRef.current = renderStartDate;
            if (scrollContainerRef.current) {
                panStartScrollTop.current = scrollContainerRef.current.scrollTop;
            }
            document.body.style.cursor = 'grab';
            setGhostTask(null);
        }
        // 右键：由浏览器处理（显示默认右键菜单）
    };

    const handleRowClick = useCallback((e: React.MouseEvent, rowId: string, laneCount: number) => {
        const {
            isPanning: latestIsPanning,
            isSplitMode: latestIsSplitMode,
            isAddTimeMode: latestIsAddTimeMode,
            isCompactMode: latestIsCompactMode,
            selectedTaskIds: latestSelectedIds,
            colWidth: latestColWidth,
            renderDragOffset: latestRenderDragOffset,
            dates: latestDates,
        } = latestDataRef.current;
        if (latestIsPanning || ignoreClickRef.current || latestIsSplitMode || latestIsAddTimeMode || latestIsCompactMode) {
            ignoreClickRef.current = false;
            return;
        }

        // 非添加模式下，点击空白只清空选择，不打开新建面板
        if (!latestIsAddTimeMode) {
            if (latestSelectedIds.size > 0) clearSelection();
            return;
        }

        // 添加模式下，若已有选中任务，点击空白只清空选择
        if (latestSelectedIds.size > 0) {
            clearSelection();
            return;
        }

        const rect = e.currentTarget.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const visualOffset = -(BUFFER_DAYS * latestColWidth) + latestRenderDragOffset;
        const pixelOffsetFromStart = clickX - visualOffset;

        // 按半天单位对齐（0.5天）
        const halfDayIndex = Math.round((pixelOffsetFromStart / latestColWidth) * 2);
        const dateIndex = Math.floor(halfDayIndex / 2);
        const isAfternoon = halfDayIndex % 2 === 1;

        if (dateIndex >= 0 && dateIndex < latestDates.length) {
            const date = new Date(latestDates[dateIndex]);
            // 根据半天位置设置时间（上午 00:00，下午 12:00）
            date.setHours(isAfternoon ? 12 : 0, 0, 0, 0);

            const defaultStartDate = formatLocalISO(date).slice(0, 10);
            // 默认半天：点击上午则当天上午~下午；点击下午则当天下午~次日上午
            const endDate = isAfternoon ? addDays(date, 1) : date;
            const defaultEndDate = formatLocalISO(endDate).slice(0, 10);
            let defaultEndHalfDay: 'AM' | 'PM' = 'PM';
            if (isAfternoon) {
                defaultEndHalfDay = 'AM';
            }
            let startHalfDay: 'AM' | 'PM' = 'AM';
            if (isAfternoon) {
                startHalfDay = 'PM';
            }

            // 单击创建 = 时间段绑定任务（ADR-0009 v2：时间线不建任务）
            setSpanAssign({
                isOpen: true,
                anchorRowId: rowId,
                range: {
                    start: defaultStartDate,
                    startHalfDay,
                    end: defaultEndDate,
                    endHalfDay: defaultEndHalfDay,
                },
            });
        }
    }, [clearSelection]);

    /** RHF + Zod 校验通过后由 TaskFormDialog 触发（仅编辑模式；创建走 SpanAssignDialog 绑定任务） */
    const handleSubmitTask = (values: TaskFormState) => {
        if (!onUpdateTask) return;
        const existingTask = optimisticTasks.find(
            (t) => t.code === values.code && t.projectId === values.projectId,
        );
        const targetShotId = existingTask ? existingTask.shotId : generateUUID();

        // 半天 → 存储时刻：一律走 shared/time codec 标准编码（ADR-0014，旧本地无 Z 编码废除）
        let startDateTime = '';
        if (values.startDate) {
            startDateTime = encodeStartFromHalfDay(values.startDate, values.startHalfDay);
        }
        let endDateTime = '';
        if (values.endDate) {
            endDateTime = encodeEndFromHalfDay(values.endDate, values.endHalfDay);
        }

        if (!taskModal.taskId) return;
        const originalTask = tasks.find((t) => t.id === taskModal.taskId);
        if (!originalTask) return;
        const finalShotId =
            originalTask.code !== values.code ? targetShotId : originalTask.shotId;
        const updatedTask: Task = {
            ...originalTask,
            projectId: values.projectId,
            workKindId: values.workKindId,
            name: values.name,
            code: values.code,
            shotId: finalShotId,
            startDate: startDateTime,
            endDate: endDateTime,
            status: values.status,
            collaboratorIds: values.collaboratorIds,
        };
        onUpdateTask(updatedTask);
        setTaskModal({ ...taskModal, isOpen: false });
    };

    const openEditModal = (taskId: string) => {
        if (isSplitMode || isCompactMode) return;
        const task = tasks.find(t => t.id === taskId);
        if (!task) return;

        // 回填编辑器初值：经唯一 codec 解码，日期与半天必然一致（ADR-0014）
        let startDate = '';
        let startHalfDay: HalfDay = 'AM';
        if (task.startDate) {
            const startPoint = decodeSpanStart(task.startDate);
            startDate = startPoint.date;
            startHalfDay = slotToHalfDay(startPoint.slot);
        }
        let endDate = '';
        let endHalfDay: HalfDay = 'PM';
        if (task.endDate) {
            const endPoint = decodeSpanEnd(task.endDate);
            endDate = endPoint.date;
            endHalfDay = slotToHalfDay(endPoint.slot);
        } else if (task.startDate) {
            endDate = startDate;
            endHalfDay = 'PM';
        }

        setTaskFormData({
            projectId: task.projectId || '',
            workKindId: task.workKindId || defaultWorkKindId,
            name: task.name,
            code: task.code || '',
            startDate: startDate,
            startHalfDay: startHalfDay,
            endDate: endDate,
            endHalfDay: endHalfDay,
            status: task.status,
            collaboratorIds: task.collaboratorIds || []
        });
        setTaskModal({
            isOpen: true,
            mode: 'edit',
            rowId: task.userId || task.parentId || null,
            date: task.startDate ? parseISO(task.startDate) : new Date(),
            taskId: task.id
        });
    };

    const existingCodes = useMemo(() => {
        if (!taskFormData.projectId) return [];
        const codesSet = new Set<string>();
        tasks.filter(t => t.projectId === taskFormData.projectId).forEach(t => {
            const code = t.code || t.name;
            if (code) codesSet.add(code);
        });
        return Array.from(codesSet).map(code => ({ code }));
    }, [tasks, taskFormData.projectId]);


    useEffect(() => {
        const finishOrScheduleNextFrame = () => {
            if (latestMouseMoveEventRef.current) {
                rafRef.current = requestAnimationFrame(processLatestMouseMove);
            } else {
                rafRef.current = null;
            }
        };

        const processLatestMouseMove = () => {
            const e = latestMouseMoveEventRef.current;
            latestMouseMoveEventRef.current = null;
            if (!e) {
                rafRef.current = null;
                return;
            }

                const {
                    colWidth, tasks, users, userRates, onUpdateTask, renderStartDate, renderDragOffset,
                    panStartX, panStartY, panStartOffset, panStartScrollTop, isAddTimeMode,
                    setDraftTask, setDragTooltip, scrollContainer, setDragOffset, viewMode
                } = latestDataRef.current;

                if (isAddTimeMode && creationStartRef.current) {
                    const deltaX = e.clientX - creationStartRef.current.x;
                    // 按半天（0.5天）单位拉动，与时间轴拖拽逻辑保持一致
                    const daysDragged = Math.round((deltaX / colWidth) * 2) / 2;
                    const duration = Math.max(0.5, 0.5 + daysDragged);

                    setDraftTask({
                        rowId: creationStartRef.current.rowId,
                        startDate: creationStartRef.current.date,
                        duration,
                        top: creationStartRef.current.top
                    });
                    finishOrScheduleNextFrame();
                    return;
                }

                if (draggingIdRef.current && interactionStartRef.current) {
                    // console.log('[TimelineDragTest] drag_move branch entered');
                    const deltaX = Math.abs(e.clientX - interactionStartRef.current.x);
                    const deltaY = Math.abs(e.clientY - interactionStartRef.current.y);

                    if (deltaX > 3 || deltaY > 3) {
                        // 只在首次跨阈值时设置，后续每帧 dispatch 无意义且增加调度开销
                        if (!interactionStartRef.current.hasMoved) {
                            interactionStartRef.current.hasMoved = true;
                            ignoreClickRef.current = true;
                            setDraggingTaskId(draggingIdRef.current);
                        }
                    }

                    const moveDeltaX = e.clientX - interactionStartRef.current.x;
                    const moveDeltaY = e.clientY - interactionStartRef.current.y;
                    // console.log('[TimelineDragTest] calling emitDragDebug drag_move');

                    // Auto Scroll —— 先计算滚动，再用累积值补偿拖拽偏移
                    const edgeThreshold = 100;
                    const scrollSpeed = 20;
                    let autoScrollDelta = 0;
                    if (e.clientX < edgeThreshold) {
                        setDragOffset(prev => prev + scrollSpeed);
                        autoScrollAccumRef.current += scrollSpeed;
                        autoScrollDelta = scrollSpeed;
                    } else if (e.clientX > window.innerWidth - edgeThreshold) {
                        setDragOffset(prev => prev - scrollSpeed);
                        autoScrollAccumRef.current -= scrollSpeed;
                        autoScrollDelta = -scrollSpeed;
                    }

                    // 总偏移 = 鼠标差值 + 自动滚动累积补偿
                    const totalDeltaX = moveDeltaX + autoScrollAccumRef.current;
                    const prevOffset = latestDataRef.current.dragOffset;
                    const nextOffset = prevOffset + autoScrollDelta;
                    const prevDaysShift = -Math.floor(prevOffset / colWidth);
                    const nextDaysShift = -Math.floor(nextOffset / colWidth);
                    const crossedColumnBoundary = prevDaysShift !== nextDaysShift;

                    // 边界限制：仅作防御性上限（防数值溢出），不裁剪视觉跟手
                    // 旧实现按 BUFFER_DAYS * colWidth * 0.8 ≈ 480~960px 裁剪，导致鼠标
                    // 拖远后任务条停在边界、与鼠标脱节；落点 onMouseUp 用真实鼠标差计算
                    // 故视觉与落点逻辑解耦，clamp 放宽到 viewport 量级
                    const maxDragOffsetX = Math.max(window.innerWidth, 2000) * 4;
                    const maxDragOffsetY = Math.max(window.innerHeight, 1000) * 4;
                    const clampedDeltaX = Math.max(-maxDragOffsetX, Math.min(maxDragOffsetX, totalDeltaX));
                    const clampedDeltaY = Math.max(-maxDragOffsetY, Math.min(maxDragOffsetY, moveDeltaY));

                    // 对水平偏移应用吸附计算（用于 Tooltip 显示预期落点），但拖拽本身保持平滑
                    const daysShift = Math.round(clampedDeltaX / (colWidth * 0.5)) * 0.5;
                    const tooltipDate = addHours(interactionStartRef.current.initialDate, daysShift * 24);

                    setDragTooltip({
                        x: e.clientX,
                        y: e.clientY - 40,
                        startDate: tooltipDate,
                        endDate: addHours(tooltipDate, interactionStartRef.current.initialDuration * 24),
                    });

                    // 使用限制后的值实现平滑拖动，任务条始终跟紧鼠标光标
                    setCurrentDragX(clampedDeltaX);
                    setCurrentDragY(clampedDeltaY);
                    // 仅在 throttle 窗口允许的帧才构建 payload，省掉 toISOString 等无谓分配
                    if (shouldEmitDragDebugWithRef()) {
                        emitDragDebugWithRef('drag_move', {
                            taskId: draggingIdRef.current,
                            clientX: e.clientX,
                            clientY: e.clientY,
                            moveDeltaX,
                            moveDeltaY,
                            autoScrollDelta,
                            autoScrollAccum: autoScrollAccumRef.current,
                            totalDeltaX,
                            clampedDeltaX,
                            clampedDeltaY,
                            colWidth,
                            dragOffsetBefore: prevOffset,
                            dragOffsetAfterPredicted: nextOffset,
                            daysShiftBefore: prevDaysShift,
                            daysShiftAfterPredicted: nextDaysShift,
                            crossedColumnBoundary,
                            renderDragOffset: latestDataRef.current.renderDragOffset,
                            useFrozenBaseline:
                                !!(draggingIdRef.current || resizingIdRef.current) && frozenDaysShiftRef.current !== null,
                            frozenDaysShift: frozenDaysShiftRef.current,
                            frozenRenderStartDateISO: frozenRenderStartDateRef.current?.toISOString(),
                            currentDaysShift: latestDataRef.current.daysShift,
                            currentRenderStartDateISO: latestDataRef.current.renderStartDate.toISOString(),
                        });
                    }

                    if (scrollContainer) {
                        if (e.clientY < 150) scrollContainer.scrollTop -= scrollSpeed;
                        else if (e.clientY > window.innerHeight - edgeThreshold) scrollContainer.scrollTop += scrollSpeed;
                    }
                    finishOrScheduleNextFrame();
                    return;
                }

                if (resizingIdRef.current && interactionStartRef.current) {
                    const deltaX = Math.abs(e.clientX - interactionStartRef.current.x);
                    if (deltaX > 3) {
                        if (!interactionStartRef.current.hasMoved) {
                            interactionStartRef.current.hasMoved = true;
                            ignoreClickRef.current = true;
                            setResizingTaskId(resizingIdRef.current);
                        }
                    }
                    const moveDeltaX = e.clientX - interactionStartRef.current.x;
                    // 对 resize 操作应用吸附
                    const snappedDeltaDays = Math.round(moveDeltaX / (colWidth * 0.5)) * 0.5;
                    const snappedDeltaX = snappedDeltaDays * colWidth;

                    // 视觉跟手：放宽到 viewport 量级，避免任务条在屏幕中停止跟随
                    const maxDragOffsetX = Math.max(window.innerWidth, 2000) * 4;
                    const clampedDeltaX = Math.max(-maxDragOffsetX, Math.min(maxDragOffsetX, snappedDeltaX));

                    setCurrentDragX(clampedDeltaX);
                    finishOrScheduleNextFrame();
                    return;
                }

                if (resizingLeftIdRef.current && interactionStartRef.current) {
                    const deltaX = Math.abs(e.clientX - interactionStartRef.current.x);
                    if (deltaX > 3) {
                        if (!interactionStartRef.current.hasMoved) {
                            interactionStartRef.current.hasMoved = true;
                            ignoreClickRef.current = true;
                            setResizingLeftTaskId(resizingLeftIdRef.current);
                        }
                    }
                    const moveDeltaX = e.clientX - interactionStartRef.current.x;
                    const snappedDeltaDays = Math.round(moveDeltaX / (colWidth * 0.5)) * 0.5;
                    const snappedDeltaX = snappedDeltaDays * colWidth;

                    const maxDragOffsetX = Math.max(window.innerWidth, 2000) * 4;
                    const clampedDeltaX = Math.max(-maxDragOffsetX, Math.min(maxDragOffsetX, snappedDeltaX));

                    setCurrentDragX(clampedDeltaX);
                    finishOrScheduleNextFrame();
                    return;
                }

                if (isPanningRef.current && panStartX !== null && panStartY !== null) {
                    const deltaX = e.clientX - panStartX;
                    const deltaY = e.clientY - panStartY;
                    if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) ignoreClickRef.current = true;
                    const liveDragOffset = panStartOffset + deltaX;
                    panLiveOffsetRef.current = liveDragOffset;
                    const cw = latestDataRef.current.colWidth;
                    // 使用冻结的daysShift，避免跨列回弹
                    const frozenDaysShift = frozenDaysShiftRef.current ?? 0;
                    const renderDragOffset = liveDragOffset + frozenDaysShift * cw;
                    const transformStr = `translateX(${-(BUFFER_DAYS * cw) + renderDragOffset}px)`;
                    if (panDateStripRef.current) {
                        panDateStripRef.current.style.transform = transformStr;
                        panDateStripRef.current.style.transition = 'none';
                    }
                    if (panGridRef.current) {
                        panGridRef.current.style.transform = transformStr;
                        panGridRef.current.style.transition = 'none';
                    }
                    panRowRefs.current.forEach((el) => {
                        if (el) {
                            el.style.transform = transformStr;
                            el.style.transition = 'none';
                        }
                    });
                    if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = panStartScrollTop - deltaY;
                    // 平移期间直接更新 minimap 视窗（绕过 React 渲染链）
                    const panVpLeft = BUFFER_DAYS * cw - renderDragOffset;
                    const panScrollTop = panStartScrollTop - deltaY;
                    minimapRef.current?.updateViewport(panVpLeft, panScrollTop);
                }
                finishOrScheduleNextFrame();
        };

        const handleMouseMove = (e: MouseEvent) => {
            latestMouseMoveEventRef.current = e;
            if (rafRef.current) return;
            rafRef.current = requestAnimationFrame(processLatestMouseMove);
        };

        const handleMouseUp = (e: MouseEvent) => {
            if (rafRef.current) {
                cancelAnimationFrame(rafRef.current);
                rafRef.current = null;
            }
            latestMouseMoveEventRef.current = null;

            // 边界检查：如果鼠标在窗口外释放，取消操作并重置状态
            const isOutOfBounds = e.clientX < 0 || e.clientX > window.innerWidth ||
                                  e.clientY < 0 || e.clientY > window.innerHeight;

            // 框选完成已由 useTimelineSelectionBox 自管（window mouseup），此处不再处理
            
            if (isOutOfBounds && (draggingIdRef.current || resizingIdRef.current)) {
                // 鼠标在窗口外释放，取消拖动/调整操作，不应用更改
                cleanupDragState();
                return; // 提前返回，不执行后续更新逻辑
            }

            const {
                colWidth, tasks, users, userRates, onUpdateTask, renderStartDate, renderDragOffset,
                currentTaskHeight, isAddTimeMode, setTaskModal, setTaskFormData,
                setDraftTask, projects, soloProjectId, setDragTooltip, viewMode
            } = latestDataRef.current;
            let pendingDragUpdate: Task | null = null;
            let pendingResizeUpdate: Task | null = null;

            if (isAddTimeMode && creationStartRef.current) {
                const { rowId, date, x } = creationStartRef.current;
                const deltaX = e.clientX - x;
                // 按半天单元拉动：起始即 1 单元，拖 N 个半列 = N+1 单元（闭区间，ADR-0014）
                const unitsDragged = Math.round((deltaX / colWidth) * SLOTS_PER_DAY);
                const durationUnits = Math.max(1, 1 + unitsDragged);

                // 起始单元：网格悬停的本地日 + 上/下半天
                let startSlot: Slot = 0;
                if (date.getHours() >= 12) {
                    startSlot = 1;
                }
                const startPoint = { date: formatLocalISO(date).slice(0, 10), slot: startSlot };
                const endPoint = pointFromUnitIndex(unitIndex(startPoint) + durationUnits - 1);

                // 拖拽创建 = 时间段绑定任务（ADR-0009 v2：时间线不建任务）
                setSpanAssign({
                    isOpen: true,
                    anchorRowId: rowId,
                    range: {
                        start: startPoint.date,
                        startHalfDay: slotToHalfDay(startPoint.slot),
                        end: endPoint.date,
                        endHalfDay: slotToHalfDay(endPoint.slot),
                    },
                });

                creationStartRef.current = null;
                setDraftTask(null);
                return;
            }

            if (draggingIdRef.current && interactionStartRef.current) {
                if (!interactionStartRef.current.hasMoved) {
                    // Clicked without moving: do nothing (context menu handles edit)
                } else {
                    // 批量拖动逻辑
                    if (draggingSelectionRef.current && draggingSelectionRef.current.length > 1) {
                        const moveDeltaX = e.clientX - interactionStartRef.current.x;
                        const totalDeltaX = moveDeltaX + autoScrollAccumRef.current;
                        const deltaDays = Math.round(totalDeltaX / (colWidth * 0.5)) * 0.5;

                        // Y 轴：查找鼠标落点所在行（复用单任务逻辑）
                        const el = document.elementFromPoint(e.clientX, e.clientY);
                        const targetRow = el?.closest('[data-row-id]');
                        const targetRowId = targetRow?.getAttribute('data-row-id') ?? undefined;

                        // 批量构造更新结果，再一次性写入 optimisticTasks
                        const pendingMultiUpdates: Task[] = [];
                        // 换人是任务级语义（unit.assigneeId）：记下换人的任务，同任务未选中的段也要跟着换人
                        const movedUnitUserIds = new Map<string, string>();

                        draggingSelectionRef.current.forEach(taskId => {
                            // 从 latestDataRef.tasks 读取，保证取到最新视觉状态（避免闭包过期）
                            const task = latestDataRef.current.tasks.find(t => t.id === taskId);
                            if (!task) return;

                            // 槽位制平移：起止单元同步位移，时长天然不变（ADR-0014）
                            const deltaUnits = Math.round(deltaDays * SLOTS_PER_DAY);
                            const startPoint0 = decodeSpanStart(task.startDate);
                            let endPoint0 = { date: startPoint0.date, slot: 1 as Slot };
                            if (task.endDate) {
                                endPoint0 = decodeSpanEnd(task.endDate);
                            }
                            const newStartPoint = shiftHalfDayPoint(startPoint0, deltaUnits);
                            const newEndPoint = shiftHalfDayPoint(endPoint0, deltaUnits);

                            const updatedTask: Task = {
                                ...task,
                                startDate: encodeSpanStart(newStartPoint.date, newStartPoint.slot),
                                endDate: encodeSpanEnd(newEndPoint.date, newEndPoint.slot),
                            };

                            // Y 轴：换行/换人（复用单任务字段更新规则）
                            if (viewMode === 'user') {
                                if (targetRowId && targetRowId !== task.userId) {
                                    updatedTask.userId = targetRowId;
                                    // 换人不重置泳道：rowIndex 持久在 link 上，保持相对排布整体平移
                                    if (task.unitId) {
                                        movedUnitUserIds.set(task.unitId, targetRowId);
                                    }
                                }
                            } else {
                                if (targetRowId && targetRowId !== task.parentId) {
                                    updatedTask.parentId = targetRowId;
                                }
                            }

                            pendingMultiUpdates.push(updatedTask);
                        });

                        // 乐观更新：一次 setState 批量写入，无中间态闪烁
                        if (pendingMultiUpdates.length > 0) {
                            setOptimisticTasks(prev => prev.map(t => {
                                const updated = pendingMultiUpdates.find(u => u.id === t.id);
                                if (updated) {
                                    return { ...t, ...updated };
                                }
                                // 同任务未选中的段：只跟着换人，时间与泳道原地不动
                                if (t.unitId) {
                                    const movedUserId = movedUnitUserIds.get(t.unitId);
                                    if (movedUserId !== undefined && t.userId !== movedUserId) {
                                        return { ...t, userId: movedUserId };
                                    }
                                }
                                return t;
                            }));
                            // 计数器要匹配 API 调用次数：每个任务各调一次 onUpdateTask → 各触发一次 getAll
                            pendingOptimisticRef.current += pendingMultiUpdates.length;

                            // API 调用：逐个提交（与单任务路径一致）
                            pendingMultiUpdates.forEach(updatedTask => {
                                onUpdateTask?.(updatedTask);
                            });
                        }

                        draggingSelectionRef.current = null;
                    } else {
                        // 单任务拖动逻辑
                        const task = latestDataRef.current.tasks.find(t => t.id === draggingIdRef.current);
                        if (task && onUpdateTask) {
                            const moveDeltaX = e.clientX - interactionStartRef.current.x;
                            const currentDragY = e.clientY - interactionStartRef.current.y;
                            // 总偏移 = 鼠标差值 + 自动滚动累积补偿
                            const totalDeltaX = moveDeltaX + autoScrollAccumRef.current;
                            const deltaDays = Math.round(totalDeltaX / (colWidth * 0.5)) * 0.5;

                            // 槽位制平移：起止单元同步位移，时长天然不变（ADR-0014）
                            const deltaUnits = Math.round(deltaDays * SLOTS_PER_DAY);
                            const startPoint0 = decodeSpanStart(task.startDate);
                            let endPoint0 = { date: startPoint0.date, slot: 1 as Slot };
                            if (task.endDate) {
                                endPoint0 = decodeSpanEnd(task.endDate);
                            }
                            const newStartPoint = shiftHalfDayPoint(startPoint0, deltaUnits);
                            const newEndPoint = shiftHalfDayPoint(endPoint0, deltaUnits);

                            const newDateStr = encodeSpanStart(newStartPoint.date, newStartPoint.slot);
                            const newEndDateStr = encodeSpanEnd(newEndPoint.date, newEndPoint.slot);
                            emitDragDebugWithRef('drag_end', {
                                taskId: task.id,
                                clientX: e.clientX,
                                clientY: e.clientY,
                                moveDeltaX,
                                autoScrollAccum: autoScrollAccumRef.current,
                                totalDeltaX,
                                deltaDays,
                                newDateStr,
                                newEndDateStr,
                                colWidth,
                                frozenDaysShift: frozenDaysShiftRef.current,
                                frozenRenderStartDateISO: frozenRenderStartDateRef.current?.toISOString()
                            }, true);

                            let newUserId: string | undefined;
                            let targetLaneIndex: number | undefined = undefined;
                            let newParentId: string | undefined = undefined;

                            const el = document.elementFromPoint(e.clientX, e.clientY);
                            const row = el?.closest('[data-row-id]');

                            if (row) {
                                const targetRowId = row.getAttribute('data-row-id') || undefined;

                                if (viewMode === 'user') {
                                    newUserId = targetRowId;
                                    // Calculate lane
                                    const rowRect = row.getBoundingClientRect();
                                    const relativeY = e.clientY - rowRect.top;
                                    const rawLane = Math.floor((relativeY - ROW_PADDING) / (currentTaskHeight + TASK_GAP));
                                    targetLaneIndex = Math.max(0, rawLane);
                                } else {
                                    // Shot View
                                    newParentId = targetRowId; // Dragging into a new shot container row
                                    // We don't change userId automatically here, just parent
                                }
                            }

                            // Construct updated task
                            const updatedTask = {
                                ...task,
                                startDate: newDateStr,
                                endDate: newEndDateStr,
                            };

                            if (viewMode === 'user') {
                                if (newUserId && newUserId !== task.userId) {
                                    updatedTask.userId = newUserId;
                                }
                                // 换人与否都落在鼠标所在泳道（与同行换道手感一致）；撞车由 packByPreferredLane 自动下推
                                if (targetLaneIndex !== undefined) {
                                    updatedTask.laneIndex = targetLaneIndex;
                                }
                            } else {
                                // Shot view: parent change
                                if (newParentId && newParentId !== task.parentId) {
                                    updatedTask.parentId = newParentId;
                                }
                            }

                            pendingDragUpdate = updatedTask;
                        }
                    }
                }
            }

            if (resizingIdRef.current && interactionStartRef.current) {
                const task = latestDataRef.current.tasks.find(t => t.id === resizingIdRef.current);
                if (task && onUpdateTask) {
                    const moveDeltaX = e.clientX - interactionStartRef.current.x;
                    const deltaDays = Math.round(moveDeltaX / (colWidth * 0.5)) * 0.5;
                    const originalTotal = interactionStartRef.current.initialDuration + interactionStartRef.current.initialFeedbackDuration;
                    const newTotal = Math.max(0.5, originalTotal + deltaDays);
                    const currentAbnormal = interactionStartRef.current.initialFeedbackDuration;
                    const newActual = Math.max(0.5, newTotal - currentAbnormal);

                    // 右缩放：止点 = 起始单元 + 时长单元数 - 1（闭区间，ADR-0014）
                    const durationUnits = Math.max(1, Math.round(newActual * SLOTS_PER_DAY));
                    const startPoint = decodeSpanStart(task.startDate);
                    const newEndPoint = pointFromUnitIndex(unitIndex(startPoint) + durationUnits - 1);
                    const newEndDateStr = encodeSpanEnd(newEndPoint.date, newEndPoint.slot);

                    if (newActual !== getTaskDuration(task)) {
                        const updatedTask = { ...task, endDate: newEndDateStr };

                        pendingResizeUpdate = updatedTask;
                    }
                }
            }

            if (resizingLeftIdRef.current && interactionStartRef.current) {
                const task = latestDataRef.current.tasks.find(t => t.id === resizingLeftIdRef.current);
                if (task && onUpdateTask) {
                    const moveDeltaX = e.clientX - interactionStartRef.current.x;
                    const deltaDays = Math.round(moveDeltaX / (colWidth * 0.5)) * 0.5;

                    // 左缩放：起始单元平移，钳制不越过止点单元（最小 1 单元 = 0.5 天，ADR-0014）
                    const deltaUnits = Math.round(deltaDays * SLOTS_PER_DAY);
                    const startPoint0 = decodeSpanStart(task.startDate);
                    let endUnitIdx = unitIndex({ date: startPoint0.date, slot: 1 });
                    if (task.endDate) {
                        endUnitIdx = unitIndex(decodeSpanEnd(task.endDate));
                    }
                    const newStartIdx = Math.min(unitIndex(startPoint0) + deltaUnits, endUnitIdx);
                    const newStartPoint = pointFromUnitIndex(newStartIdx);
                    const newStartDateStr = encodeSpanStart(newStartPoint.date, newStartPoint.slot);

                    if (newStartDateStr !== task.startDate) {
                        const updatedTask = { ...task, startDate: newStartDateStr };
                        pendingResizeUpdate = updatedTask;
                    }
                }
            }

            // 处理 pan 的特殊情况（需要更新 offset 和 startDate）
            if (isPanningRef.current) {
                const startX = panStartX.current;
                const startOffset = panStartOffset.current;
                const finalOffset = startX !== null ? startOffset + (e.clientX - startX) : panLiveOffsetRef.current;
                
                // 规范化offset: 将累积的offset转换为天数+余数
                const finalDaysShift = -Math.floor(finalOffset / colWidth);
                const normalizedOffset = finalOffset + (finalDaysShift * colWidth);
                
                // 更新基准日期和规范化后的offset
                const currentStartDateLatest = latestDataRef.current.currentStartDate;
                const newStartDate = addDays(currentStartDateLatest, finalDaysShift);
                setCurrentStartDate(newStartDate);
                latestDataRef.current.currentStartDate = newStartDate;
                setDragOffset(normalizedOffset);
                panStartOffset.current = normalizedOffset;

                // 归一后 renderStartDate 推进 finalDaysShift 天，minimap base canvas 将重绘到新锚点；
                // live 阶段框走 frozen 锚点（panVpLeft），mouseup 必须把框同步到归一后基准，
                // 否则框停在旧锚点 → 偏移 (frozenDays − finalDaysShift) × colWidth
                latestDataRef.current.dragOffset = normalizedOffset;
                latestDataRef.current.renderDragOffset = normalizedOffset; // 归一后 daysShift=0
                const settledVpLeft = BUFFER_DAYS * colWidth - normalizedOffset;
                minimapRef.current?.updateViewport(settledVpLeft, scrollContainerRef.current?.scrollTop ?? 0);
            }

            // 左键纯点击空白（pan 启动但未拖动）→ 取消选择
            // 直接在 mouseup 处理，绕开 click 事件里 isPanning state 异步未复位的时序坑
            const isPlainCanvasClick = isPanningRef.current
                && !draggingIdRef.current
                && !resizingIdRef.current
                && ignoreClickRef.current === false;
            if (isPlainCanvasClick) {
                latestDataRef.current.setSelectedTaskIds((prev: Set<string>) => {
                    if (prev.size > 0) return new Set<string>();
                    return prev;
                });
            }

            // 清理所有拖动状态（使用统一的清理函数）
            draggingIdRef.current = null;
            resizingIdRef.current = null;
            resizingLeftIdRef.current = null;
            isPanningRef.current = false;
            interactionStartRef.current = null;
            panStartX.current = null;
            panStartY.current = null;
            autoScrollAccumRef.current = 0;
            setDraggingTaskId(null);
            setResizingTaskId(null);
            setResizingLeftTaskId(null);
            setCurrentDragX(0);
            setCurrentDragY(0);
            frozenDaysShiftRef.current = null;
            frozenRenderStartDateRef.current = null;
            setIsPanning(false);
            setDragTooltip(null);
            document.body.style.cursor = '';

            const applyTaskUpdate = (updatedTask: Task) => {
                // 清理拖拽状态后再执行乐观更新，避免中间态渲染到错误位置
                const movedUnitId = updatedTask.unitId;
                setOptimisticTasks(prev => prev.map(t => {
                    if (t.id === updatedTask.id) {
                        return { ...t, ...updatedTask };
                    }
                    // 换人是任务级语义（unit.assigneeId）：同任务其他段只跟着换人，时间与泳道不动
                    if (movedUnitId && t.unitId === movedUnitId && t.userId !== updatedTask.userId) {
                        return { ...t, userId: updatedTask.userId };
                    }
                    return t;
                }));
                pendingOptimisticRef.current++;
                onUpdateTask?.(updatedTask);
            };

            if (pendingDragUpdate) applyTaskUpdate(pendingDragUpdate);
            if (pendingResizeUpdate) applyTaskUpdate(pendingResizeUpdate);
        };

        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
            if (rafRef.current) cancelAnimationFrame(rafRef.current);
            latestMouseMoveEventRef.current = null;
        };
    }, []);

    // 处理窗口失焦和标签页切换：强制结束拖动状态，防止事件丢失
    useEffect(() => {
        const handleWindowBlur = () => {
            // 如果正在交互，强制结束并重置状态
            if (draggingIdRef.current || resizingIdRef.current || isPanningRef.current) {
                cleanupDragState();
            }
        };

        const handleVisibilityChange = () => {
            // 当标签页被隐藏时，强制结束拖动
            if (document.hidden && (draggingIdRef.current || resizingIdRef.current || isPanningRef.current)) {
                cleanupDragState();
            }
        };

        // 处理鼠标离开窗口的情况
        const handleMouseLeaveWindow = (e: MouseEvent) => {
            // 当鼠标离开窗口且正在拖动时，检查是否真的离开了
            if (e.clientX <= 0 || e.clientX >= window.innerWidth || 
                e.clientY <= 0 || e.clientY >= window.innerHeight) {
                if (draggingIdRef.current || resizingIdRef.current) {
                    // 鼠标离开窗口边界，强制结束拖动
                    cleanupDragState();
                }
            }
        };

        window.addEventListener('blur', handleWindowBlur);
        document.addEventListener('visibilitychange', handleVisibilityChange);
        document.addEventListener('mouseleave', handleMouseLeaveWindow);

        return () => {
            window.removeEventListener('blur', handleWindowBlur);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            document.removeEventListener('mouseleave', handleMouseLeaveWindow);
        };
    }, []);

    const handleZoomChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setZoomLevel(parseFloat(e.target.value));
    };

    const handleZoomPreset = (level: 'day' | 'week') => {
        setZoomLevel(level === 'day' ? 1.5 : 0.6);
    };

    // 底部 shelf：横向（时间轴）缩放滑轨，区间由 ZOOM_LIMITS 限制（滑轨已 clamp，此处防御性兜底）
    const handleShelfZoomHorizontal = useCallback((value: number) => {
        const { min, max } = ZOOM_LIMITS.horizontal;
        setZoomLevel(Math.max(min, Math.min(max, Number(value.toFixed(2)))));
    }, []);

    // 底部 shelf：纵向（行高）缩放滑轨，区间由 ZOOM_LIMITS 限制
    const handleShelfZoomVertical = useCallback((value: number) => {
        const { min, max } = ZOOM_LIMITS.vertical;
        setVerticalZoom(Math.max(min, Math.min(max, Number(value.toFixed(1)))));
    }, []);

    // 监听 scrollContainer 滚动和尺寸变化，直接调用 minimap handle（绕过 React 重渲染）
    useEffect(() => {
        const container = scrollContainerRef.current;
        if (!container) return;
        const handleScroll = () => {
            // pan / minimap 导航期间由各自 handler 直接驱动 minimap，跳过避免双重冲突
            if (isPanningRef.current || isMinimapNavigatingRef.current) return;
            const { renderDragOffset, colWidth: cw } = latestDataRef.current;
            const vpLeft = BUFFER_DAYS * cw - renderDragOffset;
            minimapRef.current?.updateViewport(vpLeft, container.scrollTop);
        };
        container.addEventListener('scroll', handleScroll, { passive: true });
        const ro = new ResizeObserver(() => {
            const contentW = container.clientWidth - SIDEBAR_WIDTH;
            minimapRef.current?.setViewportSize(contentW, container.clientHeight);
        });
        ro.observe(container);
        // 初始化视口尺寸
        minimapRef.current?.setViewportSize(
            container.clientWidth - SIDEBAR_WIDTH,
            container.clientHeight
        );
        return () => {
            container.removeEventListener('scroll', handleScroll);
            ro.disconnect();
        };
    }, []);

    const handleBackToToday = () => {
        const today = startOfDay(new Date());

        // 计算可视区域的宽度（容器宽度 - 侧边栏宽度）
        const containerWidth = viewportWidth - SIDEBAR_WIDTH;

        // 计算可视天数
        const visibleDays = Math.floor(containerWidth / colWidth);

        // 计算居中偏移：今天应该在中间，所以起始日期是今天往前推一半可视天数
        const centerOffset = Math.floor(visibleDays / 2);

        // 设置起始日期，使今天显示在中间
        setCurrentStartDate(addDays(today, -centerOffset));
        setDragOffset(0);
        panStartOffset.current = 0;
    };

    // hover 游标线 + 日期气泡：每帧状态从 latestDataRef 拉取（getter 引用稳定，hook 内零 setState）
    const getHoverFrameData = useCallback(() => latestDataRef.current, []);
    useTimelineHoverCursor({
        scrollContainerRef,
        lineRef: hoverLineRef,
        bubbleRef: hoverBubbleRef,
        getFrameData: getHoverFrameData,
    });

    // 稳定引用 + 读 ref：传入 memo 化 TimelineRow 的查询函数，数据源更新经由行重渲自然取新
    const getProjectById = useCallback((id: string) => getProject(latestDataRef.current.projects, id), []);

    const getDeptColorDotById = useCallback((deptId: string) => getDeptColorDot(latestDataRef.current.departmentCategories, deptId), []);
    const getDeptNameById = useCallback((deptId: string) => getDeptName(latestDataRef.current.departmentCategories, deptId), []);

    const visualTransform = `translateX(${-(BUFFER_DAYS * colWidth) + renderDragOffset}px)`;
    const transitionClass = (isPanning || isAnyInteracting) ? 'transition-none duration-0' : 'transition-transform duration-300 cubic-bezier(0.25, 0.8, 0.25, 1) will-change-transform';

    /** 初始视口左边缘（首次渲染传入 minimap，后续通过 handle 更新） */
    const initialMinimapVpLeft = BUFFER_DAYS * colWidth - renderDragOffset;
    const initialMinimapViewportContentWidth = viewportWidth - SIDEBAR_WIDTH;

    /** Minimap 导航回调（commit 最终位置）：点击空白区 / 松手时触发 React state 更新 */
    const handleMinimapNavigate = useCallback((contentLeft: number, newScrollTop: number) => {
        isMinimapNavigatingRef.current = true;

        const newDragOffset = BUFFER_DAYS * colWidth - contentLeft;
        setDragOffset(newDragOffset);
        panStartOffset.current = newDragOffset;

        // 同步更新 latestDataRef，防止后续 scroll handler 读旧值
        const newDaysShift = -Math.floor(newDragOffset / colWidth);
        latestDataRef.current.dragOffset = newDragOffset;
        latestDataRef.current.renderDragOffset = newDragOffset + (newDaysShift * colWidth);

        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = newScrollTop;
        }

        // base canvas 重绘锚点随 renderStartDate 漂移，框必须用 commit 后基准反算 vpLeft；
        // 直接复用 live 的 contentLeft 会让框与内容错位整天数（daysShift × colWidth）
        const commitVpLeft = BUFFER_DAYS * colWidth - latestDataRef.current.renderDragOffset;
        minimapRef.current?.updateViewport(commitVpLeft, newScrollTop);

        queueMicrotask(() => { isMinimapNavigatingRef.current = false; });
    }, [colWidth]);

    /** Minimap 拖拽中每帧命令式路径（直接操作 DOM，不触发 React 重渲染） */
    const handleMinimapNavigateLive = useCallback((contentLeft: number, newScrollTop: number) => {
        const cw = latestDataRef.current.colWidth;
        const newDragOffset = BUFFER_DAYS * cw - contentLeft;
        const frozenDays = frozenDaysShiftRef.current ?? -Math.floor(newDragOffset / cw);
        const renderOffset = newDragOffset + frozenDays * cw;
        const transformStr = `translateX(${-(BUFFER_DAYS * cw) + renderOffset}px)`;

        // 直接操作 DOM（和 pan 完全一样的策略）
        if (panDateStripRef.current) {
            panDateStripRef.current.style.transform = transformStr;
            panDateStripRef.current.style.transition = 'none';
        }
        if (panGridRef.current) {
            panGridRef.current.style.transform = transformStr;
            panGridRef.current.style.transition = 'none';
        }
        panRowRefs.current.forEach(el => {
            if (el) { el.style.transform = transformStr; el.style.transition = 'none'; }
        });
        if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollTop = newScrollTop;
        }

        // 同步 latestDataRef
        latestDataRef.current.dragOffset = newDragOffset;
        latestDataRef.current.renderDragOffset = renderOffset;

        // 命令式更新 minimap 视窗
        minimapRef.current?.updateViewport(contentLeft, newScrollTop);
    }, []);

    /** Minimap 拖拽开始：冻结基准防止 daysShift 跳变 */
    const handleMinimapDragStart = useCallback(() => {
        isMinimapNavigatingRef.current = true;
        frozenDaysShiftRef.current = latestDataRef.current.daysShift;
        frozenRenderStartDateRef.current = latestDataRef.current.renderStartDate;
    }, []);

    /** Minimap 拖拽结束：解冻基准 + commit state */
    const handleMinimapDragEnd = useCallback(() => {
        frozenDaysShiftRef.current = null;
        frozenRenderStartDateRef.current = null;
        isMinimapNavigatingRef.current = false;
    }, []);

    return (
        <div
            className={`flex-1 flex flex-col bg-white select-none min-h-0 relative ${isSplitMode ? 'cursor-crosshair' : (isAddTimeMode ? 'cursor-cell' : '')}`}
        >
            {showMonthPicker && (
                <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setShowMonthPicker(false)}></div>
            )}
            {activeFilterDropdown && (
                <div className="fixed inset-0 z-40 bg-transparent" onClick={() => setActiveFilterDropdown(null)}></div>
            )}

            {/* Header */}
            <TimelineHeader
                currentStartDate={currentStartDate}
                setCurrentStartDate={setCurrentStartDate}
                renderStartDate={renderStartDate}
                showMonthPicker={showMonthPicker}
                setShowMonthPicker={setShowMonthPicker}
                pickerYear={pickerYear}
                setPickerYear={setPickerYear}
                onMonthSelect={(date) => {
                    setCurrentStartDate(date);
                    setDragOffset(0);
                    panStartOffset.current = 0;
                    setShowMonthPicker(false);
                }}
                handleBackToToday={handleBackToToday}
                activeFilterDropdown={activeFilterDropdown}
                setActiveFilterDropdown={setActiveFilterDropdown}
                toggleFilter={toggleFilter}
                selectedStatus={selectedStatus}
                setSelectedStatus={setSelectedStatus}
                showAllProjects={showAllProjects}
                setShowAllProjects={setShowAllProjects}
                getStatusCategory={getStatusCategory}
                taskStatusCategories={taskStatusCategories}
                departmentCategories={departmentCategories}
                nonSchedulingDeptIds={NON_SCHEDULING_DEPT_IDS}
                viewMode={viewMode}
                setViewMode={setViewMode}
                isAddTimeMode={isAddTimeMode}
                setIsAddTimeMode={setIsAddTimeMode}
                isSplitMode={isSplitMode}
                setIsSplitMode={setIsSplitMode}
                setDraftTask={setDraftTask}
                isViewSettingsOpen={isViewSettingsOpen}
                setIsViewSettingsOpen={setIsViewSettingsOpen}
                showAvatars={showAvatars}
                setShowAvatars={setShowAvatars}
                hiddenDeptIds={hiddenDeptIds}
                setHiddenDeptIds={(ids) => setHiddenDeptsPref({ hiddenDeptIds: ids })}
                hideEmptyUsers={hideEmptyUsers}
                setHideEmptyUsers={setHideEmptyUsers}
                showWecomApprovals={showWecomApprovals}
                setShowWecomApprovals={setShowWecomApprovals}
                isMinimapVisible={minimapVisible}
                setIsMinimapVisible={(v) => patchViewSettings({ minimapVisible: v })}
                selectedCount={selectedTaskIds.size}
                onTidySelectedLanes={handleTidySelectedLanes}
                linkStyle={linkStyle}
                setLinkStyle={(style) => patchViewSettings({ linkStyle: style })}
                headerBg={THEME_CONFIG.timelineHeaderBg}
                headerText={THEME_CONFIG.timelineHeaderText}
            />

            <div className="relative flex-1 min-h-0 flex flex-col">
            <div
                ref={scrollContainerRef}
                className={`flex-1 overflow-y-auto overflow-x-hidden relative hide-scrollbar ${isAddTimeMode ? 'cursor-cell' : ''}`}
                onMouseDown={handleCanvasMouseDown}
            >
                <div className="min-w-full pb-32">
                    <TimelineDateStrip
                        dates={dates}
                        colWidth={colWidth}
                        tier={dateScaleTier}
                        visualTransform={visualTransform}
                        transitionClass={transitionClass}
                        viewMode={viewMode}
                        transformRef={panDateStripRef}
                    />

                    <div className={`relative ${isPanning ? 'pointer-events-none' : ''}`}>
                        <div
                            ref={panGridRef}
                            className={`absolute inset-0 left-[260px] flex pointer-events-none z-0 will-change-transform ${transitionClass}`}
                            style={{ transform: visualTransform }}
                        >
                            {/* 网格背景：分隔线粒度随刻度档位（日=逐日，周=周一，月=每月1号） */}
                            {dates.map((date, i) => {
                                let cellClass = '';
                                if (dateScaleTier === DATE_SCALE_TIERS.day) {
                                    cellClass = 'border-r border-gray-100';
                                    if (isWeekend(date)) {
                                        cellClass += ' bg-orange-50/20';
                                    }
                                } else if (dateScaleTier === DATE_SCALE_TIERS.week) {
                                    if (date.getDay() === 1) {
                                        cellClass = 'border-l border-gray-200';
                                    }
                                    if (isWeekend(date)) {
                                        cellClass += ' bg-orange-50/20';
                                    }
                                } else {
                                    if (date.getDate() === 1) {
                                        cellClass = 'border-l border-gray-200';
                                    }
                                }
                                return (
                                    <div key={i} className={`h-full relative shrink-0 ${cellClass} ${transitionClass}`} style={{ width: colWidth }}>
                                        {dateScaleTier === DATE_SCALE_TIERS.day && colWidth > HALF_DAY_GUIDE_MIN_COL_WIDTH && (
                                            <div className="absolute top-0 bottom-0 left-1/2 w-px border-l border-dashed border-gray-100/50"></div>
                                        )}
                                    </div>
                                );
                            })}
                            {/* 「今天」参考竖线：三档常驻，随平移层移动 */}
                            {(() => {
                                const todayOffsetDays = diffInDaysRaw(startOfDay(new Date()), timelineStart);
                                if (todayOffsetDays < 0 || todayOffsetDays > dates.length) {
                                    return null;
                                }
                                return (
                                    <div
                                        className="absolute top-0 bottom-0 bg-blue-500/40 pointer-events-none z-10"
                                        style={{ left: todayOffsetDays * colWidth, width: TODAY_LINE_WIDTH }}
                                    />
                                );
                            })()}
                            {/* hover 游标竖线：useTimelineHoverCursor 每帧 ref 直改 left/display，吸附半日边界 */}
                            <div
                                ref={hoverLineRef}
                                className="absolute top-0 bottom-0 w-px bg-indigo-400/60 pointer-events-none z-10"
                                style={{ display: 'none' }}
                            />
                        </div>

                        {/* 偏好未就绪：行区域出标准加载动画，框架（日期条/顶栏）保持可见 */}
                        {prefLoading && (
                            <div className="h-64">
                                <PageLoader mode="spinner" fullScreen={false} spinnerSize="lg" />
                            </div>
                        )}

                        {/*
                            --- 渲染主时间轴行区域（激活渲染） ---
                            1. 行平移层 DOM 经 transformRef 按 rowId 注册进 panRowRefs（卸载自动清除）
                            2. 遍历每个分组（视图模式决定是部门/镜头/环节）
                            3. 部门分组下，根据是否折叠渲染分组 Header
                            4. 遍历分组下每一行，配置 TimelineRow 属性（包括拖拽、吸附、交互逻辑等）
                        */}
                        {!prefLoading && (() => {
                            // 2. 遍历已分组的行（如部门-用户、镜头列表等），分组内容参见 groupedProcessedRows 结构
                            return (Object.entries(groupedProcessedRows) as [string, typeof processedRows][])
                                .map(([groupId, rows]) => {
                                // 判断当前分组是否折叠（仅部门视图下可折叠）
                                const isCollapsed = collapsedDepts.has(groupId) && viewMode === 'user';

                                // 计算分组显示名称（部门名/Shot List/环节/列表）
                                const groupName = viewMode === 'user'
                                    ? getDeptNameById(groupId)
                                    : '项目列表';

                                return (
                                    <React.Fragment key={groupId}>
                                        {/* 3. 部门视图下分组头部，点击可折叠/展开分组 */}
                                        {(viewMode === 'user') && (
                                            <div
                                                className="sticky left-0 right-0 z-20 flex bg-gray-100/90 backdrop-blur border-b border-gray-200 cursor-pointer hover:bg-gray-200 transition-colors pointer-events-auto"
                                                style={{ height: 32 }}
                                                onClick={() => toggleDept(groupId)}
                                            >
                                                <div className="sticky left-0 z-30 w-[260px] px-4 flex items-center gap-2 bg-gray-200/50 shadow-sm">
                                                    {/* 展开状态动态切换箭头 */}
                                                    {isCollapsed 
                                                        ? <ChevronRight size={14} className="text-gray-500" /> 
                                                        : <ChevronDown size={14} className="text-gray-500" />}
                                                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: getDeptColorDotById(groupId) }}></span>
                                                    <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                                                        {groupName} ({rows.length})
                                                    </span>
                                                </div>
                                                <div className="flex-1"></div>
                                            </div>
                                        )}

                                        {/* 4. 分组展开时，渲染该组下每一行（用户/镜头/环节/任务等） */}
                                        {!isCollapsed && rows.map((row) => {
                                            // 当前行标签显示的主名称
                                            const entityName = viewMode === 'user'
                                                ? (row.data as User).name
                                                : (row.data as Project).name;

                                            // 部门视图下显示头像
                                            const entityAvatar = viewMode === 'user' 
                                                ? (row.data as User).avatar ?? null 
                                                : null;

                                            return (
                                                <React.Fragment key={row.id}>
                                                <TimelineRow
                                                    // 行数据
                                                    row={row}
                                                    // 视图模式（用户/镜头/环节/列表）
                                                    viewMode={viewMode}
                                                    // 是否紧凑模式（高度收缩）
                                                    isCompactMode={isCompactMode}
                                                    // 当前任务块高度
                                                    currentTaskHeight={currentTaskHeight}
                                                    // 行标签主名/头像
                                                    entityName={entityName}
                                                    entityAvatar={entityAvatar}
                                                    // 工具函数集合
                                                    getDeptName={getDeptNameById}
                                                    getDeptColorDot={getDeptColorDotById}
                                                    getStatusCategory={getStatusCategory}
                                                    // 虚拟任务 (临时拖拽/添加闪现)
                                                    ghostTask={ghostTask}
                                                    draftTask={draftTask}
                                                    timelineStart={timelineStart}
                                                    // 列宽与变换参数
                                                    colWidth={colWidth}
                                                    visualTransform={visualTransform}
                                                    transitionClass={transitionClass}
                                                    // 拖拽/平移等全局互斥逻辑
                                                    isPanning={isPanning}
                                                    isAnyInteracting={isAnyInteracting}
                                                    draggingTaskId={draggingTaskId}
                                                    resizingTaskId={resizingTaskId}
                                                    resizingLeftTaskId={resizingLeftTaskId}
                                                    currentDragX={currentDragX}
                                                    currentDragY={currentDragY}
                                                    showAvatars={showAvatars}
                                                    // 行/任务交互事件
                                                    onRowMouseDown={handleRowMouseDown}
                                                    onRowClick={handleRowClick}
                                                    onRowMouseMove={handleRowMouseMove}
                                                    onRowMouseLeave={handleRowMouseLeave}
                                                    onTaskMouseDown={handleTaskMouseDown}
                                                    onSplitTask={handleSplitTask}
                                                    isSplitMode={isSplitMode}
                                                    splitHover={splitHover}
                                                    setSplitHover={setSplitHover}
                                                    onTaskMouseEnter={handleTaskMouseEnter}
                                                    onTaskMouseLeave={handleTaskMouseLeave}
                                                    onTaskContextMenu={handleTaskContextMenu}
                                                    // 多选状态
                                                    selectedTaskIds={selectedTaskIds}
                                                    onTaskSelect={handleTaskSelect}
                                                    // 项目信息/样式
                                                    getProject={getProjectById}
                                                    getProjectStyles={getProjectStyles}
                                                    // 行平移层 DOM 按 rowId 注册（卸载回调 el=null 时移除）
                                                    transformRef={(el) => {
                                                        if (el) {
                                                            panRowRefs.current.set(row.id, el);
                                                        } else {
                                                            panRowRefs.current.delete(row.id);
                                                        }
                                                    }}
                                                    // 段间连接线样式（个人配置）
                                                    linkStyle={linkStyle}
                                                />
                                                </React.Fragment>
                                            );
                                        })}
                                    </React.Fragment>
                                );
                            });
                        })()}
                    </div>
                </div>
            </div>

            {/* 镜头库侧边把手（常驻 toggle）：收起时贴屏幕右缘展开，展开后随抽屉滑到其左缘中间收回 */}
            <button
                onClick={() => setIsAssetPanelOpen(v => !v)}
                className="absolute top-1/2 -translate-y-1/2 z-40 px-1.5 py-3 bg-surface-elevated border border-r-0 border-surface-border rounded-l-lg shadow-md text-text-secondary hover:text-text-base transition-all duration-300 ease-out"
                style={{ right: isAssetPanelOpen ? ASSET_PANEL_WIDTH : 0 }}
                title={isAssetPanelOpen ? '收回镜头库 (Esc)' : '展开镜头库'}
            >
                <Film size={16} />
            </button>

            {/* 镜头资产库抽屉：始终挂载，靠 translateX 进出滑动（展开/收回都有动画），不盖日期条 */}
            <div
                className="absolute right-0 bottom-0 z-30 shadow-2xl transition-transform duration-300 ease-out"
                style={{
                    top: HEADER_HEIGHT,
                    width: ASSET_PANEL_WIDTH,
                    transform: isAssetPanelOpen ? 'translateX(0)' : 'translateX(100%)',
                }}
            >
                <AssetLibraryPanel
                    units={assignableUnits ?? []}
                    projects={projects}
                    users={users}
                    onItemDragStart={assetDrag.startDrag}
                />
            </div>
            </div>

            {/* 底部视图工具架：横向 / 纵向缩放（常驻一行，等价 Alt/Shift+滚轮） */}
            <TimelineShelf
                zoomLevel={zoomLevel}
                verticalZoom={verticalZoom}
                onZoomHorizontal={handleShelfZoomHorizontal}
                onZoomVertical={handleShelfZoomVertical}
            />

            {/* Minimap 浮动小地图（默认右下角 overlay，可拖标题栏移动，位置随个人偏好持久化） */}
            {/* viewSettingsLoading 门控：偏好就绪前不挂载，杜绝默认 true 先渲染再隐藏的闪烁 */}
            {!viewSettingsLoading && minimapVisible && (
                <TimelineMinimap
                    ref={minimapRef}
                    minimapRows={minimapRows}
                    totalContentHeight={minimapTotalContentHeight}
                    dates={dates}
                    colWidth={colWidth}
                    initialVpLeft={initialMinimapVpLeft}
                    initialScrollTop={0}
                    initialViewportContentWidth={initialMinimapViewportContentWidth}
                    initialViewportHeight={600}
                    projects={projects}
                    position={minimapPosition}
                    onPositionChange={(pos) => patchViewSettings({ minimapPosition: pos })}
                    onNavigateLive={handleMinimapNavigateLive}
                    onNavigate={handleMinimapNavigate}
                    onDragStart={handleMinimapDragStart}
                    onDragEnd={handleMinimapDragEnd}
                    onClose={() => patchViewSettings({ minimapVisible: false })}
                />
            )}

            {taskModal.isOpen && (
                <TaskFormDialog
                    isOpen={taskModal.isOpen}
                    mode={taskModal.mode}
                    initialValues={taskFormData}
                    existingCodes={existingCodes}
                    workKindCategories={workKindCategories}
                    taskStatusCategories={taskStatusCategories}
                    onClose={() => setTaskModal({ ...taskModal, isOpen: false })}
                    onSubmit={handleSubmitTask}
                />
            )}

            {/* 时间段绑定任务（添加模式出口）：anchor 按视图模式决定候选排序锚 */}
            {(() => {
                let anchorUserId: string | undefined = undefined;
                let anchorProjectId: string | undefined = undefined;
                if (viewMode === 'user') {
                    anchorUserId = spanAssign.anchorRowId;
                } else {
                    anchorProjectId = spanAssign.anchorRowId;
                }
                return (
                    <SpanAssignDialog
                        isOpen={spanAssign.isOpen}
                        onClose={() => setSpanAssign(prev => ({ ...prev, isOpen: false }))}
                        units={assignableUnits ?? []}
                        projects={projects}
                        users={users}
                        anchorUserId={anchorUserId}
                        anchorProjectId={anchorProjectId}
                        initialRange={spanAssign.range}
                        onConfirm={(unitId, span) => {
                            onAddTimeSpan?.(unitId, span);
                        }}
                    />
                );
            })()}

            {/* 右键上下文菜单 */}
            {contextMenu && createPortal(
                <div
                    className="fixed z-[99999] bg-white rounded-lg shadow-2xl border border-gray-100 py-1 min-w-[140px] animate-in fade-in zoom-in-95 duration-100 flex flex-col"
                    style={{ left: contextMenu.x, top: contextMenu.y }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                >
                    {/* 仅单选时显示编辑 */}
                    {contextMenu.taskIds && contextMenu.taskIds.length === 1 && (
                        <button
                            className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2 text-gray-700 transition-colors font-medium"
                            onClick={() => {
                                openEditModal(contextMenu.taskId);
                                setContextMenu(null);
                            }}
                        >
                            <Edit size={14} className="text-gray-400" />
                            编辑
                        </button>
                    )}
                    {/* 整理选中泳道：多选时显示 */}
                    {selectedTaskIds.size >= 2 && (
                        <button
                            className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2 text-gray-700 transition-colors font-medium"
                            onClick={() => {
                                handleTidySelectedLanes();
                                setContextMenu(null);
                            }}
                        >
                            <Rows3 size={14} className="text-gray-400" />
                            整理选中行 ({selectedTaskIds.size} 项)
                        </button>
                    )}
                    {/* 裁剪节假日（段语义：跨假期的段拆成多个工作段，可撤销） */}
                    {onTrimHolidaySpans && (
                        <button
                            className="w-full text-left px-3 py-2 text-sm hover:bg-gray-50 flex items-center gap-2 text-gray-700 transition-colors font-medium"
                            onClick={() => {
                                onTrimHolidaySpans(contextMenu.taskIds || [contextMenu.taskId]);
                                setContextMenu(null);
                            }}
                        >
                            <CalendarX2 size={14} className="text-gray-400" />
                            {contextMenu.taskIds && contextMenu.taskIds.length > 1 ? `裁剪节假日 (${contextMenu.taskIds.length} 项)` : '裁剪节假日'}
                        </button>
                    )}
                    {/* 移除时间段（段语义：任务本体保留，可撤销） */}
                    <button
                        className="w-full text-left px-3 py-2 text-sm hover:bg-rose-50 flex items-center gap-2 text-rose-600 transition-colors font-medium"
                        onClick={() => {
                            setDeleteModal({ isOpen: true, taskIds: contextMenu.taskIds || [contextMenu.taskId], mode: 'span' });
                            setContextMenu(null);
                        }}
                    >
                        <Trash2 size={14} className="text-rose-400" />
                        {contextMenu.taskIds && contextMenu.taskIds.length > 1 ? `删除所选段 (${contextMenu.taskIds.length})` : '删除此段'}
                    </button>
                    {/* 删除整个任务：仅单选时显示（跨任务多选下语义模糊，防误删） */}
                    {(!contextMenu.taskIds || contextMenu.taskIds.length === 1) && (
                        <button
                            className="w-full text-left px-3 py-2 text-sm hover:bg-rose-50 flex items-center gap-2 text-rose-600 transition-colors font-medium"
                            onClick={() => {
                                setDeleteModal({ isOpen: true, taskIds: contextMenu.taskIds || [contextMenu.taskId], mode: 'unit' });
                                setContextMenu(null);
                            }}
                        >
                            <Trash2 size={14} className="text-rose-400" />
                            删除整个任务
                        </button>
                    )}
                </div>,
                document.body
            )}

            {/* Global Drag Tooltip (Fixed Position via Portal) */}
            {dragTooltip && createPortal(
                <div
                    className="fixed z-[99999] px-3 py-1.5 bg-black text-white rounded-lg shadow-xl text-xs font-bold whitespace-nowrap flex items-center gap-2 pointer-events-none transform -translate-x-1/2 -translate-y-full mt-[-8px] border border-gray-800/50"
                    style={{
                        left: dragTooltip.x,
                        top: Math.max(60, dragTooltip.y)
                    }}
                >
                    <Clock size={12} className="text-white/80" />
                    <span className="tracking-tight">
                        {format(dragTooltip.startDate, 'yyyy年M月d日')}
                        <span className="opacity-60 mx-0.5">{dragTooltip.startDate.getHours() === 0 ? ' 上午' : ' 下午'}</span>
                        <span className="opacity-40 mx-1">→</span>
                        {format(dragTooltip.endDate, 'yyyy年M月d日')}
                        <span className="opacity-60 mx-0.5">{dragTooltip.endDate.getHours() === 0 ? ' 上午' : ' 下午'}</span>
                    </span>
                </div>,
                document.body
            )}

            {/* Delete Confirmation Modal */}
            <TaskDeleteDialog
                isOpen={deleteModal.isOpen}
                onClose={() => setDeleteModal({ isOpen: false, taskIds: [], mode: 'span' })}
                onConfirm={() => {
                    if (!deleteModal.taskIds || deleteModal.taskIds.length === 0) {
                        return;
                    }
                    if (deleteModal.mode === 'span') {
                        // 按段移除（ADR-0009 v2）：每段独立软删，任务本体保留，删到 0 段任务仍在
                        if (onRemoveTimeSpan) {
                            deleteModal.taskIds.forEach(taskId => {
                                const { unitId, spanId } = decodeTaskKey(taskId);
                                onRemoveTimeSpan(unitId, spanId);
                            });
                            clearSelection();
                        }
                    } else {
                        // 删整任务：复合 id 解码回 unitId 并去重，同任务多段同选只删一次
                        if (onDeleteTask) {
                            const unitIds = new Set<string>();
                            deleteModal.taskIds.forEach(taskId => {
                                unitIds.add(decodeTaskKey(taskId).unitId);
                            });
                            unitIds.forEach(unitId => onDeleteTask(unitId));
                            clearSelection();
                        }
                    }
                }}
                taskName={deleteModal.taskIds.length === 1 ? tasks.find(t => t.id === deleteModal.taskIds[0])?.name : undefined}
                count={deleteModal.taskIds.length}
                mode={deleteModal.mode}
            />

            {/* hover 日期气泡：useTimelineHoverCursor 每帧 ref 直改位置/文案（fixed 视口坐标） */}
            <div
                ref={hoverBubbleRef}
                className="fixed z-[9999] px-2 py-1 bg-black/85 text-white rounded-md shadow-lg text-xs font-medium whitespace-nowrap pointer-events-none"
                style={{ display: 'none' }}
            />

            {/* 框选框（可视层，viewport 坐标，fixed 跟手） */}
            {selectionBoxApi.selectionBox && (
                <div
                    className="fixed border-2 border-blue-500 bg-blue-500/10 pointer-events-none z-[9999]"
                    style={{
                        left: Math.min(selectionBoxApi.selectionBox.x1, selectionBoxApi.selectionBox.x2),
                        top: Math.min(selectionBoxApi.selectionBox.y1, selectionBoxApi.selectionBox.y2),
                        width: Math.abs(selectionBoxApi.selectionBox.x2 - selectionBoxApi.selectionBox.x1),
                        height: Math.abs(selectionBoxApi.selectionBox.y2 - selectionBoxApi.selectionBox.y1),
                    }}
                />
            )}

            {/* 拖放跟随浮标：ref 直改 transform（fixed 视口坐标） */}
            <div
                ref={assetDrag.overlayRef}
                className="fixed top-0 left-0 z-[99999] pointer-events-none"
                style={{ display: assetDrag.draggingUnit ? 'block' : 'none' }}
            >
                {assetDrag.draggingUnit && (
                    <div className="px-3 py-1.5 bg-black text-white rounded-lg shadow-xl text-xs font-bold whitespace-nowrap">
                        {assetDrag.draggingUnit.name}
                    </div>
                )}
            </div>
        </div>
    );
});
