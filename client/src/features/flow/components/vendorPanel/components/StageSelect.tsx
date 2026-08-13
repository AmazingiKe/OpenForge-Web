/**
 * 制作环节选择组件
 */
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Plus, Check } from 'lucide-react';
import type { OutsourceCategory } from '@/shared/types';

interface StageSelectProps {
  selectedStageIds: string[];
  onSelect: (stageIds: string[]) => void;
  categories: OutsourceCategory[];
}

export const StageSelect = React.memo(function StageSelect({ 
  selectedStageIds, 
  onSelect, 
  categories 
}: StageSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 点击选项：切换选中状态并立即提交
  const toggleSelection = (id: string) => {
    const nextSelected = selectedStageIds.includes(id)
      ? selectedStageIds.filter(x => x !== id)
      : [...selectedStageIds, id];
    
    onSelect(nextSelected);
  };

  // Compute Tree Structure for Menu
  const categoryTree = useMemo(() => {
    const parents = categories.filter(c => !c.parentId).sort((a, b) => a.sort - b.sort);
    return parents.map(p => ({
      ...p,
      children: categories.filter(c => c.parentId === p.id).sort((a, b) => a.sort - b.sort)
    })).filter(p => p.children.length > 0); // 只显示有子类的父分类
  }, [categories]);

  return (
    <div className="relative inline-block" ref={containerRef}>
      <button onClick={() => setIsOpen(!isOpen)} className="w-5 h-5 rounded-full border border-dashed border-border-base flex items-center justify-center text-text-muted hover:text-black hover:border-border-base hover:bg-surface-elevated transition-colors" title="添加环节">
        <Plus size={10} />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 w-64 bg-surface-elevated rounded-xl shadow-xl border border-surface-border z-50 overflow-hidden animate-in fade-in zoom-in-95 max-h-80 overflow-y-auto custom-scrollbar">
          {/* 已选数量提示 */}
          <div className="px-3 py-2 border-b border-surface-border bg-surface-base/50 flex items-center justify-center sticky top-0 z-10">
            <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider">
              已选 {selectedStageIds.length} 项
            </span>
          </div>

          <div className="p-1">
            {categoryTree.map((parent) => (
              <div key={parent.id} className="mb-2 last:mb-0">
                <div className="px-2 py-1.5 text-[10px] font-bold text-text-muted uppercase tracking-wider bg-surface-base/50 rounded-lg mb-1">
                  {parent.name}
                </div>

                <div className="grid grid-cols-2 gap-1 px-1">
                  {parent.children.map((child) => {
                    const isSelected = selectedStageIds.includes(child.id);
                    return (
                      <button
                        key={child.id}
                        onClick={() => toggleSelection(child.id)}
                        className={`text-left px-2 py-1.5 text-xs rounded-md flex items-center justify-between group transition-colors border ${isSelected ? 'bg-black text-white border-black shadow-sm' : 'bg-surface-elevated text-text-secondary border-surface-border hover:border-border-base hover:bg-surface-base'}`}
                      >
                        <span className="truncate">{child.name}</span>
                        {isSelected && <Check size={10} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});
