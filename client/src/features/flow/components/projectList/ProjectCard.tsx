/**
 * 项目卡片组件
 */
import React from 'react';
import { MoreHorizontal, Star, Edit3, Archive, RotateCcw, Trash2, Calendar, Flag, User as UserIcon, Users } from 'lucide-react';
import type { Project, User } from '@/shared/types';
import type { ProjectCosts } from './types';
import { getHealthStatus, getThemeStyle } from './utils';
import { usePermission } from '@/shared/auth/usePermission';
import { PERMISSIONS } from '@/shared/constants/permissions';
import Avatar from '@/shared/components/Avatar';

interface ProjectCardProps {
    project: Project;
    isArchived: boolean;
    isFavorite: boolean;
    costs: ProjectCosts;
    users: User[];
    onToggleFavorite: (projectId: string) => void;
    onEdit: (project: Project) => void;
    onArchive: (project: Project) => void;
    onRestore: (project: Project) => void;
    onDelete: (project: Project) => void;
    onJumpToProject: (projectId: string) => void;
    onJumpToWorkUnits: (projectId: string) => void;
    onJumpToFinancial: (projectId: string) => void;
    onJumpToFinancialTotal: (projectId: string) => void;
}

export const ProjectCard: React.FC<ProjectCardProps> = ({
    project,
    isArchived,
    isFavorite,
    costs,
    users,
    onToggleFavorite,
    onEdit,
    onArchive,
    onRestore,
    onDelete,
    onJumpToProject,
    onJumpToWorkUnits,
    onJumpToFinancial,
    onJumpToFinancialTotal,
}) => {
    const health = getHealthStatus(costs.percentUsed);
    // v3 权限: 单一 FLOW.PROJECTS.EDIT, 行级 ownership 由后端 service 判定
    // (前端不再区分 WRITE / WRITE_ANY / ARCHIVE; 越权时后端返回 403)
    const { hasPermission } = usePermission();
    const canEdit = hasPermission(PERMISSIONS.FLOW.PROJECTS.EDIT);
    const canArchive = canEdit;
    const canDelete = canEdit;
    // 设计稿中图标大小不一，统一调整为16px以保持界面一致性
    const icon_size = 16;

    // 计算项目周期（交付日期 - 开始日期）
    let rangeTime: number | string;

    if (project.startDate != null && project.deliveryDate != null) {
    const start = new Date(project.startDate);
    const end = new Date(project.deliveryDate);

    rangeTime = end.getTime() - start.getTime();
    } else {
    rangeTime = "未设置";
    }

    // 计算剩余时间（交付日期 - 当前日期）
    // 始终返回 string。若计算结果为 -1 天，则返回 "已截稿"
    let remainingTime = "未设置";

    if (project.deliveryDate) {
        const delivery = new Date(project.deliveryDate);

        if (!isNaN(delivery.getTime())) {
            const now = new Date();
            const msPerDay = 1000 * 60 * 60 * 24;
            const diffDays = Math.ceil(
                (delivery.getTime() - now.getTime()) / msPerDay
            );

            remainingTime =
                diffDays <= -1
                    ? "已截稿"
                    : `${diffDays} 天`;
        }
    }

    // 预算与成本展示值，统一提前处理为 string，JSX / style 中不再做计算
    const formatWan = (value: number): string => `${(value / 10000).toFixed(1)}w`;
    const formatCostWidth = (value: number, budget: number): string => {
        if (budget <= 0) {
            return '0%';
        }

        return `${Math.min((value / budget) * 100, 100)}%`;
    };
    const formatUserNames = (userIds?: string[] | null): string => {
        if (!userIds || userIds.length === 0) {
            return '未指定';
        }

        const names = users
            .filter(user => userIds.includes(user.id))
            .map(user => user.name)
            .join(', ');

        return names || '未指定';
    };
    // 加载角色对应的用户信息，返回 User 数组
    const getLeadUsers = (userIds?: string[] | null): User[] => {
        if (!userIds || userIds.length === 0) {
            return [];
        }

        return userIds
            .map(userId => users.find(user => user.id === userId))
            .filter((user): user is User => Boolean(user));
    };

    const renderLeadUsers = (leadUsers: User[]) => {
        if (leadUsers.length === 0) {
            return <span>{formatUserNames([])}</span>;
        }

        return leadUsers.map(user => (
            <span key={user.id} className="inline-flex min-w-0 items-center gap-1.5">
                <Avatar
                    src={user.avatar}
                    name={user.name}
                    seed={user.id}
                    size={18}
                    className="shrink-0"
                />
                <span className="truncate">{user.name}</span>
            </span>
        ));
    };

    const costStatusClassName: string = isArchived ? 'bg-surface-base text-text-secondary' : health.color;
    const costStatusLabel: string = isArchived ? '已归档' : health.label;
    const displaySpentLabel: string = formatWan(costs.displaySpent);
    // 财务字段仅持 FINANCIAL.VIEW 时被 merge 注入, 缺省按 0 展示
    const projectBudget: number = project.budget ?? 0;
    const budgetLabel: string = formatWan(projectBudget);
    const internalCostWidth: string = formatCostWidth(costs.internalCost, projectBudget);
    const externalCostWidth: string = formatCostWidth(costs.externalCost, projectBudget);
    const internalCostTitle: string = `内部成本: ${costs.internalCost.toLocaleString()}`;
    const externalCostTitle: string = `外包成本: ${costs.externalCost.toLocaleString()}`;
    const internalCostLabel: string = formatWan(costs.internalCost);
    const externalCostLabel: string = formatWan(costs.externalCost);
    const pmLeadUsers: User[] = getLeadUsers(project.pmLeadIds);
    const pdLeadUsers: User[] = getLeadUsers(project.pdLeadIds);
    // console.log(costs.internalCost)

    const project_name: string = project.name // 项目名称
    const project_name_first: string = project_name[0] // 项目名称首字母 做UI展示用

    // console.log('project_name_first', project_name_first)


    return (
        <div
            className={`bg-surface-elevated rounded-xl border transition-all duration-300 flex flex-col relative group overflow-hidden animate-in fade-in slide-in-from-bottom-2 select-none ${
                isArchived ? 'border-surface-border opacity-75' : 'border-surface-border hover:shadow-xl hover:border-indigo-300'
            }`}
        >
            <div className="h-1.5 w-full transition-all group-hover:h-2" style={getThemeStyle(project.colorTheme, isArchived)}></div>
            
            {/* 首字母背景，不参与布局 */}
            <div className="absolute inset-0 z-0 flex items-end justify-end pointer-events-none overflow-hidden">
                <div className="translate-x-6 translate-y-10 text-[200px] leading-none font-black text-text-muted/10">
                    {project_name_first}
                </div>
            </div>

            <div className="p-5 flex-1 flex flex-col">
                <div className="flex justify-between items-start mb-4">
                    <div className="flex-1 cursor-pointer group/title " onClick={() => onJumpToProject(project.id)}>
                        


                        <div className="flex items-center gap-2 "> {/* 项目名称 */}
                            <div className="font-bold text-[22px] text-text-base text-lg truncate group-hover/title:text-indigo-600 transition-colors select-text">
                            {project.name}
                            </div>
                            {isFavorite && <Star size={14} className="fill-yellow-400 text-yellow-400 shrink-0" />}
                        </div>

                    <div className='flex items-center  gap-2'>{/* 项目编码和OA编码 */}
                            <div className="lowercase text-[10px] font-mono text-text-muted bg-auto bg-repeat-x bg-center" style={{ backgroundImage: `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' width='4' height='1' viewBox='0 0 4 1'%3e%3crect width='2' height='1' fill='%23d1d5db'/%3e%3c/svg%3e")` }}>
                                code:{project.code || '未设置(此项目可能是有问题的项目,这是必须设置内容)'} oa:{project.oaCode || '未设置oa编码'}</div>
                        </div>

                    </div>

                    <div className="flex items-center gap-1">
                        <div className="relative group/menu">
                            <button className="p-1.5 text-text-muted hover:text-black hover:bg-surface-base rounded-lg transition-colors">
                                <MoreHorizontal size={18} />
                            </button>
                            <div className="absolute right-0 top-full pt-1.5 w-32 z-20 hidden group-hover/menu:block animate-in fade-in zoom-in-95">
                                <div className="bg-surface-elevated rounded-lg shadow-xl border border-surface-border py-1">
                                    <button
                                        onClick={() => onToggleFavorite(project.id)}
                                        className="w-full text-left px-3 py-2 text-xs hover:bg-surface-base flex items-center gap-2"
                                    >
                                        <Star size={12} /> {isFavorite ? '取消收藏' : '收藏项目'}
                                    </button>
                                    {canEdit && (
                                        <button
                                            onClick={() => onEdit(project)}
                                            className="w-full text-left px-3 py-2 text-xs hover:bg-surface-base flex items-center gap-2"
                                        >
                                            <Edit3 size={12} /> 编辑信息
                                        </button>
                                    )}
                                    {canArchive && (
                                        <button
                                            onClick={() => (isArchived ? onRestore(project) : onArchive(project))}
                                            className="w-full text-left px-3 py-2 text-xs hover:bg-surface-base flex items-center gap-2"
                                        >
                                            {isArchived ? <RotateCcw size={12} /> : <Archive size={12} />}
                                            {isArchived ? '恢复项目' : '归档项目'}
                                        </button>
                                    )}
                                    {isArchived && canDelete && (
                                        <>
                                            {/* 仅归档项目可删除：防止误删进行中项目 */}
                                            <div className="my-1 border-t border-surface-border" />
                                            <button
                                                onClick={() => onDelete(project)}
                                                className="w-full text-left px-3 py-2 text-xs hover:bg-rose-50 text-rose-600 flex items-center gap-2"
                                            >
                                                <Trash2 size={12} /> 删除项目
                                            </button>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="space-y-4 mb-4">
                    <div> {/* 时间显示 */}
                        <div className="flex items-center gap-2 mt-0.5">
                            <div className="text-[15px] text-text-muted">开始日期 :</div>
                            <div className="text-[18px] font-medium  text-text-muted">{project.startDate || '未设置'}</div>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                            <div className="text-[15px] text-text-muted">交付日期 :</div>
                            <div className="text-[18px] font-medium  text-text-muted">{project.deliveryDate || '未设置'}</div>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                            <div className="text-[12px] text-text-muted">项目周期 :</div>
                            <div className="text-[12px] font-medium  text-text-muted">{typeof rangeTime === 'number' ? `${Math.ceil(rangeTime / (1000 * 60 * 60 * 24))} 天` : rangeTime}</div>
                            <div className="text-[12px] text-text-muted">剩余时间 :</div>
                            <div className="text-[12px] font-medium  text-text-muted">{remainingTime}</div>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-y-3 gap-x-4"> {/* 人员显示 */}
                        <div>
                            <div className="text-[10px] text-text-muted mb-1 uppercase">项目经理</div>
                            <div
                                className="font-medium text-text-secondary flex min-w-0 items-center gap-2 truncate text-xs cursor-pointer hover:text-indigo-600 transition-colors"
                                onClick={() => onJumpToFinancialTotal(project.id)}
                            >
                                {renderLeadUsers(pmLeadUsers)}
                            </div>
                        </div>
                        <div>
                            <div className="text-[10px] text-text-muted mb-1 uppercase">制作统筹</div>
                            <div
                                className="font-medium text-text-secondary flex min-w-0 items-center gap-2 truncate text-xs cursor-pointer hover:text-indigo-600 transition-colors"
                                onClick={() => onJumpToWorkUnits(project.id)}
                            >
                                {renderLeadUsers(pdLeadUsers)}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="mt-auto">
                    <div className="flex justify-between items-end mb-2">
                        <div 
                            className="cursor-pointer hover:opacity-80 transition-opacity flex justify-between items-start"
                            onClick={() => onJumpToFinancial(project.id)}>
                            
                            <div className="text-xs text-text-muted">
                                {"总消耗 / 预算"}
                            </div>
                            <div className="text-xs text-text-muted ml-3">
                                {displaySpentLabel}<span className=" mx-1">/</span>{budgetLabel}
                            </div>

                        </div>
                        <div className={`px-2 py-0.5 rounded text-[10px] font-bold ${costStatusClassName}`}>
                            {costStatusLabel}
                        </div>
                    </div>
                    <div className="w-full bg-surface-base h-2 rounded-full overflow-hidden flex shadow-inner">
                        <div
                            className="h-full bg-emerald-500 transition-all duration-500"
                            style={{ width: internalCostWidth }}
                        ></div>
                        <div
                            className="h-full bg-purple-500 transition-all duration-500"
                            style={{ width: externalCostWidth }}
                        ></div>
                    </div>
                    <div className="flex justify-between mt-1.5 text-[10px] text-text-muted font-mono">
                        <span className="flex items-center gap-1">
                            <div className="w-1.5 h-1.5 rounded-full bg-emerald-500"></div>
                            内部: {internalCostLabel}
                        </span>
                        <span className="flex items-center gap-1">
                            <div className="w-1.5 h-1.5 rounded-full bg-purple-500 "></div>
                            外包: {externalCostLabel}
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
};
