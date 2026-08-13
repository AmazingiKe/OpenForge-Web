/**
 * Flow 模块状态与业务逻辑
 * 从原 App.tsx 迁入，供 FlowDashboard 及子组件通过 useFlow() 使用
 */
import React, {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  createContext,
  useContext,
  type ReactNode,
} from 'react';
import {
  WorkUnit,
  User,
  UserRate,
  Project,
  Vendor,
  WorkUnitView,
  WorkKindCategory,
  OutsourceDetail,
  ProductionDetail,
  InternalDetail,
  ExtraDetail,
} from '@/shared/types';
import {
  USERS,
  USER_RATES,
  PROJECTS,
  VENDORS as VENDORS_INIT,
  INITIAL_FAVORITES,
} from '@/shared/constants';
import api, { generateUUID, type TimeSpanCreateInput } from '@/shared/api/client';
import { encodeTaskKey, decodeTaskKey } from '@/shared/utils/taskKey';
import { decodeSpanStart, shiftHalfDayPoint, encodeSpanEnd } from '@/shared/time';
import { useAuth } from '@/shared/context/AuthContext';
import { useToast } from '@/shared/components/Toast';
import {
  subtractHolidays,
  isFullyTrimmed,
  isUnchanged,
  type HolidayTrimSegment,
} from './shared/holidayTrim';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { useCategories } from '@/shared/context/CategoryContext';
import { buildLocalWorkUnitView } from '@/shared/utils/buildLocalWorkUnitView';
import { useWorkUnitsSync } from './hooks/useWorkUnitsSync';
import { useMutationHistory } from './hooks/useMutationHistory';
import { runTaskCreate } from './components/QuotationList/taskCreation/runTaskCreate';
import type { TaskFormData } from './components/QuotationList/dialogs/types';
import type { TaskFormErrors } from './components/QuotationList/dialogs/quotationTaskFormSchema';
import type { TaskCategory } from './components/QuotationList/types';
import type { PipelineStep } from '@/shared/types';

// 模块级缓存：切回 Flow 时先用缓存渲染，避免每次都等全量请求
// cacheKey = userId + 权限指纹: 换号 / 权限调整后缓存自动失效, 防止渲染旧身份数据
interface FlowDataCache {
  cacheKey: string;
  users: User[];
  userRates: UserRate[];
  vendors: Vendor[];
  projects: Project[];
  workUnitViews: WorkUnitView[];
}
let flowDataCache: FlowDataCache | null = null;

// 时间线创建路径无环节面板：不做环节展开（production 策略经表单授权降级产单任务）
const EMPTY_PIPELINE_STEPS: PipelineStep[] = [];

export type FlowViewId =
  | 'timeline'
  | 'dashboard'
  | 'projects'
  | 'team'
  | 'work-units'
  | 'financial'
  | 'vendors'
  | 'status'
  | 'settings'
  | 'debug';

/**
 * 任务更新的规范化参数
 * 职责：作为 applyTaskUpdate 的统一输入；forward / inverse 都通过同一组结构表达
 * 可替换性：新增可撤销字段只在这里加一项 + 在 buildInverse 处补对应回填即可
 */
interface TaskUpdatePayload {
  /** 复合身份 encodeTaskKey(unitId, spanId)：写队列/撤销历史的键（一条 bar 唯一） */
  taskId: string;
  /** 聚合根 WorkUnit id：单元字段匹配与落库的真实主键 */
  unitId: string;
  /** 段 TimeSpan id：布局写入定位（一条 link = (unitId, spanId)） */
  spanId?: string;
  /** 段是否为新建：true 走 upsert 建 span+link；false 走 update_time_span 只改时刻不重建 link */
  spanIsNew?: boolean;
  /** 字段级 patch（diff 比较结果），传 undefined 表示该字段不变 */
  unit?: {
    name?: string;
    code?: string;
    workKindId?: string;
    statusId?: string;
    projectId?: string | undefined;
    assigneeId?: string | undefined;
  };
  /** 时间段更新：以 spanId 为锚，缺省视为无变化 */
  timeSpan?: {
    id: string;
    startAt: string;
    endAt: string;
  };
  /** 行号变更（null 表示回到"无 layoutPref"语义） */
  laneIndex?: number | null;
  /** 新建段落库行号：spanIsNew 且需确定行号（如切割右段）时必带，绝不 null */
  rowIndex?: number;
  /** 软删 / 恢复一段（撤销 / 重做）：false 软删该 spanId 对应 bar，恢复走 forward 重放 */
  spanActive?: boolean;
}

/** Legacy task shape for Timeline component */
export interface LegacyTask {
  id: string;            // 复合身份 encodeTaskKey(unitId, spanId)（ADR-0009）
  unitId?: string;       // 聚合根 WorkUnit id
  spanId?: string;       // 段 TimeSpan id
  linkId?: string;       // link id：布局写入定位用
  name: string;
  code?: string;
  workKindId?: string;
  startDate: string;
  endDate?: string;
  userId?: string;
  projectId?: string;
  status: string;
  parentId?: string;
  abnormalDuration?: number;
  feedbackDuration?: number;
  collaboratorIds?: string[];
  duration: number;
  /** 该 bar 在所属任务多段中的序号（按 startAt 升序，0 = 首段） */
  unitSpanIndex?: number;
  /** 所属任务的总段数（≥2 才触发多段视觉归属） */
  unitSpanCount?: number;
}

export interface FlowContextValue {
  // View & UI
  currentView: FlowViewId;
  setCurrentView: (v: FlowViewId) => void;
  settingsTab: string;
  setSettingsTab: (t: string) => void;
  currentAuthority: string;
  isLoading: boolean;
  apiConnected: boolean;
  currentUserId: string;
  soloProjectId: string | null;
  setSoloProjectId: (id: string | null) => void;

  // Data
  workUnitViews: WorkUnitView[];
  users: User[];
  userRates: UserRate[];
  vendors: Vendor[];
  projects: Project[];
  favorites: string[];
  legacyTasks: LegacyTask[];

  // Handlers - task (legacy)
  handleUpdateTask: (task: LegacyTask & Record<string, unknown>) => Promise<void>;
  handleCreateTask: (category: TaskCategory, form: TaskFormData) => Promise<TaskFormErrors | null>;
  handleSplitTimeSpan: (unitId: string, spanId: string, splitAtISO: string, rowIndex: number) => Promise<void>;
  handleTrimHolidaySpans: (taskIds: string[]) => Promise<void>;
  handleAddTimeSpan: (unitId: string, span: { startAt: string; endAt: string }) => Promise<void>;
  handleUpdateTimeSpan: (unitId: string, spanId: string, span: { startAt: string; endAt: string }) => Promise<void>;
  handleRemoveTimeSpan: (unitId: string, spanId: string) => Promise<void>;

  // Handlers - users, vendors, projects
  handleUpdateUser: (u: User) => Promise<void>;
  handleAddUser: (u: User) => Promise<void>;
  handleDeleteUser: (userId: string) => Promise<void>;
  handleAddUserRate: (r: UserRate) => Promise<void>;
  handleUpdateUserRate: (r: UserRate) => Promise<void>;
  handleDeleteUserRate: (rateId: string) => Promise<void>;
  handleUpdateVendor: (v: Vendor) => Promise<void>;
  handleAddVendor: (v: Vendor) => Promise<void>;
  handleDeleteVendor: (vendorId: string) => Promise<void>;
  handleAddProject: (p: Project) => Promise<void>;
  handleUpdateProject: (p: Project) => Promise<void>;
  handleToggleProjectStatus: (projectId: string) => Promise<void>;
  handleDeleteProject: (projectId: string) => Promise<void>;
  handleToggleFavorite: (projectId: string) => void;

  // Handlers - work units
  handleAddWorkUnit: (
    unit: WorkUnit,
    detail: OutsourceDetail | ProductionDetail | InternalDetail | ExtraDetail,
    timeSpans?: TimeSpanCreateInput[]
  ) => Promise<void>;
  handleUpdateWorkUnit: (
    unit: Partial<WorkUnit>,
    detail: Partial<OutsourceDetail | ProductionDetail | InternalDetail | ExtraDetail>,
    timeSpans?: TimeSpanCreateInput[]
  ) => Promise<void>;
  handleDeleteWorkUnit: (unitId: string) => Promise<void>;
  /** 批量删除：内部并发删除 + 末尾强制 reconcile，避免幽灵任务残留 */
  handleBulkDeleteWorkUnits: (unitIds: string[]) => Promise<void>;
  /** 手动刷新：强制从服务端全量对账 work_units（工具栏刷新按钮 / 兜底入口） */
  refreshWorkUnits: () => Promise<WorkUnitView[]>;
}

const FlowContext = createContext<FlowContextValue | null>(null);

/** mutation label 前缀 → 人类可读操作名（undo/redo toast 用，前缀与各 record 调用点对齐） */
const MUTATION_LABEL_TEXT: Record<string, string> = {
  task: '任务更新',
  split: '切割时间段',
  trimHolidays: '裁剪节假日',
  addSpan: '新增时间段',
  updateSpan: '调整时间段',
  removeSpan: '删除时间段',
};

function describeMutationLabel(label: string | undefined): string {
  if (!label) {
    return '上一步操作';
  }
  const prefix = label.split(':')[0];
  const text = MUTATION_LABEL_TEXT[prefix];
  if (text) {
    return text;
  }
  return '上一步操作';
}

export function useFlow(): FlowContextValue {
  const ctx = useContext(FlowContext);
  if (!ctx) throw new Error('useFlow must be used within FlowProvider');
  return ctx;
}

export function FlowProvider({ children }: { children: ReactNode }) {
  const [currentView, setCurrentView] = useState<FlowViewId>('status');
  const [settingsTab, setSettingsTab] = useState<string>('general');
  const [currentAuthority] = useState<string>('ProducerLead');
  const [isLoading, setIsLoading] = useState(true);
  const [apiConnected, setApiConnected] = useState(false);

  // 当前用户来自 AuthContext（单一事实源）
  // 等 loading 完且 currentUser 就绪后才往下走, 避免 useState 锁死空串
  const { currentUser, loading: authLoading } = useAuth();
  const toast = useToast();
  const currentUserId = currentUser?.userId ?? '';

  const [workUnitViews, setWorkUnitViews] = useState<WorkUnitView[]>([]);
  const [users, setUsers] = useState<User[]>(USERS);
  const [userRates, setUserRates] = useState<UserRate[]>(USER_RATES);
  const [vendors, setVendors] = useState<Vendor[]>(VENDORS_INIT);
  const [projects, setProjects] = useState<Project[]>(PROJECTS);
  const [favorites, setFavorites] = useState<string[]>(INITIAL_FAVORITES);
  // 当前项目唯一真相源是 URL（projectId）；初始 null，由 URL 同步 / 冷启动回落赋值
  // TODO(项目选择): 裸入口 /flow（如跨 app 图标切回，路由不带 /p/uuid）会闪一帧"全部"
  //   再跳回上次项目。最小修法：初始值改读 readLastProjectId() 作乐观初值；
  //   代价是 soloProjectId 多一个来源。彻底解法是 URL 作唯一源、删除 soloProjectId。
  const [soloProjectId, setSoloProjectId] = useState<string | null>(null);

  // 分类字典：创建后本地拼 view 需 kind/status 关联对象
  const { workKindCategories, taskStatusCategories } = useCategories();

  // React Query 同步层：作为幽灵任务问题的兜底，统一 reconcile 入口
  const { reconcile: reconcileWorkUnits } = useWorkUnitsSync({
    onReconciled: (fresh) => {
      setWorkUnitViews(fresh);
      if (flowDataCache) {
        flowDataCache = { ...flowDataCache, workUnitViews: fresh };
      }
    },
  });

  const refreshTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isRefreshingRef = useRef<boolean>(false);
  // 版本号：每次 handleUpdateTask 调用递增，getAll() 回来后只有最新版本才 set
  const updateVersionRef = useRef(0);
  /**
   * 按 taskId 串行化服务端写入
   * 职责：本地乐观更新解锁后用户可能快速连按 Ctrl+Z，多次写入若并发抵达服务端可能乱序生效
   * 场景：rapid undo / redo / 拖动同一任务的高频更新
   * 可替换性：换 React Query 后由 mutationCache 天然串行，移除本 ref 即可
   */
  const writeQueueRef = useRef<Map<string, Promise<unknown>>>(new Map());
  // ref 引用最新 state，避免 handler 闭包捕获旧快照
  const workUnitViewsRef = useRef(workUnitViews);
  workUnitViewsRef.current = workUnitViews;
  const usersRef = useRef(users);
  usersRef.current = users;
  const userRatesRef = useRef(userRates);
  userRatesRef.current = userRates;
  const vendorsRef = useRef(vendors);
  vendorsRef.current = vendors;
  const projectsRef = useRef(projects);
  projectsRef.current = projects;
  // 撤销 / 重做命令栈：撤销 = 派发逆向 mutation 走和正向更新同一条管线
  // 在 applyTaskUpdate 定义之后绑定具体的 forward / inverse 闭包
  const mutationHistory = useMutationHistory({
    onFailure: (err, kind) => {
      console.warn(`[mutationHistory] ${kind} failed`, err);
      if (kind === 'undo') {
        toast.error('撤销落库失败，已还原历史栈，可重试');
      } else {
        toast.error('重做落库失败，已还原历史栈，可重试');
      }
    },
    onReplay: (label, kind) => {
      // 让 Ctrl+Z/Y 可见：用户必须知道自己刚撤销/重做了什么（本次幽灵条事故的教训）
      if (kind === 'undo') {
        toast.info(`已撤销：${describeMutationLabel(label)}`);
      } else {
        toast.info(`已重做：${describeMutationLabel(label)}`);
      }
    },
  });

  useEffect(() => {
    // 等 AuthContext 就绪: 权限未下发前不发数据请求 (按权限选择性拉取依赖 permissions)
    if (authLoading || !currentUser) return;

    const permSet = new Set(currentUser.permissions);
    // 缓存失效键: 换号 / 权限变更后旧缓存作废, 防止渲染上一个身份的数据
    const cacheKey = `${currentUser.userId}|${[...currentUser.permissions].sort().join(',')}`;

    // 无权的数据置空且不发请求; 有权但请求失败 (403/网络) 也置空, 单项失败不拖垮整体
    const fetchSafe = async <T,>(allowed: boolean, name: string, fetcher: () => Promise<T[]>): Promise<T[]> => {
      if (!allowed) return [];
      try {
        return await fetcher();
      } catch (err) {
        console.warn(`[FlowProvider] ${name} 拉取失败 (无权或网络问题), 置空降级`, err);
        return [];
      }
    };

    // 拉取计划与后端 v4 读端权限码对齐 (users/projects 是 auth_only 引用数据, 总是拉)
    const fetchFlowData = async () => {
      const [usersData, userRatesData, vendorsData, projectRefsData, workUnitsData, projectFinancialsData] =
        await Promise.all([
          fetchSafe(true, 'users', () => api.users.getAll()),
          fetchSafe(permSet.has(PERMISSIONS.FLOW.FINANCIAL.VIEW), 'userRates', () => api.userRates.getAll()),
          fetchSafe(permSet.has(PERMISSIONS.FLOW.VENDORS.VIEW), 'vendors', () => api.vendors.getAll()),
          fetchSafe(true, 'projects', () => api.projects.getAll()),
          fetchSafe(
            permSet.has(PERMISSIONS.FLOW.WORK_UNITS.VIEW) || permSet.has(PERMISSIONS.FLOW.TIMELINE.VIEW),
            'workUnits',
            () => api.workUnits.getAll(),
          ),
          fetchSafe(permSet.has(PERMISSIONS.FLOW.FINANCIAL.VIEW), 'projectFinancials', () => api.projects.getFinancials()),
        ]);

      // 项目读端是无财务字段的引用形态; 持 FINANCIAL.VIEW 才拉财务读端, 按 id 把 budget merge 回项目
      const budgetById = new Map(projectFinancialsData.map((f) => [f.id, f.budget]));
      const projectsData = projectRefsData.map((p) => {
        const budget = budgetById.get(p.id);
        if (budget === undefined) {
          return p;
        }
        return { ...p, budget };
      });

      return [usersData, userRatesData, vendorsData, projectsData, workUnitsData] as const;
    };

    const applyData = (
      usersData: User[],
      userRatesData: UserRate[],
      vendorsData: Vendor[],
      projectsData: Project[],
      workUnitsData: WorkUnitView[],
    ) => {
      setUsers(usersData);
      setUserRates(userRatesData);
      setVendors(vendorsData);
      setProjects(projectsData);
      setWorkUnitViews(workUnitsData);
      flowDataCache = {
        cacheKey,
        users: usersData,
        userRates: userRatesData,
        vendors: vendorsData,
        projects: projectsData,
        workUnitViews: workUnitsData,
      };
    };

    const loadData = async () => {
      // 缓存命中 (同身份同权限) 先渲染缓存, 立即结束 loading, 后台静默刷新
      if (flowDataCache && flowDataCache.cacheKey === cacheKey) {
        setUsers(flowDataCache.users);
        setUserRates(flowDataCache.userRates);
        setVendors(flowDataCache.vendors);
        setProjects(flowDataCache.projects);
        setWorkUnitViews(flowDataCache.workUnitViews);
        setApiConnected(true);
        setIsLoading(false);
        // 静默刷新：延迟执行，避免在用户交互时立即刷新
        setTimeout(() => {
          silentRefresh();
        }, 1000);
        return;
      }

      // 首次加载 / 缓存失效: 全量拉取
      try {
        const health = await api.health.check();
        if (health.status === 'healthy' && health.database) {
          setApiConnected(true);
          const [usersData, userRatesData, vendorsData, projectsData, workUnitsData] =
            await fetchFlowData();
          applyData(usersData, userRatesData, vendorsData, projectsData, workUnitsData);
        }
      } catch {
        // 只有 health 检查失败才视为后端断连; 单项数据 403 已在 fetchSafe 内降级
        setApiConnected(false);
      } finally {
        setIsLoading(false);
      }
    };

    // 静默刷新：不设 loading，后台更新数据并刷新缓存
    // 使用防抖机制，避免频繁刷新
    const silentRefresh = async () => {
      // 如果正在刷新，跳过本次请求
      if (isRefreshingRef.current) return;

      // 清除之前的定时器
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }

      // 延迟执行，避免在用户交互时立即刷新
      refreshTimerRef.current = setTimeout(async () => {
        if (isRefreshingRef.current) return;
        isRefreshingRef.current = true;

        try {
          const health = await api.health.check();
          if (health.status !== 'healthy' || !health.database) {
            isRefreshingRef.current = false;
            return;
          }
          const [usersData, userRatesData, vendorsData, projectsData, workUnitsData] =
            await fetchFlowData();
          applyData(usersData, userRatesData, vendorsData, projectsData, workUnitsData);
        } catch {
          // 静默刷新失败不影响用户体验
        } finally {
          isRefreshingRef.current = false;
        }
      }, 500); // 延迟500ms执行，避免立即刷新
    };

    loadData();

    // 清理函数：组件卸载时清除定时器
    return () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
        refreshTimerRef.current = null;
      }
    };
  }, [authLoading, currentUser]);

  // 窗口重新聚焦时静默对账：消除离开期间被其他客户端/操作产生的漂移
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      reconcileWorkUnits().catch(() => { /* 静默：下次再试 */ });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [reconcileWorkUnits]);

  // 强制使用亮色模式，防止系统暗色模式影响页面
  useEffect(() => {
    const ensureLightMode = () => {
      const html = document.documentElement;
      html.classList.remove('dark');
      html.classList.add('light');
      // 移除可能被系统自动添加的暗色模式相关属性
      html.style.colorScheme = 'light';
    };
    
    ensureLightMode();
    
    // 监听可能的暗色模式变化并强制保持亮色模式
    const observer = new MutationObserver(() => {
      ensureLightMode();
    });
    
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    
    // 监听系统主题变化，确保不会自动切换
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      ensureLightMode();
    };
    mediaQuery.addEventListener('change', handleChange);
    
    return () => {
      observer.disconnect();
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

  /**
   * 同步把 payload 落到本地 React state
   * 职责：在不发任何请求的前提下按字段级 patch 推演出"操作后"的本地 state，
   *       同时捕获被覆盖字段的旧值，返回字段级反向回滚闭包
   * 场景：乐观更新主路径；写失败时 rollback 只还原本次摸过的字段，
   *       不波及其它并发乐观补丁（替代整库快照恢复）
   * 可替换性：未来接 React Query 时，用 setQueryData 替换内部实现，签名不变
   */
  const applyLocalPatch = useCallback(
    (
      payload: TaskUpdatePayload,
    ): { rollback: () => void } => {
      const hasUnit = payload.unit && Object.keys(payload.unit).length > 0;
      const hasSpan = payload.timeSpan !== undefined;
      const hasLane = payload.laneIndex !== undefined;
      const hasSpanActive = payload.spanActive !== undefined;

      // —— 旧值捕获：只捕获本次要覆盖的字段，供失败后字段级回滚 ——
      const beforeView = workUnitViewsRef.current.find(
        (wuv) => wuv.unit.id === payload.unitId,
      );
      const beforeTimeSpans = beforeView?.timeSpans ?? [];
      const targetSpanId = payload.spanId ?? payload.timeSpan?.id;
      let beforeEntry: (typeof beforeTimeSpans)[number] | undefined = undefined;
      if (targetSpanId) {
        beforeEntry = beforeTimeSpans.find((ts) => ts.span?.id === targetSpanId);
      }

      // 单元字段：捕获 payload.unit 同名键的旧值
      let capturedUnitFields: Record<string, unknown> | null = null;
      if (hasUnit && payload.unit && beforeView) {
        capturedUnitFields = {};
        for (const key of Object.keys(payload.unit)) {
          capturedUnitFields[key] = (beforeView.unit as unknown as Record<string, unknown>)[key];
        }
      }
      // 改时刻：捕获旧时刻（命中已有段才有旧值可还原）
      let capturedSpanTimes: { startAt: string; endAt: string } | null = null;
      if (hasSpan && payload.timeSpan && beforeEntry?.span) {
        capturedSpanTimes = { startAt: beforeEntry.span.startAt, endAt: beforeEntry.span.endAt };
      }
      // 新建段（本地 append）：回滚 = 按 id 移除
      const spanWasAppended = Boolean(hasSpan && payload.spanIsNew && !beforeEntry);
      // 软删（本地移除）：捕获整条 entry，回滚 = 原样插回
      let capturedRemovedEntry: (typeof beforeTimeSpans)[number] | undefined = undefined;
      if (payload.spanActive === false && payload.spanId && beforeEntry) {
        capturedRemovedEntry = beforeEntry;
      }
      // 行号：旧值可能本来就是 null，用包装对象区分「未捕获」与「旧值为 null」
      let capturedRowIndex: { value: number | null } | null = null;
      if (hasLane && payload.spanId && beforeEntry) {
        capturedRowIndex = { value: beforeEntry.link?.rowIndex ?? null };
      }
      // ADR-0009：单元、时间、行号统一在 workUnitViews 上做乐观补丁
      //   - 单元按 unitId 匹配（taskId 现为复合身份，不能再用作主键）
      //   - 时间/行号按 spanId 定位到具体那条 bar 的 (span, link)
      if (hasUnit || hasSpan || hasLane || hasSpanActive) {
        setWorkUnitViews((prev) => {
          const next = prev.map((wuv) => {
            if (wuv.unit.id !== payload.unitId) return wuv;
            const nextUnit = hasUnit ? { ...wuv.unit, ...payload.unit } : wuv.unit;
            let nextTimeSpans = wuv.timeSpans;
            const existing = wuv.timeSpans ?? [];
            // 时间补丁：按 timeSpan.id 命中
            if (hasSpan && payload.timeSpan) {
              const span = payload.timeSpan;
              const idx = existing.findIndex((ts) => ts.span?.id === span.id);
              if (idx >= 0) {
                const prevEntry = existing[idx];
                nextTimeSpans = [
                  ...nextTimeSpans.slice(0, idx),
                  { ...prevEntry, span: { ...prevEntry.span, id: span.id, startAt: span.startAt, endAt: span.endAt } },
                  ...nextTimeSpans.slice(idx + 1),
                ];
              } else if (payload.spanIsNew) {
                // 新建段：本地 append 一条 bar 立即可见；link 用乐观占位（id/真值由 getAll 回灌）
                const optimisticEntry = {
                  span: { id: span.id, startAt: span.startAt, endAt: span.endAt, isActive: true, createdAt: '', updatedAt: '' },
                  link: { id: `optimistic-${span.id}`, workUnitId: payload.unitId, timeSpanId: span.id, isActive: true, rowIndex: payload.rowIndex ?? null },
                };
                nextTimeSpans = [...nextTimeSpans, optimisticEntry];
              }
            }
            // 软删补丁：从列表移除该 bar（投影层不读 isActive，靠移除生效）
            if (payload.spanActive === false && payload.spanId) {
              nextTimeSpans = nextTimeSpans.filter((ts) => ts.span?.id !== payload.spanId);
            }
            // 行号补丁：写进对应 link.rowIndex（投影层从此直读）
            if (hasLane && payload.spanId) {
              const idx = nextTimeSpans.findIndex((ts) => ts.span?.id === payload.spanId);
              if (idx >= 0) {
                const prevEntry = nextTimeSpans[idx];
                nextTimeSpans = [
                  ...nextTimeSpans.slice(0, idx),
                  { ...prevEntry, link: { ...prevEntry.link, rowIndex: payload.laneIndex ?? null } },
                  ...nextTimeSpans.slice(idx + 1),
                ];
              }
            }
            return { ...wuv, unit: nextUnit, timeSpans: nextTimeSpans };
          });
          workUnitViewsRef.current = next; // 同步更新 ref 供快速连击下一次 patch 读取
          return next;
        });
      }

      // 字段级反向回滚：在「当前」state 上原位还原本次摸过的字段，
      // 期间落地的其它乐观补丁（别的 unit / 别的 span / 别的字段）原样保留
      const rollback = () => {
        setWorkUnitViews((prev) => {
          const next = prev.map((wuv) => {
            if (wuv.unit.id !== payload.unitId) return wuv;
            let nextUnit = wuv.unit;
            if (capturedUnitFields) {
              nextUnit = { ...wuv.unit, ...capturedUnitFields };
            }
            let nextTimeSpans = wuv.timeSpans ?? [];
            if (spanWasAppended && targetSpanId) {
              // 本地新增段的回滚 = 移除该段
              nextTimeSpans = nextTimeSpans.filter((ts) => ts.span?.id !== targetSpanId);
            }
            if (capturedSpanTimes && targetSpanId) {
              const idx = nextTimeSpans.findIndex((ts) => ts.span?.id === targetSpanId);
              if (idx >= 0) {
                const prevEntry = nextTimeSpans[idx];
                nextTimeSpans = [
                  ...nextTimeSpans.slice(0, idx),
                  {
                    ...prevEntry,
                    span: { ...prevEntry.span, startAt: capturedSpanTimes.startAt, endAt: capturedSpanTimes.endAt },
                  },
                  ...nextTimeSpans.slice(idx + 1),
                ];
              }
            }
            const removedEntry = capturedRemovedEntry;
            if (removedEntry?.span) {
              // 软删的回滚 = 原样插回（已存在则不重复插）
              const exists = nextTimeSpans.some((ts) => ts.span?.id === removedEntry.span?.id);
              if (!exists) {
                nextTimeSpans = [...nextTimeSpans, removedEntry];
              }
            }
            if (capturedRowIndex && targetSpanId) {
              const idx = nextTimeSpans.findIndex((ts) => ts.span?.id === targetSpanId);
              if (idx >= 0) {
                const prevEntry = nextTimeSpans[idx];
                nextTimeSpans = [
                  ...nextTimeSpans.slice(0, idx),
                  { ...prevEntry, link: { ...prevEntry.link, rowIndex: capturedRowIndex.value } },
                  ...nextTimeSpans.slice(idx + 1),
                ];
              }
            }
            return { ...wuv, unit: nextUnit, timeSpans: nextTimeSpans };
          });
          workUnitViewsRef.current = next;
          return next;
        });
      };

      return { rollback };
    },
    [],
  );

  /**
   * 按 taskId 串行执行服务端写入任务
   * 职责：保证同一任务的多次写按时间顺序到达服务端，避免乱序覆盖
   * 可替换性：换 React Query 后由 mutationCache 天然串行，可移除
   */
  const enqueueWrite = useCallback(
    (taskId: string, fn: () => Promise<unknown>): Promise<unknown> => {
      const prev = writeQueueRef.current.get(taskId) ?? Promise.resolve();
      const next = prev.then(fn, fn); // 不管 prev 成败都跑 fn
      writeQueueRef.current.set(taskId, next);
      next.finally(() => {
        if (writeQueueRef.current.get(taskId) === next) {
          writeQueueRef.current.delete(taskId);
        }
      });
      return next;
    },
    [],
  );

  /**
   * 任务更新的统一执行器：乐观本地补丁 + 后台串行落库
   * 职责：让 forward / inverse 都享受同一条乐观更新管线
   * 场景：拖拽、编辑、撤销、重做
   * 可替换性：未来接 React Query useMutation，本函数体替换为 mutate 即可
   */
  const applyTaskUpdate = useCallback(
    async (payload: TaskUpdatePayload): Promise<void> => {
      if (!apiConnected) return;

      // ① 同步：先把本地 state 推演到操作后状态，用户立即看到视觉变化
      const { rollback } = applyLocalPatch(payload);

      const unitPatch = payload.unit ?? {};
      const hasUnitPatch = Object.keys(unitPatch).length > 0;
      const timeSpans: TimeSpanCreateInput[] | undefined = payload.timeSpan
        ? [
            {
              id: payload.timeSpan.id,
              startAt: payload.timeSpan.startAt,
              endAt: payload.timeSpan.endAt,
              isActive: true,
            },
          ]
        : undefined;

      // ② 后台串行：写服务端；三条写路径彻底解耦（ADR-0009），避免并发抢同一条 link
      //   - 改时间：已存在的段走 update_time_span（只改时刻、不重建 link）
      //   - 新建段：走 workUnits.update 的 upsert（建 span+link）
      //   - 单元字段：workUnits.update 不带 time_spans（不触发 link 重建）
      //   - 行号：updateLinkLayout 只改 link 布局字段
      const writePromise = enqueueWrite(payload.taskId, async () => {
        const writes: Promise<unknown>[] = [];

        if (payload.spanActive !== undefined && payload.spanId) {
          // 软删 / 恢复一段（切割撤销 / 重做）：同步设 span 与 link 的 is_active，不物理删除
          writes.push(api.timeSpans.setActive(payload.spanId, payload.spanActive));
        } else if (timeSpans && payload.spanIsNew) {
          if (payload.rowIndex !== undefined && payload.timeSpan) {
            // 切割等：干净加段，落确定行号，按 spanId 幂等 upsert（保 redo）；不碰其它段、不全删重建
            writes.push(api.workUnits.addTimeSpan(payload.unitId, {
              spanId: payload.timeSpan.id,
              startAt: payload.timeSpan.startAt,
              endAt: payload.timeSpan.endAt,
              rowIndex: payload.rowIndex,
            }));
          } else {
            // 无 span 任务首次设时间：沿用原 upsert 建 span+link（无既有段，全删重建无害）
            writes.push(api.workUnits.update(payload.unitId, unitPatch, undefined, timeSpans));
          }
        } else {
          // 改已有段的时间：走 update_time_span，不碰 link
          if (payload.timeSpan && payload.spanId) {
            writes.push(
              api.timeSpans.update(payload.spanId, {
                startAt: payload.timeSpan.startAt,
                endAt: payload.timeSpan.endAt,
              }),
            );
          }
          // 单元字段：单独写，不带 time_spans（不重建 link）
          if (hasUnitPatch) {
            writes.push(api.workUnits.update(payload.unitId, unitPatch));
          }
          // 行号：只改对应 link 布局（与时间写解耦，不再竞争）
          if (payload.laneIndex !== undefined && payload.spanId) {
            writes.push(
              api.workUnits.updateLinkLayout({
                workUnitId: payload.unitId,
                timeSpanId: payload.spanId,
                rowIndex: payload.laneIndex,
              }),
            );
          }
        }

        await Promise.all(writes);
      });

      // ③ await 落库：失败必须真实抛错——裁剪的 done[] 兜底、撤销栈回滚、调用方 toast
      //    全依赖这里的异常传播（暗病#1）。乐观补丁已在 ① 同步生效，await 不阻塞视觉反馈
      try {
        await writePromise;
      } catch (err) {
        console.warn('[applyTaskUpdate] server write failed, rolling back local patch', err);
        // 字段级回滚（暗病#2）：只还原本次摸过的字段，不抹并发乐观补丁
        rollback();
        // 兜底对账：同字段连击 + 前一笔失败的极端时序字段级回滚救不了，拉服务端真值收敛
        reconcileWorkUnits().catch((reconcileErr) => {
          console.warn('[applyTaskUpdate] reconcile after write failure failed', reconcileErr);
        });
        throw err;
      }
    },
    [apiConnected, applyLocalPatch, enqueueWrite, reconcileWorkUnits],
  );

  // 时间线投影层（ADR-0009）：唯一遍历多段处
  // 一个 WorkUnit × N 个 TimeSpan → N 条 LegacyTask（每条 = 一条 bar）
  // 行号 row_index 从 link 直读（持久化），不再依赖旧 timeline_layout_prefs 影子表
  const legacyTasks = useMemo<LegacyTask[]>(() => {
    return workUnitViews.flatMap((wuv) => {
      const spans = wuv.timeSpans ?? [];
      // 无段的 unit 不投影：时间线只画有时间的段，0 段任务从时间线隐身（任务列表仍可见）
      if (spans.length === 0) {
        return [];
      }
      // 按 startAt 升序定首段：多段视觉归属（非首段虚线）依赖稳定的段序
      const sortedSpans = [...spans].sort((a, b) =>
        (a.span.startAt ?? '').localeCompare(b.span.startAt ?? ''),
      );
      return sortedSpans.map((ts, spanIndex) => ({
        id: encodeTaskKey(wuv.unit.id, ts.span.id),
        unitId: wuv.unit.id,
        spanId: ts.span.id,
        linkId: ts.link?.id,
        name: wuv.unit.name,
        code: wuv.unit.code,
        workKindId: wuv.unit.workKindId,
        startDate: ts.span.startAt ?? '',
        endDate: ts.span.endAt,
        userId: wuv.unit.assigneeId,
        projectId: wuv.unit.projectId,
        status: wuv.unit.statusId,
        parentId: undefined,
        abnormalDuration: 0,
        feedbackDuration: 0,
        collaboratorIds: [],
        duration: 1,
        // 行号从 link 直读（持久化）；空则交给前端兜底排布
        laneIndex: ts.link?.rowIndex ?? undefined,
        unitSpanIndex: spanIndex,
        unitSpanCount: sortedSpans.length,
      }));
    });
  }, [workUnitViews]);

  const handleUpdateTask = useCallback(
    async (updatedTask: LegacyTask & Record<string, unknown>) => {
      if (!apiConnected) return;
      // 复合身份解析（ADR-0009）：优先用投影带来的显式字段，回退解码 id
      const decoded = decodeTaskKey(updatedTask.id);
      const unitId = updatedTask.unitId ?? decoded.unitId;
      const spanId = updatedTask.spanId ?? decoded.spanId;
      const wuv = workUnitViewsRef.current.find((w) => w.unit.id === unitId);
      if (!wuv) return;
      // 命中这条 bar 对应的段（非首段塌缩）
      let matchedEntry = undefined as (typeof wuv.timeSpans)[number] | undefined;
      if (spanId) {
        matchedEntry = wuv.timeSpans?.find((ts) => ts.span?.id === spanId);
      }
      if (!matchedEntry) {
        matchedEntry = wuv.timeSpans?.[0];
      }
      const timeSpan = matchedEntry?.span;

      const statusIdMap: Record<string, string> = {
        TODO: 'WORK_IN_PROGRESS',
        IN_PROGRESS: 'WORK_IN_PROGRESS',
        DONE: 'DONE',
        WORK_IN_PROGRESS: 'WORK_IN_PROGRESS',
      };
      const mappedStatusId = statusIdMap[String(updatedTask.status)] ?? updatedTask.status ?? 'WORK_IN_PROGRESS';

      // ---- forward patch（即将写入的新值）----
      const forwardUnit: TaskUpdatePayload['unit'] = {};
      // ---- inverse patch（操作前的旧值，用于 undo）----
      const inverseUnit: TaskUpdatePayload['unit'] = {};

      if (updatedTask.name !== undefined && String(updatedTask.name) !== (wuv.unit.name ?? '')) {
        forwardUnit.name = String(updatedTask.name);
        inverseUnit.name = wuv.unit.name ?? '';
      }
      if (updatedTask.code !== undefined && String(updatedTask.code) !== (wuv.unit.code ?? '')) {
        forwardUnit.code = String(updatedTask.code);
        inverseUnit.code = wuv.unit.code ?? '';
      }
      if (updatedTask.workKindId !== undefined && String(updatedTask.workKindId) !== (wuv.unit.workKindId ?? '')) {
        forwardUnit.workKindId = String(updatedTask.workKindId);
        inverseUnit.workKindId = wuv.unit.workKindId ?? '';
      }
      if (mappedStatusId !== (wuv.unit.statusId ?? '')) {
        forwardUnit.statusId = mappedStatusId;
        inverseUnit.statusId = wuv.unit.statusId ?? '';
      }
      if (updatedTask.projectId !== undefined && String(updatedTask.projectId ?? '') !== (wuv.unit.projectId ?? '')) {
        forwardUnit.projectId = updatedTask.projectId && String(updatedTask.projectId).trim() ? String(updatedTask.projectId) : undefined;
        inverseUnit.projectId = wuv.unit.projectId ?? undefined;
      }
      if (updatedTask.userId !== undefined && updatedTask.userId !== wuv.unit.assigneeId) {
        forwardUnit.assigneeId = updatedTask.userId ? String(updatedTask.userId) : undefined;
        inverseUnit.assigneeId = wuv.unit.assigneeId ?? undefined;
      }

      // ---- timeSpan：以同一个 id 为锚记录前后值 ----
      let forwardSpan: TaskUpdatePayload['timeSpan'];
      let inverseSpan: TaskUpdatePayload['timeSpan'];
      if (updatedTask.startDate || updatedTask.endDate) {
        const spanId = timeSpan?.id || generateUUID();
        const nextStart = String(updatedTask.startDate || timeSpan?.startAt || '');
        const nextEnd = String(updatedTask.endDate || updatedTask.startDate || timeSpan?.endAt || '');
        forwardSpan = { id: spanId, startAt: nextStart, endAt: nextEnd };
        // 没有原 span 时，inverse 用 next 值占位避免 undo 反向创建空 span（这种情况是新建任务的首次写入，
        // 由 handleCreateTask 创建链路负责，本路径不进入）
        if (timeSpan) {
          inverseSpan = { id: spanId, startAt: timeSpan.startAt, endAt: timeSpan.endAt };
        }
      }

      // ---- laneIndex：从命中段的 link 直读旧行号（ADR-0009，不再走影子表）----
      let forwardLane: number | null | undefined;
      let inverseLane: number | null | undefined;
      if (updatedTask.laneIndex !== undefined) {
        const nextLane = updatedTask.laneIndex as number;
        let prevRowIndex: number | null = null;
        if (matchedEntry?.link?.rowIndex !== undefined && matchedEntry?.link?.rowIndex !== null) {
          prevRowIndex = matchedEntry.link.rowIndex;
        }
        if (prevRowIndex !== nextLane) {
          forwardLane = nextLane;
          inverseLane = prevRowIndex;
        }
      }

      // 没有任何实际变化时不记录历史也不发请求
      const hasForward =
        Object.keys(forwardUnit).length > 0 || forwardSpan !== undefined || forwardLane !== undefined;
      if (!hasForward) return;

      let forwardUnitPatch: TaskUpdatePayload['unit'] = undefined;
      if (Object.keys(forwardUnit).length > 0) {
        forwardUnitPatch = forwardUnit;
      }
      let inverseUnitPatch: TaskUpdatePayload['unit'] = undefined;
      if (Object.keys(inverseUnit).length > 0) {
        inverseUnitPatch = inverseUnit;
      }
      // 段是否已存在：决定时间写走 update_time_span（已存在）还是 upsert（新建）
      const spanIsNew = !timeSpan;
      const forwardPayload: TaskUpdatePayload = {
        taskId: updatedTask.id,
        unitId,
        spanId,
        spanIsNew,
        unit: forwardUnitPatch,
        timeSpan: forwardSpan,
        laneIndex: forwardLane,
      };
      const inversePayload: TaskUpdatePayload = {
        taskId: updatedTask.id,
        unitId,
        spanId,
        spanIsNew,
        unit: inverseUnitPatch,
        timeSpan: inverseSpan,
        laneIndex: inverseLane,
      };

      // 先记录命令栈，再执行 forward；mutationHistory 内部有 isReplaying 守卫
      // 保证 undo 派发 inverse 时不会反向入栈
      mutationHistory.record({
        label: `task:${updatedTask.id}:update`,
        forward: () => applyTaskUpdate(forwardPayload),
        inverse: () => applyTaskUpdate(inversePayload),
      });

      try {
        await applyTaskUpdate(forwardPayload);
      } catch (e) {
        console.error(e);
        toast.error('保存失败，已回滚本地修改');
      }
    },
    [apiConnected, applyTaskUpdate, mutationHistory, toast],
  );

  /**
   * 切割一条时间条 = 同一任务下「原段缩短 + 新增一段」（切段不切任务）
   * 职责：把一次切割编排成一个可整体撤销的复合 mutation
   * 场景：时间线 C 键切割；任务数不变、名字不动，两段落同一行
   * 可替换性：左段改时刻 / 右段加段 / 软删 均复用 applyTaskUpdate 管线，本函数只做编排
   */
  const handleSplitTimeSpan = useCallback(
    async (unitId: string, spanId: string, splitAtISO: string, rowIndex: number) => {
      if (!apiConnected) return;
      const wuv = workUnitViewsRef.current.find((w) => w.unit.id === unitId);
      if (!wuv) return;
      const entry = wuv.timeSpans?.find((ts) => ts.span?.id === spanId);
      if (!entry?.span) return;

      const origStart = entry.span.startAt;
      const origEnd = entry.span.endAt;
      // 切点必须严格落在原段内部，否则不是有效切割（快速失败）
      const startMs = new Date(origStart).getTime();
      const endMs = new Date(origEnd).getTime();
      const splitMs = new Date(splitAtISO).getTime();
      if (!(splitMs > startMs && splitMs < endMs)) return;

      // 闭区间切割（ADR-0014）：splitAtISO 是右段起点暗号，左段止点 = 切点前一单元
      const leftEndPoint = shiftHalfDayPoint(decodeSpanStart(splitAtISO), -1);
      const leftEndAt = encodeSpanEnd(leftEndPoint.date, leftEndPoint.slot);

      const newSpanId = generateUUID();
      const leftTaskId = encodeTaskKey(unitId, spanId);
      const rightTaskId = encodeTaskKey(unitId, newSpanId);

      const forward = async () => {
        // 左段：截断到切点 + 固化当前行号（确保与右段同行）
        await applyTaskUpdate({
          taskId: leftTaskId,
          unitId,
          spanId,
          spanIsNew: false,
          timeSpan: { id: spanId, startAt: origStart, endAt: leftEndAt },
          laneIndex: rowIndex,
        });
        // 右段：新增段，落确定行号（同行），按 spanId 幂等 upsert
        await applyTaskUpdate({
          taskId: rightTaskId,
          unitId,
          spanId: newSpanId,
          spanIsNew: true,
          timeSpan: { id: newSpanId, startAt: splitAtISO, endAt: origEnd },
          rowIndex,
        });
      };
      const inverse = async () => {
        // 顺序与 forward 相反：先软删右段，再把左段时间还原，避免中间态命中重叠
        await applyTaskUpdate({
          taskId: rightTaskId,
          unitId,
          spanId: newSpanId,
          spanActive: false,
        });
        await applyTaskUpdate({
          taskId: leftTaskId,
          unitId,
          spanId,
          spanIsNew: false,
          timeSpan: { id: spanId, startAt: origStart, endAt: origEnd },
        });
      };

      mutationHistory.record({ label: `split:${unitId}:${spanId}`, forward, inverse });
      try {
        await forward();
      } catch (e) {
        console.error(e);
        toast.error('切割失败，已回滚本地修改');
      }
    },
    [apiConnected, applyTaskUpdate, mutationHistory, toast],
  );

  /**
   * 一键裁剪节假日 = 每条 bar「原段缩为首工作段 + 新增其余工作段」（裁段不裁任务）
   * 职责：把一批 bar 的裁剪编排成一个可整体撤销的复合 mutation
   * 场景：时间线右键「裁剪节假日」，支持多选段批量
   * 可替换性：休息日来源收敛在 api.holidays，求差算法收敛在 subtractHolidays；
   *           本函数只做取数/分流/编排，全部写入复用 applyTaskUpdate 管线
   */
  const handleTrimHolidaySpans = useCallback(
    async (taskIds: string[]) => {
      if (!apiConnected) return;

      // 取数：解析每条 bar 的段快照（占位条 / 已不存在的直接跳过）
      interface TrimCandidate {
        unitId: string;
        spanId: string;
        origStart: string;
        origEnd: string;
        rowIndex: number;
      }
      const candidates: TrimCandidate[] = [];
      for (const taskId of taskIds) {
        const { unitId, spanId } = decodeTaskKey(taskId);
        if (!unitId || !spanId) continue;
        const wuv = workUnitViewsRef.current.find((w) => w.unit.id === unitId);
        const entry = wuv?.timeSpans?.find((ts) => ts.span?.id === spanId);
        if (!entry?.span) continue;
        let rowIndex = 0;
        if (entry.link?.rowIndex !== undefined && entry.link?.rowIndex !== null) {
          rowIndex = entry.link.rowIndex;
        }
        candidates.push({
          unitId,
          spanId,
          origStart: entry.span.startAt,
          origEnd: entry.span.endAt,
          rowIndex,
        });
      }
      if (candidates.length === 0) {
        toast.info('没有可裁剪的时间段');
        return;
      }

      // 取休息日：覆盖全部候选段的最小日期窗口一次取全；失败零写入（快速失败）
      let minDate = candidates[0].origStart.slice(0, 10);
      let maxDate = candidates[0].origEnd.slice(0, 10);
      for (const candidate of candidates) {
        const startKey = candidate.origStart.slice(0, 10);
        const endKey = candidate.origEnd.slice(0, 10);
        if (startKey < minDate) minDate = startKey;
        if (endKey > maxDate) maxDate = endKey;
      }
      let offDays: Set<string>;
      try {
        offDays = await api.holidays.getRestDaySet(minDate, maxDate);
      } catch (e) {
        console.error(e);
        toast.error('节假日数据获取失败，未执行裁剪');
        return;
      }

      // 分流：无交集跳过 / 整段在假期内不裁不删（删除是另一语义，留给用户）/ 其余进编排队列
      interface TrimPlanItem extends TrimCandidate {
        segments: HolidayTrimSegment[];
        /** record 前预生成的新段 id（segments[1..] 一一对应），redo 重放幂等 */
        newSpanIds: string[];
      }
      const queue: TrimPlanItem[] = [];
      let unchangedCount = 0;
      let fullyTrimmedCount = 0;
      for (const candidate of candidates) {
        const segments = subtractHolidays(candidate.origStart, candidate.origEnd, offDays);
        if (isFullyTrimmed(segments)) {
          fullyTrimmedCount += 1;
          continue;
        }
        if (isUnchanged(segments, candidate.origStart, candidate.origEnd)) {
          unchangedCount += 1;
          continue;
        }
        const newSpanIds: string[] = [];
        for (let i = 1; i < segments.length; i++) {
          newSpanIds.push(generateUUID());
        }
        queue.push({ ...candidate, segments, newSpanIds });
      }

      if (queue.length === 0) {
        if (fullyTrimmedCount > 0) {
          toast.warning(
            `无可裁剪：${fullyTrimmedCount} 段整段在周末/假期内（如需移除请手动删除）`,
          );
        } else {
          toast.info(`所选 ${candidates.length} 段均不与周末/节假日相交，无需裁剪`);
        }
        return;
      }

      // 已完成子操作日志：部分失败时 inverse 只回滚做过的步骤
      type CompletedOp =
        | { kind: 'shrunk'; item: TrimPlanItem }
        | { kind: 'added'; item: TrimPlanItem; spanId: string };
      const done: CompletedOp[] = [];

      const forward = async () => {
        // redo 重放前清空上一轮日志；新段按预生成 id 幂等 upsert
        done.length = 0;
        for (const item of queue) {
          const firstSegment = item.segments[0];
          // 首段：原 span 缩为第一个工作段 + 固化行号（确保与新段同行）
          await applyTaskUpdate({
            taskId: encodeTaskKey(item.unitId, item.spanId),
            unitId: item.unitId,
            spanId: item.spanId,
            spanIsNew: false,
            timeSpan: { id: item.spanId, startAt: firstSegment.startAt, endAt: firstSegment.endAt },
            laneIndex: item.rowIndex,
          });
          done.push({ kind: 'shrunk', item });
          // 其余段：新增，落同一行
          for (let i = 1; i < item.segments.length; i++) {
            const segment = item.segments[i];
            const newSpanId = item.newSpanIds[i - 1];
            await applyTaskUpdate({
              taskId: encodeTaskKey(item.unitId, newSpanId),
              unitId: item.unitId,
              spanId: newSpanId,
              spanIsNew: true,
              timeSpan: { id: newSpanId, startAt: segment.startAt, endAt: segment.endAt },
              rowIndex: item.rowIndex,
            });
            done.push({ kind: 'added', item, spanId: newSpanId });
          }
        }
      };
      const inverse = async () => {
        // 顺序与 forward 相反：先软删新段，再还原原段时刻，避免中间态命中重叠
        for (const op of [...done].reverse()) {
          if (op.kind === 'added') {
            await applyTaskUpdate({
              taskId: encodeTaskKey(op.item.unitId, op.spanId),
              unitId: op.item.unitId,
              spanId: op.spanId,
              spanActive: false,
            });
          } else {
            await applyTaskUpdate({
              taskId: encodeTaskKey(op.item.unitId, op.item.spanId),
              unitId: op.item.unitId,
              spanId: op.item.spanId,
              spanIsNew: false,
              timeSpan: { id: op.item.spanId, startAt: op.item.origStart, endAt: op.item.origEnd },
            });
          }
        }
      };

      mutationHistory.record({ label: `trimHolidays:${queue.length}`, forward, inverse });
      try {
        await forward();
      } catch (e) {
        console.error(e);
        toast.error(`裁剪部分失败（已完成 ${done.length} 步），可 Ctrl+Z 撤销已完成部分`);
        return;
      }

      const summaryParts: string[] = [`已裁剪 ${queue.length} 段`];
      if (unchangedCount > 0) {
        summaryParts.push(`${unchangedCount} 段无需裁剪`);
      }
      if (fullyTrimmedCount > 0) {
        summaryParts.push(`${fullyTrimmedCount} 段整段在周末/假期内未处理`);
      }
      toast.success(summaryParts.join('，'));
    },
    [apiConnected, applyTaskUpdate, mutationHistory, toast],
  );

  /**
   * 给任务追加一段时间（任务面板下拉「＋新增」）
   * 职责：把「附加一段」编排成一次乐观写；时间是任务的附加集合，不碰任务字段
   * 场景：WorkUnitList 排期下拉新增段；空任务也能从 0 加第一段
   * 可替换性：复用 applyTaskUpdate 的 spanIsNew 分支（走干净 addTimeSpan），本函数只算行号
   */
  const handleAddTimeSpan = useCallback(
    async (unitId: string, span: { startAt: string; endAt: string }) => {
      if (!apiConnected) return;
      const wuv = workUnitViewsRef.current.find((w) => w.unit.id === unitId);
      if (!wuv) return;
      // 行号：继承现有段首个 link 的行号；无段则落 0（绝不传 null）
      let rowIndex = 0;
      const firstLink = wuv.timeSpans?.[0]?.link;
      if (firstLink?.rowIndex !== undefined && firstLink?.rowIndex !== null) {
        rowIndex = firstLink.rowIndex;
      }
      const newSpanId = generateUUID();
      const taskId = encodeTaskKey(unitId, newSpanId);

      const forward = async () => {
        // redo 安全：addTimeSpan 后端按 span_id 幂等 upsert（恢复+更新）
        await applyTaskUpdate({
          taskId,
          unitId,
          spanId: newSpanId,
          spanIsNew: true,
          timeSpan: { id: newSpanId, startAt: span.startAt, endAt: span.endAt },
          rowIndex,
        });
      };
      const inverse = async () => {
        // 撤销加段 = 软删该段
        await applyTaskUpdate({
          taskId,
          unitId,
          spanId: newSpanId,
          spanActive: false,
        });
      };

      mutationHistory.record({ label: `addSpan:${unitId}:${newSpanId}`, forward, inverse });
      try {
        await forward();
      } catch (e) {
        console.error(e);
        toast.error('新增时间段失败，已回滚本地修改');
      }
    },
    [apiConnected, applyTaskUpdate, mutationHistory, toast],
  );

  /**
   * 改某一段的时刻（任务面板下拉逐段编辑）
   * 职责：只改这一段的 startAt/endAt，不动 link、不碰其它段
   * 可替换性：复用 applyTaskUpdate 改时刻分支（走 timeSpans.update）
   */
  const handleUpdateTimeSpan = useCallback(
    async (unitId: string, spanId: string, span: { startAt: string; endAt: string }) => {
      if (!apiConnected) return;
      // 快速失败：段不存在不写不记；快照旧时刻供撤销还原
      const wuv = workUnitViewsRef.current.find((w) => w.unit.id === unitId);
      const entry = wuv?.timeSpans?.find((ts) => ts.span?.id === spanId);
      if (!entry?.span) return;
      const origStart = entry.span.startAt;
      const origEnd = entry.span.endAt;
      if (origStart === span.startAt && origEnd === span.endAt) return;

      const taskId = encodeTaskKey(unitId, spanId);
      const forward = async () => {
        await applyTaskUpdate({
          taskId,
          unitId,
          spanId,
          spanIsNew: false,
          timeSpan: { id: spanId, startAt: span.startAt, endAt: span.endAt },
        });
      };
      const inverse = async () => {
        // 撤销改时刻 = 写回快照的旧时刻
        await applyTaskUpdate({
          taskId,
          unitId,
          spanId,
          spanIsNew: false,
          timeSpan: { id: spanId, startAt: origStart, endAt: origEnd },
        });
      };

      mutationHistory.record({ label: `updateSpan:${unitId}:${spanId}`, forward, inverse });
      try {
        await forward();
      } catch (e) {
        console.error(e);
        toast.error('修改时间段失败，已回滚本地修改');
      }
    },
    [apiConnected, applyTaskUpdate, mutationHistory, toast],
  );

  /**
   * 删除一段（任务面板下拉「✕」）
   * 职责：软删该段（span+link is_active=false），合零删除铁律；删到 0 段任务仍在
   * 可替换性：复用 applyTaskUpdate 软删分支（走 timeSpans.setActive）
   */
  const handleRemoveTimeSpan = useCallback(
    async (unitId: string, spanId: string) => {
      if (!apiConnected) return;
      // 快照时刻与行号：撤销恢复时段要回到原时间线同一行
      const wuv = workUnitViewsRef.current.find((w) => w.unit.id === unitId);
      const entry = wuv?.timeSpans?.find((ts) => ts.span?.id === spanId);
      if (!entry?.span) return;
      const origStart = entry.span.startAt;
      const origEnd = entry.span.endAt;
      let origRowIndex = 0;
      if (entry.link?.rowIndex !== undefined && entry.link?.rowIndex !== null) {
        origRowIndex = entry.link.rowIndex;
      }

      const taskId = encodeTaskKey(unitId, spanId);
      const forward = async () => {
        await applyTaskUpdate({
          taskId,
          unitId,
          spanId,
          spanActive: false,
        });
      };
      const inverse = async () => {
        // spanActive:true 写路径只发 setActive（服务端恢复 span+link，不重复建段）；
        // 同时带 spanIsNew+timeSpan+rowIndex 让本地乐观补丁 re-append，bar 立即回到原行
        await applyTaskUpdate({
          taskId,
          unitId,
          spanId,
          spanActive: true,
          spanIsNew: true,
          timeSpan: { id: spanId, startAt: origStart, endAt: origEnd },
          rowIndex: origRowIndex,
        });
      };

      mutationHistory.record({ label: `removeSpan:${unitId}:${spanId}`, forward, inverse });
      try {
        await forward();
      } catch (e) {
        console.error(e);
        toast.error('删除时间段失败，已回滚本地修改');
      }
    },
    [apiConnected, applyTaskUpdate, mutationHistory, toast],
  );

  const handleUpdateUser = useCallback(
    async (u: User) => {
      setUsers((prev) => prev.map((x) => (x.id === u.id ? u : x)));
      if (apiConnected) {
        try {
          await api.users.update(u.id, u);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleAddUser = useCallback(
    async (u: User) => {
      setUsers((prev) => [...prev, u]);
      if (apiConnected) {
        try {
          await api.users.create(u);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleDeleteUser = useCallback(
    async (userId: string) => {
      setUsers((prev) => prev.filter((x) => x.id !== userId));
      setUserRates((prev) => prev.filter((r) => r.userId !== userId));
      if (apiConnected) {
        try {
          await api.users.delete(userId);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleAddUserRate = useCallback(
    async (r: UserRate) => {
      setUserRates((prev) => [...prev, r]);
      if (apiConnected) {
        try {
          await api.userRates.create(r);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleUpdateUserRate = useCallback(
    async (r: UserRate) => {
      setUserRates((prev) => prev.map((x) => (x.id === r.id ? r : x)));
      if (apiConnected) {
        try {
          await api.userRates.update(r.id, r);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleDeleteUserRate = useCallback(
    async (rateId: string) => {
      setUserRates((prev) => prev.filter((x) => x.id !== rateId));
      if (apiConnected) {
        try {
          await api.userRates.delete(rateId);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleUpdateVendor = useCallback(
    async (v: Vendor) => {
      setVendors((prev) => prev.map((x) => (x.id === v.id ? v : x)));
      if (apiConnected) {
        try {
          await api.vendors.update(v.id, v);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleAddVendor = useCallback(
    async (v: Vendor) => {
      setVendors((prev) => [...prev, v]);
      if (apiConnected) {
        try {
          await api.vendors.create(v);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleDeleteVendor = useCallback(
    async (vendorId: string) => {
      setVendors((prev) => prev.filter((x) => x.id !== vendorId));
      if (apiConnected) {
        try {
          await api.vendors.delete(vendorId);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleAddProject = useCallback(
    async (p: Project) => {
      setProjects((prev) => [...prev, p]);
      if (apiConnected) {
        try {
          await api.projects.create(p);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleUpdateProject = useCallback(
    async (p: Project) => {
      setProjects((prev) => prev.map((x) => (x.id === p.id ? p : x)));
      if (apiConnected) {
        try {
          await api.projects.update(p.id, p);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleToggleProjectStatus = useCallback(
    async (projectId: string) => {
      const project = projects.find((p) => p.id === projectId);
      const newStatus = !project?.isActive;
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, isActive: newStatus } : p))
      );
      if (apiConnected && project) {
        try {
          await api.projects.update(projectId, { isActive: newStatus });
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected, projects]
  );
  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      setWorkUnitViews((prev) => prev.filter((v) => v.unit.projectId !== projectId));
      if (apiConnected) {
        try {
          await api.projects.delete(projectId);
        } catch (e) {
          console.error(e);
        }
      }
    },
    [apiConnected]
  );
  const handleToggleFavorite = useCallback((projectId: string) => {
    setFavorites((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    );
  }, []);

  const handleAddWorkUnit = useCallback(
    async (
      unit: WorkUnit,
      detail: OutsourceDetail | ProductionDetail | InternalDetail | ExtraDetail,
      timeSpans?: TimeSpanCreateInput[]
    ) => {
      if (!apiConnected) return;
      // 失败不再吞: 抛给调用方(机制层)呈现, 杜绝"点了没反应也没报错"
      // id 由前端生成、unit 字段完整; create 返回值可能不全, 仅用于确认落库成功
      await api.workUnits.create(unit, detail, timeSpans);
      // 即时局部更新: 用提交的 unit 本地拼 view append, 取代「create 后全量 getAll」反模式
      // 与后端的细微字段差异由工具栏手动刷新 (reconcile) 兜底对齐
      const kind = workKindCategories.find((c) => c.id === unit.workKindId);
      const view = buildLocalWorkUnitView({
        unit,
        kind: kind ?? ({} as WorkKindCategory),
        detail,
        timeSpans,
        status: taskStatusCategories.find((s) => s.id === unit.statusId),
        project: projects.find((p) => p.id === unit.projectId),
        owner: users.find((u) => u.id === unit.ownerId),
        assignee: users.find((u) => u.id === unit.assigneeId),
      });
      setWorkUnitViews((prev) => [view, ...prev]);
    },
    [apiConnected, workKindCategories, taskStatusCategories, projects, users]
  );

  /**
   * 通用任务创建入口：走 runTaskCreate 机制/策略层（收编遗留 handleAddTask 孤岛）
   * 职责：注入 FlowProvider 级依赖与回调，校验/策略展开/提交/错误冒泡全在机制层
   * 场景：Timeline 自有创建弹窗提交（环节展开等面板能力由调用方表单字段控制）
   * 可替换性：与 WorkUnitList 的 submitNewViaMechanism 共用同一机制，入口只管组装 deps
   */
  const handleCreateTask = useCallback(
    async (category: TaskCategory, form: TaskFormData): Promise<TaskFormErrors | null> => {
      if (!apiConnected) {
        return { _form: '服务未连接，无法创建任务' };
      }
      let resultErrors: TaskFormErrors | null = null;
      await runTaskCreate(
        form,
        {
          currentCategory: category,
          workKindCategories,
          taskStatusCategories,
          // 不传所选项目：项目归属以表单 projectId 为准（机制层回落该字段）
          selectedProjectId: undefined,
          pipelineSteps: EMPTY_PIPELINE_STEPS,
        },
        {
          // 策略层 payload.detail 为宽类型 Record，此处收窄回明细联合（策略产物与后端明细同形）
          onAddWorkUnit: (unit, detail, timeSpans) =>
            handleAddWorkUnit(
              unit,
              detail as unknown as OutsourceDetail | ProductionDetail | InternalDetail | ExtraDetail,
              timeSpans,
            ),
          setErrors: (errs) => {
            resultErrors = errs;
          },
          onSuccess: () => {
            resultErrors = null;
          },
        },
      );
      return resultErrors;
    },
    [apiConnected, workKindCategories, taskStatusCategories, handleAddWorkUnit],
  );

  const handleUpdateWorkUnit = useCallback(
    async (
      unit: Partial<WorkUnit>,
      detail: Partial<
        OutsourceDetail | ProductionDetail | InternalDetail | ExtraDetail
      >,
      timeSpans?: TimeSpanCreateInput[]
    ) => {
      if (unit.id) {
        setWorkUnitViews((prev) =>
          prev.map((view) => {
            if (view.unit.id !== unit.id) return view;
            let updatedTimeSpans = view.timeSpans;
            if (timeSpans?.length) {
              updatedTimeSpans = timeSpans.map((ts) => ({
                span: {
                  id: ts.id,
                  startAt: ts.startAt,
                  endAt: ts.endAt,
                  isActive: ts.isActive ?? true,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                link: {
                  id: generateUUID(),
                  workUnitId: unit.id!,
                  timeSpanId: ts.id,
                  isActive: true,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              }));
            }
            return {
              ...view,
              unit: { ...view.unit, ...unit },
              detail: view.detail ? { ...view.detail, ...detail } : (detail as any),
              timeSpans: updatedTimeSpans ?? view.timeSpans,
            };
          })
        );
      }
      if (apiConnected && unit.id) {
        try {
          await api.workUnits.update(unit.id, unit, detail, timeSpans);
        } catch (e) {
          console.error(e);
          try {
            const fresh = await api.workUnits.getAll();
            setWorkUnitViews(fresh);
          } catch {
            // ignore
          }
        }
      }
    },
    [apiConnected, workUnitViews]
  );

  const handleDeleteWorkUnit = useCallback(
    async (unitId: string) => {
      if (!apiConnected) return;
      try {
        await api.workUnits.delete(unitId);
        setWorkUnitViews((prev) => prev.filter((v) => v.unit.id !== unitId));
      } catch (e) {
        console.error('Delete work unit failed', e);
        // 失败时强制对账，防止本地 state 与服务端漂移
        try {
          await reconcileWorkUnits();
        } catch {
          /* 网络异常时静默，下次 focus 会自动 refetch */
        }
      }
    },
    [apiConnected, reconcileWorkUnits]
  );

  const handleBulkDeleteWorkUnits = useCallback(
    async (unitIds: string[]) => {
      if (unitIds.length === 0) return;
      if (!apiConnected) return;

      // 乐观更新：先在 UI 上移除，对账阶段再校准
      const idSet = new Set(unitIds);
      setWorkUnitViews((prev) => prev.filter((v) => !idSet.has(v.unit.id)));

      // 并发删除，allSettled 容忍部分失败
      const results = await Promise.allSettled(
        unitIds.map((id) => api.workUnits.delete(id))
      );
      const failed = results.filter((r) => r.status === 'rejected');
      if (failed.length > 0) {
        console.error(`批量删除：${failed.length}/${unitIds.length} 失败`, failed);
      }

      // 不论成败都做一次强制 reconcile —— 这是消除幽灵任务的关键
      try {
        await reconcileWorkUnits();
      } catch (e) {
        console.error('Reconcile after bulk delete failed', e);
      }
    },
    [apiConnected, reconcileWorkUnits]
  );

  // 稳定 context value 引用，避免任意 state 更新导致整棵消费树重渲染
  const value = useMemo<FlowContextValue>(() => ({
    currentView,
    setCurrentView,
    settingsTab,
    setSettingsTab,
    currentAuthority,
    isLoading,
    apiConnected,
    currentUserId,
    soloProjectId,
    setSoloProjectId,
    workUnitViews,
    users,
    userRates,
    vendors,
    projects,
    favorites,
    legacyTasks,
    handleUpdateTask,
    handleCreateTask,
    handleSplitTimeSpan,
    handleTrimHolidaySpans,
    handleAddTimeSpan,
    handleUpdateTimeSpan,
    handleRemoveTimeSpan,
    handleUpdateUser,
    handleAddUser,
    handleDeleteUser,
    handleAddUserRate,
    handleUpdateUserRate,
    handleDeleteUserRate,
    handleUpdateVendor,
    handleAddVendor,
    handleDeleteVendor,
    handleAddProject,
    handleUpdateProject,
    handleToggleProjectStatus,
    handleDeleteProject,
    handleToggleFavorite,
    handleAddWorkUnit,
    handleUpdateWorkUnit,
    handleDeleteWorkUnit,
    handleBulkDeleteWorkUnits,
    refreshWorkUnits: reconcileWorkUnits,
  }), [
    currentView,
    settingsTab,
    currentAuthority,
    isLoading,
    apiConnected,
    currentUserId,
    soloProjectId,
    workUnitViews,
    users,
    userRates,
    vendors,
    projects,
    favorites,
    legacyTasks,
    handleUpdateTask,
    handleCreateTask,
    handleSplitTimeSpan,
    handleTrimHolidaySpans,
    handleAddTimeSpan,
    handleUpdateTimeSpan,
    handleRemoveTimeSpan,
    handleUpdateUser,
    handleAddUser,
    handleDeleteUser,
    handleAddUserRate,
    handleUpdateUserRate,
    handleDeleteUserRate,
    handleUpdateVendor,
    handleAddVendor,
    handleDeleteVendor,
    handleAddProject,
    handleUpdateProject,
    handleToggleProjectStatus,
    handleDeleteProject,
    handleToggleFavorite,
    handleAddWorkUnit,
    handleUpdateWorkUnit,
    handleDeleteWorkUnit,
    handleBulkDeleteWorkUnits,
    reconcileWorkUnits,
  ]);

  // 登录态未就绪时, 不渲染 children
  // 否则下游 useState(initialUserId) 会锁死空串, 造成"登录后仍显示 users[0]"的 bug
  if (authLoading) {
    return null;
  }

  return (
    <FlowContext.Provider value={value}>
      {children}
    </FlowContext.Provider>
  );
}
