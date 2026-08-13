/**
 * 职责: Salvage providers 目录统一出口
 * 场景: 消费方仅 import from '@/features/salvage/providers'
 * 可替换性: 内部文件结构调整不影响外部引用路径
 */
export { RadarProvider, useRadar } from './RadarProvider';
export type { RadarContextValue } from './RadarProvider';

export { ArchiveProvider, useArchive } from './ArchiveProvider';
export type { ArchiveContextValue, ArchiveJobCreateInput } from './ArchiveProvider';

export { SalvageProviders } from './SalvageProviders';
