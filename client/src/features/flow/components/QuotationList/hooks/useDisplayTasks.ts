import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { pinyin } from 'pinyin-pro';
import type {
  Project,
  User,
  UserRate,
  Vendor,
  WorkUnitView,
  WorkKindCategory,
  ProductionDetail,
  ExtraDetail,
  OutsourceDetail,
  BasicCategory,
  OutsourceCategory,
} from '@/shared/types';
import { getRateForDate } from '@/shared/constants';
import type { DisplayTask, TaskCategory, SortField, SortDirection } from '../types';
import { NO_PROJECT_KEY } from '../constants';
import { mapDetailTableCodeToCategory, workUnitViewToDisplayTask } from '../utils';

interface UseDisplayTasksParams {
  workUnitViews: WorkUnitView[];
  currentCategory: TaskCategory;
  selectedProjectId?: string;
  users: User[];
  userRates: UserRate[];
  projects: Project[];
  vendors: Vendor[];
  workKindCategories: WorkKindCategory[];
  outsourceCategories: OutsourceCategory[];
  resolveOutsourceLabel: (id: string) => string;
  getStatusCategory: (id: string) => BasicCategory | undefined;
  getTaskCost: (task: DisplayTask) => number;
  /** 外部注入的初始搜索词（如 URL ?q= 跳转定位任务），变化时覆盖当前搜索框 */
  initialFilterText?: string;
}

/**
 * 派生层：把原始 workUnitViews 过滤/搜索/排序/分组成可渲染的 displayTasks，
 * 并产出 groupedTasks / projectGroupedTasks / totals 与搜索/排序状态。
 * 纯派生，无副作用；搜索支持任务名 / 项目 / 负责人 / 时间 / 工时 / 成本 / 状态 + 拼音。
 */
export function useDisplayTasks({
  workUnitViews,
  currentCategory,
  selectedProjectId,
  users,
  userRates,
  projects,
  vendors,
  workKindCategories,
  outsourceCategories,
  resolveOutsourceLabel,
  getStatusCategory,
  getTaskCost,
  initialFilterText,
}: UseDisplayTasksParams) {
  const [filterText, setFilterText] = useState(initialFilterText ?? '');

  // URL 跳转定位（?q=）在组件已挂载时也要生效：注入值变化即覆盖搜索框
  useEffect(() => {
    if (initialFilterText !== undefined && initialFilterText !== '') {
      setFilterText(initialFilterText);
    }
  }, [initialFilterText]);
  // 环节快速筛选状态（仅 Production tab 生效）
  const [filterStepIds, setFilterStepIds] = useState<Set<string>>(new Set());

  // Sort State
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>(null);

  const projectById = useMemo(() => {
    const m = new Map<string, Project>();
    projects.forEach((p) => m.set(p.id, p));
    return m;
  }, [projects]);

  const resourceById = useMemo(() => {
    const m = new Map<string, { name: string; nickname?: string; avatar?: string }>();
    users.forEach((u) => m.set(u.id, { name: u.name, nickname: u.nickname, avatar: u.avatar }));
    vendors.forEach((v) => m.set(v.id, { name: v.name, nickname: v.nickname, avatar: v.avatar }));
    return m;
  }, [users, vendors]);

  const toPinyin = (s: string) => {
    try {
      if (!s) return '';
      return pinyin(s, { toneType: 'none', separator: ' ' });
    } catch {
      return '';
    }
  };

  const toPinyinInitials = (s: string) => {
    const py = toPinyin(s);
    if (!py) return '';
    return py
      .split(/\s+/)
      .filter(Boolean)
      .map((x) => x[0])
      .join('');
  };

  const normalize = (s: string) => (s || '').toLowerCase().trim();

  const isMatch = (haystack: string, query: string) => {
    if (!query) return true;
    const h = normalize(haystack);
    const q = normalize(query);
    if (!q) return true;

    // 允许用户输入空格分词：每个 token 都要命中
    const tokens = q.split(/\s+/).filter(Boolean);
    return tokens.every((t) => h.includes(t));
  };

  const buildTaskSearchText = (t: DisplayTask) => {
    const proj = projectById.get(t.projectId || '');
    const res = resourceById.get(t.userId || '');

    const cost = getTaskCost(t);
    const statusMeta = getStatusCategory(t.status);
    const statusName = statusMeta?.name || t.status;

    const fields = [
      t.name,
      t.code,
      proj?.name,
      proj?.code,
      res?.name,
      res?.nickname,
      t.startDate ? format(new Date(t.startDate), 'yyyy-MM-dd') : '',
      t.startDate ? format(new Date(t.startDate), 'MM-dd') : '',
      String(t.baseDuration ?? ''),
      String(t.duration ?? ''),
      String(Math.round(cost)),
      statusName,
    ]
      .filter(Boolean)
      .join(' ');

    const py = toPinyin(fields);
    const ini = toPinyinInitials(fields);

    // 拼音也拼上：方便 “zhangsan / zs / xiangmu” 这种输入
    return `${fields} ${py} ${ini}`;
  };

  const naturalSort = (a: DisplayTask, b: DisplayTask) => {
    return a.name.localeCompare(b.name, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  };

  const displayTasks = useMemo(() => {
    const rawData: DisplayTask[] = workUnitViews
      .filter((v) => mapDetailTableCodeToCategory(v.kind?.detailTableCode) === currentCategory)
      .map((v) => {
        const task = workUnitViewToDisplayTask(v, resolveOutsourceLabel);
        // 制作面板：获取父级分类名称（镜头、资产等）
        if (currentCategory === 'Production' && v.kind?.parentId) {
          const parent = (workKindCategories || []).find((k) => k.id === v.kind?.parentId);
          task.parentCategory = parent?.name;
        }
        return task;
      });

    return rawData
      .filter((t) => {
        if (selectedProjectId && selectedProjectId !== 'ALL') {
          return t.projectId === selectedProjectId;
        }
        const project = projects.find((p) => p.id === t.projectId);
        return project?.isActive !== false;
      })
      .filter((t) => isMatch(buildTaskSearchText(t), filterText))
      // 环节快速筛选：仅 Production tab 且有选中环节时生效
      .filter((t) => {
        if (filterStepIds.size === 0 || currentCategory !== 'Production') return true;
        const stepId = (t.workUnitView.detail as ProductionDetail)?.pipelineStepId;
        if (!stepId) return false;
        const ids = Array.isArray(stepId) ? stepId : [stepId];
        return ids.some((id) => filterStepIds.has(id));
      })
      .sort((a, b) => {
        if (!sortField || sortDirection === null) {
          // 默认按创建时间排布（先创建在前）
          const tA = a.createdAt || '';
          const tB = b.createdAt || '';
          if (tA !== tB) return tA < tB ? -1 : 1;
          return naturalSort(a, b);
        }

        // 比较器跨字段混合 string/number，valA/valB 保留 any 以支持 < 比较；
        // 动态取值收敛到 keyof DisplayTask（profit 等无对应字段时取 undefined → || 0）
        let valA: any = a[sortField as keyof DisplayTask] || 0;
        let valB: any = b[sortField as keyof DisplayTask] || 0;

        if (sortField === 'cost') {
          valA = getTaskCost(a);
          valB = getTaskCost(b);
        } else if (sortField === 'revenue') {
          if (a.category === 'Extra' || a.category === 'Outsource') {
            valA = (a.workUnitView.detail as ExtraDetail | OutsourceDetail | undefined)?.unitPrice || 0;
            valB = (b.workUnitView.detail as ExtraDetail | OutsourceDetail | undefined)?.unitPrice || 0;
          } else {
            // 人力价值 = 逐段计费成本（与成本列同口径）
            valA = getTaskCost(a);
            valB = getTaskCost(b);
          }
        } else if (sortField === 'userId') {
          valA = resourceById.get(a.userId || '')?.name || a.userId || '';
          valB = resourceById.get(b.userId || '')?.name || b.userId || '';
        } else if (sortField === 'name') {
          return sortDirection === 'asc' ? naturalSort(a, b) : naturalSort(b, a);
        } else if (sortField === 'status') {
          const statusA = getStatusCategory(a.status);
          const statusB = getStatusCategory(b.status);
          valA = statusA?.sort || 999;
          valB = statusB?.sort || 999;
        } else if (sortField === 'baseDuration') {
          valA = a.baseDuration || 0;
          valB = b.baseDuration || 0;
        }

        if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
        if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
        return 0;
      });
  }, [
    currentCategory,
    selectedProjectId,
    filterText,
    filterStepIds,
    workUnitViews,
    sortField,
    sortDirection,
    users,
    userRates,
    outsourceCategories,
    projects,
  ]);

  // 按业务子类（SubCategory / kindCode）一层分组，内部再按 code 容器化
  const groupedTasks = useMemo(() => {
    const groups: Record<string, DisplayTask[]> = {};
    displayTasks.forEach((t) => {
      // 所有面板统一按业务子类 (subCategory / kindCode) 分组
      const key = t.subCategory || t.kindCode || 'Other';

      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    });
    return groups;
  }, [displayTasks]);

  /** 是否处于"所有项目"视图 */
  const isAllProjectsView = !selectedProjectId || selectedProjectId === 'ALL';

  /** "所有项目"时按 项目 → 业务子类 两层分组；单项目时为 null，走原有 groupedTasks */
  const projectGroupedTasks = useMemo(() => {
    if (!isAllProjectsView) return null;
    const result: Record<string, Record<string, DisplayTask[]>> = {};
    displayTasks.forEach((t) => {
      const projKey = t.projectId || NO_PROJECT_KEY;
      const subKey = t.subCategory || t.kindCode || 'Other';
      if (!result[projKey]) result[projKey] = {};
      if (!result[projKey][subKey]) result[projKey][subKey] = [];
      result[projKey][subKey].push(t);
    });
    return result;
  }, [displayTasks, isAllProjectsView]);

  // --- 汇总：所有任务各算一次（成本与价值均按有效工时，人力逐段计费） ---
  const totals = useMemo(() => {
    let totalCost = 0;
    let totalValue = 0;
    displayTasks.forEach((t) => {
      const cost = getTaskCost(t);
      totalCost += cost;
      if (t.category === 'Extra') {
        // 额外支出价值口径保持现状：数量 × 负责人日费率
        const user = users.find((u) => u.id === t.userId);
        let rate = 0;
        if (user) {
          rate = getRateForDate(user, t.startDate, userRates);
        }
        totalValue += t.duration * rate;
      } else if (t.category !== 'Outsource') {
        totalValue += cost;
      }
    });
    return { totalCost, totalValue };
  }, [displayTasks, users, userRates]);

  const handleSortToggle = (field: SortField) => {
    if (sortField !== field) {
      setSortField(field);
      setSortDirection('asc');
      return;
    }

    if (sortDirection === 'asc') {
      setSortDirection('desc');
    } else if (sortDirection === 'desc') {
      setSortDirection(null);
      setSortField(null);
    } else {
      setSortDirection('asc');
    }
  };

  return {
    filterText,
    setFilterText,
    filterStepIds,
    setFilterStepIds,
    sortField,
    sortDirection,
    handleSortToggle,
    projectById,
    resourceById,
    displayTasks,
    groupedTasks,
    isAllProjectsView,
    projectGroupedTasks,
    totals,
  };
}
