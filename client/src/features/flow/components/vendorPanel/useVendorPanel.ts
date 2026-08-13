/**
 * VendorPanel 自定义 Hook
 * 职责：状态、useMemo 计算、useEffect、事件回调
 */
import { useState, useMemo, useEffect, useCallback } from 'react';
import { generateUUID } from '@/shared/api/client';
import { buildOutsourceDetail } from '@/shared/utils/buildOutsourceDetail';
import { useCategories } from '@/shared/context/CategoryContext';
import type { WorkUnit, OutsourceDetail, WorkUnitView } from '@/shared/types';
import type { VendorPanelProps, GroupedTasks, ProjectStats } from './types';
import { getVendorTypeCode, getOutsourceCategoryInfo, filterVendorsByCategory } from './utils';

export function useVendorPanel({
  users,
  vendors,
  projects,
  workUnitViews,
  selectedProjectId: externalSelectedProjectId,
  onAddWorkUnit,
  onUpdateWorkUnit,
  onDeleteWorkUnit,
}: VendorPanelProps) {
  const { workKindCategories, taskStatusCategories, vendorTypeCategories, outsourceCategories } = useCategories();

  // 过滤活跃的外包分类
  const filteredOutsourceCategories = useMemo(() => {
    return outsourceCategories.filter(c => c.isActive);
  }, [outsourceCategories]);

  // 状态管理
  const activeProjects = useMemo(() => projects.filter(p => p.isActive), [projects]);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // ESC 键关闭删除确认
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDeletingId(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, []);

  // 当前选中的项目
  // 默认值仅从活跃项目里挑首个；查找时必须用全量 projects，
  // 否则归档项目（isActive=false）被选中后会拿不到 selectedProject，外包面板就退化为空态
  const selectedProjectId = externalSelectedProjectId || (activeProjects.length > 0 ? activeProjects[0].id : '');
  const selectedProject = projects.find(p => p.id === selectedProjectId);

  // 按供应商类型分组任务
  const groupedTasks = useMemo<GroupedTasks>(() => {
    const groups: GroupedTasks = { 'STUDIO': [], 'ONSITE': [] };
    if (!selectedProjectId) return groups;

    const filtered = workUnitViews
      .filter(v => v.unit.projectId === selectedProjectId)
      .filter(v => v.kind?.detailTableCode === 'OUTSOURCE')
      .sort((a, b) => {
        const timeA = new Date(a.unit.createdAt || 0).getTime();
        const timeB = new Date(b.unit.createdAt || 0).getTime();
        if (timeB !== timeA) return timeB - timeA;
        return (b.unit.id || '').localeCompare(a.unit.id || '');
      });

    filtered.forEach(view => {
      const detail = view.detail as OutsourceDetail;
      const vendor = vendors.find(v => v.id === detail?.vendorId);
      const typeCode = vendor ? getVendorTypeCode(vendor.vendorTypeId, vendorTypeCategories) : 'ONSITE';
      if (groups[typeCode]) groups[typeCode].push(view);
      else groups['ONSITE'].push(view);
    });
    return groups;
  }, [selectedProjectId, workUnitViews, vendors, vendorTypeCategories]);

  // 扁平化任务列表
  const flatTasks = useMemo(() => Object.values(groupedTasks).flat(), [groupedTasks]);

  // 项目统计
  const projectStats = useMemo<ProjectStats>(() => {
    const totalCost = flatTasks.reduce((acc, view) => {
      const detail = view.detail as OutsourceDetail;
      return acc + ((detail?.quantity || 0) * (detail?.unitPrice || 0));
    }, 0);
    const totalDays = flatTasks.reduce((acc, view) => {
      const detail = view.detail as OutsourceDetail;
      return acc + (detail?.quantity || 0);
    }, 0);
    return { totalCost, totalDays, count: flatTasks.length };
  }, [flatTasks]);

  // 创建新任务
  const handleCreateTask = useCallback(() => {
    if (!selectedProjectId) return;

    const outsourceWorkKind = workKindCategories.find(c => c.code === 'OUTSOURCE' || c.detailTableCode === 'OUTSOURCE');
    if (!outsourceWorkKind) {
      console.error("Outsource WorkKind not found in work_kind_categories!");
      console.log("Available workKindCategories:", workKindCategories);
      return;
    }

    const todoStatus = taskStatusCategories.find(s => s.code === 'TODO');
    if (!todoStatus) {
      console.error("TODO status not found!");
      return;
    }

    const workUnitId = generateUUID();

    const newUnit: WorkUnit = {
      id: workUnitId,
      projectId: selectedProjectId,
      name: '新外包流水',
      code: outsourceWorkKind.name || '外包',
      workKindId: outsourceWorkKind.id,
      statusId: todoStatus.id,
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // 空行草稿: 仅传必需关联, 其余字段由工厂补默认值 (与 outsourceStrategy 同源)
    const newDetail = buildOutsourceDetail({
      workUnitId,
      semanticKindId: outsourceWorkKind.id,
    });

    onAddWorkUnit(newUnit, newDetail);
  }, [selectedProjectId, workKindCategories, taskStatusCategories, onAddWorkUnit]);

  // 更新 WorkUnit 字段
  const updateUnitField = useCallback((id: string, field: keyof WorkUnit, value: any) => {
    onUpdateWorkUnit({ id, [field]: value }, {});
  }, [onUpdateWorkUnit]);

  // 更新 OutsourceDetail 字段
  const updateDetailField = useCallback((unitId: string, field: keyof OutsourceDetail, value: any) => {
    const view = workUnitViews.find(v => v.unit.id === unitId);
    if (!view || !view.detail) return;
    onUpdateWorkUnit({ id: unitId }, { id: (view.detail as OutsourceDetail).id, [field]: value });
  }, [workUnitViews, onUpdateWorkUnit]);

  // 切换分组折叠状态
  const toggleGroup = useCallback((group: string) => {
    setCollapsedGroups(prev => {
      const newSet = new Set(prev);
      if (newSet.has(group)) newSet.delete(group);
      else newSet.add(group);
      return newSet;
    });
  }, []);

  // 删除任务
  const handleDelete = useCallback(() => {
    if (deletingId) {
      onDeleteWorkUnit(deletingId);
      setDeletingId(null);
    }
  }, [deletingId, onDeleteWorkUnit]);

  return {
    // 数据
    selectedProjectId,
    selectedProject,
    activeProjects,
    groupedTasks,
    flatTasks,
    projectStats,
    filteredOutsourceCategories,
    vendorTypeCategories,
    outsourceCategories,
    
    // 状态
    collapsedGroups,
    deletingId,
    setDeletingId,
    
    // 方法
    handleCreateTask,
    updateUnitField,
    updateDetailField,
    toggleGroup,
    handleDelete,
    
    // 工具函数
    getVendorTypeCode: (vendorTypeId: string) => getVendorTypeCode(vendorTypeId, vendorTypeCategories),
    getOutsourceCategoryInfo: (categoryId: string) => getOutsourceCategoryInfo(categoryId, outsourceCategories),
    filterVendorsByCategory: (taskCategoryKey: string | null, currentVendorId: string) => 
      filterVendorsByCategory(vendors, taskCategoryKey, currentVendorId),
    
    // 原始数据（用于子组件）
    users,
    vendors,
  };
}
