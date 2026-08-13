/**
 * 角色权限管理矩阵 + 角色 CRUD (v4)
 *
 * 职责 (机制): 渲染 "角色 × 页面" 矩阵, VIEW 列勾选, EDIT 列按权限点能力渲染
 *   两态勾选 (无/全部) 或三态档位 (无/仅自己/全部); 内嵌角色新建/改名/删除
 * 场景: 设置页 "权限管理" tab, 角色管理一页闭环
 * 可替换性 (策略):
 *   - 权限点全量从后端拉 (路由 registry 自动注册), 按 module + 页面名分组渲染,
 *     前端不写死页面列表 —— 后端新增资源, 矩阵自动多一行
 *   - EDIT 三态仅对 supportsOwnScope=true 的权限点开放 (后端 OWN 校验兜底)
 *   - 锁定语义: 仅 SUPER_ADMIN 矩阵只读 (seed 已挂 *); 其余内置角色可调权限/
 *     改名但不可删除; 自定义角色全开放; code 创建后不可变 (后端同款约束兜底)
 *   - 全量替换语义: 用户点 "保存" 一次性 PUT 该角色的 [{permission_id, scope}]
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Save, Shield, AlertCircle, Loader2, Plus, Pencil, Trash2 } from 'lucide-react';
import {
  listPermissions,
  listRoles,
  getRolePermissionEntries,
  setRolePermissions,
  type PermissionItem,
  type RoleAuthorityItem,
} from '@/shared/api/permissions';
import { rolesApi } from '@/shared/api/categories';
import { generateUUID } from '@/shared/api/client';
import { ROLES, PERMISSION_SCOPES, type PermissionScope } from '@/shared/constants/permissions';
import { BaseFormModal } from './BaseFormModal';

// 模块中文名映射 (用于矩阵列分组标题)
const MODULE_LABELS: Record<string, string> = {
  FLOW: '流程业务',
  SETTINGS: '系统设置',
  ADFLOW: 'AdFlow',
};

// 从权限码 'FLOW.PROJECTS.VIEW' 中解析页面键 'PROJECTS' / 'SETTINGS' (无 page 段时)
function parsePageKey(code: string): { module: string; page: string } {
  const parts = code.split('.');
  // FLOW.PROJECTS.VIEW → module=FLOW, page=PROJECTS
  // SETTINGS.VIEW      → module=SETTINGS, page=SETTINGS
  // ADFLOW.VIEW        → module=ADFLOW, page=ADFLOW
  if (parts.length >= 3) {
    return { module: parts[0], page: parts[1] };
  }
  return { module: parts[0], page: parts[0] };
}

// 页面中文标签 (按页面 key)
const PAGE_LABELS: Record<string, string> = {
  PROJECTS: '项目',
  WORK_UNITS: '工作单元',
  TIMELINE: '时间线',
  VENDORS: '外包面板',
  FINANCIAL: '财务中心',
  TEAM: '团队成员',
  STATUS: '状态·个人',
  STATUS_TEAM: '状态·团队视图',
  SETTINGS: '系统设置',
  ADFLOW: 'AdFlow',
};

// EDIT 三态档位: 无 → 不持码; OWN → 仅自己的; ALL → 任何人的
type EditTier = 'NONE' | PermissionScope;

const EDIT_TIER_LABELS: Record<EditTier, string> = {
  NONE: '无',
  [PERMISSION_SCOPES.OWN]: '仅自己',
  [PERMISSION_SCOPES.ALL]: '全部',
};

interface PageRow {
  module: string;
  page: string;
  viewPerm?: PermissionItem;
  editPerm?: PermissionItem;
}

function buildPageRows(perms: PermissionItem[]): PageRow[] {
  const map = new Map<string, PageRow>();
  for (const p of perms) {
    const { module, page } = parsePageKey(p.code);
    const key = `${module}.${page}`;
    const existing = map.get(key) ?? { module, page };
    if (p.action === 'VIEW') existing.viewPerm = p;
    if (p.action === 'EDIT') existing.editPerm = p;
    map.set(key, existing);
  }
  // 排序: 按 module 字典序, 同 module 内按 page 字典序
  return Array.from(map.values()).sort((a, b) => {
    if (a.module !== b.module) return a.module.localeCompare(b.module);
    return a.page.localeCompare(b.page);
  });
}

export const RolePermissionManager: React.FC = () => {
  const [permissions, setPermissions] = useState<PermissionItem[]>([]);
  const [roles, setRoles] = useState<RoleAuthorityItem[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  // 当前编辑中的 permission_id → scope 映射 (前端态, 保存后回写后端)
  const [draft, setDraft] = useState<Map<string, PermissionScope>>(new Map());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  // 角色 CRUD 状态 (新建/编辑信息弹窗 + 行内删除确认)
  const [roleModalMode, setRoleModalMode] = useState<'create' | 'edit' | null>(null);
  const [roleForm, setRoleForm] = useState({ name: '', code: '', note: '' });
  const [roleSaving, setRoleSaving] = useState(false);
  const [deleteConfirming, setDeleteConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // 软删 (is_active=false) 的角色不进角色条
  const filterActiveRoles = (rs: RoleAuthorityItem[]) => rs.filter((r) => r.isActive);

  // 初始加载: 全量权限 + 角色列表
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setLoading(true);
        const [perms, rs] = await Promise.all([listPermissions(), listRoles()]);
        if (cancelled) return;
        const activeRoles = filterActiveRoles(rs);
        setPermissions(perms);
        setRoles(activeRoles);
        // 默认选第一个 "非内置" 角色; 没有则选第一个角色
        const firstCustom = activeRoles.find((r) => !r.isSystem) ?? activeRoles[0];
        if (firstCustom) setSelectedRoleId(firstCustom.id);
      } catch (e: any) {
        setError(e?.message ?? '加载失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // 角色 CRUD 后刷新角色条, 可指定刷新后选中的角色
  const reloadRoles = async (nextSelectedId?: string) => {
    const rs = filterActiveRoles(await listRoles());
    setRoles(rs);
    if (nextSelectedId) {
      setSelectedRoleId(nextSelectedId);
      return;
    }
    // 当前选中角色已被删除/停用时回退到第一个角色
    const stillExists = rs.some((r) => r.id === selectedRoleId);
    if (!stillExists && rs[0]) {
      setSelectedRoleId(rs[0].id);
    }
  };

  // 切换角色时, 拉取该角色当前已挂的 (permission_id, scope) 集
  useEffect(() => {
    if (!selectedRoleId) return;
    let cancelled = false;
    (async () => {
      try {
        const entries = await getRolePermissionEntries(selectedRoleId);
        if (cancelled) return;
        const next = new Map<string, PermissionScope>();
        for (const entry of entries) {
          next.set(entry.permissionId, entry.scope);
        }
        setDraft(next);
        setDirty(false);
      } catch (e: any) {
        setError(e?.message ?? '加载角色权限失败');
      }
    })();
    return () => { cancelled = true; };
  }, [selectedRoleId]);

  const pageRows = useMemo(() => buildPageRows(permissions), [permissions]);
  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId],
  );
  // 锁定语义: 仅 SUPER_ADMIN 矩阵只读; 其余内置角色开放矩阵编辑 (seed 首建才灌, 改动不复活)
  const isSuperAdmin = selectedRole?.code === ROLES.SUPER_ADMIN;
  const readOnly = isSuperAdmin;

  // 两态切换: 勾上 = ALL, 取消 = 删除 (VIEW 列 / 不支持 OWN 的 EDIT 列共用)
  const togglePerm = (permId: string | undefined) => {
    if (!permId || readOnly) return;
    setDraft((prev) => {
      const next = new Map(prev);
      if (next.has(permId)) {
        next.delete(permId);
      } else {
        next.set(permId, PERMISSION_SCOPES.ALL);
      }
      return next;
    });
    setDirty(true);
  };

  // 三态设置: NONE = 删除, OWN/ALL = 设置对应 scope
  const setEditTier = (permId: string | undefined, tier: EditTier) => {
    if (!permId || readOnly) return;
    setDraft((prev) => {
      const next = new Map(prev);
      if (tier === 'NONE') {
        next.delete(permId);
      } else {
        next.set(permId, tier);
      }
      return next;
    });
    setDirty(true);
  };

  const handleSave = async () => {
    if (!selectedRoleId || readOnly) return;
    try {
      setSaving(true);
      setError(null);
      const entries = Array.from(draft.entries()).map(([permissionId, scope]) => ({
        permissionId,
        scope,
      }));
      await setRolePermissions(selectedRoleId, entries);
      setDirty(false);
    } catch (e: any) {
      setError(e?.message ?? '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const openCreateRoleModal = () => {
    setRoleForm({ name: '', code: '', note: '' });
    setRoleModalMode('create');
  };

  const openEditRoleModal = () => {
    if (!selectedRole) return;
    setRoleForm({
      name: selectedRole.name,
      code: selectedRole.code,
      note: selectedRole.note ?? '',
    });
    setRoleModalMode('edit');
  };

  // 新建 = POST 全量字段 (code 后端查重大写化); 编辑 = 仅 name/note (code 创建后不可变)
  const handleRoleModalConfirm = async () => {
    const name = roleForm.name.trim();
    const code = roleForm.code.trim().toUpperCase();
    if (!name) return;
    if (roleModalMode === 'create' && !code) return;
    try {
      setRoleSaving(true);
      setError(null);
      if (roleModalMode === 'create') {
        const maxSort = roles.reduce((acc, r) => Math.max(acc, r.sort), 0);
        const created = await rolesApi.create({
          id: generateUUID(),
          code,
          name,
          note: roleForm.note.trim(),
          sort: maxSort + 1,
          isActive: true,
          isSystem: false,
        });
        await reloadRoles(created.id);
      } else if (selectedRoleId) {
        await rolesApi.update(selectedRoleId, { name, note: roleForm.note.trim() });
        await reloadRoles(selectedRoleId);
      }
      setRoleModalMode(null);
    } catch (e: any) {
      setError(e?.message ?? '角色保存失败');
    } finally {
      setRoleSaving(false);
    }
  };

  // 删除自定义角色: 后端三段式兜底 (内置 403 / 有 active 绑定 409 / 历史绑定软删)
  const handleDeleteRole = async () => {
    if (!selectedRoleId || !selectedRole || selectedRole.isSystem) return;
    try {
      setDeleting(true);
      setError(null);
      await rolesApi.delete(selectedRoleId);
      await reloadRoles();
    } catch (e: any) {
      setError(e?.message ?? '删除失败');
    } finally {
      setDeleting(false);
      setDeleteConfirming(false);
    }
  };

  // 渲染 EDIT 三态档位组 (仅 supportsOwnScope 的权限点)
  const renderEditTierGroup = (perm: PermissionItem) => {
    let current: EditTier = 'NONE';
    const scope = draft.get(perm.id);
    if (scope) {
      current = scope;
    }
    const tiers: EditTier[] = ['NONE', PERMISSION_SCOPES.OWN, PERMISSION_SCOPES.ALL];
    return (
      <div className="inline-flex rounded-md border border-surface-border overflow-hidden">
        {tiers.map((tier) => (
          <button
            key={tier}
            type="button"
            disabled={readOnly}
            onClick={() => setEditTier(perm.id, tier)}
            className={`px-2 py-0.5 text-xs transition-colors disabled:cursor-not-allowed ${
              current === tier
                ? 'bg-primary text-white'
                : 'bg-surface-elevated text-text-muted hover:bg-surface-subtle'
            }`}
          >
            {EDIT_TIER_LABELS[tier]}
          </button>
        ))}
      </div>
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-text-muted gap-2">
        <Loader2 className="w-5 h-5 animate-spin" />
        加载中...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-bold text-text-base flex items-center gap-2">
            <Shield className="w-5 h-5" />
            角色权限管理
          </h2>
          <p className="text-sm text-text-secondary mt-1">
            v4 权限模型: 每页一对 VIEW/EDIT; 支持行级档的 EDIT 可选「仅自己 / 全部」
          </p>
        </div>
        <button
          onClick={handleSave}
          disabled={readOnly || !dirty || saving}
          className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary-strong rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          保存
        </button>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          <AlertCircle className="w-4 h-4" />
          {error}
        </div>
      )}

      {/* 角色选择条 + 新建入口 */}
      <div className="flex flex-wrap gap-2 p-3 bg-surface-base rounded-lg border border-surface-border">
        {roles.map((r) => (
          <button
            key={r.id}
            onClick={() => {
              setSelectedRoleId(r.id);
              setDeleteConfirming(false);
            }}
            className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
              selectedRoleId === r.id
                ? 'bg-primary text-white border-primary'
                : 'bg-surface-elevated text-text-base border-surface-border hover:bg-surface-subtle'
            }`}
            title={r.note ?? r.code}
          >
            {r.name}
            {r.isSystem && <span className="ml-1 opacity-60">[内置]</span>}
          </button>
        ))}
        <button
          onClick={openCreateRoleModal}
          className="flex items-center gap-1 px-3 py-1.5 text-xs rounded-md border border-dashed border-surface-border text-text-secondary hover:text-text-base hover:bg-surface-subtle transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          新建角色
        </button>
      </div>

      {/* 选中角色操作区: code 展示 + 编辑信息 + 删除 (行内确认) */}
      {selectedRole && (
        <div className="flex items-center gap-3 px-3 py-2 bg-surface-base rounded-lg border border-surface-border text-sm">
          <span className="font-medium text-text-base">{selectedRole.name}</span>
          <span className="text-xs text-text-muted font-mono">{selectedRole.code}</span>
          <div className="flex-1" />
          {!isSuperAdmin && (
            <button
              onClick={openEditRoleModal}
              className="flex items-center gap-1 px-2 py-1 text-xs rounded-md text-text-secondary hover:text-text-base hover:bg-surface-subtle transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              编辑信息
            </button>
          )}
          {!selectedRole.isSystem && (
            deleteConfirming ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={handleDeleteRole}
                  disabled={deleting}
                  className="text-xs bg-red-600 text-white px-2 py-1 rounded hover:bg-red-700 disabled:opacity-50"
                >
                  {deleting ? '删除中...' : '确认删除'}
                </button>
                <button
                  onClick={() => setDeleteConfirming(false)}
                  className="text-xs bg-surface-subtle text-text-secondary px-2 py-1 rounded hover:bg-surface-border"
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                onClick={() => setDeleteConfirming(true)}
                className="flex items-center gap-1 px-2 py-1 text-xs rounded-md text-text-muted hover:text-red-600 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                删除
              </button>
            )
          )}
        </div>
      )}

      {isSuperAdmin && (
        <div className="flex items-center gap-2 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
          <Shield className="w-4 h-4" />
          超级管理员角色锁定: 自动拥有全部权限 (seed 已挂 *), 权限与基础信息均不可修改
        </div>
      )}

      {/* 权限矩阵: 行=页面, 列=VIEW/EDIT */}
      <div className="bg-surface-elevated rounded-lg border border-surface-border overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-surface-subtle text-text-secondary">
            <tr>
              <th className="text-left px-4 py-2 font-medium w-32">模块</th>
              <th className="text-left px-4 py-2 font-medium">页面</th>
              <th className="text-center px-4 py-2 font-medium w-24">查看 (VIEW)</th>
              <th className="text-center px-4 py-2 font-medium w-44">编辑 (EDIT)</th>
              <th className="text-left px-4 py-2 font-medium">说明</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row) => (
              <tr key={`${row.module}.${row.page}`} className="border-t border-surface-border hover:bg-surface-subtle">
                <td className="px-4 py-2 text-text-muted">{MODULE_LABELS[row.module] ?? row.module}</td>
                <td className="px-4 py-2 font-medium">{PAGE_LABELS[row.page] ?? row.page}</td>
                <td className="px-4 py-2 text-center">
                  <input
                    type="checkbox"
                    disabled={readOnly || !row.viewPerm}
                    checked={!!row.viewPerm && draft.has(row.viewPerm.id)}
                    onChange={() => togglePerm(row.viewPerm?.id)}
                    className="w-4 h-4 cursor-pointer disabled:cursor-not-allowed"
                  />
                </td>
                <td className="px-4 py-2 text-center">
                  {row.editPerm && row.editPerm.supportsOwnScope ? (
                    renderEditTierGroup(row.editPerm)
                  ) : (
                    <input
                      type="checkbox"
                      disabled={readOnly || !row.editPerm}
                      checked={!!row.editPerm && draft.has(row.editPerm.id)}
                      onChange={() => togglePerm(row.editPerm?.id)}
                      className="w-4 h-4 cursor-pointer disabled:cursor-not-allowed"
                    />
                  )}
                </td>
                <td className="px-4 py-2 text-xs text-text-muted">
                  {row.editPerm?.note || row.viewPerm?.note || ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 角色新建/编辑信息弹窗 (code 创建后不可变, 编辑态只读展示) */}
      <BaseFormModal
        isOpen={roleModalMode !== null}
        title={roleModalMode === 'create' ? '新建角色' : '编辑角色信息'}
        confirmDisabled={!roleForm.name.trim() || (roleModalMode === 'create' && !roleForm.code.trim())}
        confirmLoading={roleSaving}
        onClose={() => setRoleModalMode(null)}
        onConfirm={handleRoleModalConfirm}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">角色名称 *</label>
            <input
              type="text"
              value={roleForm.name}
              onChange={(e) => setRoleForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="如: 外包统筹"
              className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg bg-surface-elevated focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">
              角色 code * {roleModalMode === 'edit' && <span className="text-text-muted">(创建后不可修改)</span>}
            </label>
            <input
              type="text"
              value={roleForm.code}
              disabled={roleModalMode === 'edit'}
              onChange={(e) => setRoleForm((prev) => ({ ...prev, code: e.target.value.toUpperCase() }))}
              placeholder="如: OUTSOURCE_COORDINATOR"
              className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg bg-surface-elevated font-mono focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60 disabled:cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-text-secondary mb-1">描述</label>
            <input
              type="text"
              value={roleForm.note}
              onChange={(e) => setRoleForm((prev) => ({ ...prev, note: e.target.value }))}
              placeholder="角色用途说明 (可选)"
              className="w-full px-3 py-2 text-sm border border-surface-border rounded-lg bg-surface-elevated focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        </div>
      </BaseFormModal>
    </div>
  );
};

export default RolePermissionManager;
