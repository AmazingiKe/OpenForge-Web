/**
 * 供应商选择组件
 * 职责：显示触发按钮和管理弹窗状态
 * 场景：在表格中选择供应商
 * 可替换性：可替换为其他选择器实现
 */
import React, { useState, useRef, useEffect } from 'react';
import { Building2, Plus, User as UserIcon, ChevronsUpDown } from 'lucide-react';
import type { Vendor, BasicCategory } from '@/shared/types';
import { VendorSelectDialog } from '@/shared/components/VendorSelectDialog';

interface VendorSelectProps {
  vendors: Vendor[];
  selectedVendorId: string;
  onChange: (id: string) => void;
  vendorTypeCategories: BasicCategory[];
}

export const VendorSelect = React.memo(function VendorSelect({
  vendors,
  selectedVendorId,
  onChange,
  vendorTypeCategories
}: VendorSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedVendor = vendors.find(v => v.id === selectedVendorId);

  // 获取供应商类型代码
  const getVendorTypeCode = (vendorTypeId: string): string => {
    const vendorType = vendorTypeCategories.find(vt => vt.id === vendorTypeId);
    return vendorType?.code || 'ONSITE';
  };

  // 点击外部关闭弹窗
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 获取类型图标
  const getTypeIcon = (vendorTypeId: string) => {
    const code = getVendorTypeCode(vendorTypeId);
    return code === 'STUDIO' ? <Building2 size={12} /> : <UserIcon size={12} />;
  };

  // 获取容器样式
  const containerStyles = selectedVendor ? (() => {
    const code = getVendorTypeCode(selectedVendor.vendorTypeId);
    return code === 'STUDIO'
      ? 'bg-purple-50/60 border-purple-200 hover:bg-purple-100 hover:border-purple-300'
      : 'bg-blue-50/60 border-blue-200 hover:bg-blue-100 hover:border-blue-300';
  })() : 'bg-surface-elevated hover:bg-surface-base border-surface-border hover:border-border-base border-dashed';

  return (
    <div className="relative w-full" ref={containerRef}>
      {/* 触发按钮 */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 border rounded-xl transition-all group shadow-sm ${containerStyles}`}
      >
        {selectedVendor ? (
          <div className="flex items-center justify-center gap-2 min-w-0 flex-1">
            <div className={`w-6 h-6 rounded flex items-center justify-center shrink-0 text-[10px] bg-white shadow-sm ${
              getVendorTypeCode(selectedVendor.vendorTypeId) === 'STUDIO' ? 'text-purple-600' : 'text-blue-600'
            }`}>
              {getTypeIcon(selectedVendor.vendorTypeId)}
            </div>
            <span className="text-sm font-medium text-text-base break-words">{selectedVendor.name}</span>
          </div>
        ) : (
          <span className="text-text-muted text-xs flex items-center gap-1 w-full truncate">
            <Plus size={12} /> 选择供应商...
          </span>
        )}
        <ChevronsUpDown size={12} className="text-text-muted opacity-50 shrink-0" />
      </button>

      {/* 弹窗 */}
      <VendorSelectDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        vendors={vendors}
        selectedVendorId={selectedVendorId}
        onChange={onChange}
        vendorTypeCategories={vendorTypeCategories}
      />
    </div>
  );
});
