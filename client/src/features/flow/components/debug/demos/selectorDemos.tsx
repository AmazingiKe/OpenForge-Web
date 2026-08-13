import React, { useState } from 'react';
import { Users } from 'lucide-react';
import { UserSelect } from '@/shared/components/UserSelect';
import { VendorSelectDialog } from '@/shared/components/VendorSelectDialog';
import { TaskSearchSelect } from '@/features/flow/components/QuotationList/TaskSearchSelect';
import { useFlow } from '@/features/flow/FlowProvider';
import { useCategories } from '@/shared/context/CategoryContext';
import { DemoEcho } from '../components/DemoEcho';

/**
 * 职责：选择器类控件的自包含 live demo（UserSelect / TaskSearchSelect / VendorSelectDialog）。
 * 场景：DebugPanel 右侧文档区「选择器」分组的预览。
 * 可替换性：每个 demo 自管 state 与真实数据源，互不耦合；registry 仅引用组件。
 */

export const UserSelectDemo: React.FC = () => {
  const { users } = useFlow();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  return (
    <div className="overflow-visible">
      <UserSelect
        label="多选人员"
        users={users}
        selectedIds={selectedIds}
        onChange={setSelectedIds}
        icon={<Users size={14} />}
      />
      <DemoEcho>已选 {selectedIds.length} 人</DemoEcho>
    </div>
  );
};

export const TaskSearchSelectDemo: React.FC = () => {
  const { workUnitViews } = useFlow();
  const [selectedCode, setSelectedCode] = useState('');
  return (
    <div className="overflow-visible">
      <label className="block text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-1.5">
        搜索任务编码
      </label>
      <TaskSearchSelect
        existingCodes={workUnitViews.map((w) => ({ code: w.unit.code || '' }))}
        selectedCode={selectedCode}
        onChange={setSelectedCode}
      />
      <DemoEcho>当前编码: {selectedCode || '未选择'}</DemoEcho>
    </div>
  );
};

export const VendorSelectDemo: React.FC = () => {
  const { vendors } = useFlow();
  const { vendorTypeCategories } = useCategories();
  const [selectedVendorId, setSelectedVendorId] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="overflow-visible">
      <label className="block text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest mb-1.5">
        选择供应商
      </label>
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="w-full px-3 py-2 border border-gray-200 dark:border-gray-700 rounded-lg text-sm text-left text-gray-700 dark:text-gray-200 bg-white dark:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600 transition-colors"
        >
          {selectedVendorId
            ? vendors.find((v) => v.id === selectedVendorId)?.name || '选择供应商...'
            : '选择供应商...'}
        </button>
        <VendorSelectDialog
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          vendors={vendors}
          selectedVendorId={selectedVendorId}
          onChange={(id) => {
            setSelectedVendorId(id);
            setIsOpen(false);
          }}
          vendorTypeCategories={vendorTypeCategories}
        />
      </div>
      <DemoEcho>支持搜索、分类筛选（公司/个人）</DemoEcho>
    </div>
  );
};
