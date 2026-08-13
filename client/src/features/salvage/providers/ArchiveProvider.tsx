/**
 * 职责: Salvage 归档泳道 (Archive Lane) 的状态容器与行为聚合
 * 场景: 归档 Dashboard / JobDetail 通过 useArchive() 消费任务列表并触发新建/取消
 * 可替换性: 数据源已切到 salvage_service REST；底层在 shared/api/salvage/archive
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { ArchiveJob, JobStatus } from '@/shared/types/salvage';
import { archiveApi, SalvageApiError } from '@/shared/api/salvage';
import { POLL_LIST_ACTIVE_MS, POLL_IDLE_MS } from '@/features/salvage/constants/polling';

/** 创建归档任务的入参契约；与后端 CreateArchiveJobRequest 直接映射 */
export interface ArchiveJobCreateInput {
  project_id: string;
  source_path: string;
  /** 前端选定的归档盘根路径；target_path 命名由后端唯一掌握 */
  target_root: string;
}

/** 进行中状态集合：决定列表轮询节奏 */
const ACTIVE_JOB_STATUSES: JobStatus[] = [
  'pending',
  'locked',
  'scanning',
  'migrating',
  'verifying',
  'source_deleting',
];

export interface ArchiveContextValue {
  jobs: ArchiveJob[];
  loading: boolean;
  error: string | null;
  refreshJobs: () => Promise<void>;
  createJob: (input: ArchiveJobCreateInput) => Promise<ArchiveJob>;
  cancelJob: (id: string) => Promise<void>;
}

const ArchiveContext = createContext<ArchiveContextValue | null>(null);

export function useArchive(): ArchiveContextValue {
  const ctx = useContext(ArchiveContext);
  if (!ctx) {
    throw new Error('useArchive must be used within ArchiveProvider');
  }
  return ctx;
}

function describeError(err: unknown): string {
  if (err instanceof SalvageApiError) {
    return `[${err.status}] ${err.message}`;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

export function ArchiveProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<ArchiveJob[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const refreshJobs = useCallback(async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await archiveApi.list();
      setJobs(res.items);
    } catch (err) {
      setError(describeError(err));
      console.error('[ArchiveProvider.refreshJobs] failed', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const createJob = useCallback(
    async (input: ArchiveJobCreateInput): Promise<ArchiveJob> => {
      setError(null);
      try {
        const created = await archiveApi.create({
          salvage_project_id: input.project_id,
          source_path: input.source_path,
          target_root: input.target_root,
        });
        // 创建后刷新列表；返回 job 供调用方跳详情
        await refreshJobs();
        return created;
      } catch (err) {
        setError(describeError(err));
        console.error('[ArchiveProvider.createJob] failed', err);
        throw err;
      }
    },
    [refreshJobs],
  );

  const cancelJob = useCallback(
    async (id: string): Promise<void> => {
      setError(null);
      try {
        await archiveApi.cancel(id);
        await refreshJobs();
      } catch (err) {
        setError(describeError(err));
        console.error('[ArchiveProvider.cancelJob] failed', err);
        throw err;
      }
    },
    [refreshJobs],
  );

  // 列表轮询：有进行中任务 2s，否则 30s（DB Pull 架构）
  const hasActiveJob = useMemo(
    () => jobs.some((j) => ACTIVE_JOB_STATUSES.includes(j.status)),
    [jobs],
  );

  useEffect(() => {
    void refreshJobs();
  }, [refreshJobs]);

  useEffect(() => {
    let interval = POLL_IDLE_MS;
    if (hasActiveJob) {
      interval = POLL_LIST_ACTIVE_MS;
    }
    const timer = setInterval(() => {
      void refreshJobs();
    }, interval);
    return () => {
      clearInterval(timer);
    };
  }, [hasActiveJob, refreshJobs]);

  const value: ArchiveContextValue = {
    jobs,
    loading,
    error,
    refreshJobs,
    createJob,
    cancelJob,
  };

  return <ArchiveContext.Provider value={value}>{children}</ArchiveContext.Provider>;
}
