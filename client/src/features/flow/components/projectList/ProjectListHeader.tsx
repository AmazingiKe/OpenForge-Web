/**
 * 项目列表头部组件
 */
import { useEffect, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { RequirePermission } from '@/shared/auth/RequirePermission';
import { PERMISSIONS } from '@/shared/constants/permissions';

interface ProjectListHeaderProps {
    filterText: string;
    onFilterChange: (text: string) => void;
    onCreateProject: () => void;
}

// 获取当前时间的辅助函数
function getNowTime(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');

    return `${now.getFullYear()} 年 ${now.getMonth() + 1} 月 ${now.getDate()} 日 ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function TimeView() {
    const [currentTime, setCurrentTime] = useState(getNowTime());

    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(getNowTime());
        }, 1000);

        return () => {
            clearInterval(timer);
        };
    }, []);

    return <div>{currentTime}</div>;
}


export const ProjectListHeader: React.FC<ProjectListHeaderProps> = ({
    filterText,
    onFilterChange,
    onCreateProject
}) => {

    return (
        <div className="px-8 border-b border-surface-border bg-surface-elevated shrink-0 shadow-sm relative z-20 flex items-center min-h-[80px]">
            <div className="flex justify-between items-center w-full">
                <div>
                    <h2 className="text-2xl font-bold text-text-base tracking-tight">项目管理中心 <TimeView /></h2>
                    
                </div>
                <div className="flex items-center gap-3">
                    <div className="relative group/search">
                        <Search
                            size={16}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 group-focus-within/search:text-black transition-colors"
                        />
                        <input
                            type="text"
                            value={filterText}
                            onChange={(e) => onFilterChange(e.target.value)}
                            placeholder="项目,代号,OA号等等内容..."
                            className="pl-9 pr-4 py-2 bg-surface-base border border-surface-border rounded-lg text-sm w-64 focus:outline-none focus:ring-2 focus:ring-black/5 focus:bg-surface-elevated transition-all select-text"
                        />
                        {filterText && (
                            <button
                                onClick={() => onFilterChange('')}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-black"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>
                    <RequirePermission code={PERMISSIONS.FLOW.PROJECTS.EDIT}>
                        <button
                            onClick={onCreateProject}
                            className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-black hover:bg-gray-800 rounded-lg shadow-lg shadow-gray-200 transition-all"
                        >
                            <Plus size={16} />
                            新建项目
                        </button>
                    </RequirePermission>
                </div>
            </div>
        </div>
    );
};
