/**
 * 职责: 通用格式化工具
 * 场景: 字节数 / 时长 / 时间相对显示
 * 可替换性: 纯函数，无副作用
 */
import type { ExtStat } from "@/shared/types/salvage";

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"];

export function formatBytes(bytes: number, fractionDigits = 1): string {
  if (bytes <= 0) return "0 B";
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
  const value = bytes / Math.pow(1024, exp);
  return `${value.toFixed(fractionDigits)} ${BYTE_UNITS[exp]}`;
}

export function formatDuration(seconds: number | null): string {
  if (seconds == null || seconds < 0) return "—";
  if (seconds < 60) return `${Math.round(seconds)} 秒`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} 分钟`;
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return `${h} 小时 ${m} 分`;
}

export function formatSpeed(bps: number): string {
  if (bps <= 0) return "—";
  return `${formatBytes(bps, 1)}/s`;
}

export function formatRelative(iso: string | null): string {
  if (!iso) return "—";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "—";
  const diff = Date.now() - t;
  const sec = Math.round(diff / 1000);
  // 库里可能残留坏 mtime（未来时间），负 diff 兜底显示「刚刚」而非负数秒
  if (sec < 0) return "刚刚";
  if (sec < 60) return `${sec} 秒前`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.round(hr / 24);
  if (day < 30) return `${day} 天前`;
  const mo = Math.round(day / 30);
  if (mo < 12) return `${mo} 个月前`;
  return `${Math.round(mo / 12)} 年前`;
}

export function formatPercent(numerator: number, denominator: number): string {
  if (denominator <= 0) return "0%";
  return `${((numerator / denominator) * 100).toFixed(1)}%`;
}

// 取目录构成里占用最大的前 N 个扩展名，给删除/查看决策一个直观提示；浅扫构成为空时返回 ""
export function formatTopExts(comp: Record<string, ExtStat>, top = 3): string {
  const entries = Object.entries(comp);
  if (entries.length === 0) return "";
  entries.sort((a, b) => b[1].bytes - a[1].bytes);
  return entries
    .slice(0, top)
    .map(([ext, stat]) => {
      const label = ext === "" ? "(无扩展名)" : `.${ext}`;
      return `${label} ${formatBytes(stat.bytes)}`;
    })
    .join(" · ");
}
