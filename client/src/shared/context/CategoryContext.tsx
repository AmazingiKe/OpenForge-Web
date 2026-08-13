import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useMemo } from 'react';
import { BasicCategory, RoleAuthority, CareerLevelCategory, DepartmentCategory, WorkKindCategory, OutsourceCategory } from '@/shared/types';
import type { ProjectTypeCategory } from '@/shared/types/projectTypeCategories';
import api from '@/shared/api/client';
import { useAuth } from '@/shared/context/AuthContext';

interface CategoryContextType {
  taskStatusCategories: BasicCategory[];
  userTypeCategories: BasicCategory[];
  vendorTypeCategories: BasicCategory[];
  roleAuthorities: RoleAuthority[];
  departmentCategories: DepartmentCategory[];
  careerLevelCategories: CareerLevelCategory[];
  outsourceCategories: OutsourceCategory[];
  workKindCategories: WorkKindCategory[];
  projectTypeCategories: ProjectTypeCategory[];
  loading: boolean;
  error: Error | null;
  refreshCategories: () => Promise<void>;

  // Helpers
  getStatusCategory: (id: string) => BasicCategory | undefined;
  getDepartmentById: (id: string) => DepartmentCategory | undefined;
  getDepartmentByCode: (code: string) => DepartmentCategory | undefined;
  getCareerLevelById: (id: string) => CareerLevelCategory | undefined;
}

const CategoryContext = createContext<CategoryContextType | undefined>(undefined);

export function CategoryProvider({ children }: { children: ReactNode }) {
  // 跟随登录态: currentUser 为空时不拉, 出现时拉; 切换账号也会重新拉
  // 这是修复"首次登录显示 UUID"的关键: 之前 Provider 在未登录态启动 →
  // 401 → 陷入空数据 → 登录后无人触发 → 渲染 fallback 显示 dept_id 原文
  const { currentUser } = useAuth();

  const [taskStatusCategories, setTaskStatusCategories] = useState<BasicCategory[]>([]);
  const [userTypeCategories, setUserTypeCategories] = useState<BasicCategory[]>([]);
  const [vendorTypeCategories, setVendorTypeCategories] = useState<BasicCategory[]>([]);

  const [roleAuthorities, setRoleAuthorities] = useState<RoleAuthority[]>([]);
  const [departmentCategories, setDepartmentCategories] = useState<DepartmentCategory[]>([]);
  const [careerLevelCategories, setCareerLevelCategories] = useState<CareerLevelCategory[]>([]);
  const [outsourceCategories, setOutsourceCategories] = useState<OutsourceCategory[]>([]);
  const [workKindCategories, setWorkKindCategories] = useState<WorkKindCategory[]>([]);
  const [projectTypeCategories, setProjectTypeCategories] = useState<ProjectTypeCategory[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchCategories = useCallback(async () => {
    setLoading(true);

    // 并行拉取,但每个接口独立结算:单点失败 (例如某接口 403) 不能连累其他分类
    // 此前用 Promise.all 时, /system/roles 一次 403 就会让全部分类清空,
    // 导致部门名等元数据 fallback 成 UUID 直接显示在 UI 上
    const results = await Promise.allSettled([
      api.categories.basic.getAll(),
      api.categories.roles.getAll(),
      api.categories.departments.getAll(),
      api.categories.careerLevels.getAll(),
      api.categories.outsource.getAll(),
      api.workKinds.getAll(),
      api.projectTypeCategories.getAll(),
    ]);

    const [
      basicResult,
      rolesResult,
      deptsResult,
      levelsResult,
      outsourceResult,
      workKindsResult,
      projectTypesResult,
    ] = results;

    // 单个失败仅 warn,不阻断后续 setter; 元素类型从 result 自身推断,避免与各 API 返回类型错位
    const pick = <T,>(label: string, result: PromiseSettledResult<T[]>): T[] => {
      if (result.status === 'fulfilled') return result.value;
      console.warn(`[CategoryContext] ${label} 拉取失败,使用空集合兜底:`, result.reason);
      return [];
    };

    const basicCategories = pick('basicCategories', basicResult);
    const roles = pick('roles', rolesResult);
    const depts = pick('departments', deptsResult);
    const levels = pick('careerLevels', levelsResult);
    const outsource = pick('outsource', outsourceResult);
    const workKinds = pick('workKinds', workKindsResult);
    const projectTypes = pick('projectTypes', projectTypesResult);

    setTaskStatusCategories(basicCategories.filter(c => c.domain === 'TASK_STATUS').sort((a, b) => a.sort - b.sort));
    setUserTypeCategories(basicCategories.filter(c => c.domain === 'USER_TYPE').sort((a, b) => a.sort - b.sort));
    setVendorTypeCategories(basicCategories.filter(c => c.domain === 'VENDOR_TYPE').sort((a, b) => a.sort - b.sort));

    // 软删 (is_active=false) 的角色不进下拉/展示 (删除有历史绑定的角色走软删停用)
    setRoleAuthorities(roles.filter((r) => r.isActive).sort((a, b) => a.sort - b.sort));
    setDepartmentCategories(depts.sort((a, b) => a.sort - b.sort));
    setCareerLevelCategories(levels.sort((a, b) => a.sort - b.sort));
    setOutsourceCategories(outsource.sort((a, b) => a.sort - b.sort));
    setWorkKindCategories(workKinds.sort((a, b) => a.sort - b.sort));
    setProjectTypeCategories(projectTypes.sort((a, b) => a.sort - b.sort));

    // 只把"全员皆挂"判定为错误,部分失败保持 error=null 以免误触发上层错误态
    const allFailed = results.every(r => r.status === 'rejected');
    if (allFailed) {
      const firstReason = (results[0] as PromiseRejectedResult).reason;
      setError(firstReason instanceof Error ? firstReason : new Error('Failed to fetch categories'));
    } else {
      setError(null);
    }

    setLoading(false);
  }, []);

  // 用 userId (而非 currentUser 对象) 做触发, 避免 refresh 重新拿到同账号
  // 时对象引用变化导致重复 fetch
  const triggerUserId = currentUser?.userId ?? '';

  useEffect(() => {
    if (!triggerUserId) {
      // 未登录 / 登出: 清空缓存避免半态
      setTaskStatusCategories([]);
      setUserTypeCategories([]);
      setVendorTypeCategories([]);
      setRoleAuthorities([]);
      setDepartmentCategories([]);
      setCareerLevelCategories([]);
      setOutsourceCategories([]);
      setWorkKindCategories([]);
      setProjectTypeCategories([]);
      setLoading(false);
      return;
    }
    fetchCategories();
  }, [triggerUserId, fetchCategories]);

  const getStatusCategory = useCallback((id: string) => {
    return taskStatusCategories.find(c => c.id === id) || taskStatusCategories.find(c => c.code === 'TODO');
  }, [taskStatusCategories]);

  const getDepartmentById = useCallback((id: string) => {
    return departmentCategories.find(d => d.id === id);
  }, [departmentCategories]);

  const getDepartmentByCode = useCallback((code: string) => {
    return departmentCategories.find(d => d.code === code);
  }, [departmentCategories]);

  const getCareerLevelById = useCallback((id: string) => {
    return careerLevelCategories.find(c => c.id === id);
  }, [careerLevelCategories]);

  // 稳定 context value 引用，避免路由切换时触发无效重渲染
  const value = useMemo(() => ({
    taskStatusCategories,
    userTypeCategories,
    vendorTypeCategories,
    roleAuthorities,
    departmentCategories,
    careerLevelCategories,
    outsourceCategories,
    workKindCategories,
    projectTypeCategories,
    loading,
    error,
    refreshCategories: fetchCategories,
    getStatusCategory,
    getDepartmentById,
    getDepartmentByCode,
    getCareerLevelById,
  }), [
    taskStatusCategories,
    userTypeCategories,
    vendorTypeCategories,
    roleAuthorities,
    departmentCategories,
    careerLevelCategories,
    outsourceCategories,
    workKindCategories,
    projectTypeCategories,
    loading,
    error,
    fetchCategories,
    getStatusCategory,
    getDepartmentById,
    getDepartmentByCode,
    getCareerLevelById,
  ]);

  return (
    <CategoryContext.Provider value={value}>
      {children}
    </CategoryContext.Provider>
  );
}

export function useCategories() {
  const context = useContext(CategoryContext);
  if (context === undefined) {
    throw new Error('useCategories must be used within a CategoryProvider');
  }
  return context;
}
