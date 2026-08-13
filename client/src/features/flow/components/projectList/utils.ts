/**
 * ProjectList 工具函数
 * 职责：提供纯函数工具，无副作用
 */

import type { HealthStatus } from './types';

/** 格式化预算标签 */
export const formatBudgetLabel = (val: number | undefined): string => {
    if (val === undefined || isNaN(val)) return '0.0w';
    return (val / 10000).toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 2 }) + 'w';
};

/** 获取健康状态 */
export const getHealthStatus = (percent: number): HealthStatus => {
    if (percent > 100) return { label: '严重超支', color: 'text-red-600 bg-red-50 ring-red-500/10' };
    if (percent > 85) return { label: '风险预警', color: 'text-amber-600 bg-amber-50 ring-amber-500/10' };
    return { label: '运行良好', color: 'text-emerald-600 bg-emerald-50 ring-emerald-500/10' };
};

/** 获取主题样式 */
export const getThemeStyle = (colorTheme: string | undefined, isArchived: boolean) => {
    if (isArchived) return { backgroundColor: '#9ca3af', color: 'white' };
    return {
        backgroundColor: colorTheme || '#ccc',
        color: 'white'
    };
};

/** 从 HSL 颜色字符串中提取色相值 */
export const extractHueFromColorTheme = (colorTheme: string | undefined): number => {
    if (!colorTheme || !colorTheme.startsWith('hsl')) return 200;
    const match = colorTheme.match(/hsl\((\d+),/);
    return match ? parseInt(match[1]) : 200;
};
