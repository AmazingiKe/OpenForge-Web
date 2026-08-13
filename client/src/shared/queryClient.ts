import { QueryClient } from '@tanstack/react-query'

/**
 * 全局 QueryClient
 * 职责：统一管理服务端 state 的缓存与同步
 * 场景：所有需要与后端保持最终一致性的资源（work_units、projects、users…）
 * 可替换性：通过 defaultOptions 集中调优；如需多实例（多窗口/多租户）改成工厂
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // 失败默认重试 1 次，内网环境瞬断常见
      retry: 1,
      // 5 分钟内不重复 fetch；窗口聚焦时再拉
      staleTime: 5 * 60 * 1000,
      // 切回标签页自动 reconcile，解决"幽灵任务"类残留
      refetchOnWindowFocus: true,
      // 网络重连后自动 reconcile
      refetchOnReconnect: true,
    },
    mutations: {
      // mutation 失败不自动重试，由调用方决定（避免重复副作用）
      retry: 0,
    },
  },
})
