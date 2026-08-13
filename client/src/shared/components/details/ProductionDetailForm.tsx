/**
 * ProductionDetailForm - 制作类任务详情表单
 * 职责: 处理制作环节的选择与显示
 */
import React, { useMemo } from 'react';
import { CheckSquare, Square, Layers } from 'lucide-react';
import { MultiSelectItem, toTreeOrder } from '@/shared/components/MultiSelectDialog';

export interface ProductionDetailFormProps {
  pipelineStepIds: string[];
  pipelineSteps: MultiSelectItem[];
  loading?: boolean;
  onSelectOpen?: () => void;
  /** 直接选择回调，panel 模式必填 */
  onChange?: (ids: string[]) => void;
  /** block: 表单内完整块；inline: 标题区紧凑内联；panel: 右侧面板，全部展示可选项 */
  variant?: 'block' | 'inline' | 'panel';
}

export const ProductionDetailForm: React.FC<ProductionDetailFormProps> = ({
  pipelineStepIds = [],
  pipelineSteps = [],
  loading = false,
  onSelectOpen,
  onChange,
  variant = 'block',
}) => {
  const handleToggleItem = (id: string) => {
    if (!onChange) return;
    if (pipelineStepIds.includes(id)) {
      onChange(pipelineStepIds.filter((selectedId) => selectedId !== id));
    } else {
      onChange([...pipelineStepIds, id]);
    }
  };

  const triggerButton = variant !== 'panel' && (
    <button
      type="button"
      onClick={onSelectOpen}
      disabled={loading}
      className={
        variant === 'inline'
          ? 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gray-100 dark:bg-gray-700/50 hover:bg-gray-200 dark:hover:bg-gray-700 border border-gray-200 dark:border-gray-600 outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
          : 'w-full bg-gray-50 dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm text-left outline-none focus:ring-2 focus:ring-black/5 dark:focus:ring-white/10 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
      }
    >
      {loading ? (
        <span className="text-gray-400">加载中...</span>
      ) : pipelineStepIds.length > 0 ? (
        <span className={variant === 'inline' ? 'text-blue-600 dark:text-blue-400' : 'text-blue-600 dark:text-blue-400 font-medium'}>
          已选 {pipelineStepIds.length} 个环节
        </span>
      ) : (
        <span className="text-gray-400">选择环节</span>
      )}
    </button>
  );

  const selectedTags = pipelineStepIds.length > 0 && variant !== 'panel' && (
    <div className="flex flex-wrap gap-1.5">
      {pipelineStepIds.map(id => {
        const step = pipelineSteps.find(s => s.id === id);
        if (!step) return null;
        return (
          <span
            key={id}
            className="inline-flex items-center gap-1 px-2 py-1 bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 rounded-lg text-xs font-medium"
          >
            {step.color && (
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: step.color }}
              />
            )}
            {step.name}
          </span>
        );
      })}
    </div>
  );

  const sortedItems = useMemo(() => toTreeOrder(pipelineSteps), [pipelineSteps]);

  if (variant === 'panel') {
    const selectableItems = sortedItems.filter((item) => !item.isGroup && item.isActive !== false);
    const isAllSelected = selectableItems.length > 0 && pipelineStepIds.length === selectableItems.length;

    const handleToggleAll = () => {
      if (!onChange) return;
      if (isAllSelected) {
        onChange([]);
      } else {
        onChange(selectableItems.map((item) => item.id));
      }
    };

    return (
      <div className="flex flex-col h-full min-h-0 border-l border-gray-200 dark:border-gray-700 pl-4">
        <div className="flex items-center justify-between mb-2 shrink-0">
          <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase flex items-center gap-1.5">
            <Layers size={14} />
            制作环节 *
          </span>
          <button
            type="button"
            onClick={handleToggleAll}
            className="flex items-center gap-1 px-2 py-1 text-[10px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded transition-colors"
          >
            {isAllSelected ? (
              <>
                <CheckSquare size={12} />
                取消全选
              </>
            ) : (
              <>
                <Square size={12} />
                全选
              </>
            )}
          </button>
        </div>
        <div className="overflow-y-auto custom-scrollbar flex-1 min-h-0 -mt-1">
          {loading ? (
            <div className="text-center py-8 text-gray-400 dark:text-gray-500 text-sm">
              加载中...
            </div>
          ) : sortedItems.length === 0 ? (
            <div className="text-center py-8 text-gray-400 dark:text-gray-500 text-sm">
              暂无环节
            </div>
          ) : (
            <div className="space-y-1 relative pr-1">
              {sortedItems.map((item, index) => {
                const isSelected = pipelineStepIds.includes(item.id);
                const isGroup = item.isGroup;
                const isChild = !isGroup && item.parentId;
                const isDisabled = item.isActive === false;

                const prevItem = index > 0 ? sortedItems[index - 1] : null;
                const isFirstChild = isChild && (!prevItem || prevItem.isGroup || !prevItem.parentId);
                const nextItem = sortedItems[index + 1];
                const isLastChild = isChild && (!nextItem || nextItem.isGroup || !nextItem.parentId);

                return (
                  <div key={item.id} className="relative">
                    {isChild && (
                      <div className="absolute left-3 top-0 bottom-0 pointer-events-none" style={{ width: '12px' }}>
                        <svg
                          width="12"
                          height="100%"
                          viewBox="0 0 12 40"
                          preserveAspectRatio="none"
                          className="absolute top-0 left-0"
                        >
                          {!isFirstChild && (
                            <line
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="20"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              className="text-gray-300 dark:text-gray-600"
                            />
                          )}
                          <path
                            d="M 0 20 C 0 20, 0 20, 4 20 C 8 20, 10 20, 12 20"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.5"
                            className="text-gray-300 dark:text-gray-600"
                          />
                          {!isLastChild && (
                            <line
                              x1="0"
                              y1="20"
                              x2="0"
                              y2="40"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              className="text-gray-300 dark:text-gray-600"
                            />
                          )}
                        </svg>
                      </div>
                    )}

                    <div
                      onClick={() => !isGroup && !isDisabled && handleToggleItem(item.id)}
                      className={`
                        flex items-center gap-2 p-2 rounded-lg border transition-all
                        ${isChild ? 'ml-6' : ''}
                        ${isGroup
                          ? 'bg-gray-100 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700 cursor-default'
                          : isDisabled
                          ? 'bg-gray-50 dark:bg-gray-900/30 border-gray-100 dark:border-gray-800 cursor-not-allowed opacity-50'
                          : isSelected
                          ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800 cursor-pointer'
                          : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 hover:border-blue-300 dark:hover:border-blue-700 cursor-pointer'
                        }
                      `}
                    >
                      {!isGroup && (
                        <div className="shrink-0">
                          {isDisabled ? (
                            <div className="w-3.5 h-3.5 rounded border-2 border-gray-300 dark:border-gray-600 bg-gray-100 dark:bg-gray-800" />
                          ) : isSelected ? (
                            <CheckSquare size={14} className="text-blue-600 dark:text-blue-400" />
                          ) : (
                            <Square size={14} className="text-gray-400 dark:text-gray-500" />
                          )}
                        </div>
                      )}
                      {item.color && (
                        <div
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                      )}
                      <div className="flex-1 min-w-0 flex items-center gap-2">
                        <span className={`truncate ${isGroup ? 'font-bold text-gray-900 dark:text-white text-xs' : 'font-medium text-gray-800 dark:text-gray-200 text-xs'}`}>
                          {item.name}
                        </span>
                        {item.code && (
                          <span className="text-[10px] text-gray-500 dark:text-gray-400 font-mono bg-gray-100 dark:bg-gray-800 px-1 rounded shrink-0">
                            {item.code}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div className="flex items-center gap-2 flex-wrap min-w-0">
        {triggerButton}
        {selectedTags}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">
          制作环节 *
        </label>
        {triggerButton}
      </div>
      {selectedTags}
    </div>
  );
};
