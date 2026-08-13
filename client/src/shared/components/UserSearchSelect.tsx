import React, { useState, useRef, useLayoutEffect, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Search, ChevronDown, Check } from 'lucide-react';
import type { User } from '@/shared/types';
import { useCategories } from '@/shared/context/CategoryContext';

export interface UserSearchSelectProps {
  users: User[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  /** 挂载时自动展开下拉（用于内联编辑场景） */
  defaultOpen?: boolean;
}

/**
 * Custom Searchable & Categorized User Select Component with Portal
 */
export function UserSearchSelect({
  users,
  value,
  onChange,
  placeholder = '选择负责人...',
  defaultOpen = false,
}: UserSearchSelectProps) {
  const { departmentCategories } = useCategories();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0 });
  const selectedUser = users.find((u) => u.id === value);

  const updateCoords = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect();
      setCoords({
        top: rect.bottom,
        left: rect.left,
        width: rect.width,
      });
    }
  };

  useLayoutEffect(() => {
    if (isOpen) {
      updateCoords();
      const handleScroll = () => updateCoords();
      window.addEventListener('scroll', handleScroll, true);
      window.addEventListener('resize', handleScroll);
      return () => {
        window.removeEventListener('scroll', handleScroll, true);
        window.removeEventListener('resize', handleScroll);
      };
    }
  }, [isOpen]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node) &&
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredAndGrouped = useMemo(() => {
    const filtered = users.filter(
      (u) =>
        (u as { statusId?: string }).statusId !== 'INACTIVE' &&
        (u.name.toLowerCase().includes(search.toLowerCase()) ||
          (u.nickname &&
            u.nickname.toLowerCase().includes(search.toLowerCase())))
    );

    const groups: Record<string, User[]> = {};
    filtered.forEach((u) => {
      if (!groups[u.departmentId]) groups[u.departmentId] = [];
      groups[u.departmentId]!.push(u);
    });

    return Object.entries(groups).sort((a, b) => {
      const aMeta = (departmentCategories || []).find((d) => d.id === a[0]);
      const bMeta = (departmentCategories || []).find((d) => d.id === b[0]);
      return (aMeta?.sort || 999) - (bMeta?.sort || 999);
    });
  }, [users, search, departmentCategories]);

  return (
    <div className="relative w-full" ref={containerRef}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between px-4 py-2.5 bg-surface-base dark:bg-gray-900 border border-surface-border dark:border-gray-700 rounded-xl text-sm transition-all ${isOpen ? 'ring-2 ring-blue-500/20 border-blue-500' : ''
          }`}
      >
        <div className="flex items-center gap-2 truncate">
          {selectedUser ? (
            <>
              {selectedUser.avatar ? (
                <img
                  src={selectedUser.avatar}
                  className="w-5 h-5 rounded-full border border-white dark:border-gray-700 object-cover"
                  alt=""
                />
              ) : (
                <div className="w-5 h-5 rounded-full border border-white dark:border-gray-700 bg-surface-base dark:bg-gray-700 flex items-center justify-center text-[8px] font-bold text-text-muted">
                  {selectedUser.name?.slice(0, 1).toUpperCase() || '?'}
                </div>
              )}
              <span className="font-bold text-text-base dark:text-white">
                {selectedUser.name}
              </span>
              {selectedUser.nickname && (
                <span className="text-xs text-text-muted">
                  ({selectedUser.nickname})
                </span>
              )}
            </>
          ) : (
            <span className="text-text-muted">{placeholder}</span>
          )}
        </div>
        <ChevronDown
          size={14}
          className={`text-text-muted transition-transform ${isOpen ? 'rotate-180' : ''
            }`}
        />
      </button>

      {isOpen &&
        createPortal(
          <div
            ref={dropdownRef}
            className="fixed z-[9999] bg-surface-elevated dark:bg-gray-800 rounded-xl shadow-2xl border border-surface-border dark:border-gray-700 overflow-hidden flex flex-col"
            style={{
              top: coords.top + 8,
              left: coords.left,
              width: coords.width,
              maxHeight: '300px',
            }}
          >
            <div className="p-2 border-b border-surface-border dark:border-gray-700 bg-surface-base/50 dark:bg-gray-800/50 shrink-0">
              <div className="relative">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                />
                <input
                  autoFocus
                  type="text"
                  className="w-full bg-surface-elevated dark:bg-gray-900 border border-surface-border dark:border-gray-700 rounded-xl pl-9 pr-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all dark:text-white"
                  placeholder="搜索姓名、花名..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto custom-scrollbar bg-surface-elevated dark:bg-gray-800">
              {filteredAndGrouped.length > 0 ? (
                filteredAndGrouped.map(([dept, deptUsers]) => (
                  <div key={dept} className="relative">
                    <div className="px-3 py-2 text-[10px] font-bold text-text-muted dark:text-gray-500 uppercase tracking-widest bg-surface-base/50 dark:bg-gray-900/50 border-y border-surface-border dark:border-gray-700/50">
                      {departmentCategories?.find((d) => d.id === dept)?.nameCn || dept}
                    </div>
                    <div className="space-y-0.5 p-1">
                      {deptUsers.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            onChange(u.id);
                            setIsOpen(false);
                          }}
                          className={`w-full flex items-center gap-3 px-2 py-2 rounded-lg text-xs transition-all ${value === u.id
                            ? 'bg-blue-600 text-white font-bold'
                            : 'hover:bg-surface-base dark:hover:bg-gray-700 text-text-secondary dark:text-gray-200'
                            }`}
                        >
                          {u.avatar ? (
                            <img
                              src={u.avatar}
                              className={`w-6 h-6 rounded-full border object-cover ${value === u.id
                                ? 'border-white/20'
                                : 'border-transparent'
                                }`}
                              alt=""
                            />
                          ) : (
                            <div className={`w-6 h-6 rounded-full border flex items-center justify-center text-[10px] font-bold ${value === u.id
                              ? 'border-white/20 bg-blue-500 text-white'
                              : 'border-transparent bg-surface-base text-text-muted'
                              }`}>
                              {u.name?.slice(0, 1).toUpperCase() || '?'}
                            </div>
                          )}
                          <div className="text-left flex-1 truncate">
                            <span>{u.name}</span>
                            {u.nickname && (
                              <span
                                className={`ml-1 text-[10px] ${value === u.id
                                  ? 'text-blue-100'
                                  : 'text-text-muted'
                                  }`}
                              >
                                ({u.nickname})
                              </span>
                            )}
                          </div>
                          {value === u.id && <Check size={12} />}
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-12 text-center text-xs text-text-muted">
                  未找到匹配成员
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
