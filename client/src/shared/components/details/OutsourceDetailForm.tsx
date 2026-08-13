/**
 * OutsourceDetailForm - 外包详情表单
 * 职责: 处理外包任务的数量、单价及总价展示
 */
import React from 'react';
import { Building2 } from 'lucide-react';

export interface OutsourceDetailFormProps {
  quantity: number;
  amount: number;
  onChange: (values: { quantity?: number; amount?: number }) => void;
}

export const OutsourceDetailForm: React.FC<OutsourceDetailFormProps> = ({
  quantity,
  amount,
  onChange,
}) => {
  const outsourceTotal = (quantity || 1) * (amount || 0);

  return (
    <div className="space-y-4 rounded-xl border border-purple-200 dark:border-purple-800 bg-purple-50/50 dark:bg-purple-900/10 p-4">
      <h4 className="text-xs font-bold text-purple-700 dark:text-purple-400 uppercase flex items-center gap-1">
        <Building2 size={14} /> 外包详情
      </h4>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5">
            外包数量 <span className="text-red-500">*</span>
          </label>
          <input
            type="number"
            min="1"
            step="1"
            value={quantity || 1}
            onChange={(e) => onChange({ quantity: parseFloat(e.target.value) || 1 })}
            className="w-full bg-white dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm outline-none dark:text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5">
            外包单价 <span className="text-red-500">*</span>
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={amount === 0 ? '' : amount}
            onChange={(e) => onChange({ amount: parseFloat(e.target.value) || 0 })}
            placeholder="0.00"
            className="w-full bg-white dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm outline-none dark:text-white"
          />
        </div>
      </div>
      <div className="pt-2 border-t border-purple-100 dark:border-purple-800 flex justify-between items-center">
        <span className="text-xs font-bold text-purple-600 dark:text-purple-400 uppercase">预估总价</span>
        <span className="text-lg font-mono font-bold text-purple-700 dark:text-purple-300">
          ¥{outsourceTotal.toLocaleString()}
        </span>
      </div>
    </div>
  );
};
