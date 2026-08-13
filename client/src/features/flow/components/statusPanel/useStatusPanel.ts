/**
 * StatusPanel 自定义 Hook
 * 职责：状态、useMemo 计算、useEffect、事件回调
 */

import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { format, addDays } from 'date-fns';
import { TODAY, NON_SCHEDULING_DEPT_IDS } from '@/shared/constants';
import { PERMISSIONS } from '@/shared/constants/permissions';
import { usePermission } from '@/shared/auth/usePermission';
import { useCategories } from '@/shared/context/CategoryContext';
import api from '@/shared/api/client';
import { CHART_COLORS } from '@/shared/constants/chartColors';
import {
  startOfWeek,
  startOfDay,
  startOfMonth,
  clamp,
  daysDiff,
  getViewEndDate,
  getTaskDuration,
  isViewActiveOnDay,
  overlapsAnySpan,
  classifyWeekLoad,
  getVitality,
} from './utils';
import type { StatusPanelProps, StatusAdviceResult, TeamMemberStatus } from './types';
import { LOAD_THRESHOLDS, WEEK_DAYS_CN, STATUS_TYPES } from './constants';

export function useStatusPanel({
  users,
  workUnitViews,
  projects,
  currentUserId: initialUserId,
}: StatusPanelProps) {
  const { hasPermission } = usePermission();
  // 团队视图独立把门 (FLOW.STATUS_TEAM.VIEW): 无码用户只见个人视图;
  // 本组件挂在 FLOW.STATUS.VIEW 的 PermissionGate 之内, 挂载时权限已就绪
  const canViewTeam = hasPermission(PERMISSIONS.FLOW.STATUS_TEAM.VIEW);

  const [mode, setMode] = useState<'me' | 'team'>(() => {
    if (hasPermission(PERMISSIONS.FLOW.STATUS_TEAM.VIEW)) {
      return 'team';
    }
    return 'me';
  });
  // 兜底: 权限收窄 (换号/矩阵改权后刷新) 时强制回个人视图
  useEffect(() => {
    if (!canViewTeam && mode === 'team') {
      setMode('me');
    }
  }, [canViewTeam, mode]);
  const [viewedUserId, setViewedUserId] = useState(initialUserId);
  // 团队视图项目聚合 (ADR-0013 第一步): '' = 全部项目, 选中后只聚合该项目成员
  const [statusProjectId, setStatusProjectId] = useState('');

  // initialUserId 来自 AuthContext, 异步就绪
  // 登录态首次到位 / 切换账号时, 同步本地 viewedUserId, 避免锁死在初始空串
  useEffect(() => {
    setViewedUserId(initialUserId);
  }, [initialUserId]);
  const [currentWeekStart, setCurrentWeekStart] = useState(
    startOfWeek(TODAY, { weekStartsOn: 1 })
  );
  const [statusAdviceResults, setStatusAdviceResults] = useState<StatusAdviceResult[]>([]);
  const [statusAdviceLoading, setStatusAdviceLoading] = useState(false);
  const [statusAdviceError, setStatusAdviceError] = useState<string | null>(null);
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);
  const [pickerDate, setPickerDate] = useState(new Date());
  const datePickerRef = useRef<HTMLDivElement>(null);

  const { taskStatusCategories, getDepartmentById, getCareerLevelById } = useCategories();

  const getDeptStyle = useCallback(
    (deptId: string) => {
      const dept = getDepartmentById(deptId);
      const color = dept?.color;
      if (color) {
        return {
          dot: '',
          dotStyle: { backgroundColor: color },
          text: 'text-gray-900 dark:text-white',
          textStyle: {} as Record<string, unknown>,
        };
      }
      return {
        dot: 'bg-white border border-gray-200',
        dotStyle: {},
        text: 'text-gray-400 dark:text-gray-500',
        textStyle: {} as Record<string, unknown>,
      };
    },
    [getDepartmentById]
  );

  const STATUS_MAP = useMemo(() => {
    return taskStatusCategories.reduce((map, category) => {
      map[category.id] = category.name;
      return map;
    }, {} as Record<string, string>);
  }, [taskStatusCategories]);

  const currentUser = useMemo(
    () => users.find((u) => u.id === viewedUserId && u.isActive !== false),
    [users, viewedUserId]
  );

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }).map((_, i) => addDays(currentWeekStart, i));
  }, [currentWeekStart]);

  const getWorkloadOnDay = useCallback(
    (userId: string, date: Date) => {
      const dayStart = startOfDay(date);
      const userTasks = workUnitViews.filter((v) => v.unit.assigneeId === userId);
      return userTasks.reduce((acc, v) => {
        // 逐段判定：该日落在任意段内才计负荷；权重按任务总工时均摊（段间空档不占负荷）
        if (!isViewActiveOnDay(v, dayStart)) return acc;
        return acc + 1 / Math.max(getTaskDuration(v), 1);
      }, 0);
    },
    [workUnitViews]
  );

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        datePickerRef.current &&
        !datePickerRef.current.contains(event.target as Node)
      ) {
        setIsDatePickerOpen(false);
      }
    };
    if (isDatePickerOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isDatePickerOpen]);

  useEffect(() => {
    if (!viewedUserId) return;
    const weekStartStr = format(currentWeekStart, 'yyyy-MM-dd');
    setStatusAdviceResults([]);
    setStatusAdviceLoading(true);
    setStatusAdviceError(null);
    api.ai
      .getStatusAdviceResults({ user_id: viewedUserId, week_start: weekStartStr })
      .then((list) => setStatusAdviceResults(list))
      .catch((e) => setStatusAdviceError(e?.message ?? '获取 AI 建议失败'))
      .finally(() => setStatusAdviceLoading(false));
  }, [viewedUserId, currentWeekStart]);

  // 项目成员推导口径 (ADR-0013: 仅供显示聚合, 不做访问判定):
  // 成员 = pm/pd 负责人 ∪ 该项目下有任务分配的人; null = 未选项目不过滤
  const projectMemberIds = useMemo<Set<string> | null>(() => {
    if (!statusProjectId) return null;
    const memberIds = new Set<string>();
    const project = projects.find((p) => p.id === statusProjectId);
    if (project) {
      (project.pmLeadIds ?? []).forEach((id) => memberIds.add(id));
      (project.pdLeadIds ?? []).forEach((id) => memberIds.add(id));
    }
    workUnitViews.forEach((v) => {
      if (v.unit.projectId === statusProjectId && v.unit.assigneeId) {
        memberIds.add(v.unit.assigneeId);
      }
    });
    return memberIds;
  }, [statusProjectId, projects, workUnitViews]);

  const allTeamStats = useMemo<TeamMemberStatus[]>(() => {
    const weekStart = currentWeekStart;
    const weekEndExclusive = addDays(currentWeekStart, 7);
    const weekEnd = addDays(currentWeekStart, 6);

    return users
      .filter((u) => !NON_SCHEDULING_DEPT_IDS.includes(u.departmentId))
      .filter((u) => u.isActive !== false)
      .filter((u) => {
        // 项目聚合: 选中项目时只留该项目成员; 负荷/活力仍按此人全部任务计算 (真实状态)
        if (!projectMemberIds) return true;
        return projectMemberIds.has(u.id);
      })
      .filter((u) => {
        const dept = getDepartmentById(u.departmentId);
        if (
          dept?.code &&
          ['TECHNICAL_ART', 'PRODUCTION', 'PROJECT_MANAGEMENT', 'PRODUCTION_DIRECTOR'].includes(
            dept.code
          )
        ) {
          return false;
        }
        return true;
      })
      .map((user) => {
        const weekLoad = weekDays.map((day) => getWorkloadOnDay(user.id, day));
        const workingDays = weekLoad.slice(0, 5);
        const avgLoad =
          workingDays.reduce((a, b) => a + b, 0) / (workingDays.length || 1);
        const workloadScore = clamp(Math.round(avgLoad * 100), 0, 180);

        const userTasks = workUnitViews.filter((v) => v.unit.assigneeId === user.id);
        // 逐段判定周交集：跨周空档的多段任务不会被误计入
        const activeTasks = userTasks.filter((v) =>
          overlapsAnySpan(v, weekStart, weekEndExclusive)
        );

        let complexityScore = 0;
        let uncertaintyScore = 0;
        let deadlinePressure = 0;

        if (activeTasks.length > 0) {
          let feedbackSum = 0;
          let closeDeadlineHits = 0;
          let overdueHits = 0;

          activeTasks.forEach((v) => {
            const productionDetail =
              v.detail && !('vendorId' in v.detail) ? (v.detail as { abnormalDuration?: number }) : null;
            const feedback = Math.max(0, productionDetail?.abnormalDuration || 0);
            feedbackSum += feedback;

            // 截止 = 最晚段结束日（多段任务不再按首段 + 总时长推算）
            const taskEnd = startOfDay(new Date(getViewEndDate(v) || ''));
            const d = daysDiff(taskEnd, weekEnd);

            if (v.unit.statusId !== 'DELIVERED') {
              if (d < -0.5) overdueHits += 1;
              else if (d <= 1.5) closeDeadlineHits += 1;
            }
          });

          complexityScore = clamp(
            Math.round(17 + Math.min(15, activeTasks.length * 3)),
            0,
            100
          );

          const avgFeedback = feedbackSum / activeTasks.length;
          uncertaintyScore = clamp(
            Math.round(
              Math.min(60, avgFeedback * 12) + Math.min(40, activeTasks.length * 4)
            ),
            0,
            100
          );

          deadlinePressure = clamp(
            Math.round(
              overdueHits * 35 +
                closeDeadlineHits * 18 +
                Math.max(0, (workloadScore - 100) * 0.25)
            ),
            0,
            100
          );
        }

        const bufferScore = clamp(
          Math.round(
            ((LOAD_THRESHOLDS.HEALTHY - avgLoad) / LOAD_THRESHOLDS.HEALTHY) * 100
          ),
          0,
          100
        );

        const cls = classifyWeekLoad(weekLoad);
        const classification = cls.classification;

        const isEfficientCandidate =
          classification === 'Efficient' &&
          deadlinePressure <= 75 &&
          complexityScore >= 35;

        return {
          ...user,
          weekLoad,
          avgLoad,
          vitality: getVitality(classification, avgLoad),
          metrics: {
            workloadScore,
            deadlinePressure,
            complexityScore,
            uncertainty: uncertaintyScore,
            recoveryBuffer: bufferScore,
            efficiency: isEfficientCandidate,
          },
          classification,
        };
      });
  }, [
    users,
    workUnitViews,
    weekDays,
    currentWeekStart,
    getDepartmentById,
    getWorkloadOnDay,
    projectMemberIds,
  ]);

  const personalStats = useMemo(() => {
    if (!currentUser) return null;

    const weekStart = currentWeekStart;
    const weekEndExclusive = addDays(currentWeekStart, 7);
    const weekEnd = addDays(currentWeekStart, 6);

    const dailyScores = weekDays.map((d) => {
      const rawLoad = getWorkloadOnDay(currentUser.id, d);
      return clamp(Math.round(rawLoad * 100), 0, 180);
    });

    const workingDaysCount = 5;
    const weeklyLoadScore =
      dailyScores.slice(0, 5).reduce((a, b) => a + b, 0) / (workingDaysCount || 1);

    const highLoadDays = dailyScores.slice(0, 5).filter((s) => s >= 150).length;
    const tightDays = dailyScores.slice(0, 5).filter((s) => s >= 115).length;
    const veryLowDays = dailyScores.slice(0, 5).filter((s) => s <= 25).length;

    let energyStatus: 'Balanced' | 'Tight' | 'Risk' = 'Balanced';
    if (highLoadDays >= 3) energyStatus = 'Risk';
    else if (
      highLoadDays >= 1 ||
      tightDays >= 3 ||
      weeklyLoadScore >= 120
    )
      energyStatus = 'Tight';
    else energyStatus = 'Balanced';

    let aiAdvice = '本周节奏整体健康，继续保持现在的推进方式就很好。';
    let aiTone: 'positive' | 'neutral' | 'warning' = 'positive';

    if (energyStatus === 'Risk') {
      aiAdvice = `本周出现 ${highLoadDays} 天明显过载，建议尽快和 Lead/制片同步：把非关键项拆分或顺延，并留出缓冲给返工。`;
      aiTone = 'warning';
    } else if (energyStatus === 'Tight') {
      aiAdvice =
        '本周节奏偏紧，建议优先收口关键镜头，减少并行战线，避免后半周被返工放大压力。';
      aiTone = 'neutral';
    } else if (weeklyLoadScore < 45 || veryLowDays >= 3) {
      aiAdvice =
        '本周相对舒缓，适合整理资产、补文档/工具链，或者提前预研下周可能的难点，为后续冲刺蓄力。';
    }

    const involvedProjectIds = Array.from(
      new Set(
        workUnitViews
          .filter((v) => {
            if (v.unit.assigneeId !== currentUser.id) return false;
            return overlapsAnySpan(v, weekStart, weekEndExclusive);
          })
          .map((v) => v.unit.projectId)
      )
    );
    const activeProjects = projects.filter((p) =>
      involvedProjectIds.includes(p.id)
    );

    const weeklyTasks = workUnitViews
      .filter((v) => {
        if (v.unit.assigneeId !== currentUser.id) return false;
        return overlapsAnySpan(v, weekStart, weekEndExclusive);
      })
      .map((v) => {
        // 截止 = 最晚段结束日
        const deadline = startOfDay(new Date(getViewEndDate(v) || ''));
        const daysToDeadline = daysDiff(deadline, weekEnd);
        const isUrgent =
          daysToDeadline <= 1.5 && v.unit.statusId !== 'DELIVERED';
        return { ...v, deadline, isUrgent };
      })
      .sort((a, b) => {
        if (
          a.unit.statusId === 'DELIVERED' &&
          b.unit.statusId !== 'DELIVERED'
        )
          return 1;
        if (
          a.unit.statusId !== 'DELIVERED' &&
          b.unit.statusId === 'DELIVERED'
        )
          return -1;
        return a.deadline.getTime() - b.deadline.getTime();
      });

    return {
      dailyScores,
      weeklyLoadScore,
      energyStatus,
      aiAdvice,
      aiTone,
      activeProjects,
      weeklyTasks,
    };
  }, [currentUser, workUnitViews, weekDays, currentWeekStart, projects, getWorkloadOnDay]);

  const vitalityMetrics = useMemo(() => {
    const total = allTeamStats.length || 1;
    const counts = { Relaxed: 0, Loaded: 0, Overloaded: 0, Efficient: 0 };
    allTeamStats.forEach((s) => counts[s.classification]++);

    const ratio = {
      relaxed: counts.Relaxed / total,
      loaded: counts.Loaded / total,
      efficient: counts.Efficient / total,
      overloaded: counts.Overloaded / total,
    };

    const raw =
      78 +
      ratio.loaded * 22 +
      ratio.relaxed * 8 -
      ratio.efficient * 10 -
      ratio.overloaded * 55;

    const score = clamp(Math.round(raw), 0, 100);

    let label = '稳定';
    let color = 'text-blue-600';

    if (score >= 90) {
      label = '状态极佳';
      color = 'text-emerald-600';
    } else if (score >= 75) {
      label = '节奏健康';
      color = 'text-emerald-500';
    } else if (score >= 60) {
      label = '正常消耗';
      color = 'text-blue-500';
    } else if (score >= 40) {
      label = '疲劳累积';
      color = 'text-amber-500';
    } else {
      label = '高压预警';
      color = 'text-rose-500';
    }

    const pieData = [
      { name: STATUS_TYPES.LOW, value: counts.Relaxed, color: CHART_COLORS.income },
      { name: STATUS_TYPES.NORMAL, value: counts.Loaded, color: CHART_COLORS.primary },
      { name: STATUS_TYPES.HIGH, value: counts.Efficient, color: CHART_COLORS.accent },
      { name: STATUS_TYPES.EPIC, value: counts.Overloaded, color: CHART_COLORS.danger },
    ].filter((d) => d.value > 0);

    return { score, label, color, pieData, counts };
  }, [allTeamStats]);

  const groupedTeamStats = useMemo<Record<string, TeamMemberStatus[]>>(() => {
    const groups: Record<string, TeamMemberStatus[]> = {};
    allTeamStats.forEach((stat) => {
      if (!groups[stat.departmentId]) groups[stat.departmentId] = [];
      groups[stat.departmentId].push(stat);
    });
    return groups;
  }, [allTeamStats]);

  const aggregateSummary = useMemo(() => {
    const total = allTeamStats.length;
    const busy = allTeamStats.filter((s) => s.classification === 'Loaded').length;
    const efficient = allTeamStats.filter(
      (s) => s.classification === 'Efficient'
    ).length;
    const crunch = allTeamStats.filter(
      (s) => s.classification === 'Overloaded'
    ).length;
    const relaxed = allTeamStats.filter(
      (s) => s.classification === 'Relaxed'
    ).length;
    return { total, busy, efficient, crunch, relaxed };
  }, [allTeamStats]);

  const handleMemberClick = useCallback((userId: string) => {
    setViewedUserId(userId);
    setMode('me');
  }, []);

  const calendarDays = useMemo(() => {
    const monthStart = startOfMonth(pickerDate);
    const calendarStart = startOfWeek(monthStart, { weekStartsOn: 1 });
    return Array.from({ length: 42 }).map((_, i) =>
      addDays(calendarStart, i)
    );
  }, [pickerDate]);

  const personalChartData = useMemo(() => {
    if (!personalStats || !currentUser) return [];

    return weekDays.map((day, i) => {
      const activeTasksOnDay = workUnitViews
        .filter((v) => {
          if (v.unit.assigneeId !== currentUser.id) return false;
          return isViewActiveOnDay(v, startOfDay(day));
        })
        .map((v) => ({
          name: v.unit.name,
          project: projects.find((p) => p.id === v.unit.projectId)?.code,
        }));

      return {
        name: WEEK_DAYS_CN[day.getDay()],
        fullDate: format(day, 'MM/dd'),
        score: personalStats.dailyScores[i] || 0,
        activeTasks: activeTasksOnDay,
      };
    });
  }, [
    weekDays,
    personalStats,
    currentUser,
    workUnitViews,
    projects,
  ]);

  return {
    mode,
    setMode,
    canViewTeam,
    statusProjectId,
    setStatusProjectId,
    viewedUserId,
    setViewedUserId,
    initialUserId,
    currentWeekStart,
    setCurrentWeekStart,
    statusAdviceResults,
    statusAdviceLoading,
    statusAdviceError,
    isDatePickerOpen,
    setIsDatePickerOpen,
    pickerDate,
    setPickerDate,
    datePickerRef,
    currentUser,
    weekDays,
    allTeamStats,
    personalStats,
    vitalityMetrics,
    groupedTeamStats,
    aggregateSummary,
    calendarDays,
    personalChartData,
    STATUS_MAP,
    getDeptStyle,
    handleMemberClick,
    getDepartmentById,
    getCareerLevelById,
    getWorkloadOnDay,
    workUnitViews,
    projects,
  };
}
