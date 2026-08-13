/**
 * ProjectList 主组件
 * 职责：项目列表展示和管理
 */
import React, { useState, useEffect, useMemo, memo } from 'react';
import { BoxSelect, Plus, Info, Archive } from 'lucide-react';
import { Project, WorkUnitView, User, UserRate } from '@/shared/types';
import { generateUUID } from '@/shared/api/client';
import { useCategories } from '@/shared/context/CategoryContext';
import type { ProjectListProps, ConfirmDialogState } from './types';
import { extractHueFromColorTheme } from './utils';
import { calculateProjectCosts } from './calculations';
import {
  createDefaultProjectFormValues,
  type ProjectFormValues,
} from './projectFormSchema';
import { ProjectListHeader } from './ProjectListHeader';
import { ProjectCard } from './ProjectCard';
import { ProjectFormDialog, ConfirmDialog } from './dialogs';

export const ProjectList = memo<ProjectListProps>(({
    workUnitViews,
    projects,
    users,
    userRates,
    onAddProject,
    onUpdateProject,
    onToggleStatus,
    onDeleteProject,
    onToggleFavorite,
    onJumpToProject,
    onJumpToWorkUnits,
    onJumpToFinancial,
    onJumpToFinancialTotal,
    favorites,
}) => {
    const { projectTypeCategories } = useCategories();
    const defaultProjectTypeId = useMemo(
        () =>
            projectTypeCategories.find((item) => item.code === 'OTHER' && item.isActive)?.id ||
            projectTypeCategories.find((item) => item.isActive)?.id ||
            '',
        [projectTypeCategories]
    );
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [filterText, setFilterText] = useState('');
    const [editingProject, setEditingProject] = useState<Project | null>(null);
    /** 当前对话框初始值；表单内部状态由 react-hook-form 管理 */
    const [initialFormValues, setInitialFormValues] = useState<ProjectFormValues>(
        () => createDefaultProjectFormValues('', 200)
    );
    const [confirmState, setConfirmState] = useState<ConfirmDialogState>({
        isOpen: false,
        mode: 'delete',
        project: null,
        input: ''
    });

    // Esc Key Handler
    useEffect(() => {
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setIsModalOpen(false);
                setConfirmState(prev => ({ ...prev, isOpen: false }));
            }
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, []);

    // 处理项目模糊搜索逻辑，并按创建时间倒序（新创建的在前）
    const filteredProjects = useMemo(() => {
        return projects
            .filter(p => {
                if (!filterText) return true;
                const search = filterText.toLowerCase();
                return (
                    p.name.toLowerCase().includes(search) ||
                    p.code.toLowerCase().includes(search) ||
                    (p.oaCode && p.oaCode.toLowerCase().includes(search))
                );
            })
            .sort((a, b) => {
                const ta = a.createdAt ?? '';
                const tb = b.createdAt ?? '';
                return tb.localeCompare(ta); // 新创建的在前
            });
    }, [projects, filterText]);

    const activeProjects = useMemo(() => filteredProjects.filter(p => p.isActive), [filteredProjects]);
    const archivedProjects = useMemo(() => filteredProjects.filter(p => !p.isActive), [filteredProjects]);

    const openCreateModal = () => {
        setEditingProject(null);
        setInitialFormValues(
            createDefaultProjectFormValues(
                defaultProjectTypeId,
                Math.floor(Math.random() * 360)
            )
        );
        setIsModalOpen(true);
    };

    const openEditModal = (project: Project) => {
        setEditingProject(project);
        setInitialFormValues({
            name: project.name,
            code: project.code,
            projectTypeId: project.projectTypeId || defaultProjectTypeId,
            oaCode: project.oaCode || '',
            budget: Number(project.budget ?? 0),
            startDate: project.startDate || '',
            deliveryDate: project.deliveryDate || '',
            pmLeadIds: project.pmLeadIds || [],
            pdLeadIds: project.pdLeadIds || [],
            hue: extractHueFromColorTheme(project.colorTheme),
        });
        setIsModalOpen(true);
    };

    const handleActionClick = (project: Project, mode: 'archive' | 'restore' | 'delete') => {
        setConfirmState({ isOpen: true, mode, project, input: '' });
    };

    const handleConfirmAction = () => {
        if (!confirmState.project) return;
        if (confirmState.mode === 'delete') {
            onDeleteProject(confirmState.project.id);
        } else {
            onToggleStatus(confirmState.project.id);
        }
        setConfirmState({ isOpen: false, mode: 'delete', project: null, input: '' });
    };

    /** Zod 校验通过后由 dialog 触发，调用方仅负责落库 */
    const handleFormSubmit = (values: ProjectFormValues) => {
        const colorTheme = `hsl(${values.hue}, 70%, 50%)`;
        if (editingProject) {
            onUpdateProject({
                ...editingProject,
                name: values.name,
                code: editingProject.code, // 编辑态 code 锁定，沿用旧值
                projectTypeId: values.projectTypeId,
                oaCode: values.oaCode || undefined,
                budget: values.budget,
                startDate: values.startDate || undefined,
                deliveryDate: values.deliveryDate || undefined,
                pmLeadIds: values.pmLeadIds,
                pdLeadIds: values.pdLeadIds,
                colorTheme,
            });
        } else {
            const project: Project = {
                id: generateUUID(),
                name: values.name,
                code: values.code,
                projectTypeId: values.projectTypeId,
                oaCode: values.oaCode || undefined,
                budget: values.budget,
                isActive: true,
                colorTheme,
                createdAt: new Date().toISOString().split('T')[0],
                startDate: values.startDate || undefined,
                deliveryDate: values.deliveryDate || undefined,
                pmLeadIds: values.pmLeadIds,
                pdLeadIds: values.pdLeadIds,
            };
            onAddProject(project);
        }
        setIsModalOpen(false);
    };

    const getConfirmText = () => {
        if (!confirmState.project) return '';
        return `删除 ${confirmState.project.code} ${confirmState.project.name}`;
        // archive/restore 模式不使用此返回值（无输入框）
    };

    return (
        <div className="flex-1 flex flex-col bg-surface-base/30 overflow-hidden min-h-0 select-none">
            <ProjectListHeader
                filterText={filterText}
                onFilterChange={setFilterText}
                onCreateProject={openCreateModal}
            />

            <div className="flex-1 overflow-y-auto p-8 custom-scrollbar scroll-smooth">
                <div className="max-w-7xl mx-auto space-y-12">
                    {/* 进行中项目 */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {activeProjects.map((project) => {
                            const projectWorkUnits = workUnitViews.filter(v => v.unit.projectId === project.id);
                            const costs = calculateProjectCosts({
                                project,
                                projectWorkUnits,
                                users,
                                userRates,
                            });
                            const isArchived = !project.isActive;
                            const isFavorite = favorites.includes(project.id);

                            return (
                                <ProjectCard
                                    key={project.id}
                                    project={project}
                                    isArchived={isArchived}
                                    isFavorite={isFavorite}
                                    costs={costs}
                                    users={users}
                                    onToggleFavorite={onToggleFavorite}
                                    onEdit={openEditModal}
                                    onArchive={(p) => handleActionClick(p, 'archive')}
                                    onRestore={(p) => handleActionClick(p, 'restore')}
                                    onDelete={(p) => handleActionClick(p, 'delete')}
                                    onJumpToProject={onJumpToProject}
                                    onJumpToWorkUnits={onJumpToWorkUnits}
                                    onJumpToFinancial={onJumpToFinancial}
                                    onJumpToFinancialTotal={onJumpToFinancialTotal}
                                />
                            );
                        })}
                        {activeProjects.length === 0 && !filterText && (
                            <button
                                onClick={openCreateModal}
                                className="rounded-xl border-2 border-dashed border-surface-border hover:border-indigo-400 hover:bg-indigo-50/20 transition-all flex flex-col items-center justify-center p-8 min-h-[280px] group"
                            >
                                <div className="w-12 h-12 rounded-full bg-surface-base group-hover:bg-indigo-600 group-hover:text-white flex items-center justify-center text-text-muted transition-all mb-3 shadow-sm">
                                    <Plus size={24} />
                                </div>
                                <span className="font-bold text-text-secondary group-hover:text-indigo-900 transition-colors">创建第一个项目</span>
                                <span className="text-xs text-text-muted mt-1">配置预算、周期与负责人</span>
                            </button>
                        )}
                        {activeProjects.length > 0 && (
                            <button
                                onClick={openCreateModal}
                                className="rounded-xl border-2 border-dashed border-surface-border hover:border-indigo-400 hover:bg-indigo-50/20 transition-all flex flex-col items-center justify-center p-8 min-h-[280px] group"
                            >
                                <div className="w-12 h-12 rounded-full bg-surface-base group-hover:bg-indigo-600 group-hover:text-white flex items-center justify-center text-text-muted transition-all mb-3 shadow-sm">
                                    <Plus size={24} />
                                </div>
                                <span className="font-bold text-text-secondary group-hover:text-indigo-900 transition-colors">创建新项目</span>
                                <span className="text-xs text-text-muted mt-1">配置预算、周期与负责人</span>
                            </button>
                        )}
                    </div>

                    {/* 分割线与已结项项目 */}
                    {archivedProjects.length > 0 && (
                        <div className="space-y-8 pt-8">
                            <div className="relative">
                                <div className="absolute inset-0 flex items-center" aria-hidden="true">
                                    <div className="w-full border-t border-surface-border"></div>
                                </div>
                                <div className="relative flex justify-center">
                                    <span className="px-6 bg-surface-base text-xs font-black text-text-muted uppercase tracking-[0.3em] flex items-center gap-2">
                                        <Archive size={14} className="opacity-50" />
                                        已结束的项目
                                    </span>
                                </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 opacity-80 hover:opacity-100 transition-opacity">
                                {archivedProjects.map((project) => {
                                    const projectWorkUnits = workUnitViews.filter(v => v.unit.projectId === project.id);
                                    const costs = calculateProjectCosts({
                                        project,
                                        projectWorkUnits,
                                        users,
                                        userRates,
                                    });
                                    const isArchived = !project.isActive;
                                    const isFavorite = favorites.includes(project.id);

                                    return (
                                        <ProjectCard
                                            key={project.id}
                                            project={project}
                                            isArchived={isArchived}
                                            isFavorite={isFavorite}
                                            costs={costs}
                                            users={users}
                                            onToggleFavorite={onToggleFavorite}
                                            onEdit={openEditModal}
                                            onArchive={(p) => handleActionClick(p, 'archive')}
                                            onRestore={(p) => handleActionClick(p, 'restore')}
                                            onDelete={(p) => handleActionClick(p, 'delete')}
                                            onJumpToProject={onJumpToProject}
                                            onJumpToWorkUnits={onJumpToWorkUnits}
                                            onJumpToFinancial={onJumpToFinancial}
                                            onJumpToFinancialTotal={onJumpToFinancialTotal}
                                        />
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {filteredProjects.length === 0 && filterText && (
                        <div className="col-span-full py-20 flex flex-col items-center justify-center text-text-muted">
                            <BoxSelect size={48} className="opacity-10 mb-4" />
                            <p className="font-bold">未找到符合搜索条件的项目</p>
                            <button onClick={() => setFilterText('')} className="text-xs text-indigo-600 mt-2 hover:underline">
                                清空搜索条件
                            </button>
                        </div>
                    )}
                </div>
            </div>

            <ProjectFormDialog
                isOpen={isModalOpen}
                editingProject={editingProject}
                initialValues={initialFormValues}
                users={users}
                projectTypeCategories={projectTypeCategories}
                onClose={() => setIsModalOpen(false)}
                onSubmit={handleFormSubmit}
            />

            <ConfirmDialog
                confirmState={confirmState}
                onClose={() => setConfirmState({ isOpen: false, mode: 'delete', project: null, input: '' })}
                onConfirm={handleConfirmAction}
                onInputChange={(input) => setConfirmState(prev => ({ ...prev, input }))}
                getConfirmText={getConfirmText}
            />
        </div>
    );
});
