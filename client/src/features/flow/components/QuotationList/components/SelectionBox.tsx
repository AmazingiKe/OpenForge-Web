interface SelectionBoxProps {
  /** 框选矩形坐标（container 内容坐标系），null 时不渲染 */
  box: { x1: number; y1: number; x2: number; y2: number } | null;
}

/** 鼠标拖拽框选时的视觉反馈矩形 */
export function SelectionBox({ box }: SelectionBoxProps) {
  if (!box) return null;
  return (
    <div
      className="absolute border border-blue-500 bg-blue-500/10 pointer-events-none z-50 rounded"
      style={{
        left: Math.min(box.x1, box.x2),
        top: Math.min(box.y1, box.y2),
        width: Math.abs(box.x1 - box.x2),
        height: Math.abs(box.y1 - box.y2),
      }}
    />
  );
}
