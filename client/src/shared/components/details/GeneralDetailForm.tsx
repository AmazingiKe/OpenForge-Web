/**
 * GeneralDetailForm - 内部事务详情表单
 * 职责: 处理内部会议、通用任务的地点等扩展字段
 */
import React from 'react';
import { MapPin } from 'lucide-react';

export interface GeneralDetailFormProps {
  location: string;
  onChange: (values: { location: string }) => void;
}

export const GeneralDetailForm: React.FC<GeneralDetailFormProps> = ({
  location,
  onChange,
}) => {
  return (
    <div className="space-y-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-900/10 p-4">
      <h4 className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase flex items-center gap-1">
        <MapPin size={14} /> 内部事务详情
      </h4>
      <div>
        <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 uppercase mb-1.5">
          地点 / 会议室
        </label>
        <input
          type="text"
          value={location}
          onChange={(e) => onChange({ location: e.target.value })}
          placeholder="例如: 3号会议室, 线上会议"
          className="w-full bg-white dark:bg-gray-900 border-none rounded-xl px-4 py-2.5 text-sm outline-none dark:text-white"
        />
      </div>
    </div>
  );
};
