// 框选交互通用常量（唯一住所）
// 职责：承载框选机制的无量纲阈值，供各框选 hook 共享
// 场景：timeline / QuotationList 等任意拖拽框选
// 可替换性：调整手感只改此处，不动各 hook 逻辑

// 拖拽判定阈值：鼠标移动超过此像素，才从「点击」升级为「框选」
// 低于阈值视为点击，避免轻微抖动误触发框选
export const SELECTION_DRAG_THRESHOLD_PX = 4;
