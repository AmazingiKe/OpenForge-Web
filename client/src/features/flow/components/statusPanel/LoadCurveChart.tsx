/**
 * 工作负荷分布趋势面积图（含 CustomAreaTooltip）
 */
import React from 'react';
import { Activity } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  Tooltip,
  YAxis,
  CartesianGrid,
} from 'recharts';
import { CHART_COLORS } from '@/shared/constants/chartColors';

interface ChartDataItem {
  name: string;
  fullDate: string;
  score: number;
  activeTasks?: Array<{ name: string; project?: string }>;
}

interface LoadCurveChartProps {
  data: ChartDataItem[];
}

/** 面积图自定义 Tooltip */
function CustomAreaTooltip({ active, payload }: { active?: boolean; payload?: Array<{ payload: ChartDataItem }> }) {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-surface-elevated p-3 border border-surface-border rounded-xl shadow-lg text-xs">
        <div className="font-bold text-text-base mb-1">
          {data.name} ({data.fullDate})
        </div>
        <div className="text-purple-600 font-mono font-bold mb-2">
          负荷指数: {data.score}
        </div>
        {data.activeTasks && data.activeTasks.length > 0 ? (
          <div className="space-y-1 pt-2 border-t border-surface-border">
            <div className="text-[10px] text-text-muted font-bold uppercase">
              参与镜头 / 任务
            </div>
            {data.activeTasks.map((t, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 text-text-secondary"
              >
                <div className="w-1 h-1 rounded-full bg-gray-400"></div>
                <span className="truncate max-w-[150px]">{t.name}</span>
                {t.project && (
                  <span className="text-[9px] text-text-muted bg-surface-base px-1 rounded">
                    {t.project}
                  </span>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-text-muted italic pt-1">无活跃任务</div>
        )}
      </div>
    );
  }
  return null;
}

export function LoadCurveChart({ data }: LoadCurveChartProps) {
  return (
    <div className="bg-surface-elevated rounded-3xl p-8 border border-surface-border shadow-sm">
      <h4 className="text-sm font-bold text-text-base mb-6 flex items-center gap-2">
        <Activity size={16} className="text-purple-500" /> 工作负荷分布趋势
      </h4>
      <div className="h-[200px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 5, right: 0, left: -20, bottom: 0 }}
          >
            <defs>
              <linearGradient id="colorPersonalLoad" x1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={CHART_COLORS.accent} stopOpacity={0.1} />
                <stop offset="95%" stopColor={CHART_COLORS.accent} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke={CHART_COLORS.grid}
            />
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 12, fill: CHART_COLORS.muted, fontWeight: 600 }}
              dy={10}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 10, fill: CHART_COLORS.muted }}
              domain={[0, 180]}
            />
            <Tooltip
              content={<CustomAreaTooltip />}
              cursor={{ stroke: CHART_COLORS.grid, strokeWidth: 2 }}
            />
            <Area
              type="monotone"
              dataKey="score"
              stroke={CHART_COLORS.accent}
              strokeWidth={3}
              fillOpacity={1}
              fill="url(#colorPersonalLoad)"
              activeDot={{ r: 6, strokeWidth: 0, fill: CHART_COLORS.accent }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
