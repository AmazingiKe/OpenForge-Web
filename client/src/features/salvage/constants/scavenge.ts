/**
 * 职责: 整理面板就近常量 —— 扫描深度选项 / 任务终态集合
 * 场景: DirScanPanel 消费；轮询终态与深度策略集中一份，禁止页面散落字面量
 * 可替换性: 仅 UI 文案与策略数据；DirScanDepth 字面量对齐 shared/types
 */
import type { DirScanDepth } from '@/shared/types/salvage';

/** 任务终态：进度轮询命中即停 */
export const TERMINAL_JOB_STATES = new Set<string>([
  'done',
  'partial',
  'failed',
  'dead',
  'cancelled',
]);

/** 深度选项：策略放数据，机制放渲染 */
export const DEPTH_OPTIONS: ReadonlyArray<{ value: DirScanDepth; label: string; hint: string }> = [
  { value: 'shallow', label: '浅扫', hint: '只列前几层文件夹结构 + 浅层占用，秒回（完整大小用深扫）' },
  { value: 'deep', label: '深扫', hint: '完整目录结构 + 精确大小 + 扩展名构成（网络盘较慢）' },
];
