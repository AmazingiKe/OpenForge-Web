
import React, { useState, useMemo, useEffect, memo, useDeferredValue, useCallback } from 'react';
import { User, Vendor, WorkUnitView, OutsourceDetail, UserRate } from '@/shared/types';
import { getRateForDate, parseISO } from '@/shared/constants';
import { generateUUID } from '@/shared/api/client';
import { usersApi } from '@/shared/api/users';
import { useCategories } from '@/shared/context/CategoryContext';
import { useOutsourceCategories } from '@/shared/hooks/useOutsourceCategories';
import { Search, Filter, MoreHorizontal, UserPlus, Mail, Phone, Edit2, X, Check, Calculator, Eye, EyeOff, FileDown, Upload, Trash2, PlusCircle, AlertTriangle, Coins, Archive, Building2, Briefcase, Star, User as UserIcon, Users, ChevronDown, ChevronRight, CheckCircle2, Shield, History, Undo2, Tag, UserCheck, ToggleLeft, ToggleRight, ChevronsUpDown, ChevronsDownUp } from 'lucide-react';
import { ApprovalPanel } from './ApprovalPanel';

interface TeamListProps {
  users: User[];
  userRates: UserRate[];
  vendors: Vendor[];
  workUnitViews: WorkUnitView[];  // ✅ 替换 tasks 和 outsourceTasks
  currentUserAuthority: string;
  onUpdateUser: (user: User) => void;
  onAddUser?: (user: User) => void;
  onAddUserRate: (rate: UserRate) => void;
  onUpdateUserRate?: (rate: UserRate) => void;
  onDeleteUserRate?: (rateId: string) => void;
  onUpdateVendor: (vendor: Vendor) => void;
  onAddVendor?: (vendor: Vendor) => void;
  onDeleteUser: (userId: string) => void;
  onDeleteVendor: (vendorId: string) => void;
}

// 注意：generateUUID 已从 api.ts 导入，使用标准 UUID v4 格式

const getBadgeStyle = (color: string) => {
    switch (color) {
        case 'pink': return 'bg-pink-50 text-pink-700 border-pink-200';
        case 'indigo': return 'bg-indigo-50 text-indigo-700 border-indigo-200';
        case 'blue': return 'bg-blue-50 text-blue-700 border-blue-200';
        case 'emerald': return 'bg-emerald-50 text-emerald-700 border-emerald-200';
        case 'purple': return 'bg-purple-50 text-purple-700 border-purple-200';
        case 'amber': return 'bg-amber-50 text-amber-700 border-amber-200';
        case 'cyan': return 'bg-cyan-50 text-cyan-700 border-cyan-200';
        default: return 'bg-gray-50 text-gray-700 border-gray-200';
    }
};

// 纯函数: 部门颜色映射, 提取到组件外避免每次渲染重建
const getDeptColor = (colorName?: string): string => {
    switch (colorName) {
        case 'orange': return 'bg-orange-100 text-orange-700';
        case 'purple': return 'bg-purple-100 text-purple-700';
        case 'blue': return 'bg-blue-100 text-blue-700';
        case 'green': return 'bg-emerald-100 text-emerald-700';
        case 'pink': return 'bg-pink-100 text-pink-700';
        case 'cyan': return 'bg-cyan-100 text-cyan-700';
        case 'yellow': return 'bg-yellow-100 text-yellow-700';
        case 'red': return 'bg-rose-100 text-rose-700';
        case 'indigo': return 'bg-indigo-100 text-indigo-700';
        default: return 'bg-gray-100 text-gray-700';
    }
};

// 纯组件: 5 颗星评分, 已 memo
const Stars = memo<{ rating?: number }>(({ rating = 0 }) => (
    <div className="flex items-center gap-0.5 justify-center">
        {Array.from({ length: 5 }).map((_, i) => (
            <Star key={i} size={12} fill={i < Math.round(rating) ? '#fbbf24' : 'none'} className={i < Math.round(rating) ? 'text-amber-400' : 'text-gray-200'} />
        ))}
    </div>
));
Stars.displayName = 'Stars';

/**
 * 行级 memo 组件: 内部成员
 * 职责 (机制): 渲染单个用户行 + 操作按钮
 * 场景: TeamList 内部 tab 列表
 * 可替换性 (策略): props 全部由父层注入, 角色/部门/职级查找用 Map.get(O(1)) 代替 .find
 */
interface UserRowProps {
    user: User;
    deptColor: string;
    deptName: string;
    levelName: string;
    roleName?: string;
    showArchived: boolean;
    onEdit: (user: User) => void;
    onArchive: (user: User) => void;
    onRestore: (user: User) => void;
    onDelete: (user: User) => void;
}

const UserRow = memo<UserRowProps>(({ user, deptColor, deptName, levelName, roleName, showArchived, onEdit, onArchive, onRestore, onDelete }) => {
    return (
        <tr className="hover:bg-gray-50/50 transition-colors">
            <td className="px-8 py-4 align-top">
                <div className="flex items-start gap-4">
                    <img src={user.avatar} className="w-10 h-10 rounded-full object-cover shadow-sm" alt="" />
                    <div>
                        <div className="flex items-center gap-2 mb-1"><span className="font-bold text-gray-900">{user.name}</span>{user.nickname && <span className="text-gray-400 text-xs">({user.nickname})</span>}</div>
                        <div className="text-xs text-gray-500">{user.email || '无邮箱'}</div>
                    </div>
                </div>
            </td>
            <td className="px-4 py-4 align-top">
                <div className="flex flex-col items-start gap-1.5">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${deptColor}`}>{deptName}</span>
                    <span className="text-sm text-gray-600 pl-1 font-medium">{levelName}</span>
                    {roleName
                        ? <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 w-fit">{roleName}</span>
                        : <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-gray-50 text-gray-400 border border-gray-200 w-fit">未分配角色</span>}
                </div>
            </td>
            <td className="px-6 py-4 text-right align-top">
                <div className="flex items-center justify-end gap-2">
                    {!showArchived ? (
                        <>
                            <button onClick={() => onEdit(user)} className="p-1.5 text-gray-400 hover:text-black rounded"><Edit2 size={16} /></button>
                            <button onClick={() => onArchive(user)} className="p-1.5 text-gray-400 hover:text-amber-600 rounded"><Archive size={16} /></button>
                        </>
                    ) : (
                        <>
                            <button onClick={() => onRestore(user)} className="text-emerald-600 text-xs font-bold px-2 py-1 hover:bg-emerald-50 rounded">恢复</button>
                            <button onClick={() => onDelete(user)} className="p-1.5 text-red-400 hover:text-red-600 rounded"><Trash2 size={16} /></button>
                        </>
                    )}
                </div>
            </td>
        </tr>
    );
});
UserRow.displayName = 'UserRow';

/**
 * 行级 memo 组件: 外部供应商
 * 职责 (机制): 渲染单个供应商行 + 业务标签 + 评分
 * 可替换性 (策略): 业务标签元数据 / 评分 / isOnsite 均由父层 Map 注入
 */
interface VendorRowProps {
    vendor: Vendor;
    isOnsite: boolean;
    tagMetaMap: Map<string, { label: string; color: string }>;
    rating: number;
    showArchived: boolean;
    onEdit: (vendor: Vendor) => void;
    onArchive: (vendor: Vendor) => void;
    onRestore: (vendor: Vendor) => void;
    onDelete: (vendor: Vendor) => void;
}

const VendorRow = memo<VendorRowProps>(({ vendor, isOnsite, tagMetaMap, rating, showArchived, onEdit, onArchive, onRestore, onDelete }) => {
    return (
        <tr className="hover:bg-gray-50/50 transition-colors group">
            <td className="px-8 py-4 align-top">
                <div className="flex items-start gap-4">
                    <div className="w-10 h-10 rounded bg-gray-100 flex items-center justify-center text-gray-500 shrink-0">
                        {isOnsite ? <UserIcon size={20} /> : <Building2 size={20} />}
                    </div>
                    <div>
                        <div className="font-bold text-gray-900">{vendor.name}</div>
                        <div className="text-xs text-gray-500 mt-1">{vendor.nickname || '-'}</div>
                    </div>
                </div>
            </td>
            <td className="px-6 py-4 align-top">
                <div className="flex flex-wrap gap-1.5">
                    {vendor.categories?.map(tagKey => {
                        const meta = tagMetaMap.get(tagKey) || { label: tagKey, color: 'gray' };
                        return (
                            <span key={tagKey} className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${getBadgeStyle(meta.color)}`}>{meta.label}</span>
                        );
                    })}
                </div>
            </td>
            <td className="px-6 py-4 text-center align-top pt-5">
                <div className="flex flex-col items-center gap-1">
                    <Stars rating={rating} />
                    <span className="text-[10px] font-bold text-gray-400">Score: {rating.toFixed(1)}</span>
                </div>
            </td>
            <td className="px-6 py-4 align-top pt-4">
                <div className="text-xs text-gray-500 max-w-[200px] break-words leading-relaxed whitespace-pre-wrap" title={vendor.note || ''}>
                    {vendor.note ? <span className="text-gray-600">{vendor.note}</span> : <span className="text-gray-300 italic">-</span>}
                </div>
            </td>
            <td className="px-6 py-4 text-right align-top pt-4">
                <div className="flex items-center justify-end gap-2">
                    {!showArchived ? (
                        <>
                            <button onClick={() => onEdit(vendor)} className="p-1.5 text-gray-400 hover:text-black rounded"><Edit2 size={16} /></button>
                            <button onClick={() => onArchive(vendor)} className="p-1.5 text-gray-400 hover:text-amber-600 rounded"><Archive size={16} /></button>
                        </>
                    ) : (
                        <>
                            <button onClick={() => onRestore(vendor)} className="text-emerald-600 text-xs font-bold px-2 py-1 hover:bg-emerald-50 rounded">恢复</button>
                            <button onClick={() => onDelete(vendor)} className="p-1.5 text-red-400 hover:text-red-600 rounded"><Trash2 size={16} /></button>
                        </>
                    )}
                </div>
            </td>
        </tr>
    );
});
VendorRow.displayName = 'VendorRow';

const ModernSelect = ({ value, onChange, options, disabled = false, className = "" }: { value: string, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void, options: { label: string, value: string }[], disabled?: boolean, className?: string }) => {
    return (
        <div className={`relative ${className}`}>
            <select
                disabled={disabled}
                value={value}
                onChange={onChange}
                className={`w-full bg-gray-50 border border-gray-200 rounded-xl pl-3 pr-8 py-2 text-sm outline-none appearance-none focus:ring-2 focus:ring-black/5 focus:border-gray-300 transition-all cursor-pointer ${disabled ? 'opacity-60 cursor-not-allowed' : 'hover:bg-gray-100'}`}
            >
                {options.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
            </select>
            <ChevronDown size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
        </div>
    );
};

export const TeamList = memo<TeamListProps>(({
    users,
    userRates,
    vendors,
    workUnitViews = [],  // ✅ 使用新的 workUnitViews
    currentUserAuthority,
    onUpdateUser,
    onAddUser,
    onAddUserRate,
    onUpdateUserRate,
    onDeleteUserRate,
    onUpdateVendor,
    onAddVendor,
    onDeleteUser,
    onDeleteVendor
}) => {
  const { categories: outsourceCategories } = useOutsourceCategories();
  const {
    departmentCategories,
    careerLevelCategories,
    userTypeCategories,
    vendorTypeCategories,
    roleAuthorities  // ✅ 添加 roleAuthorities
  } = useCategories();
  const [activeTab, setActiveTab] = useState<'internal' | 'external' | 'approval'>('internal');
  const [showArchived, setShowArchived] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [confirmAction, setConfirmAction] = useState<{ id: string, type: 'user' | 'vendor', action: 'archive' | 'delete', name: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>(''); // ✅ 搜索关键词状态
  // 搜索过滤用延迟值, 让输入框保持流畅, 列表延后过滤
  const deferredSearchQuery = useDeferredValue(searchQuery);

  // 为输入框准备的本地状态，允许空字符串
  const [salaryInput, setSalaryInput] = useState<string>('0');
  const [showSalaryHistory, setShowSalaryHistory] = useState(false);

  // ✅ 性能: 把分类列表预处理成 Map, 行渲染从 O(N×M) 降到 O(1)
  const departmentMap = useMemo(() => new Map(departmentCategories.map(d => [d.id, d])), [departmentCategories]);
  const careerLevelMap = useMemo(() => new Map(careerLevelCategories.map(c => [c.id, c])), [careerLevelCategories]);
  const roleAuthorityMap = useMemo(() => new Map((roleAuthorities as any[]).map(r => [r.id, r])), [roleAuthorities]);
  const vendorTypeMap = useMemo(() => new Map(vendorTypeCategories.map(v => [v.id, v])), [vendorTypeCategories]);

  // ✅ 辅助函数：通过 vendor_type_id (UUID) 获取 vendor type 的 code
  const getVendorTypeCode = (vendorTypeId: string): string | undefined => {
    return vendorTypeMap.get(vendorTypeId)?.code;
  };

  // ✅ 辅助函数：通过 code 获取 vendor type 的 ID
  const getVendorTypeIdByCode = (code: string): string | undefined => {
    return vendorTypeCategories.find(cat => cat.code === code)?.id;
  };

  // ✅ 辅助函数：判断是否为 ONSITE 类型
  const isOnsiteVendor = (vendorTypeId: string): boolean => {
    return getVendorTypeCode(vendorTypeId) === 'ONSITE';
  };

  const [newMember, setNewMember] = useState<any>({
    name: '', nickname: '', email: '', phone: '',
    department: '', level: '', type: '',
    salary: 800, isActive: true,
    vendorTypeId: '', contactPerson: '', rating: 3, categories: [], note: ''
  });

  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  // 自动调整备注高度
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [editingVendor?.note, newMember.note, isInviteModalOpen]);

  // 当 categories 加载完成后，设置默认值
  useEffect(() => {
    if (vendorTypeCategories.length > 0 && !newMember.vendorTypeId) {
      setNewMember(prev => ({ ...prev, vendorTypeId: vendorTypeCategories[0].id }));
    }
  }, [vendorTypeCategories]);

  useEffect(() => {
    if (departmentCategories.length > 0 && !newMember.department) {
      setNewMember(prev => ({ ...prev, department: departmentCategories[0].id }));
    }
  }, [departmentCategories]);

  useEffect(() => {
    if (careerLevelCategories.length > 0 && !newMember.level) {
      setNewMember(prev => ({ ...prev, level: careerLevelCategories[0].id }));
    }
  }, [careerLevelCategories]);

  useEffect(() => {
    if (userTypeCategories.length > 0 && !newMember.type) {
      setNewMember(prev => ({ ...prev, type: userTypeCategories[0].id }));
    }
  }, [userTypeCategories]);

  // 处理薪资输入
  const handleSalaryChange = (val: string, setter: (newVal: any) => void, entity: any) => {
      // 允许空，并移除所有非数字
      const cleanVal = val.replace(/\D/g, '');
      setSalaryInput(cleanVal);
      // Only set salary if it's user related logic (though logic is split)
      // FIX: 仅在新建模式下更新 entity，编辑模式下只更新本地 input state，防止触发 useEffect 重置
      if (activeTab === 'internal' && !editingUser) {
         setter({ ...entity, salary: cleanVal === '' ? 0 : Number(cleanVal) });
      }
  };

  useEffect(() => {
    if (editingUser) {
        const rate = getRateForDate(editingUser, new Date(), userRates);
        setSalaryInput(rate.toString());
    }
    // Vendors no longer have salary field
    else if (editingVendor) setSalaryInput('0');
    else if (isInviteModalOpen) setSalaryInput(newMember.salary.toString());
  }, [editingUser?.id, editingVendor?.id, isInviteModalOpen, userRates]);

  // ✅ 计算自动化评级 (Normalized 0-5) - 从 workUnitViews 中提取外包数据
  const vendorAutomatedRatings = useMemo(() => {
      const usageMap = new Map<string, number>();

      // 从 workUnitViews 中筛选出外包类型的任务
      workUnitViews.forEach(view => {
          // 检查 detail 是否为 OutsourceDetail 类型（包含 vendorId）
          const detail = view.detail as OutsourceDetail;
          if (detail && detail.vendorId) {
              const vendorId = detail.vendorId;
              const quantity = detail.quantity || 1;
              usageMap.set(vendorId, (usageMap.get(vendorId) || 0) + quantity);
          }
      });

      const maxUsage = Math.max(...Array.from(usageMap.values()), 1);
      const ratings: Record<string, number> = {};
      vendors.forEach(v => {
          const usage = usageMap.get(v.id) || 0;
          ratings[v.id] = (usage / maxUsage) * 5;
      });
      return ratings;
  }, [workUnitViews, vendors]);

  // 供应商业务标签：从扁平 List 构建 Map
  const vendorTagMetaMap = useMemo(() => {
      const map = new Map<string, { label: string; color: string }>();
      outsourceCategories.forEach(cat => {
          // If it has a parent, try to inherit color, otherwise use its own or gray
          let color = cat.color || 'gray';
          if (cat.parentId) {
              const parent = outsourceCategories.find(p => p.id === cat.parentId);
              if (parent && parent.color) color = parent.color;
          }
          map.set(cat.id, { label: cat.name, color });
          if (cat.code) {
              map.set(cat.code, { label: cat.name, color });
          }
      });
      return map;
  }, [outsourceCategories]);

  const toggleGroup = (groupKey: string) => {
      const newSet = new Set(collapsedGroups);
      if (newSet.has(groupKey)) newSet.delete(groupKey);
      else newSet.add(groupKey);
      setCollapsedGroups(newSet);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!editingUser) return;

      onUpdateUser(editingUser);

      // v3: 角色变更走独立接口 (user_role_assignments 全量替换)
      const origUser = users.find(u => u.id === editingUser.id);
      const origRoleId = origUser?.roleId ?? null;
      const nextRoleId = editingUser.roleId ?? null;
      if (origRoleId !== nextRoleId) {
          try {
              await usersApi.setRole(editingUser.id, nextRoleId);
          } catch (err) {
              console.error('设置角色失败', err);
              alert('角色保存失败, 请重试');
          }
      }

      // Check if salary changed
      const currentRate = getRateForDate(editingUser, new Date(), userRates);
      const newRateVal = Number(salaryInput);
      if (newRateVal !== currentRate) {
          const newRate: UserRate = {
              id: generateUUID(),
              userId: editingUser.id,
              rate: newRateVal,
              currency: 'CNY',
              rateUnit: 'DAY',
              // FIX: 使用完整 ISO 时间，精确到秒，避免同一天多次修改覆盖问题
              effectiveFrom: new Date().toISOString(),
              isActive: true
          };
          onAddUserRate(newRate);
      }
      setEditingUser(null);
  };
  const handleSaveEditVendor = (e: React.FormEvent) => { e.preventDefault(); if (editingVendor) { onUpdateVendor(editingVendor); setEditingVendor(null); } };
  
  const handleInviteSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      const avatar = `https://api.dicebear.com/7.x/avataaars/svg?seed=${newMember.name}`;
      if (activeTab === 'internal') {
          if (!onAddUser) return;
          const userId = generateUUID();

          // ✅ 等待用户创建完成
          await onAddUser({
            id: userId,
            name: newMember.name,
            nickname: newMember.nickname,
            email: newMember.email,
            phone: newMember.phone,
            avatar,
            departmentId: newMember.department,
            levelId: newMember.level,
            isActive: newMember.isActive ?? true,
            typeId: newMember.type
          });

          // ✅ User 创建成功后再创建 UserRate
          if (newMember.salary) {
             await onAddUserRate({
                 id: generateUUID(),
                 userId: userId,
                 rate: Number(newMember.salary),
                 currency: 'CNY',
                 rateUnit: 'DAY',
                 effectiveFrom: new Date().toISOString(),
                 isActive: true
             });
          }
      } else {
          if (!onAddVendor) return;
          // Clean up newMember for Vendor
          const vendorData: Vendor = {
              id: generateUUID(),
              name: newMember.name,
              nickname: newMember.nickname,
              vendorTypeId: newMember.vendorTypeId,
              isActive: newMember.isActive ?? true,
              categories: newMember.categories || [],
              note: newMember.note,
              avatar: avatar
          };
          onAddVendor(vendorData);
      }
      setIsInviteModalOpen(false);
      setNewMember({
        name: '', nickname: '', email: '', phone: '',
        department: 'dept-lighting', level: 'JUNIOR',
        type: 'FTE', salary: 800,
        vendorTypeId: vendorTypeCategories[0]?.id || '',
        contactPerson: '', rating: 3, categories: [], note: '', isActive: true
      });
  };

  const requestAction = (id: string, type: 'user' | 'vendor', name: string, action: 'archive' | 'delete') => { setConfirmAction({ id, type, name, action }); };
  const handleConfirmAction = () => {
      if (!confirmAction) return;
      const { id, type, action } = confirmAction;
      if (action === 'delete') { if (type === 'user') onDeleteUser(id); else onDeleteVendor(id); }
      else {
          if (type === 'user') {
              const u = users.find(u => u.id === id);
              if (u) onUpdateUser({ ...u, isActive: false });
          }
          else { const v = vendors.find(v => v.id === id); if (v) onUpdateVendor({ ...v, isActive: false }); }
      }
      setConfirmAction(null);
  };

  const handleRestore = (resource: User | Vendor, type: 'user' | 'vendor') => {
      if (type === 'user') onUpdateUser({ ...(resource as User), isActive: true });
      else onUpdateVendor({ ...(resource as Vendor), isActive: true });
  };

  // ✅ 内部团队搜索过滤：按姓名、昵称、邮箱、电话模糊搜索
  // 用 deferredSearchQuery 让输入框保持流畅, useMemo 避免无关 state 变化触发重过滤
  const filteredUsers = useMemo(() => {
      const query = deferredSearchQuery.trim().toLowerCase();
      return users.filter(u => {
          if (u.isPendingApproval) return false;
          const isActive = u.isActive !== false;
          const statusMatch = showArchived ? !isActive : isActive;
          if (!query) return statusMatch;

          const matchName = u.name?.toLowerCase().includes(query);
          const matchNickname = u.nickname?.toLowerCase().includes(query);
          const matchEmail = u.email?.toLowerCase().includes(query);
          const matchPhone = u.phone?.toLowerCase().includes(query);
          const deptInfo = departmentMap.get(u.departmentId);
          const matchDept = deptInfo?.nameCn?.toLowerCase().includes(query) || deptInfo?.nameEn?.toLowerCase().includes(query);
          const levelInfo = careerLevelMap.get(u.levelId);
          const matchLevel = levelInfo?.name?.toLowerCase().includes(query);

          return statusMatch && (matchName || matchNickname || matchEmail || matchPhone || matchDept || matchLevel);
      });
  }, [users, deferredSearchQuery, showArchived, departmentMap, careerLevelMap]);

  // ✅ 外部供应商搜索过滤：按名称、昵称、备注、业务标签模糊搜索
  const filteredVendors = useMemo(() => {
      const query = deferredSearchQuery.trim().toLowerCase();
      return vendors.filter(v => {
          const statusMatch = showArchived ? !v.isActive : v.isActive;
          if (!query) return statusMatch;

          const matchName = v.name?.toLowerCase().includes(query);
          const matchNickname = v.nickname?.toLowerCase().includes(query);
          const matchNote = v.note?.toLowerCase().includes(query);
          const matchCategories = v.categories?.some(catId => {
              const meta = vendorTagMetaMap.get(catId);
              return meta?.label.toLowerCase().includes(query);
          });
          const matchType = vendorTypeMap.get(v.vendorTypeId)?.name?.toLowerCase().includes(query);

          return statusMatch && (matchName || matchNickname || matchNote || matchCategories || matchType);
      });
  }, [vendors, deferredSearchQuery, showArchived, vendorTagMetaMap, vendorTypeMap]);

  const groupedUsers = useMemo(() => {
    // Group by Dept ID
    const groups: Partial<Record<string, User[]>> = {};
    filteredUsers.forEach(u => { if (!groups[u.departmentId]) groups[u.departmentId] = []; groups[u.departmentId]!.push(u); });
    
    // Sort keys based on departmentCategories sort order
    const sortedKeys = Object.keys(groups).sort((a, b) => {
        const catA = departmentCategories.find(c => c.id === a);
        const catB = departmentCategories.find(c => c.id === b);
        return (catA?.sort || 999) - (catB?.sort || 999);
    });

    const sortedGroups: Partial<Record<string, User[]>> = {};
    sortedKeys.forEach(k => sortedGroups[k] = groups[k]);
    return sortedGroups;
  }, [filteredUsers]);

  const groupedVendors = useMemo(() => {
    // Group by Vendor Type ID
    const groups: Record<string, Vendor[]> = {};
    filteredVendors.forEach(v => { if (!groups[v.vendorTypeId]) groups[v.vendorTypeId] = []; groups[v.vendorTypeId]!.push(v); });
    return groups;
  }, [filteredVendors]);

  /**
   * 当前 tab 可见分组 key 集合 (机制): 内部=部门 id, 外部=供应商类型 id
   * 场景: 工具栏「一键展开/折叠」按钮
   * 可替换性: 依赖 grouped* 派生, 搜索/归档过滤变化自动同步
   */
  const visibleGroupKeys = useMemo<string[]>(() => {
    if (activeTab === 'internal') return Object.keys(groupedUsers);
    if (activeTab === 'external') return Object.keys(groupedVendors);
    return [];
  }, [activeTab, groupedUsers, groupedVendors]);

  const isAllCollapsed = useMemo(() => {
    if (visibleGroupKeys.length === 0) return false;
    return visibleGroupKeys.every(k => collapsedGroups.has(k));
  }, [visibleGroupKeys, collapsedGroups]);

  const toggleAllCollapse = () => {
    setCollapsedGroups(prev => {
      const next = new Set(prev);
      if (isAllCollapsed) {
        visibleGroupKeys.forEach(k => next.delete(k));
      } else {
        visibleGroupKeys.forEach(k => next.add(k));
      }
      return next;
    });
  };

  // Construct Category Tree for the edit form
  const categoryTree = useMemo(() => {
      const parents = outsourceCategories.filter(c => !c.parentId).sort((a, b) => a.sort - b.sort);
      return parents.map(p => ({
          ...p,
          children: outsourceCategories.filter(c => c.parentId === p.id).sort((a, b) => a.sort - b.sort)
      }));
  }, [outsourceCategories]);

  // 稳定回调: 给 memo'd 行组件用, 避免 props 引用变更触发无效重渲
  // 内联实现, 只依赖 setState (本身稳定) 与 props onUpdate*, 保证依赖闭包正确
  const handleEditUser = useCallback((u: User) => setEditingUser(u), []);
  const handleArchiveUser = useCallback((u: User) => setConfirmAction({ id: u.id, type: 'user', name: u.name, action: 'archive' }), []);
  const handleDeleteUser = useCallback((u: User) => setConfirmAction({ id: u.id, type: 'user', name: u.name, action: 'delete' }), []);
  const handleRestoreUser = useCallback((u: User) => onUpdateUser({ ...u, isActive: true }), [onUpdateUser]);
  const handleEditVendor = useCallback((v: Vendor) => setEditingVendor(v), []);
  const handleArchiveVendor = useCallback((v: Vendor) => setConfirmAction({ id: v.id, type: 'vendor', name: v.name, action: 'archive' }), []);
  const handleDeleteVendor = useCallback((v: Vendor) => setConfirmAction({ id: v.id, type: 'vendor', name: v.name, action: 'delete' }), []);
  const handleRestoreVendor = useCallback((v: Vendor) => onUpdateVendor({ ...v, isActive: true }), [onUpdateVendor]);

  return (
    <div className="flex flex-col h-full w-full bg-gray-50/50 p-6 overflow-hidden">
      <div className="flex-1 max-w-7xl mx-auto w-full bg-white rounded-2xl border border-gray-200 shadow-sm flex flex-col overflow-hidden min-h-0">
            <div className="px-6 border-b border-gray-100 flex items-center justify-between gap-4 h-[52px] shrink-0">
                <div className="flex items-center gap-6 h-full">
                    <div className="flex items-center gap-6 h-full select-none">
                        <button 
                            onClick={() => setActiveTab('internal')} 
                            className={`px-1 h-full text-sm font-medium transition-all border-b-2 flex items-center gap-2 outline-none ${activeTab === 'internal' ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
                        >
                            <Users size={16} />
                            <span>内部</span>
                        </button>
                        <button 
                            onClick={() => setActiveTab('external')} 
                            className={`px-1 h-full text-sm font-medium transition-all border-b-2 flex items-center gap-2 outline-none ${activeTab === 'external' ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
                        >
                            <Building2 size={16} />
                            <span>外部</span>
                        </button>
                        <button
                            onClick={() => setActiveTab('approval')}
                            className={`px-1 h-full text-sm font-medium transition-all border-b-2 flex items-center gap-2 outline-none ${activeTab === 'approval' ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
                        >
                            <UserCheck size={16} />
                            <span>审批</span>
                        </button>
                    </div>
                    <div className="relative max-w-xs w-64">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Search size={16} className="text-gray-400" />
                        </div>
                        <input
                            type="text"
                            placeholder={activeTab === 'internal' ? '搜索姓名、邮箱、部门...' : activeTab === 'external' ? '搜索名称、业务标签...' : '搜索待审批账号...'}
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-4 py-2 bg-gray-50 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-black/5"
                        />
                        {searchQuery && (
                            <button
                                onClick={() => setSearchQuery('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>
                </div>
                <div className="flex items-center gap-3">
                    {activeTab !== 'approval' && visibleGroupKeys.length > 0 && (
                        <button
                            type="button"
                            onClick={toggleAllCollapse}
                            title={isAllCollapsed ? '一键展开全部' : '一键折叠全部'}
                            className="p-2.5 bg-gray-50 rounded-xl text-gray-400 hover:text-black transition-all border-none outline-none focus:ring-2 focus:ring-black/5 active:scale-95"
                        >
                            {isAllCollapsed ? <ChevronsUpDown size={18} /> : <ChevronsDownUp size={18} />}
                        </button>
                    )}
                    {!showArchived && activeTab !== 'approval' && (
                        <button onClick={() => setIsInviteModalOpen(true)} className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-black hover:bg-gray-800 rounded-xl shadow-sm transition-all">
                            <UserPlus size={16} />
                            {activeTab === 'internal' ? '入职新成员' : '添加供应商'}
                        </button>
                    )}
                    <button onClick={() => setShowArchived(!showArchived)} className={`flex items-center gap-2 px-3 py-2 text-sm font-medium rounded-xl border transition-all ${showArchived ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'}`}><History size={16} />{showArchived ? '活跃列表' : '归档记录'}</button>
                </div>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar">
                {activeTab === 'approval' ? (
                    <ApprovalPanel isActive={activeTab === 'approval'} />
                ) : activeTab === 'internal' ? (
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-gray-50 sticky top-0 z-30 shadow-sm">
                            <tr>
                                <th className="px-8 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 bg-gray-50 w-[40%]">成员信息</th>
                                <th className="px-4 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 bg-gray-50 w-[30%]">岗位 / 职级 / 角色</th>
                                <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 text-right bg-gray-50">操作</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {(Object.entries(groupedUsers) as [string, User[]][]).map(([deptId, deptUsers]) => {
                                const isCollapsed = collapsedGroups.has(deptId);
                                const deptInfo = departmentMap.get(deptId);
                                const deptColor = getDeptColor(deptInfo?.color);
                                const deptLabel = deptInfo?.nameCn || deptId;
                                return (
                                <React.Fragment key={deptId}>
                                    <tr className="bg-gray-50/80 border-b border-gray-100 cursor-pointer hover:bg-gray-100 transition-colors" onClick={() => toggleGroup(deptId)}>
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-2">
                                                {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                                                {deptLabel} <span className="text-gray-400 font-normal">({deptUsers.length})</span>
                                            </div>
                                        </td>
                                    </tr>
                                    {!isCollapsed && deptUsers.map(user => {
                                        const role = user.roleId ? roleAuthorityMap.get(user.roleId) : null;
                                        return (
                                            <UserRow
                                                key={user.id}
                                                user={user}
                                                deptColor={deptColor}
                                                deptName={deptLabel}
                                                levelName={careerLevelMap.get(user.levelId)?.name || user.levelId}
                                                roleName={role?.name}
                                                showArchived={showArchived}
                                                onEdit={handleEditUser}
                                                onArchive={handleArchiveUser}
                                                onRestore={handleRestoreUser}
                                                onDelete={handleDeleteUser}
                                            />
                                        );
                                    })}
                                </React.Fragment>
                            )})}
                        </tbody>
                    </table>
                ) : (
                    <table className="w-full text-left border-collapse">
                        <thead className="bg-gray-50 sticky top-0 z-30 shadow-sm">
                            <tr>
                                <th className="px-8 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 w-[30%]">供应商信息</th>
                                <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 w-[20%]">业务标签</th>
                                <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 text-center w-[15%]">活跃度评分</th>
                                <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 w-[20%]">备注</th>
                                <th className="px-6 py-3 text-xs font-semibold text-gray-500 uppercase tracking-wider border-b border-gray-100 text-right w-[15%]">操作</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                            {(Object.entries(groupedVendors) as [string, Vendor[]][]).map(([type, typeVendors]) => {
                                const isCollapsed = collapsedGroups.has(type);
                                const typeMeta = vendorTypeMap.get(type);
                                const typeName = typeMeta?.name || type;

                                return (
                                <React.Fragment key={type}>
                                    <tr className="bg-gray-50/80 border-b border-gray-100 cursor-pointer hover:bg-gray-100 transition-colors" onClick={() => toggleGroup(type)}>
                                        <td colSpan={5} className="px-6 py-4">
                                            <div className="flex items-center gap-2">
                                                {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                                                {typeName} <span className="text-gray-400 font-normal">({typeVendors.length})</span>
                                            </div>
                                        </td>
                                    </tr>
                                    {!isCollapsed && typeVendors.map(vendor => (
                                        <VendorRow
                                            key={vendor.id}
                                            vendor={vendor}
                                            isOnsite={isOnsiteVendor(vendor.vendorTypeId)}
                                            tagMetaMap={vendorTagMetaMap}
                                            rating={vendorAutomatedRatings[vendor.id] ?? 0}
                                            showArchived={showArchived}
                                            onEdit={handleEditVendor}
                                            onArchive={handleArchiveVendor}
                                            onRestore={handleRestoreVendor}
                                            onDelete={handleDeleteVendor}
                                        />
                                    ))}
                                </React.Fragment>
                            )})}
                        </tbody>
                    </table>
                )}
            </div>
        </div>

      {/* 编辑/邀请弹窗中应用新输入框逻辑 */}
      {(editingUser || editingVendor || isInviteModalOpen) && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
              <div className="bg-white rounded-2xl shadow-2xl border border-gray-100 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in duration-200 flex flex-col max-h-[90vh]">
                  <div className="px-6 py-4 border-b border-gray-100 flex justify-between items-center bg-gray-50 shrink-0">
                       <h3 className="font-bold text-gray-900">{isInviteModalOpen ? (activeTab === 'internal' ? '邀请新成员' : '添加供应商') : '编辑基本信息'}</h3>
                       <button onClick={() => { setEditingUser(null); setEditingVendor(null); setIsInviteModalOpen(false); }} className="text-gray-400 hover:text-gray-600"><X size={20} /></button>
                  </div>
                  <form onSubmit={editingUser ? handleSaveEditUser : (editingVendor ? handleSaveEditVendor : handleInviteSubmit)} className="p-6 space-y-4 overflow-y-auto custom-scrollbar">
                      
                      <div className="grid grid-cols-2 gap-4">
                          {/* 基础信息 - 共有 */}
                          <div className="col-span-2">
                              <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">名称</label>
                              <input
                                  required
                                  type="text"
                                  value={editingUser?.name || editingVendor?.name || newMember.name}
                                  onChange={e => {
                                      if (editingUser) setEditingUser({ ...editingUser, name: e.target.value });
                                      else if (editingVendor) setEditingVendor({ ...editingVendor, name: e.target.value });
                                      else setNewMember({ ...newMember, name: e.target.value });
                                  }}
                                  className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5"
                              />
                          </div>

                          {/* 内部成员字段 */}
                          {(editingUser || (isInviteModalOpen && activeTab === 'internal')) && (
                              <>
                                  <div>
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">花名 / 简称</label>
                                      <input
                                          type="text"
                                          value={editingUser?.nickname || newMember.nickname || ''}
                                          onChange={e => {
                                              if (editingUser) setEditingUser({ ...editingUser, nickname: e.target.value });
                                              else setNewMember({ ...newMember, nickname: e.target.value });
                                          }}
                                          className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5"
                                      />
                                  </div>
                                  <div>
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">邮箱</label>
                                      <input
                                          type="email"
                                          value={editingUser?.email || newMember.email || ''}
                                          onChange={e => {
                                              if (editingUser) setEditingUser({ ...editingUser, email: e.target.value });
                                              else setNewMember({ ...newMember, email: e.target.value });
                                          }}
                                          className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5"
                                      />
                                  </div>
                                  <div>
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">部门</label>
                                      <ModernSelect
                                          value={editingUser?.departmentId || newMember.department}
                                          onChange={e => {
                                              const val = e.target.value;
                                              if (editingUser) setEditingUser({ ...editingUser, departmentId: val });
                                              else setNewMember({ ...newMember, department: val });
                                          }}
                                      options={departmentCategories.map(d => ({ label: d.nameCn || d.nameEn, value: d.id }))}
                                  />
                                  </div>

                                  <div>
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">职级</label>
                                      <ModernSelect
                                          value={editingUser?.levelId || newMember.level}
                                          onChange={e => {
                                              const val = e.target.value;
                                              if (editingUser) setEditingUser({ ...editingUser, levelId: val });
                                              else setNewMember({ ...newMember, level: val });
                                          }}
                                          options={careerLevelCategories
                                            .sort((a,b) => a.sort - b.sort)
                                            .map(c => ({ label: c.name, value: c.id }))
                                          }
                                      />
                                  </div>

                                  <div>
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">用工类型</label>
                                      <ModernSelect
                                          value={editingUser?.typeId || newMember.type}
                                          onChange={e => {
                                              const val = e.target.value as any;
                                              if (editingUser) setEditingUser({ ...editingUser, typeId: val });
                                              else setNewMember({ ...newMember, type: val });
                                          }}
                                          options={userTypeCategories.map(c => ({ label: c.name, value: c.id }))}
                                      />
                                  </div>

                                  {/* v3: 角色 (单选, 多角色场景请去设置→权限管理新建自定义角色) */}
                                  <div>
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">角色</label>
                                      <ModernSelect
                                          value={editingUser?.roleId ?? ''}
                                          onChange={e => {
                                              const val = e.target.value;
                                              if (editingUser) setEditingUser({ ...editingUser, roleId: val || null });
                                          }}
                                          disabled={!editingUser}
                                          options={[
                                              { label: '未分配 (无角色)', value: '' },
                                              ...roleAuthorities.map((r: any) => ({ label: r.name, value: r.id })),
                                          ]}
                                      />
                                  </div>

                                  <div>
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">状态</label>
                                      <div className="flex items-center gap-2 h-[38px]">
                                          <button 
                                            type="button"
                                            onClick={() => {
                                                const newVal = editingUser ? !editingUser.isActive : !newMember.isActive;
                                                if (editingUser) setEditingUser({ ...editingUser, isActive: newVal });
                                                else setNewMember({ ...newMember, isActive: newVal });
                                            }}
                                            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-bold transition-all ${
                                                (editingUser?.isActive ?? newMember.isActive) 
                                                ? 'bg-emerald-100 text-emerald-700' 
                                                : 'bg-gray-100 text-gray-500'
                                            }`}
                                          >
                                              {(editingUser?.isActive ?? newMember.isActive) ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                                              {(editingUser?.isActive ?? newMember.isActive) ? '在职 (Active)' : '离职/归档 (Inactive)'}
                                          </button>
                                      </div>
                                  </div>

                                  <div className="col-span-2 pt-2">
                                        <div className="flex items-center justify-between mb-1">
                                            <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5 text-emerald-600">日薪</label>
                                            <button 
                                                type="button" 
                                                onClick={() => setShowSalaryHistory(!showSalaryHistory)}
                                                className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 hover:text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-1 rounded transition-colors"
                                            >
                                                <History size={12} />
                                                {showSalaryHistory ? '收起历史' : '查看历史'}
                                            </button>
                                        </div>
                                        <div className="relative">
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">¥</span>
                                            <input 
                                                type="text" 
                                                value={salaryInput}
                                                placeholder="请输入日薪..."
                                                onChange={e => handleSalaryChange(
                                                    e.target.value,
                                                    setEditingUser,
                                                    editingUser || newMember
                                                )}
                                                className="w-full bg-emerald-50/50 border border-emerald-100 rounded-xl pl-7 pr-3 py-2.5 text-sm font-mono font-bold text-emerald-700 outline-none focus:ring-2 focus:ring-emerald-200 transition-all"
                                            />
                                        </div>
                                        
                                        {/* History List */}
                                        {showSalaryHistory && editingUser && (
                                            <div className="mt-3 bg-gray-50 rounded-lg border border-gray-100 overflow-hidden animate-in slide-in-from-top-2 duration-200">
                                                <div className="grid grid-cols-12 gap-2 px-3 py-2 bg-gray-100/50 border-b border-gray-100 text-[10px] font-bold text-gray-500 uppercase">
                                                    <div className="col-span-4">生效日期</div>
                                                    <div className="col-span-4">金额 (CNY)</div>
                                                    <div className="col-span-4 text-right">操作</div>
                                                </div>
                                                <div className="max-h-40 overflow-y-auto custom-scrollbar">
                                                    {userRates
                                                        .filter(r => r.userId === editingUser.id)
                                                        .sort((a, b) => new Date(b.effectiveFrom).getTime() - new Date(a.effectiveFrom).getTime())
                                                        .map(rate => (
                                                            <div key={rate.id} className="grid grid-cols-12 gap-2 px-3 py-2 border-b border-gray-50 last:border-0 items-center hover:bg-white transition-colors">
                                                                <div className="col-span-5">
                                                                    <input 
                                                                        type="datetime-local" 
                                                                        step="1"
                                                                        value={(() => {
                                                                            if (!rate.effectiveFrom) return '';
                                                                            // 兼容旧数据 YYYY-MM-DD
                                                                            if (!rate.effectiveFrom.includes('T')) return `${rate.effectiveFrom}T00:00:00`;
                                                                            
                                                                            const d = new Date(rate.effectiveFrom);
                                                                            // UTC -> Local for display
                                                                            const offset = d.getTimezoneOffset() * 60000;
                                                                            return new Date(d.getTime() - offset).toISOString().slice(0, 19);
                                                                        })()}
                                                                        onChange={(e) => {
                                                                            const val = e.target.value;
                                                                            if (val) {
                                                                                // Local -> UTC for storage
                                                                                const d = new Date(val);
                                                                                onUpdateUserRate?.({ ...rate, effectiveFrom: d.toISOString() });
                                                                            }
                                                                        }}
                                                                        className="w-full bg-transparent text-[10px] font-medium text-gray-600 focus:bg-white focus:ring-1 focus:ring-emerald-200 rounded px-1"
                                                                    />
                                                                </div>
                                                                <div className="col-span-3 relative">
                                                                    <span className="absolute left-1 top-1/2 -translate-y-1/2 text-gray-400 text-[10px]">¥</span>
                                                                    <input 
                                                                        type="number" 
                                                                        value={rate.rate}
                                                                        onChange={(e) => onUpdateUserRate?.({ ...rate, rate: Number(e.target.value) })}
                                                                        className="w-full bg-transparent text-xs font-mono font-bold text-gray-700 pl-4 focus:bg-white focus:ring-1 focus:ring-emerald-200 rounded px-1"
                                                                    />
                                                                </div>
                                                                <div className="col-span-4 text-right flex justify-end">
                                                                    <button 
                                                                        type="button"
                                                                        onClick={() => {
                                                                            if (confirm('确定删除这条薪资记录吗？')) {
                                                                                onDeleteUserRate?.(rate.id);
                                                                            }
                                                                        }}
                                                                        className="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-all"
                                                                    >
                                                                        <Trash2 size={12} />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                        ))
                                                    }
                                                    {userRates.filter(r => r.userId === editingUser.id).length === 0 && (
                                                        <div className="px-3 py-4 text-center text-xs text-gray-400">暂无历史记录</div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                  </div>
                              </>
                          )}

                          {/* 外部供应商字段 */}
                          {(editingVendor || (isInviteModalOpen && activeTab === 'external')) && (
                              <>
                                  <div className="col-span-2">
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">供应商类型</label>
                                      <ModernSelect
                                          value={editingVendor?.vendorTypeId || newMember.vendorTypeId}
                                          onChange={e => {
                                              const val = e.target.value as any;
                                              if (editingVendor) setEditingVendor({ ...editingVendor, vendorTypeId: val });
                                              else setNewMember({ ...newMember, vendorTypeId: val });
                                          }}
                                          options={vendorTypeCategories.map(c => ({ label: c.name, value: c.id }))}
                                      />
                                  </div>

                                  <div>
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">简称/昵称 (可选)</label>
                                      <input
                                          type="text"
                                          value={editingVendor?.nickname || newMember.nickname || ''}
                                          onChange={e => {
                                              if (editingVendor) setEditingVendor({ ...editingVendor, nickname: e.target.value });
                                              else setNewMember({ ...newMember, nickname: e.target.value });
                                          }}
                                          className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-black/5"
                                      />
                                  </div>

                                  <div>
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">状态</label>
                                      <div className="flex items-center gap-2 h-[38px]">
                                          <button 
                                            type="button"
                                            onClick={() => {
                                                const newVal = editingVendor ? !editingVendor.isActive : !newMember.isActive;
                                                if (editingVendor) setEditingVendor({ ...editingVendor, isActive: newVal });
                                                else setNewMember({ ...newMember, isActive: newVal });
                                            }}
                                            className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-bold transition-all ${
                                                (editingVendor?.isActive ?? newMember.isActive) 
                                                ? 'bg-emerald-100 text-emerald-700' 
                                                : 'bg-gray-100 text-gray-500'
                                            }`}
                                          >
                                              {(editingVendor?.isActive ?? newMember.isActive) ? <ToggleRight size={18} /> : <ToggleLeft size={18} />}
                                              {(editingVendor?.isActive ?? newMember.isActive) ? '启用 (Active)' : '停用 (Inactive)'}
                                          </button>
                                      </div>
                                  </div>

                                  <div className="col-span-2">
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">业务标签 (Services)</label>
                                      <div className="space-y-4 bg-gray-50 border border-gray-200 rounded-xl p-4 max-h-60 overflow-y-auto custom-scrollbar">
                                          {categoryTree.map((cat) => {
                                              const current = (editingVendor?.categories || newMember.categories || []) as string[];
                                              const toggle = (key: string) => {
                                                  const next = current.includes(key) ? current.filter(k => k !== key) : [...current, key];
                                                  if (editingVendor) setEditingVendor({ ...editingVendor, categories: next });
                                                  else setNewMember({ ...newMember, categories: next });
                                              };
                                              return (
                                                  <div key={cat.id}>
                                                      <div className="flex items-center gap-2 mb-2">
                                                          <div className={`w-1.5 h-1.5 rounded-full bg-${cat.color}-500`}></div>
                                                          <span className="text-xs font-bold text-gray-700">{cat.name}</span>
                                                      </div>
                                                      <div className="flex flex-wrap gap-2">
                                                          {cat.children.map((sub) => {
                                                              const isSelected = current.includes(sub.id);
                                                              return (
                                                                  <button
                                                                      key={sub.id}
                                                                      type="button"
                                                                      onClick={() => toggle(sub.id)}
                                                                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-all ${
                                                                          isSelected 
                                                                          ? `bg-${cat.color}-50 border-${cat.color}-200 text-${cat.color}-700 shadow-sm` 
                                                                          : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-100'
                                                                      }`}
                                                                  >
                                                                      {sub.name}
                                                                  </button>
                                                              );
                                                          })}
                                                      </div>
                                                  </div>
                                              );
                                          })}
                                      </div>
                                  </div>

                                  <div className="col-span-2">
                                      <label className="block text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5">备注</label>
                                      <textarea
                                          ref={textareaRef}
                                          value={editingVendor?.note || newMember.note || ''}
                                          onChange={e => {
                                              if (editingVendor) setEditingVendor({ ...editingVendor, note: e.target.value });
                                              else setNewMember({ ...newMember, note: e.target.value });
                                          }}
                                          rows={2}
                                          className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none resize-none overflow-hidden focus:ring-2 focus:ring-black/5"
                                          placeholder="（可选）"
                                      />
                                  </div>
                              </>
                          )}
                      </div>

                      <div className="flex justify-end gap-3 pt-4 border-t border-gray-50 mt-2">
                          <button type="button" onClick={() => { setEditingUser(null); setEditingVendor(null); setIsInviteModalOpen(false); }} className="px-4 py-2.5 text-sm font-bold text-gray-600 hover:bg-gray-100 rounded-xl transition-colors">取消</button>
                          <button type="submit" className="px-6 py-2.5 bg-black text-white rounded-xl hover:bg-gray-800 shadow-lg font-bold transition-all active:scale-95">保存修改</button>
                      </div>
                  </form>
              </div>
          </div>
      )}

      {confirmAction && (
          <div className="fixed inset-0 z-[60] bg-black/40 flex items-center justify-center p-4">
              <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200 p-6 text-center">
                  <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 ${confirmAction.action === 'delete' ? 'bg-red-50 text-red-500' : 'bg-amber-50 text-amber-500'}`}>
                      <AlertTriangle size={24} />
                  </div>
                  <h3 className="text-lg font-bold text-gray-900 mb-2">{confirmAction.action === 'delete' ? '确认永久删除?' : '确认归档?'}</h3>
                  <div className="flex gap-3 mt-6">
                      <button onClick={() => setConfirmAction(null)} className="flex-1 py-2.5 border border-gray-200 text-gray-700 rounded-lg hover:bg-gray-50 font-medium text-sm">取消</button>
                      <button onClick={handleConfirmAction} className={`flex-1 py-2.5 rounded-lg font-medium text-sm text-white transition-all shadow-lg ${confirmAction.action === 'delete' ? 'bg-red-600 hover:bg-red-700' : 'bg-amber-500 hover:bg-amber-600'}`}>确认执行</button>
                  </div>
              </div>
          </div>
      )}
    </div>
  );
});
