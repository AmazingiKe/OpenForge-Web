// 资产聚合：把「每环节一条」的发布记录聚合成「每资产一张卡」
// 网格展示一张卡，环节（ldv/rig/mod）作为卡内变体，在详情栏切换

import type { ForgeAssetItem } from '@/shared/types/asset';

export interface ForgeAssetGroup {
  key: string;                  // projectCode/category/name 唯一键
  name: string;
  category: ForgeAssetItem['category'];
  projectCode: string;
  thumbnail: string | null;     // 取变体中第一张可用缩略图（优先 ldv，最接近成品外观）
  items: ForgeAssetItem[];      // 各环节发布记录（按环节名排序）
}

// 缩略图取用优先级：ldv（材质渲染，最接近最终外观）> 其他
const THUMBNAIL_STEP_PRIORITY = ['ldv'];

function pickThumbnail(items: ForgeAssetItem[]): string | null {
  for (const step of THUMBNAIL_STEP_PRIORITY) {
    for (const item of items) {
      if (item.pipelineStep === step && item.thumbnail) {
        return item.thumbnail;
      }
    }
  }
  for (const item of items) {
    if (item.thumbnail) {
      return item.thumbnail;
    }
  }
  return null;
}

export function groupAssets(items: ForgeAssetItem[]): ForgeAssetGroup[] {
  const map = new Map<string, ForgeAssetItem[]>();
  for (const item of items) {
    const key = `${item.projectCode}/${item.category}/${item.name}`;
    const list = map.get(key);
    if (list) {
      list.push(item);
    } else {
      map.set(key, [item]);
    }
  }

  const groups: ForgeAssetGroup[] = [];
  map.forEach((groupItems, key) => {
    const sorted = [...groupItems].sort((a, b) => a.pipelineStep.localeCompare(b.pipelineStep));
    groups.push({
      key,
      name: sorted[0].name,
      category: sorted[0].category,
      projectCode: sorted[0].projectCode,
      thumbnail: pickThumbnail(sorted),
      items: sorted,
    });
  });

  groups.sort((a, b) => a.name.localeCompare(b.name));
  return groups;
}
