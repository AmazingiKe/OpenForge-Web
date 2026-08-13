import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// 职责：合并 className，自动去重 Tailwind 冲突类
// 场景：所有需要拼接 className 的通用控件 / 业务组件
// 可替换性：替换 twMerge 即可适配其他 CSS 框架；clsx 提供条件类语法
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
