/**
 * 个人状态卡片：头像、本周负荷、精力状态
 */
import React from 'react';
import { BatteryCharging, BatteryWarning } from 'lucide-react';
import type { User } from '@/shared/types';

interface PersonalStats {
  weeklyLoadScore: number;
  energyStatus: 'Balanced' | 'Tight' | 'Risk';
}

interface PersonalStateCardProps {
  currentUser: User | undefined;
  personalStats: PersonalStats | null;
  getDepartmentById: (id: string) => { nameCn: string } | undefined;
  getCareerLevelById: (id: string) => { name: string } | undefined;
}

export function PersonalStateCard({
  currentUser,
  personalStats,
  getDepartmentById,
  getCareerLevelById,
}: PersonalStateCardProps) {
  return (
    <div className="bg-surface-elevated rounded-3xl p-6 border border-surface-border shadow-sm relative overflow-hidden">
      <div className="flex items-start gap-4 mb-6">
        <div className="relative">
          <div className="w-16 h-16 rounded-full bg-surface-elevated flex items-center justify-center overflow-hidden ring-4 ring-surface-base shadow-sm">
            {currentUser?.avatar ? (
              <img
                src={currentUser.avatar}
                className="w-full h-full object-cover"
                alt=""
              />
            ) : (
              <span className="text-xl font-bold text-text-muted">
                {currentUser?.name?.slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>
          {personalStats?.energyStatus === 'Risk' && (
            <div className="absolute -bottom-1 -right-1 bg-rose-500 text-white p-1 rounded-full border-2 border-white animate-pulse">
              <BatteryWarning size={12} />
            </div>
          )}
        </div>
        <div>
          <h3 className="text-xl font-bold text-text-base">
            {currentUser?.name}
          </h3>
          <p className="text-text-muted text-xs font-bold uppercase tracking-widest mt-1">
            {getDepartmentById(currentUser?.departmentId)?.nameCn} ·{' '}
            {getCareerLevelById(currentUser?.levelId)?.name ||
              currentUser?.levelId}
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <div>
          <div className="flex justify-between items-end mb-1">
            <span className="text-xs font-bold text-text-muted uppercase">
              本周工作负荷
            </span>
            <span
              className={`text-sm font-bold font-mono ${
                personalStats && personalStats.weeklyLoadScore > 85
                  ? 'text-rose-500'
                  : 'text-text-base'
              }`}
            >
              {Math.round(personalStats?.weeklyLoadScore || 0)}%
            </span>
          </div>
          <div className="w-full bg-surface-base h-2 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                personalStats && personalStats.weeklyLoadScore > 85
                  ? 'bg-rose-500'
                  : personalStats && personalStats.weeklyLoadScore > 60
                  ? 'bg-blue-500'
                  : 'bg-emerald-500'
              }`}
              style={{
                width: `${Math.min(
                  personalStats?.weeklyLoadScore || 0,
                  100
                )}%`,
              }}
            ></div>
          </div>
        </div>

        <div className="p-3 bg-surface-base rounded-xl border border-surface-border flex items-center justify-between">
          <span className="text-xs font-bold text-text-secondary flex items-center gap-2">
            <BatteryCharging size={14} /> 精力状态
          </span>
          <span
            className={`px-2 py-1 rounded text-xs font-bold border ${
              personalStats?.energyStatus === 'Risk'
                ? 'bg-rose-100 text-rose-700 border-rose-200'
                : personalStats?.energyStatus === 'Tight'
                ? 'bg-amber-100 text-amber-700 border-amber-200'
                : 'bg-emerald-100 text-emerald-700 border-emerald-200'
            }`}
          >
            {personalStats?.energyStatus === 'Risk'
              ? '透支风险'
              : personalStats?.energyStatus === 'Tight'
              ? '偏紧'
              : '平衡'}
          </span>
        </div>
      </div>
    </div>
  );
}
