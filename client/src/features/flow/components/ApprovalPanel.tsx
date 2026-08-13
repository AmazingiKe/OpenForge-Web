/**
 * 团队-审批面板
 *
 * 职责 (机制): 列出待审批注册账号 + 通过/拒绝操作
 * 场景: TeamList 组件的 "审批" tab 内联渲染
 * 可替换性 (策略):
 *   - 数据源: GET /api/v1/auth/pending-users (后端守 FLOW.TEAM.EDIT)
 *   - 通过: 弹窗补 department / level / role, 调 POST /auth/approve/{id}
 *   - 拒绝: 直接归档 (is_active=false + is_pending_approval=false), 调 POST /auth/reject/{id}
 *   - 数据/分类源走 CategoryContext, 避免本组件重新拉
 *
 * 设计取舍:
 *   - 列表渲染独立于 TeamList 主表, 不复用 unifiedResources (语义不同)
 *   - 拒绝不弹二次确认对话框: 已经归档可恢复, 不致命; 减少操作疲劳
 *   - 通过弹窗的"角色"默认空 = 保留注册时分配的 ARTIST
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { X, Check, Loader2, AlertCircle, Inbox } from 'lucide-react';
import { useCategories } from '@/shared/context/CategoryContext';
import { useAutoRefresh } from '@/shared/hooks/useAutoRefresh';
import {
  listPendingUsers,
  approveUser,
  rejectUser,
  type PendingUser,
  type ApproveUserPayload,
} from '@/shared/api/approval';

interface ApproveDialogState {
  user: PendingUser;
  departmentId: string;
  levelId: string;
  roleId: string;
}

function formatRelativeTime(iso: string | null): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString('zh-CN', { hour12: false });
}

interface ApprovalPanelProps {
  // 当前 tab 是否激活: 控制 5s 轮询 (非激活时停, 节省后端)
  isActive?: boolean;
}

export const ApprovalPanel: React.FC<ApprovalPanelProps> = ({ isActive = true }) => {
  const { departmentCategories, careerLevelCategories, roleAuthorities } = useCategories();

  const [pending, setPending] = useState<PendingUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approveDialog, setApproveDialog] = useState<ApproveDialogState | null>(null);

  // 手动刷新: 显示 loading + 错误
  const refresh = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      const data = await listPendingUsers();
      setPending(data);
    } catch (e: any) {
      setError(e?.message ?? '加载待审批列表失败');
    } finally {
      setLoading(false);
    }
  }, []);

  // 自动刷新: 静默, 不动 loading/error 状态, 避免打扰用户
  const silentRefresh = useCallback(async () => {
    try {
      const data = await listPendingUsers();
      setPending(data);
    } catch {
      // 静默失败: 下个 tick 再试
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  // 审批 tab 激活时: focus / visibility / 5s 轮询三路触发静默拉取
  useAutoRefresh(silentRefresh, {
    onFocus: true,
    onVisible: true,
    intervalMs: 5000,
    enabled: isActive,
  });

  const openApprove = (user: PendingUser) => {
    setApproveDialog({
      user,
      departmentId: departmentCategories[0]?.id ?? '',
      levelId: careerLevelCategories[0]?.id ?? '',
      roleId: '', // 空 = 保留注册时的 ARTIST
    });
  };

  const submitApprove = async () => {
    if (!approveDialog) return;
    const { user, departmentId, levelId, roleId } = approveDialog;
    if (!departmentId || !levelId) {
      setError('部门和职级必填');
      return;
    }
    try {
      setBusyId(user.userId);
      const payload: ApproveUserPayload = { departmentId, levelId };
      if (roleId) payload.roleId = roleId;
      await approveUser(user.userId, payload);
      setApproveDialog(null);
      await refresh();
    } catch (e: any) {
      setError(e?.message ?? '审批失败');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (user: PendingUser) => {
    try {
      setBusyId(user.userId);
      await rejectUser(user.userId);
      await refresh();
    } catch (e: any) {
      setError(e?.message ?? '拒绝失败');
    } finally {
      setBusyId(null);
    }
  };

  const emptyState = useMemo(() => !loading && !error && pending.length === 0, [loading, error, pending.length]);

  return (
    <>
      {error && (
        <div className="mx-6 mt-4 flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          <AlertCircle className="w-4 h-4" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-48 text-gray-400 gap-2">
          <Loader2 className="w-5 h-5 animate-spin" />
          加载中...
        </div>
      ) : emptyState ? (
        <div className="flex flex-col items-center justify-center h-48 text-gray-400 gap-2">
          <Inbox className="w-10 h-10 opacity-40" />
          <span className="text-sm">暂无待审批账号</span>
        </div>
      ) : (
        <table className="w-full text-left border-collapse">
          <thead className="bg-gray-50 sticky top-0 z-30 shadow-sm">
            <tr>
              <th className="px-8 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 bg-gray-50 w-[25%]">姓名</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 bg-gray-50 w-[15%]">昵称</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 bg-gray-50 w-[25%]">邮箱</th>
              <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 bg-gray-50 w-[20%]">注册时间</th>
              <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 text-right bg-gray-50 w-[15%]">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {pending.map((u) => (
              <tr key={u.userId} className="hover:bg-gray-50/50 transition-colors">
                <td className="px-8 py-4 align-top">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-gray-900">{u.name}</span>
                  </div>
                </td>
                <td className="px-4 py-4 align-top text-sm text-gray-500">{u.nickname || '-'}</td>
                <td className="px-4 py-4 align-top text-sm text-gray-500">{u.email || '-'}</td>
                <td className="px-4 py-4 align-top text-xs text-gray-500">{formatRelativeTime(u.createdAt)}</td>
                <td className="px-6 py-4 text-right align-top">
                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={() => openApprove(u)}
                      disabled={busyId === u.userId}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-sm transition-all disabled:opacity-50"
                    >
                      <Check className="w-3 h-3" />
                      通过
                    </button>
                    <button
                      onClick={() => void handleReject(u)}
                      disabled={busyId === u.userId}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition-all disabled:opacity-50"
                    >
                      <X className="w-3 h-3" />
                      拒绝
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {approveDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-surface-elevated rounded-lg shadow-xl border border-surface-border w-96 p-5 space-y-4">
            <div className="flex items-start justify-between">
              <h3 className="font-bold text-text-base">
                通过审批 - {approveDialog.user.name}
              </h3>
              <button onClick={() => setApproveDialog(null)} className="text-text-muted hover:text-text-base">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="text-xs text-text-secondary">部门 <span className="text-red-500">*</span></span>
                <select
                  value={approveDialog.departmentId}
                  onChange={(e) => setApproveDialog({ ...approveDialog, departmentId: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm border border-surface-border rounded-md bg-surface-base"
                >
                  <option value="">选择部门</option>
                  {departmentCategories.map((d: any) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-text-secondary">职级 <span className="text-red-500">*</span></span>
                <select
                  value={approveDialog.levelId}
                  onChange={(e) => setApproveDialog({ ...approveDialog, levelId: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm border border-surface-border rounded-md bg-surface-base"
                >
                  <option value="">选择职级</option>
                  {careerLevelCategories.map((l: any) => (
                    <option key={l.id} value={l.id}>{l.name}</option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-text-secondary">角色 <span className="text-text-muted">(可选, 留空=ARTIST)</span></span>
                <select
                  value={approveDialog.roleId}
                  onChange={(e) => setApproveDialog({ ...approveDialog, roleId: e.target.value })}
                  className="mt-1 block w-full px-3 py-2 text-sm border border-surface-border rounded-md bg-surface-base"
                >
                  <option value="">保留默认 (ARTIST)</option>
                  {roleAuthorities.map((r: any) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                onClick={() => setApproveDialog(null)}
                className="px-3 py-1.5 text-sm border border-surface-border rounded hover:bg-surface-subtle"
              >
                取消
              </button>
              <button
                onClick={() => void submitApprove()}
                disabled={busyId === approveDialog.user.userId}
                className="px-3 py-1.5 text-sm text-white bg-emerald-600 hover:bg-emerald-700 rounded disabled:opacity-50 flex items-center gap-1"
              >
                {busyId === approveDialog.user.userId ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                确认通过
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ApprovalPanel;
