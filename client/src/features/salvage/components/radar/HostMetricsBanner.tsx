/**
 * 职责: 项目盘主机实时监控横幅 —— 顶置雷达页，让用户不进 TrueNAS 也能看 CPU/内存/存储/网络
 * 场景: ProjectRadar 顶部第一屏
 * 可替换性: 数据走 props，当前 Phase 1 由父级注入 mock；Phase 2 接 salvage_service SSE 实时流
 */
import { useMemo, type ReactNode } from 'react';
import { Cpu, MemoryStick, HardDrive, Network } from 'lucide-react';
import type { EChartsCoreOption } from 'echarts/core';
import { useECharts } from '@/shared/hooks/useECharts';
import { formatBytes } from '@/features/salvage/utils/format';

// ==================== 数据契约 ====================

export interface HostCpuMetrics {
  usagePercent: number;        // 0-100
  temperatureC: number;        // 摄氏度
  cores: number;
  threads: number;
  model: string;
}

export interface HostMemoryMetrics {
  totalBytes: number;
  freeBytes: number;
  zfsCacheBytes: number;
  servicesBytes: number;
}

export interface HostPoolMetrics {
  name: string;
  usedPercent: number;         // 0-100
  freeBytes: number;
  totalBytes: number;
  diskCount: number;
  online: boolean;
}

export interface HostNetworkMetrics {
  iface: string;
  rxBps: number;               // 当前接收速率
  txBps: number;               // 当前发送速率
  /** 最近 N 秒采样（用于 sparkline，按时间正序） */
  rxHistory: number[];
  txHistory: number[];
  linkUp: boolean;
}

export interface HostMetrics {
  host: string;                // 显示用，例如 "truenas.example.com"
  cpu: HostCpuMetrics;
  memory: HostMemoryMetrics;
  pool: HostPoolMetrics;
  network: HostNetworkMetrics;
}

// ==================== 主容器 ====================

interface HostMetricsBannerProps {
  metrics: HostMetrics;
  /** 是否实时连接中（连接断开时整体置灰提示） */
  connected?: boolean;
}

export function HostMetricsBanner({ metrics, connected = true }: HostMetricsBannerProps) {
  return (
    <div className="mb-6 rounded-xl border border-surface-border bg-surface-elevated p-4">
      {/* 标题条 */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 ">
          <div className="w-2 h-2 rounded-full bg-success animate-pulse" style={{ opacity: connected ? 1 : 0.3 }} />
          <span className="font-bold ">项目NAS监控面板</span>
          <span className="text-[11px] text-text-muted">项目盘: {metrics.host}</span>
        </div>
        <span className="text-[10px] uppercase text-text-muted tracking-wider">
          {connected ? 'TrueNAS · live' : 'disconnected'}
        </span>
      </div>

      {/* 4 卡片网格 */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <CpuCard data={metrics.cpu} />
        <MemoryCard data={metrics.memory} />
        <PoolCard data={metrics.pool} />
        <NetworkCard data={metrics.network} />
      </div>
    </div>
  );
}

// ==================== CPU 卡 ====================

function CpuCard({ data }: { data: HostCpuMetrics }) {
  const option = useMemo<EChartsCoreOption>(() => ({
    series: [{
      type: 'gauge',
      startAngle: 200,
      endAngle: -20,
      min: 0,
      max: 100,
      radius: '95%',
      center: ['50%', '62%'],
      progress: {
        show: true,
        width: 10,
        itemStyle: { color: '#295E73' },
      },
      axisLine: {
        lineStyle: { width: 10, color: [[1, '#C1D6D9']] },
      },
      pointer: { show: false },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { show: false },
      anchor: { show: false },
      title: { show: false },
      detail: {
        valueAnimation: true,
        offsetCenter: [0, '-5%'],
        fontSize: 22,
        fontWeight: 700,
        color: '#012326',
        formatter: (val: number) => `${val.toFixed(1)}%`,
      },
      data: [{ value: data.usagePercent }],
    }],
  }), [data.usagePercent]);

  const chartRef = useECharts(option, [data.usagePercent]);

  return (
    <Card icon={<Cpu size={14} />} title="CPU" subtitle={`${data.cores}C / ${data.threads}T`}>
      <div ref={chartRef} className="w-full h-[120px]" />
      <div className="mt-1 flex items-center justify-between text-[11px]">
        <span className="text-text-muted truncate" title={data.model}>{data.model}</span>
        <span className="font-mono text-warning">{data.temperatureC}°C</span>
      </div>
    </Card>
  );
}

// ==================== 内存卡 ====================

function MemoryCard({ data }: { data: HostMemoryMetrics }) {
  const usedBytes = data.totalBytes - data.freeBytes;
  const usedPercent = (usedBytes / data.totalBytes) * 100;

  const option = useMemo<EChartsCoreOption>(() => ({
    tooltip: {
      trigger: 'item',
      formatter: (p: { name: string; value: number; percent: number }) =>
        `${p.name}<br/>${formatBytes(p.value)} (${p.percent}%)`,
    },
    series: [{
      type: 'pie',
      radius: ['62%', '85%'],
      center: ['50%', '52%'],
      avoidLabelOverlap: false,
      label: { show: false },
      labelLine: { show: false },
      data: [
        { value: data.freeBytes, name: 'Free', itemStyle: { color: '#7EADBF' } },
        { value: data.zfsCacheBytes, name: 'ZFS Cache', itemStyle: { color: '#b88a2c' } },
        { value: data.servicesBytes, name: 'Services', itemStyle: { color: '#4a8f5e' } },
      ],
    }],
    graphic: [{
      type: 'text',
      left: 'center',
      top: '42%',
      style: {
        text: `${(data.totalBytes / 1024 ** 3).toFixed(1)} GiB`,
        fontSize: 16,
        fontWeight: 700,
        fill: '#012326',
        textAlign: 'center',
      },
    }, {
      type: 'text',
      left: 'center',
      top: '60%',
      style: {
        text: `${usedPercent.toFixed(0)}% used`,
        fontSize: 10,
        fill: '#6B7C85',
        textAlign: 'center',
      },
    }],
  }), [data.freeBytes, data.zfsCacheBytes, data.servicesBytes, data.totalBytes, usedPercent]);

  const chartRef = useECharts(option, [data.freeBytes, data.zfsCacheBytes, data.servicesBytes]);

  return (
    <Card icon={<MemoryStick size={14} />} title="内存" subtitle="ECC">
      <div ref={chartRef} className="w-full h-[120px]" />
      <div className="mt-1 flex items-center justify-between text-[10px]">
        <LegendDot color="#7EADBF" label={`Free ${(data.freeBytes / 1024 ** 3).toFixed(1)}G`} />
        <LegendDot color="#b88a2c" label={`Cache ${(data.zfsCacheBytes / 1024 ** 3).toFixed(1)}G`} />
        <LegendDot color="#4a8f5e" label={`Svc ${(data.servicesBytes / 1024 ** 3).toFixed(1)}G`} />
      </div>
    </Card>
  );
}

// ==================== 存储池卡 ====================

function PoolCard({ data }: { data: HostPoolMetrics }) {
  const barColor =
    data.usedPercent >= 90 ? '#BF463B'
    : data.usedPercent >= 70 ? '#b88a2c'
    : '#4a8f5e';

  const option = useMemo<EChartsCoreOption>(() => ({
    grid: { left: 0, right: 0, top: 24, bottom: 0, containLabel: false },
    xAxis: { type: 'value', max: 100, show: false },
    yAxis: { type: 'category', data: [''], show: false },
    series: [
      {
        type: 'bar',
        stack: 'pool',
        data: [data.usedPercent],
        barWidth: 18,
        itemStyle: { color: barColor, borderRadius: [4, 0, 0, 4] },
        label: {
          show: true,
          position: 'insideLeft',
          formatter: `${data.usedPercent.toFixed(0)}% 已用`,
          color: '#fff',
          fontSize: 11,
          fontWeight: 600,
        },
      },
      {
        type: 'bar',
        stack: 'pool',
        data: [100 - data.usedPercent],
        barWidth: 18,
        itemStyle: { color: '#C1D6D9', borderRadius: [0, 4, 4, 0] },
      },
    ],
  }), [data.usedPercent, barColor]);

  const chartRef = useECharts(option, [data.usedPercent]);

  return (
    <Card
      icon={<HardDrive size={14} />}
      title={`池 · ${data.name}`}
      subtitle={data.online ? '在线' : '离线'}
      subtitleColor={data.online ? 'text-success' : 'text-danger'}
    >
      <div ref={chartRef} className="w-full h-[60px]" />
      <div className="mt-2 grid grid-cols-3 gap-1 text-center">
        <Metric label="可用" value={formatBytes(data.freeBytes)} />
        <Metric label="总容量" value={formatBytes(data.totalBytes)} />
        <Metric label="磁盘数" value={String(data.diskCount)} />
      </div>
    </Card>
  );
}

// ==================== 网络卡 ====================

function NetworkCard({ data }: { data: HostNetworkMetrics }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const x = data.rxHistory.map((_, i) => i);
    return {
      grid: { left: 0, right: 0, top: 8, bottom: 0 },
      xAxis: { type: 'category', data: x, show: false },
      yAxis: { type: 'value', show: false },
      tooltip: {
        trigger: 'axis',
        formatter: (params: Array<{ seriesName: string; value: number }>) =>
          params.map(p => `${p.seriesName}: ${formatBps(p.value)}`).join('<br/>'),
      },
      series: [
        {
          name: '接收',
          type: 'line',
          data: data.rxHistory,
          smooth: true,
          showSymbol: false,
          lineStyle: { color: '#295E73', width: 1.5 },
          areaStyle: { color: 'rgba(41, 94, 115, 0.18)' },
        },
        {
          name: '发送',
          type: 'line',
          data: data.txHistory,
          smooth: true,
          showSymbol: false,
          lineStyle: { color: '#b88a2c', width: 1.5 },
          areaStyle: { color: 'rgba(184, 138, 44, 0.18)' },
        },
      ],
    };
  }, [data.rxHistory, data.txHistory]);

  const chartRef = useECharts(option, [data.rxHistory, data.txHistory]);

  return (
    <Card
      icon={<Network size={14} />}
      title={`网络 · ${data.iface}`}
      subtitle={data.linkUp ? 'LINK UP' : 'LINK DOWN'}
      subtitleColor={data.linkUp ? 'text-success' : 'text-danger'}
    >
      <div ref={chartRef} className="w-full h-[60px]" />
      <div className="mt-2 grid grid-cols-2 gap-2 text-center">
        <Metric label="↓ 接收" value={formatBps(data.rxBps)} valueColor="text-primary" />
        <Metric label="↑ 发送" value={formatBps(data.txBps)} valueColor="text-warning" />
      </div>
    </Card>
  );
}

// ==================== 通用子件 ====================

function Card({
  icon,
  title,
  subtitle,
  subtitleColor,
  children,
}: {
  icon: ReactNode;
  title: string;
  subtitle?: string;
  subtitleColor?: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-surface-border bg-surface-base p-3">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5 text-text-base">
          {icon}
          <span className="text-xs font-semibold">{title}</span>
        </div>
        {subtitle && (
          <span className={`text-[10px] uppercase tracking-wider ${subtitleColor ?? 'text-text-muted'}`}>
            {subtitle}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

function Metric({
  label,
  value,
  valueColor,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <div>
      <div className="text-[9px] uppercase text-text-muted">{label}</div>
      <div className={`text-xs font-mono font-semibold ${valueColor ?? 'text-text-base'}`}>{value}</div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1 text-text-muted">
      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

// 网络速率格式化：bps → KB/s / MB/s
function formatBps(bps: number): string {
  if (bps < 1024) return `${bps.toFixed(0)} B/s`;
  if (bps < 1024 ** 2) return `${(bps / 1024).toFixed(1)} KB/s`;
  if (bps < 1024 ** 3) return `${(bps / 1024 ** 2).toFixed(1)} MB/s`;
  return `${(bps / 1024 ** 3).toFixed(2)} GB/s`;
}
