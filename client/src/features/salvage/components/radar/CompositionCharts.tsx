/**
 * 职责: 项目构成四维度可视化 —— 文件类型分布 / Top N 子目录 / size 曲线 / 目录树
 * 场景: ProjectDetail 详情页主体；数据来自 GET /projects/{id}/composition
 * 可替换性: 纯展示，输入 ProjectComposition；图表壳复用全局 EChart，配色走 chartColors 单一住所
 */
import { useMemo, type ReactNode } from "react";
import type { EChartsOption } from "echarts";
import type {
  ProjectComposition,
  CompositionTreeNode,
} from "@/shared/types/salvage";
import { EChart } from "@/shared/components/charts/EChart";
import { COMPOSITION_PALETTE, pickPaletteColor } from "@/shared/constants/chartColors";
import { formatBytes } from "@/features/salvage/utils/format";

interface Props {
  composition: ProjectComposition;
}

// echarts sunburst 节点形态
interface SunburstNode {
  name: string;
  value: number;
  children?: SunburstNode[];
}

// 无扩展名显示名
const NO_EXT_LABEL = "无扩展名";

export function CompositionCharts({ composition }: Props) {
  const fileTypeOption = useMemo<EChartsOption>(
    () => buildFileTypeOption(composition),
    [composition],
  );
  const topDirsOption = useMemo<EChartsOption>(
    () => buildTopDirsOption(composition),
    [composition],
  );
  const sizeHistoryOption = useMemo<EChartsOption>(
    () => buildSizeHistoryOption(composition),
    [composition],
  );
  const treeOption = useMemo<EChartsOption>(
    () => buildTreeOption(composition.tree),
    [composition],
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <ChartCard title="文件类型分布" subtitle="按扩展名聚合占用大小">
        <EChart option={fileTypeOption} height={340} />
      </ChartCard>
      <ChartCard title="Top 子目录占比" subtitle="占用最大的一级子目录">
        <EChart option={topDirsOption} height={340} />
      </ChartCard>
      <ChartCard title="目录树构成" subtitle="按大小下钻（点击展开）">
        <EChart option={treeOption} height={360} />
      </ChartCard>
      <ChartCard title="体积变化曲线" subtitle="历次扫描的总大小">
        <EChart option={sizeHistoryOption} height={360} />
      </ChartCard>
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="bg-surface-elevated rounded-xl border border-surface-border p-4">
      <div className="mb-2">
        <h3 className="text-sm font-semibold text-text-base">{title}</h3>
        <p className="text-[11px] text-text-muted">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

// ============ option 构建（策略）============

function buildFileTypeOption(c: ProjectComposition): EChartsOption {
  const data = c.file_types.map((b, i) => ({
    name: b.ext === "" ? NO_EXT_LABEL : `.${b.ext}`,
    value: b.bytes,
    count: b.count,
    itemStyle: { color: pickPaletteColor(i) },
  }));
  return {
    tooltip: {
      trigger: "item",
      formatter: (p: unknown) => {
        const d = p as { name: string; value: number; percent: number; data: { count: number } };
        return `${d.name}<br/>大小: ${formatBytes(d.value)} (${d.percent}%)<br/>文件: ${d.data.count.toLocaleString()}`;
      },
    },
    legend: { type: "scroll", orient: "vertical", right: 0, top: 10, bottom: 10, textStyle: { fontSize: 11 } },
    series: [
      {
        type: "pie",
        radius: ["35%", "70%"],
        center: ["40%", "50%"],
        roseType: "radius",
        itemStyle: { borderRadius: 4, borderColor: "#fff", borderWidth: 1 },
        label: { show: false },
        data,
      },
    ],
  };
}

function buildTopDirsOption(c: ProjectComposition): EChartsOption {
  // 反转使最大的在顶部（echarts y 轴 category 从下往上）
  const dirs = [...c.top_dirs].reverse();
  return {
    grid: { left: 8, right: 24, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      formatter: (params: unknown) => {
        const arr = params as Array<{ name: string; value: number; dataIndex: number }>;
        const p = arr[0];
        const dir = dirs[p.dataIndex];
        return `${p.name}<br/>大小: ${formatBytes(p.value)} (${(dir.size_basis_points / 100).toFixed(1)}%)<br/>文件: ${dir.file_count.toLocaleString()}`;
      },
    },
    xAxis: {
      type: "value",
      axisLabel: { formatter: (v: number) => formatBytes(v, 0) },
    },
    yAxis: {
      type: "category",
      data: dirs.map((d) => d.rel_path),
      axisLabel: { fontSize: 11 },
    },
    series: [
      {
        type: "bar",
        data: dirs.map((d, i) => ({
          value: d.size_bytes,
          itemStyle: { color: pickPaletteColor(dirs.length - 1 - i), borderRadius: [0, 4, 4, 0] },
        })),
        barMaxWidth: 22,
      },
    ],
  };
}

function buildSizeHistoryOption(c: ProjectComposition): EChartsOption {
  const points = c.size_history;
  return {
    grid: { left: 8, right: 16, top: 24, bottom: 24, containLabel: true },
    tooltip: {
      trigger: "axis",
      formatter: (params: unknown) => {
        const arr = params as Array<{ axisValue: string; value: number; dataIndex: number }>;
        const p = arr[0];
        const pt = points[p.dataIndex];
        return `${p.axisValue}<br/>大小: ${formatBytes(p.value)}<br/>文件: ${pt.file_count.toLocaleString()}`;
      },
    },
    xAxis: {
      type: "category",
      data: points.map((p) => formatDateShort(p.captured_at)),
      axisLabel: { fontSize: 10 },
    },
    yAxis: {
      type: "value",
      axisLabel: { formatter: (v: number) => formatBytes(v, 0) },
    },
    series: [
      {
        type: "line",
        smooth: true,
        symbolSize: 6,
        areaStyle: { opacity: 0.15 },
        lineStyle: { width: 2, color: COMPOSITION_PALETTE[0] },
        itemStyle: { color: COMPOSITION_PALETTE[0] },
        data: points.map((p) => p.size_bytes),
      },
    ],
  };
}

function buildTreeOption(tree: CompositionTreeNode | null): EChartsOption {
  const data = tree ? [treeToSunburst(tree)] : [];
  return {
    tooltip: {
      formatter: (p: unknown) => {
        const d = p as { name: string; value: number };
        return `${d.name}<br/>${formatBytes(d.value)}`;
      },
    },
    series: [
      {
        type: "sunburst",
        radius: ["12%", "92%"],
        data,
        sort: "desc",
        emphasis: { focus: "ancestor" },
        levels: sunburstLevels(),
        label: { minAngle: 8, fontSize: 10 },
        itemStyle: { borderColor: "#fff", borderWidth: 1 },
      },
    ],
  };
}

// 把目录树转成 sunburst 数据；size 为 0 的节点过滤（避免 0 角度噪点）
function treeToSunburst(node: CompositionTreeNode): SunburstNode {
  const out: SunburstNode = { name: node.name, value: node.size_bytes };
  if (node.children && node.children.length > 0) {
    const kids = node.children
      .filter((c) => c.size_bytes > 0)
      .map(treeToSunburst);
    if (kids.length > 0) {
      out.children = kids;
    }
  }
  return out;
}

// sunburst 各层样式：根透明，外层按调色板着色
function sunburstLevels() {
  return [
    {},
    { itemStyle: { color: COMPOSITION_PALETTE[0] } },
    {},
    {},
  ];
}

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}
