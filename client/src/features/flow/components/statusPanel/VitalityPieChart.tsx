/**
 * 团队活力健康度饼图
 */
import React from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Label,
  Tooltip,
} from 'recharts';
import { PieChart as PieIcon } from 'lucide-react';
import { STATUS_TYPES } from './constants';

interface PieDataItem {
  name: string;
  value: number;
  color: string;
}

interface VitalityPieChartProps {
  pieData: PieDataItem[];
  score: number;
  label: string;
  color: string;
}

const VITALITY_STATUS_LABELS = [
  { name: STATUS_TYPES.LOW, color: 'bg-emerald-500' },
  { name: STATUS_TYPES.NORMAL, color: 'bg-blue-500' },
  { name: STATUS_TYPES.HIGH, color: 'bg-purple-500' },
  { name: STATUS_TYPES.EPIC, color: 'bg-rose-500' },
];

export function VitalityPieChart({
  pieData,
  score,
  label,
  color,
}: VitalityPieChartProps) {
  return (
    <div className="relative overflow-hidden flex flex-col">
      <div className="flex items-center justify-between mb-2 relative z-10">
        <h3 className="text-lg font-bold text-text-base flex items-center gap-2">
          <PieIcon size={20} className="text-emerald-500" />
          团队活力健康度
        </h3>
      </div>
      <div className="flex-1 flex items-center justify-center">
        <div className="w-[300px] h-[300px]">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                cx="50%"
                cy="50%"
                innerRadius={80}
                outerRadius={110}
                paddingAngle={pieData.length > 1 ? 5 : 0}
                dataKey="value"
                cornerRadius={10}
                startAngle={90}
                endAngle={-270}
              >
                {pieData.map((entry, index) => (
                  <Cell
                    key={`cell-${index}`}
                    fill={entry.color}
                    strokeWidth={0}
                  />
                ))}
                <Label
                  position="center"
                  content={({ viewBox }: { viewBox?: { cx?: number; cy?: number } }) => {
                    const cx = viewBox?.cx ?? 0;
                    const cy = viewBox?.cy ?? 0;
                    return (
                      <g>
                        <text
                          x={cx}
                          y={cy - 24}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          className="fill-gray-400 text-xs font-bold uppercase tracking-widest"
                        >
                          健康分
                        </text>
                        <text
                          x={cx}
                          y={cy + 8}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          className={`text-5xl font-bold tracking-tight ${color}`}
                          style={{ fontSize: '44px', fontWeight: '800' }}
                        >
                          {score}
                        </text>
                        <text
                          x={cx}
                          y={cy + 36}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          className={`text-sm font-bold ${color}`}
                          style={{
                            fontSize: '13px',
                            fontWeight: 'bold',
                            opacity: 0.9,
                          }}
                        >
                          {label}
                        </text>
                      </g>
                    );
                  }}
                />
              </Pie>
              <Tooltip
                formatter={(val: number) => [`${val}人`, '人数']}
                contentStyle={{
                  borderRadius: '8px',
                  border: 'none',
                  boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
                }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
      <div className="flex justify-center gap-4 text-xs font-bold text-text-secondary">
        {VITALITY_STATUS_LABELS.map((status, index) => (
          <div key={index} className="flex items-center gap-1.5">
            <div className={`w-2 h-2 rounded-full ${status.color}`}></div> {status.name}
          </div>
        ))}
      </div>
    </div>
  );
}
