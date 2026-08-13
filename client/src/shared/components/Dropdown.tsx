import React, { useRef, useEffect } from 'react';

/**
 * Dropdown 基础弹窗组件
 *
 * 职责:
 * - 处理点击外部关闭逻辑
 * - 管理弹窗的打开/关闭状态
 * - 提供定位选项(left/right/center)
 * - 统一动画和样式主题
 *
 * 场景: 所有需要弹出菜单的场景
 * 可替换性: 可替换为其他弹窗库如 Radix UI、Headless UI
 */
export interface DropdownProps {
  isOpen: boolean;
  onClose: () => void;
  trigger: React.ReactNode;
  children: React.ReactNode;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export const Dropdown: React.FC<DropdownProps> = ({
  isOpen,
  onClose,
  trigger,
  children,
  align = 'right',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, onClose]);

  const alignmentClasses = {
    left: 'left-0 origin-top-left',
    right: 'right-0 origin-top-right',
    center: 'left-1/2 -translate-x-1/2 origin-top',
  };

  return (
    <div className="relative" ref={containerRef}>
      {trigger}
      {isOpen && (
        <div
          className={`absolute top-full mt-2 bg-text-inverse dark:bg-surface-elevated rounded-lg shadow-xl border border-surface-border z-50 animate-in fade-in zoom-in-95 overflow-hidden ${alignmentClasses[align]} ${className}`}
        >
          {children}
        </div>
      )}
    </div>
  );
};
