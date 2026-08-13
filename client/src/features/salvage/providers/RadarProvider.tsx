/**
 * 职责: Salvage 项目雷达 (Radar) 模块的状态容器与行为聚合
 * 场景: 雷达页 / Dashboard 通过 useRadar() 消费项目清单与选中项
 * 可替换性: 数据源已切到 salvage_service REST；底层在 shared/api/salvage/projects
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { ProjectEntry } from '@/shared/types/salvage';
import { projectsApi, SalvageApiError } from '@/shared/api/salvage';

export interface RadarContextValue {
  projects: ProjectEntry[];
  loading: boolean;
  error: string | null;
  selectedProjectId: string | null;
  refreshProjects: () => Promise<void>;
  selectProject: (id: string | null) => void;
}

const RadarContext = createContext<RadarContextValue | null>(null);

export function useRadar(): RadarContextValue {
  const ctx = useContext(RadarContext);
  if (!ctx) {
    throw new Error('useRadar must be used within RadarProvider');
  }
  return ctx;
}

/** 把任意异常归一化成可展示文案，但保留 SalvageApiError 的 status / details */
function describeError(err: unknown): string {
  if (err instanceof SalvageApiError) {
    return `[${err.status}] ${err.message}`;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

export function RadarProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  // 拉取雷达项目快照：失败时把错误写到 state，组件可见可处置
  const refreshProjects = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await projectsApi.list();
      setProjects(res.items);
    } catch (err) {
      // 快速失败：把错误暴露到 UI，禁止吞异常
      setError(describeError(err));
      console.error('[RadarProvider.refreshProjects] failed', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const selectProject = useCallback((id: string | null): void => {
    setSelectedProjectId(id);
  }, []);

  // 挂载即拉一次，避免消费方各自手动初始化
  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  const value: RadarContextValue = {
    projects,
    loading,
    error,
    selectedProjectId,
    refreshProjects,
    selectProject,
  };

  return <RadarContext.Provider value={value}>{children}</RadarContext.Provider>;
}
