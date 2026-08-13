/**
 * ExtraDetailForm - 额外支出详情表单
 * 用于录入额外支出（采购、报销等）的扩展字段
 */
import React, { useState, useEffect } from 'react';
import { ExtraDetail, Currency } from '@/shared/types';
import { DollarSign, FileText, Building } from 'lucide-react';

export interface ExtraDetailFormProps {
  value: Partial<ExtraDetail>;
  onChange: (value: Partial<ExtraDetail>) => void;
}

export const ExtraDetailForm: React.FC<ExtraDetailFormProps> = ({
  value,
  onChange,
}) => {
  const [formData, setFormData] = useState<Partial<ExtraDetail>>({
    quantity: 1,
    unitPrice: 0,
    currency: 'CNY',
    ...value,
  });

  const [showSupplier, setShowSupplier] = useState(!!value.supplier);
  const [showInvoice, setShowInvoice] = useState(!!value.invoice);
  const [showCategoryCode, setShowCategoryCode] = useState(!!value.categoryCode);

  useEffect(() => {
    setFormData({ quantity: 1, unitPrice: 0, currency: 'CNY', ...value });
    if (value.supplier) setShowSupplier(true);
    if (value.invoice) setShowInvoice(true);
    if (value.categoryCode) setShowCategoryCode(true);
  }, [value]);

  const handleChange = (field: keyof ExtraDetail, val: unknown) => {
    const updated = { ...formData, [field]: val };
    setFormData(updated);
    onChange(updated);
  };

  const currencies: { value: Currency; label: string; symbol: string }[] = [
    { value: 'CNY', label: '人民币', symbol: '¥' },
    { value: 'USD', label: '美元', symbol: '$' },
    { value: 'EUR', label: '欧元', symbol: '€' },
    { value: 'JPY', label: '日元', symbol: '¥' },
  ];

  const selectedCurrency = currencies.find(c => c.value === formData.currency) || currencies[0];

  return (
    <div className="space-y-4 bg-amber-50/50 dark:bg-amber-900/10 p-4 rounded-xl border border-amber-100 dark:border-amber-800/50">
      <h3 className="text-sm font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wide border-b border-amber-200/60 dark:border-amber-800/50 pb-2 flex items-center gap-2">
        <DollarSign size={16} className="text-amber-500" />
        额外支出详情
      </h3>

      <div className="grid grid-cols-3 gap-4">
        <div className="col-span-1">
          <label className="block text-xs font-bold text-amber-700/70 dark:text-amber-400/70 uppercase mb-1.5">
            数量 <span className="text-red-500">*</span>
          </label>
          <input
            type="number"
            min="0"
            step="1"
            className="w-full bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
            placeholder="1"
            value={formData.quantity || ''}
            onChange={(e) => handleChange('quantity', parseFloat(e.target.value) || 0)}
            required
          />
        </div>
        <div className="col-span-1">
          <label className="block text-xs font-bold text-amber-700/70 dark:text-amber-400/70 uppercase mb-1.5">
            单价 <span className="text-red-500">*</span>
          </label>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">
              {selectedCurrency.symbol}
            </span>
            <input
              type="number"
              min="0"
              step="0.01"
              className="w-full bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800 rounded-lg pl-8 pr-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
              placeholder="0.00"
              value={formData.unitPrice || ''}
              onChange={(e) => handleChange('unitPrice', parseFloat(e.target.value) || 0)}
              required
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-amber-700/70 dark:text-amber-400/70 uppercase mb-1.5">
            币种
          </label>
          <select
            className="w-full bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
            value={formData.currency || 'CNY'}
            onChange={(e) => handleChange('currency', e.target.value as Currency)}
          >
            {currencies.map(curr => (
              <option key={curr.value} value={curr.value}>
                {curr.label} ({curr.symbol})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-amber-700/70 dark:text-amber-400/70 uppercase flex items-center gap-1">
            <Building size={12} />
            供应商 / 收款方 {showSupplier && <span className="text-red-500">*</span>}
          </label>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-amber-600/60 font-bold uppercase">启用</span>
            <input
              type="checkbox"
              className="w-4 h-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500 transition-all cursor-pointer"
              checked={showSupplier}
              onChange={(e) => {
                const checked = e.target.checked;
                setShowSupplier(checked);
                if (!checked) handleChange('supplier', undefined);
              }}
            />
          </div>
        </div>
        {showSupplier && (
          <input
            type="text"
            className="w-full bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
            placeholder="例如: XX设备公司, 张三"
            value={formData.supplier || ''}
            onChange={(e) => handleChange('supplier', e.target.value || undefined)}
            required={showSupplier}
          />
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-amber-700/70 dark:text-amber-400/70 uppercase flex items-center gap-1">
            <FileText size={12} />
            财务科目码 {showCategoryCode && <span className="text-red-500">*</span>}
          </label>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-amber-600/60 font-bold uppercase">启用</span>
            <input
              type="checkbox"
              className="w-4 h-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500 transition-all cursor-pointer"
              checked={showCategoryCode}
              onChange={(e) => {
                const checked = e.target.checked;
                setShowCategoryCode(checked);
                if (!checked) handleChange('categoryCode', undefined);
              }}
            />
          </div>
        </div>
        {showCategoryCode && (
          <>
            <input
              type="text"
              className="w-full bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all font-mono"
              placeholder="例如: 6601-001"
              value={formData.categoryCode || ''}
              onChange={(e) => handleChange('categoryCode', e.target.value || undefined)}
              required={showCategoryCode}
            />
            <p className="text-xs text-amber-600 dark:text-amber-400 opacity-60 mt-1">用于财务报表归类的科目编码</p>
          </>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-amber-700/70 dark:text-amber-400/70 uppercase flex items-center gap-1">
            <FileText size={12} />
            发票 / 凭证 {showInvoice && <span className="text-red-500">*</span>}
          </label>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-amber-600/60 font-bold uppercase">启用</span>
            <input
              type="checkbox"
              className="w-4 h-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500 transition-all cursor-pointer"
              checked={showInvoice}
              onChange={(e) => {
                const checked = e.target.checked;
                setShowInvoice(checked);
                if (!checked) handleChange('invoice', undefined);
              }}
            />
          </div>
        </div>
        {showInvoice && (
          <>
            <input
              type="text"
              className="w-full bg-white dark:bg-gray-900 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all font-mono"
              placeholder="例如: /invoices/2024/INV-001.pdf"
              value={formData.invoice || ''}
              onChange={(e) => handleChange('invoice', e.target.value || undefined)}
              required={showInvoice}
            />
            <p className="text-xs text-amber-600 dark:text-amber-400 opacity-60 mt-1">发票扫描件或电子发票的存储路径</p>
          </>
        )}
      </div>

      {(formData.quantity && formData.quantity > 0 && formData.unitPrice != null && formData.unitPrice >= 0) && (
        <div className="bg-amber-100 dark:bg-amber-900/40 border-2 border-amber-500 rounded-lg p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-700 dark:text-amber-300 uppercase">总金额</span>
            <span className="text-2xl font-bold font-mono text-amber-900 dark:text-amber-100">
              {selectedCurrency.symbol}{((formData.quantity || 0) * (formData.unitPrice || 0)).toLocaleString('zh-CN', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}
            </span>
          </div>
          <p className="text-xs text-amber-600 dark:text-amber-400 opacity-60 mt-2">
            {formData.quantity} × {selectedCurrency.symbol}{formData.unitPrice?.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} = 总金额
          </p>
        </div>
      )}
    </div>
  );
};
