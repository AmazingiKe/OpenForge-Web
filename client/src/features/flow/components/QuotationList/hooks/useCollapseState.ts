import { useState, useRef, useLayoutEffect, useMemo } from 'react';
import type { DisplayTask, TaskCategory } from '../types';
import { NO_PROJECT_KEY } from '../constants';

interface UseCollapseStateParams {
  displayTasks: DisplayTask[];
  currentCategory: TaskCategory;
  /** 是否处于"所有项目"视图 */
  isAllProjectsView: boolean;
  /** 折叠/展开会改变行布局，需刷新框选行坐标缓存 */
  scheduleRecalcRowMetrics: () => void;
}

/**
 * 分组 / 容器 / 项目三级折叠状态机 + 默认折叠策略 + Production 一键展开折叠
 * 通用折叠能力，业务键(sub/code/projKey)由外层渲染时决定
 */
export function useCollapseState({
  displayTasks,
  currentCategory,
  isAllProjectsView,
  scheduleRecalcRowMetrics,
}: UseCollapseStateParams) {
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [collapsedContainers, setCollapsedContainers] = useState<Set<string>>(new Set());
  /** "所有项目"视图下，项目级折叠状态 */
  const [collapsedProjects, setCollapsedProjects] = useState<Set<string>>(new Set());

  const toggleProject = (projectKey: string) => {
    setCollapsedProjects((prev) => {
      const next = new Set(prev);
      if (next.has(projectKey)) next.delete(projectKey);
      else next.add(projectKey);
      return next;
    });
  };

  const toggleGroup = (sub: string) => {
    const newSet = new Set(collapsedGroups);
    if (newSet.has(sub)) newSet.delete(sub);
    else newSet.add(sub);
    setCollapsedGroups(newSet);

    // 折叠/展开会改变行布局：刷新缓存
    scheduleRecalcRowMetrics();
  };

  const toggleContainer = (code: string) => {
    const newSet = new Set(collapsedContainers);
    if (newSet.has(code)) newSet.delete(code);
    else newSet.add(code);
    setCollapsedContainers(newSet);

    // 折叠/展开会改变行布局：刷新缓存
    scheduleRecalcRowMetrics();
  };

  // 已见过的折叠键缓存：避免每次 displayTasks 变化都把所有 key 重新塞回 set，
  // 导致用户手动展开后立刻被强制收回。仅处理"首次入场"的新 key
  const seenDefaultCollapseRef = useRef<{
    groups: Set<string>;
    containers: Set<string>;
    projects: Set<string>;
  }>({ groups: new Set(), containers: new Set(), projects: new Set() });

  // 默认折叠策略：
  //   - 分组(sub) / 容器(code)：仅"制作任务"分类首次入场即收起（其它分类不动）
  //   - 项目(projKey)：所有项目视图下，任何分类都首次入场即收起
  // 在 paint 前完成避免闪烁；用户后续手动展开/折叠状态保留（靠 seenRef 防覆盖）
  useLayoutEffect(() => {
    if (displayTasks.length === 0) return;

    const seen = seenDefaultCollapseRef.current;
    const collectSubAndCode = currentCategory === 'Production';
    const collectProject = isAllProjectsView;

    const newGroups = new Set<string>();
    const newContainers = new Set<string>();
    const newProjects = new Set<string>();

    displayTasks.forEach((t) => {
      if (collectSubAndCode) {
        const sub = t.subCategory || t.kindCode || 'Other';
        const code = t.code || '无编码';
        if (!seen.groups.has(sub)) newGroups.add(sub);
        if (!seen.containers.has(code)) newContainers.add(code);
      }
      if (collectProject) {
        const proj = t.projectId || NO_PROJECT_KEY;
        if (!seen.projects.has(proj)) newProjects.add(proj);
      }
    });

    if (newGroups.size === 0 && newContainers.size === 0 && newProjects.size === 0) return;

    newGroups.forEach((k) => seen.groups.add(k));
    newContainers.forEach((k) => seen.containers.add(k));
    newProjects.forEach((k) => seen.projects.add(k));

    if (newGroups.size) setCollapsedGroups((prev) => new Set([...prev, ...newGroups]));
    if (newContainers.size) setCollapsedContainers((prev) => new Set([...prev, ...newContainers]));
    if (newProjects.size) setCollapsedProjects((prev) => new Set([...prev, ...newProjects]));
  }, [currentCategory, isAllProjectsView, displayTasks]);

  /**
   * 制作任务视图下当前所有分组键 (sub) 与容器键 (code) 快照
   * 职责：为"一键展开/折叠"按钮提供当前视图全量 key 集合
   */
  const productionCollapseKeys = useMemo(() => {
    if (currentCategory !== 'Production') {
      return { subs: [] as string[], codes: [] as string[] };
    }
    const subs = new Set<string>();
    const codes = new Set<string>();
    displayTasks.forEach((t) => {
      subs.add(t.subCategory || t.kindCode || 'Other');
      codes.add(t.code || '无编码');
    });
    return { subs: Array.from(subs), codes: Array.from(codes) };
  }, [currentCategory, displayTasks]);

  // 是否处于"全部折叠"状态：决定按钮 icon 与下一次动作
  const isAllProductionCollapsed = useMemo(() => {
    const { subs, codes } = productionCollapseKeys;
    if (subs.length === 0 && codes.length === 0) return false;
    const allSubs = subs.every((k) => collapsedGroups.has(k));
    const allCodes = codes.every((k) => collapsedContainers.has(k));
    return allSubs && allCodes;
  }, [productionCollapseKeys, collapsedGroups, collapsedContainers]);

  // 一键切换：全部折叠 ↔ 全部展开（仅作用于当前视图内的 keys）
  const toggleAllProductionCollapse = () => {
    const { subs, codes } = productionCollapseKeys;
    if (isAllProductionCollapsed) {
      setCollapsedGroups((prev) => {
        const next = new Set(prev);
        subs.forEach((k) => next.delete(k));
        return next;
      });
      setCollapsedContainers((prev) => {
        const next = new Set(prev);
        codes.forEach((k) => next.delete(k));
        return next;
      });
    } else {
      setCollapsedGroups((prev) => new Set([...prev, ...subs]));
      setCollapsedContainers((prev) => new Set([...prev, ...codes]));
    }
    scheduleRecalcRowMetrics();
  };

  return {
    collapsedGroups,
    collapsedContainers,
    collapsedProjects,
    toggleGroup,
    toggleContainer,
    toggleProject,
    productionCollapseKeys,
    isAllProductionCollapsed,
    toggleAllProductionCollapse,
  };
}
