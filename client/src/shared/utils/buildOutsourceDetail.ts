/**
 * OUTSOURCE 明细创建载荷工厂
 * 职责: 单一来源构造 OutsourceDetail 创建载荷的默认形状 (唯一定义)
 * 场景: 任务创建策略 (outsourceStrategy) 与外包流水面板 (vendorPanel) 共用
 * 可替换性: OUTSOURCE 字段默认值/结构变更只改此处; 各调用方的创建机制不受影响
 */
import { generateUUID } from '@/shared/api/client';
import type { OutsourceDetail, Currency } from '@/shared/types';

/** 工厂入参: 已解析好的业务值; 缺省项由工厂补结构默认值 */
export interface OutsourceDetailSeed {
  workUnitId: string;
  semanticKindId: string;
  vendorId?: string;
  quantity?: number;
  unitPrice?: number;
  currency?: Currency;
}

export function buildOutsourceDetail(seed: OutsourceDetailSeed): OutsourceDetail {
  return {
    type: 'OUTSOURCE',
    id: generateUUID(),
    workUnitId: seed.workUnitId,
    semanticKindId: seed.semanticKindId,
    outsourceCategoryId: [], // 多分类展开交后端 expand_create, 前端创建传空
    vendorId: seed.vendorId ?? '',
    quantity: seed.quantity ?? 1,
    unitPrice: seed.unitPrice ?? 0,
    currency: seed.currency ?? 'CNY',
    isActive: true,
  };
}
