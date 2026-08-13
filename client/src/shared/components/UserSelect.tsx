import React, { useState, useMemo, useRef, useEffect, useCallback, useLayoutEffect } from 'react';
import { createPortal } from 'react-dom';
import { User } from '@/shared/types';
import { useCategories } from '@/shared/context/CategoryContext';
import { ChevronDown, Check, User as UserIcon, Search, Star } from 'lucide-react';

// 浮层尺寸常量（与下方 w-64 / mt-1 保持一致，避免魔法值）
const POPOVER_WIDTH = 256;
const POPOVER_OFFSET = 4;

/**
 * TODO:代统一化user select组件
 * 用户多选下拉组件
 *
 * 职责：提供可按部门过滤的用户多选功能，支持常用人员和搜索
 * 场景：任务分配、权限管理等需要选择多个用户的场景
 * 可替换性：可替换为其他 UI 库的多选组件，只需保持 props 接口一致
 */

// 用户选择属性 
export interface UserSelectProps {
  label: string; // 名称
  users: User[]; // 全量用户列表
  selectedIds: string[]; // 已选中的用户 ID 列表（受控组件）
  onChange: (ids: string[]) => void; // 选中状态变更回调
  filterDeptCodes?: string[]; // 部门代码过滤器，仅显示指定部门的用户
  icon?: React.ReactNode; } // 输入icon


export const UserSelect: React.FC<UserSelectProps> = ({
  label,
  users,
  selectedIds,
  onChange,
  filterDeptCodes,
  icon,
}) => {
  const [open, setOpen] = useState(false); // 是否展开下拉
  const [searchTerm, setSearchTerm] = useState(''); // 搜索关键词
  const [activeTab, setActiveTab] = useState<'COMMON' | 'ALL'>('ALL'); // 当前 Tab（常用/全部）
  const inputRef = useRef<HTMLInputElement>(null); // 搜索输入框引用
  const rootRef = useRef<HTMLDivElement>(null); // 组件根节点引用，用于判断点击是否在组件外
  const buttonRef = useRef<HTMLButtonElement>(null); // 触发按钮引用，用于计算浮层位置
  const popoverRef = useRef<HTMLDivElement>(null); // 浮层节点引用（Portal 后脱离 root 子树）
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number; width: number } | null>(null); // 浮层 fixed 坐标
  const { departmentCategories } = useCategories(); // 部门分类数据

  // 根据触发按钮位置计算浮层 fixed 坐标；右侧越界时向左对齐避免溢出视口
  const updatePopoverPosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const left = Math.min(rect.left, window.innerWidth - POPOVER_WIDTH - POPOVER_OFFSET);
    setPopoverPos({
      top: rect.bottom + POPOVER_OFFSET,
      left: Math.max(POPOVER_OFFSET, left),
      width: POPOVER_WIDTH,
    });
  }, []);

  // 打开时自动聚焦搜索框
  useEffect(() => {
    if (open && inputRef.current) {
      inputRef.current.focus();
    } else {
      setSearchTerm('');
    }
  }, [open]);

  // 点击组件外部时关闭浮层；多个 UserSelect 共存时由此达成"互斥单开"
  // 注意：浮层经 Portal 渲染到 body，已不在 rootRef 子树内，需单独判断
  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open]);

  // 浮层打开时同步定位；监听祖先滚动（capture）与窗口尺寸变化，保证位置跟随触发按钮
  useLayoutEffect(() => {
    if (!open) {
      setPopoverPos(null);
      return;
    }
    updatePopoverPosition();
    const handler = () => updatePopoverPosition();
    window.addEventListener('resize', handler);
    window.addEventListener('scroll', handler, true); // capture 才能捕获嵌套滚动容器
    return () => {
      window.removeEventListener('resize', handler);
      window.removeEventListener('scroll', handler, true);
    };
  }, [open, updatePopoverPosition]);

  // 根据部门代码过滤用户列表，并按部门排序
  const filteredUsers = useMemo(() => {
    // 先过滤掉归档用户（isActive === false），并添加空值检查
    const activeUsers = (users || []).filter((u) => u?.isActive);

    // 构建部门 ID -> 部门对象的映射
    const deptMap = new Map(departmentCategories.map((d) => [d.id, d]));

    // 应用部门过滤
    let result = activeUsers;
    if (filterDeptCodes?.length) {
      const deptIds = new Set(
        departmentCategories
          .filter((d) => filterDeptCodes.includes(d.code))
          .map((d) => d.id)
      );
      result = activeUsers.filter((u) => deptIds.has(u.departmentId));
    }

    // 应用搜索过滤
    if (searchTerm) {
      result = result.filter((u) =>
        (u.name || '').toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // 应用分类过滤
    if (activeTab === 'COMMON') {
      // TODO: 常用人员功能待实现，暂时返回空
      return [];
    }

    // 按部门 sort 字段排序，同部门内按用户名排序
    return result.sort((a, b) => {
      const deptA = deptMap.get(a.departmentId);
      const deptB = deptMap.get(b.departmentId);
      const sortA = deptA?.sort ?? 999;
      const sortB = deptB?.sort ?? 999;

      if (sortA !== sortB) return sortA - sortB;
      return (a.name || '').localeCompare(b.name || '', 'zh-CN');
    });
  }, [users, filterDeptCodes, departmentCategories, searchTerm, activeTab]);

  // 从所有用户中提取已选中的用户，用于显示，添加空值检查
  const selectedUsers = useMemo(
    () => (users || []).filter((u) => u && selectedIds.includes(u.id)),
    [users, selectedIds]
  );

  // 按部门分组用户
  const groupedUsers = useMemo(() => {
    const groups: Record<string, User[]> = {};
    filteredUsers.forEach((u) => {
      if (!u?.id || !u?.departmentId) return; // 跳过无效用户
      const dept = departmentCategories.find((d) => d.id === u.departmentId);
      const deptName = dept?.nameCn || '未分配部门';
      if (!groups[deptName]) {
        groups[deptName] = [];
      }
      groups[deptName].push(u);
    });
    // 按部门 sort 字段排序
    const sortedDepts = Object.keys(groups).sort((a, b) => {
      const deptA = departmentCategories.find((d) => d.nameCn === a);
      const deptB = departmentCategories.find((d) => d.nameCn === b);
      const sortA = deptA?.sort ?? 999;
      const sortB = deptB?.sort ?? 999;
      return sortA - sortB;
    });
    return sortedDepts.map((deptName) => ({
      name: deptName,
      users: groups[deptName].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh-CN')),
    }));
  }, [filteredUsers, departmentCategories]);

  // 切换用户选中状态（多选逻辑）
  const toggle = (id: string) => {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <label className="block text-[10px] font-bold text-text-muted uppercase tracking-widest mb-1.5">
        {icon && <span className="inline-flex items-center gap-1">{icon} </span>}
        {label}
      </label>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full bg-surface-base border border-surface-border rounded-xl px-3 py-2 text-sm text-left flex items-center justify-between gap-2"
      >
        <span className="truncate">
          {selectedUsers.length === 0
            ? '请选择'
            : selectedUsers.map((u) => u.name).join(', ')}
        </span>
        <ChevronDown size={14} className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && popoverPos && createPortal(
        <div
          ref={popoverRef}
          style={{ position: 'fixed', top: popoverPos.top, left: popoverPos.left, width: popoverPos.width }}
          className="z-[60] bg-surface-elevated rounded-xl shadow-xl border border-surface-border overflow-hidden animate-in fade-in zoom-in-95"
        >
          {/* 搜索框 */}
          <div className="p-2 border-b border-surface-border">
            <div className="relative">
              <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-text-muted" />
              <input
                ref={inputRef}
                type="text"
                className="w-full bg-surface-base border border-surface-border rounded-xl px-2 py-1 pl-7 text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="搜索..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          {/* 分类标签 */}
          <div className="flex border-b border-surface-border bg-surface-base">
            <button
              onClick={() => setActiveTab('COMMON')}
              className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider transition-all border-b-2 ${
                activeTab === 'COMMON'
                  ? 'text-amber-600 border-amber-500 bg-surface-overlay'
                  : 'text-text-muted border-transparent hover:text-text-secondary'
              }`}
            >
              <Star size={12} className="inline mr-1" />
              常用
            </button>
            <button
              onClick={() => setActiveTab('ALL')}
              className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider transition-all border-b-2 ${
                activeTab === 'ALL'
                  ? 'text-indigo-600 border-indigo-500 bg-surface-overlay'
                  : 'text-text-muted border-transparent hover:text-text-secondary'
              }`}
            >
              人员
            </button>
          </div>

          {/* 用户列表 */}
          <div className="max-h-60 overflow-y-auto p-1 custom-scrollbar">
            {activeTab === 'ALL' ? (
              // 按部门分组显示
              groupedUsers.map((group) => (
                <div key={group.name}>
                  <div className="px-2 py-1 text-[10px] font-bold text-text-muted uppercase tracking-wider bg-surface-base sticky top-0">
                    {group.name}
                  </div>
                  {group.users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => toggle(u.id)}
                      className={`w-full flex items-center gap-3 px-2 py-2 rounded-md text-left transition-colors ${
                        selectedIds.includes(u.id) ? 'bg-surface-base' : 'hover:bg-surface-base'
                      }`}
                    >
                      <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                        {u.avatar ? (
                          <img src={u.avatar} alt="" className="w-6 h-6 rounded-full object-cover" />
                        ) : (
                          <UserIcon size={12} />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-text-base truncate">{u.name}</span>
                          {selectedIds.includes(u.id) && <Check size={10} className="text-indigo-600" />}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              ))
            ) : (
              // 常用人员（暂不支持）
              filteredUsers.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggle(u.id)}
                  className={`w-full flex items-center gap-3 px-2 py-2 rounded-md text-left transition-colors ${
                    selectedIds.includes(u.id) ? 'bg-surface-base' : 'hover:bg-surface-base'
                  }`}
                >
                  <div className="w-6 h-6 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                    {u.avatar ? (
                      <img src={u.avatar} alt="" className="w-6 h-6 rounded-full object-cover" />
                    ) : (
                      <UserIcon size={12} />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-text-base truncate">{u.name}</span>
                      {selectedIds.includes(u.id) && <Check size={10} className="text-indigo-600" />}
                    </div>
                    <div className="text-[10px] text-text-muted truncate">
                      {departmentCategories.find((d) => d.id === u.departmentId)?.nameCn || '未分配部门'}
                    </div>
                  </div>
                </button>
              ))
            )}

            {/* 空状态 */}
            {filteredUsers.length === 0 && (
              <div className="p-4 text-center">
                <div className="text-xs text-text-muted mb-1">
                  {activeTab === 'COMMON' ? '暂无常用人员' : '无匹配人员'}
                </div>
                {activeTab === 'COMMON' && (
                  <div className="text-[9px] text-text-muted/60">功能建设中...</div>
                )}
              </div>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
};
