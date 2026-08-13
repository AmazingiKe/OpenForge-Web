// 矩形 AABB 命中判定（纯函数，无副作用，无 React）
// 职责：判定框选矩形与目标矩形是否相交（机制）
// 场景：框选命中检测；调用方保证 box 与 target 处于同一坐标系
// 可替换性：垂直容差由调用方注入（策略），机制不写死任何业务量

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

// 判定框选矩形 box 是否命中目标 target。
// verticalTolerance：在垂直方向放宽 target 的命中区，用于补偿「行内边距盲区」
//   —— 让框碰到目标附近的行槽即算命中，而非必须压住目标实体。
export function rectsIntersect(box: Rect, target: Rect, verticalTolerance: number): boolean {
  const expandedTop = target.top - verticalTolerance;
  const expandedBottom = target.bottom + verticalTolerance;

  // 任一轴完全分离即不相交（快速失败）
  if (box.right < target.left) return false;
  if (box.left > target.right) return false;
  if (box.bottom < expandedTop) return false;
  if (box.top > expandedBottom) return false;
  return true;
}
