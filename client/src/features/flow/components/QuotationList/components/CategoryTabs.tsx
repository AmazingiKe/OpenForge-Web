import React from 'react';
import type { WorkKindCategory } from '@/shared/types';
import type { TaskCategory } from '../types';
import { CATEGORY_CONFIG, type CategoryConfig } from '../constants';
import { getCategoryLabel } from '../utils';

interface CategoryTabsProps {
  currentCategory: TaskCategory;
  workKindCategories: WorkKindCategory[];
  onSelect: (key: TaskCategory) => void;
}

/** 顶部任务分类 Tab（制作 / 外包 / 事务 / 额外） */
export function CategoryTabs({ currentCategory, workKindCategories, onSelect }: CategoryTabsProps) {
  return (
    <div className="px-8 pt-6 bg-gray-50 dark:bg-gray-900 border-b border-gray-100 dark:border-gray-800 shrink-0">
      <div className="flex items-end justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-0">
            {(Object.entries(CATEGORY_CONFIG) as [TaskCategory, CategoryConfig][]).map(([key, config]) => {
              const isSelected = currentCategory === key;
              return (
                <button
                  key={key}
                  onClick={() => onSelect(key)}
                  className={`
                      px-6 py-4 text-[12px] font-medium transition-all duration-200 flex items-center gap-2 whitespace-nowrap border-b-2 -mb-[1px]
                      ${isSelected
                      ? 'text-black dark:text-white border-black dark:border-white'
                      : 'text-gray-400 dark:text-gray-500 hover:text-black dark:hover:text-white border-transparent'}
                  `}
                >
                  <config.icon
                    size={16}
                    className={isSelected ? `text-${config.color}-500` : ''}
                  />
                  <span>{getCategoryLabel(key, workKindCategories)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
