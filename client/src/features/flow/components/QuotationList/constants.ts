/**
 * WorkUnitList 组件常量
 */
import {
  Clapperboard,
  Briefcase,
  Coffee,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';
import type { TaskCategory } from './types';

/** 任务分类的视觉/语义配置（Tab、新建按钮主题色等共用） */
export interface CategoryConfig {
  label: string;
  icon: LucideIcon;
  color: string;
  hue: number;
  subTypes: string[];
}

export const CATEGORY_CONFIG: Record<TaskCategory, CategoryConfig> = {
  Production: {
    label: '制作',
    icon: Clapperboard,
    color: 'blue',
    hue: 217,
    subTypes: ['Shots', 'Assets', 'Concept'],
  },
  Outsource: {
    label: '外包',
    icon: Briefcase,
    color: 'purple',
    hue: 271,
    subTypes: ['Full Package', 'Single Shots', 'Music & Audio'],
  },
  General: {
    label: '事务',
    icon: Coffee,
    color: 'emerald',
    hue: 160,
    subTypes: ['Meetings', 'Vacation', 'Support'],
  },
  Extra: {
    label: '额外',
    icon: ShoppingCart,
    color: 'amber',
    hue: 38,
    subTypes: ['Purchasing', 'Subscriptions', 'Cloud Compute', 'Misc Fees'],
  },
};

/** "所有项目"视图下，无项目关联的任务分组 key */
export const NO_PROJECT_KEY = '__NO_PROJECT__';
export const NO_PROJECT_LABEL = '非项目任务';

export const SUBTYPE_LABELS: Record<string, string> = {
  Shots: '镜头',
  Assets: '资产',
  Concept: '前期',
  'Full Package': '整包',
  'Single Shots': '散包',
  'Music & Audio': '音乐/音效',
  Meetings: '会议',
  Vacation: '休假',
  Support: '支持',
  Purchasing: '采购',
  Subscriptions: '订阅',
  'Cloud Compute': '云算力',
  'Misc Fees': '杂项',
};
