import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import api from '@/shared/api/client'
import type { WorkUnitView } from '@/shared/types'

/**
 * work_units 同步层
 * 职责：作为"幽灵任务"问题的兜底层，统一对账入口
 * 场景：批量删除完成后 / mutation 失败时 / 切回页面时强制 reconcile
 * 可替换性：后续整迁到 useQuery 驱动后，可改为单纯 invalidate
 */
export const WORK_UNITS_QUERY_KEY = ['workUnits'] as const

interface UseWorkUnitsSyncOptions {
  /** 拉到最新数据后回写到 FlowProvider 的本地 state */
  onReconciled?: (fresh: WorkUnitView[]) => void
}

export function useWorkUnitsSync(options: UseWorkUnitsSyncOptions = {}) {
  const queryClient = useQueryClient()
  const { onReconciled } = options

  /** 强制从服务端拉最新 work_units 并广播给所有订阅方 */
  const reconcile = useCallback(async (): Promise<WorkUnitView[]> => {
    const fresh = await api.workUnits.getAll()
    queryClient.setQueryData(WORK_UNITS_QUERY_KEY, fresh)
    onReconciled?.(fresh)
    return fresh
  }, [queryClient, onReconciled])

  /** 仅标记缓存失效，触发订阅者 refetch（不主动 fetch） */
  const invalidate = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: WORK_UNITS_QUERY_KEY })
  }, [queryClient])

  return { reconcile, invalidate }
}
