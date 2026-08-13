import React, { useMemo } from 'react';
import { Project, WorkUnitView, User } from '@/shared/types';
import { Activity, Users, Clock, AlertCircle, TrendingUp, CheckCircle2, BarChart3, PieChart } from 'lucide-react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import { CHART_COLORS } from '@/shared/constants/chartColors';

interface DashboardProps {
  workUnitViews: WorkUnitView[];
  users: User[];
  projects: Project[];
}

export const Dashboard: React.FC<DashboardProps> = ({ workUnitViews, users, projects }) => {
  const stats = useMemo(() => {
    const activeProjects = projects.filter(p => p.isActive);
    const totalActiveTasks = workUnitViews.filter(v => v.unit.statusId !== 'Delivered' && v.unit.statusId !== 'OnHold').length;
    const completedTasks = workUnitViews.filter(v => v.unit.statusId === 'Delivered').length;
    const completionRate = workUnitViews.length > 0 ? Math.round((completedTasks / workUnitViews.length) * 100) : 0;
    
    return {
      activeProjectCount: activeProjects.length,
      totalActiveTasks,
      completionRate,
      totalMembers: users.length,
      archivedCount: projects.filter(p => !p.isActive).length
    };
  }, [workUnitViews, users, projects]);

  const chartData = useMemo(() => {
    const projectStats = projects.filter(p => p.isActive).map(p => {
      const pTasks = workUnitViews.filter(v => v.unit.projectId === p.id);
      const completed = pTasks.filter(v => v.unit.statusId === 'Delivered').length;
      return {
        name: p.code,
        tasks: pTasks.length,
        completed: completed,
        completion: pTasks.length > 0 ? Math.round((completed / pTasks.length) * 100) : 0
      };
    }).sort((a, b) => b.tasks - a.tasks).slice(0, 6);
    return projectStats;
  }, [workUnitViews, projects]);

  return (
    <div className="flex-1 flex flex-col bg-surface-base overflow-y-auto custom-scrollbar scroll-smooth min-h-0">
      {/* Refined Header with Glassmorphism */}
      <div className="px-10 pt-12 pb-10 border-b border-surface-border/50 bg-surface-elevated/70 backdrop-blur-3xl sticky top-0 z-30 shadow-[0_1px_40px_-10px_rgba(0,0,0,0.02)]">
        <div className="flex justify-between items-center max-w-[1600px] mx-auto">
          <div className="flex items-center gap-6">
            <div className="w-14 h-14 rounded-[1.5rem] bg-indigo-600 flex items-center justify-center text-white shadow-2xl shadow-indigo-100 group cursor-pointer hover:rotate-3 transition-all">
              <Activity size={28} strokeWidth={2.5} className="group-hover:scale-110 transition-transform" />
            </div>
            <div>
              <h2 className="text-4xl font-[1000] text-text-base tracking-tighter leading-none">制作概览 <span className="text-indigo-600 opacity-90">Forge Flow</span></h2>
              <div className="flex items-center gap-3 mt-4 ml-0.5">
                 <div className="flex -space-x-2">
                    {users.slice(0, 4).map((u, i) => (
                      <div key={i} className="w-5 h-5 rounded-full border-2 border-surface-elevated bg-surface-base overflow-hidden shadow-sm flex items-center justify-center">
                        {u.avatar ? (
                          <img src={u.avatar} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-[8px] font-bold text-text-muted">{u.name?.slice(0, 1).toUpperCase()}</span>
                        )}
                      </div>
                    ))}
                    {users.length > 4 && <div className="w-5 h-5 rounded-full border-2 border-surface-elevated bg-primary-dark flex items-center justify-center text-[8px] font-black text-text-inverse">+{users.length - 4}</div>}
                 </div>
                 <p className="text-text-muted text-[11px] font-black uppercase tracking-[0.25em]">Production Intelligence & Resource Health</p>
              </div>
            </div>
          </div>
          <div className="hidden lg:flex items-center gap-12">
             <div className="text-right">
                <div className="text-[10px] font-black text-text-muted uppercase tracking-[0.2em] mb-1.5">活跃节点</div>
                <div className="text-2xl font-[1000] text-text-base font-mono tracking-tighter leading-none">{(workUnitViews.length / 100).toFixed(1)}k <span className="text-xs text-emerald-500 font-black ml-1.5 opacity-80">+2.4%</span></div>
             </div>
             <div className="w-px h-12 bg-neutral-pale opacity-50"></div>
             <div className="text-right">
                <div className="text-[10px] font-black text-text-muted uppercase tracking-[0.2em] mb-1.5">周交付量</div>
                <div className="text-2xl font-[1000] text-text-base font-mono tracking-tighter leading-none">482 <span className="text-xs text-emerald-500 font-black ml-1.5 opacity-80">↑12</span></div>
             </div>
          </div>
        </div>
      </div>

      <div className="p-10 lg:p-14 max-w-[1600px] mx-auto w-full space-y-14 animate-in fade-in duration-1000">
        {/* Modern KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-12">
          <div className="bg-surface-elevated p-10 rounded-[3rem] border border-surface-border shadow-[0_25px_60px_-25px_rgba(0,0,0,0.06)] group hover:border-indigo-100 hover:shadow-[0_45px_100px_-30px_rgba(0,0,0,0.12)] transition-all duration-700 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-1000"></div>
            <div className="flex justify-between items-start mb-10">
              <span className="text-[11px] font-black text-text-muted uppercase tracking-[0.3em]">活跃项目资产</span>
              <div className="p-3.5 bg-blue-50 text-blue-600 rounded-[1.25rem] group-hover:bg-blue-600 group-hover:text-white group-hover:rotate-6 transition-all duration-500 shadow-sm border border-blue-100/50"><BarChart3 size={26} strokeWidth={2.5} /></div>
            </div>
            <div className="text-6xl font-[1000] text-text-base tracking-[-0.05em] leading-none mb-6">{stats.activeProjectCount}</div>
            <div className="flex items-center gap-3">
               <div className="px-3 py-1.5 rounded-xl bg-blue-50 text-[10px] font-black text-blue-600 uppercase tracking-[0.2em] border border-blue-100/50">Active Projects</div>
               <span className="text-[10px] text-slate-400 font-black ml-auto uppercase tracking-widest">{stats.archivedCount} 历史存量</span>
            </div>
          </div>

          <div className="bg-surface-elevated p-10 rounded-[3rem] border border-surface-border shadow-[0_25px_60px_-25px_rgba(0,0,0,0.06)] group hover:border-orange-100 hover:shadow-[0_45px_100px_-30px_rgba(0,0,0,0.12)] transition-all duration-700 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-orange-500/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-1000"></div>
            <div className="flex justify-between items-start mb-10">
              <span className="text-[11px] font-black text-text-muted uppercase tracking-[0.3em]">待办生产任务</span>
              <div className="p-3.5 bg-orange-50 text-orange-600 rounded-[1.25rem] group-hover:bg-orange-600 group-hover:text-white group-hover:-rotate-6 transition-all duration-500 shadow-sm border border-orange-100/50"><Clock size={26} strokeWidth={2.5} /></div>
            </div>
            <div className="text-6xl font-[1000] text-text-base tracking-[-0.05em] leading-none mb-6">{stats.totalActiveTasks}</div>
            <div className="flex items-center gap-3">
               <div className="px-3 py-1.5 rounded-xl bg-orange-50 text-[10px] font-black text-orange-600 uppercase tracking-[0.2em] border border-orange-100/50">Pending Units</div>
               <div className="ml-auto flex h-2.5 w-2.5 rounded-full bg-orange-400 animate-pulse shadow-[0_0_10px_rgba(251,146,60,0.6)]"></div>
            </div>
          </div>

          <div className="bg-surface-elevated p-10 rounded-[3rem] border border-surface-border shadow-[0_25px_60px_-25px_rgba(0,0,0,0.06)] group hover:border-emerald-100 hover:shadow-[0_45px_100px_-30px_rgba(0,0,0,0.12)] transition-all duration-700 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-emerald-500/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-1000"></div>
            <div className="flex justify-between items-start mb-10">
              <span className="text-[11px] font-black text-text-muted uppercase tracking-[0.3em]">全局交付水位</span>
              <div className="p-3.5 bg-emerald-50 text-emerald-600 rounded-[1.25rem] group-hover:bg-emerald-600 group-hover:text-white group-hover:rotate-6 transition-all duration-500 shadow-sm border border-emerald-100/50"><CheckCircle2 size={26} strokeWidth={2.5} /></div>
            </div>
            <div className="flex items-baseline gap-4 mb-6">
               <div className="text-6xl font-[1000] text-text-base tracking-[-0.05em] leading-none">{stats.completionRate}%</div>
               <div className="flex items-center gap-1.5 text-emerald-500 font-black text-sm">
                  <TrendingUp size={16} strokeWidth={3} />
                  <span>+4.2%</span>
               </div>
            </div>
            <div className="w-full bg-neutral-light h-3 rounded-full overflow-hidden p-0.5 shadow-inner border border-surface-border/50">
                <div className="bg-gradient-to-r from-emerald-400 to-emerald-500 h-full rounded-full shadow-[0_0_20px_rgba(16,185,129,0.5)] transition-all duration-1000 ease-out" style={{ width: `${stats.completionRate}%` }}></div>
            </div>
          </div>

          <div className="bg-surface-elevated p-10 rounded-[3rem] border border-surface-border shadow-[0_25px_60px_-25px_rgba(0,0,0,0.06)] group hover:border-purple-100 hover:shadow-[0_45px_100px_-30px_rgba(0,0,0,0.12)] transition-all duration-700 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-purple-500/5 rounded-full -mr-16 -mt-16 group-hover:scale-150 transition-transform duration-1000"></div>
            <div className="flex justify-between items-start mb-10">
              <span className="text-[11px] font-black text-text-muted uppercase tracking-[0.3em]">制作资源矩阵</span>
              <div className="p-3.5 bg-purple-50 text-purple-600 rounded-[1.25rem] group-hover:bg-purple-600 group-hover:text-white group-hover:-rotate-6 transition-all duration-500 shadow-sm border border-purple-100/50"><Users size={26} strokeWidth={2.5} /></div>
            </div>
            <div className="text-6xl font-[1000] text-text-base tracking-[-0.05em] leading-none mb-6">{stats.totalMembers}</div>
            <div className="flex items-center gap-4">
               <div className="px-3 py-1.5 rounded-xl bg-purple-50 text-[10px] font-black text-purple-600 uppercase tracking-[0.2em] border border-purple-100/50">Active Resources</div>
               <div className="flex -space-x-2.5 ml-auto">
                  {users.slice(4, 8).map((u, i) => (
                    <div key={i} className="w-6 h-6 rounded-full border-2 border-surface-elevated bg-neutral-light overflow-hidden shadow-sm flex items-center justify-center">
                      {u.avatar ? (
                        <img src={u.avatar} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-[10px] font-bold text-text-muted">{u.name?.slice(0, 1).toUpperCase()}</span>
                      )}
                    </div>
                  ))}
               </div>
            </div>
          </div>
        </div>

        {/* Charts & Advanced Intelligence */}
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-14">
           {/* Left: Enhanced Load Chart (3/5) */}
           <div className="xl:col-span-3 bg-surface-elevated p-12 rounded-[3.5rem] border border-surface-border shadow-[0_30px_80px_-30px_rgba(0,0,0,0.04)] flex flex-col min-h-[600px] relative group overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-transparent via-indigo-500 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-1000"></div>
              <div className="flex justify-between items-start mb-16">
                <div>
                  <h3 className="font-[1000] text-text-base text-3xl tracking-tighter">核心项目产能负载分析</h3>
                  <p className="text-text-muted text-[11px] font-black uppercase tracking-[0.4em] mt-3 ml-0.5">Asset Intelligence & Velocity Metrics</p>
                </div>
                <div className="flex gap-4">
                   <div className="flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-surface-base border border-surface-border shadow-inner">
                      <div className="w-2.5 h-2.5 rounded-full bg-indigo-500 shadow-[0_0_10px_rgba(99,102,241,0.6)]"></div>
                      <span className="text-[11px] font-black text-text-secondary uppercase tracking-widest">Total Assets</span>
                   </div>
                   <div className="flex items-center gap-3 px-5 py-2.5 rounded-2xl bg-surface-base border border-surface-border shadow-inner">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.6)]"></div>
                      <span className="text-[11px] font-black text-text-secondary uppercase tracking-widest">Delivered</span>
                   </div>
                </div>
              </div>
              <div className="flex-1 w-full min-h-[400px]">
                 <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                       <defs>
                          <linearGradient id="colorTasks" x1="0" x2="0" y2="1">
                             <stop offset="5%" stopColor={CHART_COLORS.tasks} stopOpacity={0.4}/>
                             <stop offset="95%" stopColor={CHART_COLORS.tasks} stopOpacity={0}/>
                          </linearGradient>
                          <linearGradient id="colorComp" x1="0" x2="0" y2="1">
                             <stop offset="5%" stopColor={CHART_COLORS.completed} stopOpacity={0.4}/>
                             <stop offset="95%" stopColor={CHART_COLORS.completed} stopOpacity={0}/>
                          </linearGradient>
                       </defs>
                       <CartesianGrid strokeDasharray="6 6" vertical={false} stroke={CHART_COLORS.grid} />
                       <XAxis
                          dataKey="name"
                          axisLine={false}
                          tickLine={false}
                          tick={{fill: CHART_COLORS.muted, fontSize: 12, fontWeight: 900, letterSpacing: '0.1em'}}
                          dy={20}
                       />
                       <YAxis
                          axisLine={false}
                          tickLine={false}
                          tick={{fill: CHART_COLORS.muted, fontSize: 12, fontWeight: 900}}
                       />
                       <Tooltip
                          contentStyle={{borderRadius: '28px', border: 'none', boxShadow: '0 40px 120px rgba(0,0,0,0.18)', padding: '24px', background: 'rgba(255,255,255,0.98)', backdropFilter: 'blur(30px)', borderLeft: `6px solid ${CHART_COLORS.tasks}`}}
                          itemStyle={{fontSize: '14px', fontWeight: '1000', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '8px'}}
                          cursor={{stroke: '#e2e8f0', strokeWidth: 3}}
                       />
                       <Area type="monotone" dataKey="tasks" name="Gross Load" stroke={CHART_COLORS.tasks} strokeWidth={8} fillOpacity={1} fill="url(#colorTasks)" />
                       <Area type="monotone" dataKey="completed" name="Throughput" stroke={CHART_COLORS.completed} strokeWidth={8} fillOpacity={1} fill="url(#colorComp)" />
                    </AreaChart>
                 </ResponsiveContainer>
              </div>
           </div>

           {/* Right: AI Prediction Section (2/5) */}
           <div className="xl:col-span-2 space-y-12 flex flex-col text-white">
              <div className="bg-slate-950 p-12 rounded-[3.5rem] border border-slate-800 shadow-2xl flex-1 relative group overflow-hidden">
                 <div className="absolute top-0 right-0 w-80 h-80 bg-indigo-500/15 rounded-full -mr-40 -mt-40 group-hover:scale-150 transition-transform duration-1000"></div>
                 <div className="flex items-center gap-5 mb-14">
                    <div className="w-14 h-14 rounded-[1.25rem] bg-indigo-500 flex items-center justify-center shadow-2xl shadow-indigo-500/30 group-hover:scale-110 transition-transform"><TrendingUp size={28} strokeWidth={2.5} /></div>
                    <div>
                       <h3 className="font-[1000] text-2xl tracking-tight leading-none">生产效能预测</h3>
                       <p className="text-slate-500 text-[11px] font-black uppercase tracking-[0.3em] mt-3">Predictive Performance Model</p>
                    </div>
                 </div>

                 <div className="space-y-10">
                    {chartData.slice(0, 3).map((p, idx) => (
                      <div key={idx} className="group/item">
                         <div className="flex justify-between mb-4 items-end">
                            <div>
                               <span className="text-[10px] font-black text-slate-500 uppercase tracking-[0.3em] mb-2 block">System Node: {p.name}</span>
                               <span className="text-base font-[900] text-white group-hover/item:text-indigo-400 transition-colors">交付进度预测</span>
                            </div>
                            <span className="text-xl font-black font-mono text-indigo-400">{p.completion}%</span>
                         </div>
                         <div className="w-full bg-slate-900 h-5 rounded-2xl overflow-hidden p-1 shadow-inner border border-slate-800/50 relative">
                            <div 
                               className="bg-gradient-to-r from-indigo-500 to-emerald-400 h-full rounded-[0.6rem] transition-all duration-1000 group-hover/item:shadow-[0_0_25px_rgba(99,102,241,0.8)] relative z-10" 
                               style={{ width: `${p.completion}%` }}
                            ></div>
                         </div>
                      </div>
                    ))}
                 </div>

                 <div className="mt-16 p-8 bg-slate-900/80 rounded-[2rem] border border-slate-800/50 relative overflow-hidden group/ai shadow-2xl shadow-black/50">
                    <div className="absolute top-0 left-0 w-1.5 h-full bg-indigo-500 shadow-[0_0_15px_rgba(99,102,241,0.8)]"></div>
                    <div className="flex items-start gap-5">
                       <AlertCircle size={22} className="text-indigo-400 shrink-0 mt-1 shadow-sm" />
                       <div className="text-sm leading-relaxed font-black text-slate-300 italic tracking-tight">
                          "Forge AI Intelligence: 基于目前资源吞吐模型，建议优先释放 {chartData[0]?.name || 'HOK'} 项目的后期合成资源。检测到 HOK 项目进入 75% 水位，合理回收资源可规避后续排期冲突。"
                       </div>
                    </div>
                 </div>
              </div>

              <div className="bg-gradient-to-br from-indigo-600 via-indigo-600 to-indigo-800 p-10 rounded-[3.5rem] shadow-2xl shadow-indigo-200 text-white flex items-center justify-between group cursor-pointer hover:-translate-y-2 transition-all duration-500 border border-indigo-400/20 relative overflow-hidden">
                 <div className="relative z-10">
                    <h4 className="font-[1000] text-2xl tracking-tighter mb-2 leading-none">导出全域生产周报</h4>
                    <p className="text-indigo-200 text-[11px] font-black uppercase tracking-[0.3em] opacity-80">Full Analytics Suite (PDF/XLSX)</p>
                 </div>
                 <div className="relative z-10 w-16 h-16 rounded-[1.5rem] bg-white/15 backdrop-blur-md flex items-center justify-center group-hover:bg-white group-hover:text-indigo-600 transition-all duration-500 shadow-2xl border border-white/20">
                    <PieChart size={32} strokeWidth={2.5} />
                 </div>
              </div>
           </div>
        </div>
      </div>
    </div>
  );
};