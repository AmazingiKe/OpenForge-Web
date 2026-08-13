/**
 * 供应商选择弹窗组件
 * 职责：显示供应商列表弹窗，支持搜索和分类筛选
 * 场景：从 VendorSelect 触发按钮打开
 * 可替换性：可替换为其他弹窗实现
 */
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Building2, Search, User as UserIcon, Check } from 'lucide-react';
import type { Vendor, BasicCategory } from '@/shared/types';

interface VendorSelectDialogProps {
  isOpen: boolean;
  onClose: () => void;
  vendors: Vendor[];
  selectedVendorId: string;
  onChange: (id: string) => void;
  vendorTypeCategories: BasicCategory[];
}

export const VendorSelectDialog = React.memo(function VendorSelectDialog({
  isOpen,
  onClose,
  vendors,
  selectedVendorId,
  onChange,
  vendorTypeCategories,
}: VendorSelectDialogProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'STUDIO' | 'ONSITE' | 'COMMON'>('STUDIO');
  const inputRef = useRef<HTMLInputElement>(null);
  const selectedVendor = vendors.find(v => v.id === selectedVendorId);

  // 获取供应商类型代码
  const getVendorTypeCode = (vendorTypeId: string): string => {
    const vendorType = vendorTypeCategories.find(vt => vt.id === vendorTypeId);
    return vendorType?.code || 'ONSITE';
  };

  // 打开时自动聚焦搜索框并切换到选中供应商的分类
  useEffect(() => {
    if (isOpen) {
      if (inputRef.current) inputRef.current.focus();

      // 自动切换到选中供应商的分类
      if (selectedVendor) {
        const type = getVendorTypeCode(selectedVendor.vendorTypeId);
        setActiveTab(type === 'STUDIO' ? 'STUDIO' : 'ONSITE');
      }
    } else {
      setSearchTerm('');
    }
  }, [isOpen, selectedVendor, vendorTypeCategories]);

  // 获取类型图标样式
  const getTypeIconStyles = (vendorTypeId: string) => {
    const code = getVendorTypeCode(vendorTypeId);
    return code === 'STUDIO' ? 'bg-purple-100 text-purple-700' : 'bg-blue-100 text-blue-700';
  };

  // 获取类型图标
  const getTypeIcon = (vendorTypeId: string) => {
    const code = getVendorTypeCode(vendorTypeId);
    return code === 'STUDIO' ? <Building2 size={12} /> : <UserIcon size={12} />;
  };

  // 过滤供应商列表
  const filteredVendors = useMemo(() => {
    return vendors.filter(v => {
      const matchesSearch = v.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                           (v.nickname && v.nickname.toLowerCase().includes(searchTerm.toLowerCase()));
      if (!matchesSearch) return false;

      const typeCode = getVendorTypeCode(v.vendorTypeId);
      if (activeTab === 'STUDIO') return typeCode === 'STUDIO';
      if (activeTab === 'ONSITE') return typeCode === 'ONSITE';
      if (activeTab === 'COMMON') return false; // 常用功能待实现
      return true;
    });
  }, [vendors, searchTerm, activeTab, vendorTypeCategories]);

  // 处理选择
  const handleSelect = (vendorId: string) => {
    onChange(vendorId);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="absolute top-full left-0 z-50 w-64 mt-1 bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden animate-in fade-in zoom-in-95">
      {/* 搜索框 */}
      <div className="p-2 border-b border-gray-50">
        <div className="relative">
          <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            ref={inputRef}
            type="text"
            className="w-full bg-gray-50 border border-gray-200 rounded-xl px-2 py-1 pl-7 text-xs outline-none focus:border-blue-500"
            placeholder="搜索..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {/* 分类标签 */}
      <div className="flex border-b border-gray-50 bg-gray-50/50">
        <button
          onClick={() => setActiveTab('COMMON')}
          className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider transition-all border-b-2 ${
            activeTab === 'COMMON'
              ? 'text-amber-600 border-amber-500 bg-white'
              : 'text-gray-400 border-transparent hover:text-gray-600'
          }`}
        >
          常用
        </button>
        <button
          onClick={() => setActiveTab('STUDIO')}
          className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider transition-all border-b-2 ${
            activeTab === 'STUDIO'
              ? 'text-purple-600 border-purple-500 bg-white'
              : 'text-gray-400 border-transparent hover:text-gray-600'
          }`}
        >
          公司
        </button>
        <button
          onClick={() => setActiveTab('ONSITE')}
          className={`flex-1 py-2 text-[10px] font-bold uppercase tracking-wider transition-all border-b-2 ${
            activeTab === 'ONSITE'
              ? 'text-blue-600 border-blue-500 bg-white'
              : 'text-gray-400 border-transparent hover:text-gray-600'
          }`}
        >
          个人
        </button>
      </div>

      {/* 供应商列表 */}
      <div className="max-h-60 overflow-y-auto p-1 custom-scrollbar">
        {filteredVendors.map(v => (
          <button
            key={v.id}
            onClick={() => handleSelect(v.id)}
            className={`w-full flex items-center gap-3 px-2 py-2 rounded-md text-left transition-colors ${
              v.id === selectedVendorId ? 'bg-gray-50' : 'hover:bg-gray-50'
            }`}
          >
            <div className={`w-6 h-6 rounded flex items-center justify-center shrink-0 ${getTypeIconStyles(v.vendorTypeId)}`}>
              {getTypeIcon(v.vendorTypeId)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-gray-900 truncate">{v.name}</span>
                {v.id === selectedVendorId && <Check size={10} className="text-black" />}
              </div>
              <div className="text-[10px] text-gray-400 truncate">
                {getVendorTypeCode(v.vendorTypeId) === 'STUDIO' ? '公司 (Studio)' : '个人 (Individual)'}
              </div>
            </div>
          </button>
        ))}

        {/* 空状态 */}
        {filteredVendors.length === 0 && (
          <div className="p-4 text-center">
            <div className="text-xs text-gray-400 mb-1">
              {activeTab === 'COMMON' ? '暂无常用供应商' : '无匹配供应商'}
            </div>
            {activeTab === 'COMMON' && (
              <div className="text-[9px] text-gray-300">功能建设中...</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
});
