/**
 * AdFlowProvider
 * 职责：AdFlow 模块全局状态根（项目列表 / 当前项目 / 标签 / 撤销栈）
 * 场景：features/adflow 内所有组件共享数据与 mutation
 * 可替换性：未来切换状态库（Zustand/Jotai）只需替换本文件，外部 useAdFlow() 接口不变
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  adflowMarkersApi,
  adflowProjectsApi,
  adflowTagsApi,
  adflowTasksApi,
} from '@/shared/api/adflow';
import type {
  AdFlowMarker,
  AdFlowMarkerCreateInput,
  AdFlowMarkerUpdateInput,
  AdFlowProject,
  AdFlowProjectCreateInput,
  AdFlowProjectDetail,
  AdFlowProjectUpdateInput,
  AdFlowTag,
  AdFlowTagCreateInput,
  AdFlowTagUpdateInput,
  AdFlowTask,
  AdFlowTaskCreateInput,
  AdFlowTaskUpdateInput,
} from '@/shared/types/adflow';
import { useMutationHistory } from '@/features/flow/hooks/useMutationHistory';
import { ADFLOW_MAX_UNDO } from './constants';

// ===========================================================================
// Context 形状
// ===========================================================================

interface AdFlowContextValue {
  // 数据
  projects: AdFlowProject[];
  currentProjectId: string | null;
  currentProject: AdFlowProjectDetail | null;
  tags: AdFlowTag[];

  // 加载状态
  isLoading: boolean;
  isProjectLoading: boolean;

  // 项目操作
  switchProject: (id: string | null) => void;
  refreshProjects: () => Promise<void>;
  refreshCurrentProject: () => Promise<void>;
  createProject: (input: AdFlowProjectCreateInput) => Promise<AdFlowProject>;
  updateProject: (
    id: string,
    input: AdFlowProjectUpdateInput,
  ) => Promise<AdFlowProject>;
  archiveProject: (id: string) => Promise<void>;
  restoreProject: (id: string) => Promise<void>;
  hardDeleteProject: (id: string) => Promise<void>;

  // 标签操作
  refreshTags: () => Promise<void>;
  createTag: (input: AdFlowTagCreateInput) => Promise<AdFlowTag>;
  updateTag: (id: string, input: AdFlowTagUpdateInput) => Promise<AdFlowTag>;
  removeTag: (id: string) => Promise<void>;
  renameGroup: (oldCode: string, newCode: string) => Promise<void>;

  // 任务操作
  createTask: (input: AdFlowTaskCreateInput) => Promise<AdFlowTask>;
  updateTask: (id: string, input: AdFlowTaskUpdateInput) => Promise<AdFlowTask>;
  removeTask: (id: string) => Promise<void>;
  batchUpdateTasks: (
    inputs: Array<AdFlowTaskUpdateInput & { id: string }>,
  ) => Promise<AdFlowTask[]>;

  // 标记（日期标记 / 里程碑）操作
  createMarker: (input: AdFlowMarkerCreateInput) => Promise<AdFlowMarker>;
  updateMarker: (id: string, input: AdFlowMarkerUpdateInput) => Promise<AdFlowMarker>;
  removeMarker: (id: string) => Promise<void>;

  // 撤销/重做
  // 注：useMutationHistory 刻意设计为同步返回（锁只守同步关键区，落库走 fire-and-forget），
  //     故契约是 () => void，不能谎报 Promise（否则连按 Ctrl+Z 会被误以为可 await）
  undo: () => void;
  redo: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  recordMutation: (m: {
    label?: string;
    forward: () => Promise<void>;
    inverse: () => Promise<void>;
  }) => void;
}

const AdFlowContext = createContext<AdFlowContextValue | null>(null);

// ===========================================================================
// Provider 实现
// ===========================================================================

interface AdFlowProviderProps {
  children: ReactNode;
  /** 首屏直接定位的项目 ID（来自 URL `/adflow/project/:uuid`），null 时退回到 list[0] */
  initialProjectId?: string | null;
}

export function AdFlowProvider({ children, initialProjectId = null }: AdFlowProviderProps) {
  const [projects, setProjects] = useState<AdFlowProject[]>([]);
  const [tags, setTags] = useState<AdFlowTag[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(initialProjectId);
  const [currentProject, setCurrentProject] =
    useState<AdFlowProjectDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isProjectLoading, setIsProjectLoading] = useState(false);

  const history = useMutationHistory({
    maxStackSize: ADFLOW_MAX_UNDO,
    onFailure: (err, kind) => {
      console.error(`[AdFlow] ${kind} 失败`, err);
    },
  });

  // 用 ref 避免回调闭包过期
  const currentProjectIdRef = useRef<string | null>(null);
  currentProjectIdRef.current = currentProjectId;

  // -------------------------------------------------------------------------
  // 拉取
  // -------------------------------------------------------------------------

  const refreshProjects = useCallback(async () => {
    // 拉全部（含归档）：UI 在前端按 isActive 分区展示活动/归档
    const list = await adflowProjectsApi.list({ includeArchived: true });
    setProjects(list);
  }, []);

  const refreshTags = useCallback(async () => {
    const list = await adflowTagsApi.list();
    setTags(list);
  }, []);

  const refreshCurrentProject = useCallback(async () => {
    const id = currentProjectIdRef.current;
    if (!id) {
      setCurrentProject(null);
      return;
    }
    setIsProjectLoading(true);
    try {
      const detail = await adflowProjectsApi.getDetail(id);
      setCurrentProject(detail);
    } finally {
      setIsProjectLoading(false);
    }
  }, []);

  // 首屏：并行拉取项目列表 + 标签（依赖 initialProjectId 决定是否覆盖默认选中）
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅首屏执行一次
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [projectList, tagList] = await Promise.all([
          adflowProjectsApi.list({ includeArchived: true }),
          adflowTagsApi.list(),
        ]);
        if (!mounted) return;
        setProjects(projectList);
        setTags(tagList);
        // 仅在无深链初始 ID 时，回退到首个「活动」项目（跳过归档）
        if (!initialProjectId) {
          const firstActive = projectList.find((p) => p.isActive);
          if (firstActive) {
            setCurrentProjectId(firstActive.id);
          }
        }
      } catch (err) {
        console.error('[AdFlow] 首屏加载失败', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // history.clear 在 hook 内是 useCallback([]) 的稳定引用，单独取出避免整个 history 对象引用变动
  const historyClear = history.clear;

  // 切项目时拉取详情 + 清空历史栈
  useEffect(() => {
    if (!currentProjectId) {
      setCurrentProject(null);
      return;
    }
    historyClear();
    let mounted = true;
    setIsProjectLoading(true);
    adflowProjectsApi
      .getDetail(currentProjectId)
      .then((detail) => {
        if (!mounted) return;
        setCurrentProject(detail);
      })
      .catch((err) => {
        console.error('[AdFlow] 获取项目详情失败', err);
      })
      .finally(() => {
        if (mounted) setIsProjectLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [currentProjectId, historyClear]);

  // -------------------------------------------------------------------------
  // 项目操作
  // -------------------------------------------------------------------------

  const switchProject = useCallback((id: string | null) => {
    setCurrentProjectId(id);
  }, []);

  const createProject = useCallback(
    async (input: AdFlowProjectCreateInput) => {
      const created = await adflowProjectsApi.create(input);
      setProjects((prev) => [...prev, created]);
      setCurrentProjectId(created.id);
      return created;
    },
    [],
  );

  const updateProject = useCallback(
    async (id: string, input: AdFlowProjectUpdateInput) => {
      const updated = await adflowProjectsApi.update(id, input);
      setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
      if (currentProjectIdRef.current === id) {
        // 项目改期 / 配色变化时需要同步刷新详情
        await refreshCurrentProject();
      }
      return updated;
    },
    [refreshCurrentProject],
  );

  // 归档（软删）：PATCH is_active=false；项目仍保留在 projects 数组里，UI 分到归档区
  // 当前项目被归档 → 自动切到首个活动项目
  const archiveProject = useCallback(async (id: string) => {
    const updated = await adflowProjectsApi.update(id, { isActive: false });
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === id ? updated : p));
      if (currentProjectIdRef.current === id) {
        const firstActive = next.find((p) => p.isActive);
        setCurrentProjectId(firstActive ? firstActive.id : null);
      }
      return next;
    });
  }, []);

  // 恢复：PATCH is_active=true；本地数组同步 + 切到该项目
  const restoreProject = useCallback(async (id: string) => {
    const updated = await adflowProjectsApi.update(id, { isActive: true });
    setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
    setCurrentProjectId(id);
  }, []);

  // 硬删除：DELETE，物理移除；当前项目被删 → 切到首个活动
  const hardDeleteProject = useCallback(async (id: string) => {
    await adflowProjectsApi.remove(id);
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (currentProjectIdRef.current === id) {
        const firstActive = next.find((p) => p.isActive);
        setCurrentProjectId(firstActive ? firstActive.id : null);
      }
      return next;
    });
  }, []);

  // -------------------------------------------------------------------------
  // 标签操作
  // -------------------------------------------------------------------------

  const createTag = useCallback(async (input: AdFlowTagCreateInput) => {
    const created = await adflowTagsApi.create(input);
    setTags((prev) => [...prev, created]);
    return created;
  }, []);

  const updateTag = useCallback(
    async (id: string, input: AdFlowTagUpdateInput) => {
      const updated = await adflowTagsApi.update(id, input);
      setTags((prev) => prev.map((t) => (t.id === id ? updated : t)));
      return updated;
    },
    [],
  );

  const removeTag = useCallback(async (id: string) => {
    await adflowTagsApi.remove(id);
    setTags((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const renameGroup = useCallback(async (oldCode: string, newCode: string) => {
    const next = newCode.trim();
    await adflowTagsApi.renameGroup(oldCode, next);
    // 本地同步：组下所有标签 code 一并改写，避免整表重拉
    setTags((prev) => prev.map((t) => (t.code === oldCode ? { ...t, code: next } : t)));
  }, []);

  // -------------------------------------------------------------------------
  // 任务操作（同时同步 currentProject.tasks）
  // -------------------------------------------------------------------------

  const upsertTaskLocal = useCallback((task: AdFlowTask) => {
    setCurrentProject((prev) => {
      if (!prev || prev.id !== task.projectId) return prev;
      const idx = prev.tasks.findIndex((t) => t.id === task.id);
      if (idx === -1) {
        return { ...prev, tasks: [...prev.tasks, task] };
      }
      const nextTasks = prev.tasks.slice();
      nextTasks[idx] = task;
      return { ...prev, tasks: nextTasks };
    });
  }, []);

  const removeTaskLocal = useCallback((taskId: string) => {
    setCurrentProject((prev) => {
      if (!prev) return prev;
      return { ...prev, tasks: prev.tasks.filter((t) => t.id !== taskId) };
    });
  }, []);

  const createTask = useCallback(
    async (input: AdFlowTaskCreateInput) => {
      const projectId = currentProjectIdRef.current;
      if (!projectId) {
        throw new Error('当前没有选中项目，无法创建任务');
      }
      const created = await adflowTasksApi.create(projectId, input);
      upsertTaskLocal(created);
      return created;
    },
    [upsertTaskLocal],
  );

  const updateTask = useCallback(
    async (id: string, input: AdFlowTaskUpdateInput) => {
      const updated = await adflowTasksApi.update(id, input);
      upsertTaskLocal(updated);
      return updated;
    },
    [upsertTaskLocal],
  );

  const removeTask = useCallback(
    async (id: string) => {
      await adflowTasksApi.remove(id);
      removeTaskLocal(id);
    },
    [removeTaskLocal],
  );

  const batchUpdateTasks = useCallback(
    async (inputs: Array<AdFlowTaskUpdateInput & { id: string }>) => {
      const updated = await adflowTasksApi.batchUpdate(inputs);
      updated.forEach(upsertTaskLocal);
      return updated;
    },
    [upsertTaskLocal],
  );

  // -------------------------------------------------------------------------
  // 标记本地状态维护 + CRUD
  // -------------------------------------------------------------------------

  const upsertMarkerLocal = useCallback((marker: AdFlowMarker) => {
    setCurrentProject((prev) => {
      if (!prev || prev.id !== marker.projectId) return prev;
      const list = prev.markers ?? [];
      const idx = list.findIndex((m) => m.id === marker.id);
      if (idx === -1) {
        return { ...prev, markers: [...list, marker] };
      }
      const nextList = list.slice();
      nextList[idx] = marker;
      return { ...prev, markers: nextList };
    });
  }, []);

  const removeMarkerLocal = useCallback((markerId: string) => {
    setCurrentProject((prev) => {
      if (!prev) return prev;
      return { ...prev, markers: (prev.markers ?? []).filter((m) => m.id !== markerId) };
    });
  }, []);

  const createMarker = useCallback(
    async (input: AdFlowMarkerCreateInput) => {
      const projectId = currentProjectIdRef.current;
      if (!projectId) {
        throw new Error('当前没有选中项目，无法创建标记');
      }
      const created = await adflowMarkersApi.create(projectId, input);
      upsertMarkerLocal(created);
      return created;
    },
    [upsertMarkerLocal],
  );

  const updateMarker = useCallback(
    async (id: string, input: AdFlowMarkerUpdateInput) => {
      const updated = await adflowMarkersApi.update(id, input);
      upsertMarkerLocal(updated);
      return updated;
    },
    [upsertMarkerLocal],
  );

  const removeMarker = useCallback(
    async (id: string) => {
      await adflowMarkersApi.remove(id);
      removeMarkerLocal(id);
    },
    [removeMarkerLocal],
  );

  // -------------------------------------------------------------------------
  // 撤销/重做包装
  // -------------------------------------------------------------------------

  // history 对象本身在每次渲染都是新引用，所以单独取出稳定的 useCallback 函数
  const historyRecord = history.record;
  const historyUndo = history.undo;
  const historyRedo = history.redo;
  const historyCanUndo = history.canUndo;
  const historyCanRedo = history.canRedo;

  const recordMutation = useCallback(
    (m: {
      label?: string;
      forward: () => Promise<void>;
      inverse: () => Promise<void>;
    }) => {
      historyRecord(m);
    },
    [historyRecord],
  );

  // -------------------------------------------------------------------------
  // 组装
  // -------------------------------------------------------------------------

  const value = useMemo<AdFlowContextValue>(
    () => ({
      projects,
      currentProjectId,
      currentProject,
      tags,
      isLoading,
      isProjectLoading,
      switchProject,
      refreshProjects,
      refreshCurrentProject,
      createProject,
      updateProject,
      archiveProject,
      restoreProject,
      hardDeleteProject,
      refreshTags,
      createTag,
      updateTag,
      removeTag,
      renameGroup,
      createTask,
      updateTask,
      removeTask,
      batchUpdateTasks,
      createMarker,
      updateMarker,
      removeMarker,
      undo: historyUndo,
      redo: historyRedo,
      canUndo: historyCanUndo,
      canRedo: historyCanRedo,
      recordMutation,
    }),
    [
      projects,
      currentProjectId,
      currentProject,
      tags,
      isLoading,
      isProjectLoading,
      switchProject,
      refreshProjects,
      refreshCurrentProject,
      createProject,
      updateProject,
      archiveProject,
      restoreProject,
      hardDeleteProject,
      refreshTags,
      createTag,
      updateTag,
      removeTag,
      renameGroup,
      createTask,
      updateTask,
      removeTask,
      batchUpdateTasks,
      createMarker,
      updateMarker,
      removeMarker,
      historyUndo,
      historyRedo,
      historyCanUndo,
      historyCanRedo,
      recordMutation,
    ],
  );

  return <AdFlowContext.Provider value={value}>{children}</AdFlowContext.Provider>;
}

// ===========================================================================
// Hook
// ===========================================================================

export function useAdFlow(): AdFlowContextValue {
  const ctx = useContext(AdFlowContext);
  if (!ctx) {
    throw new Error('useAdFlow 必须在 AdFlowProvider 内使用');
  }
  return ctx;
}
