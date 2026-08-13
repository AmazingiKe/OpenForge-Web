/**
 * EmojiPickerPanel
 * 职责：emoji-picker-element（web component）的 React 薄封装 + 中文 data/i18n 注入
 * 场景：被 EmojiPickerField 懒加载；支持中文搜索（emojibase CLDR zh 词库）
 * 可替换性：换 emoji 库只动本文件；对外仅暴露 onPick(emoji)
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import 'emoji-picker-element';
import zhI18n from 'emoji-picker-element/i18n/zh_CN.js';
import zhDataUrl from 'emoji-picker-element-data/zh/cldr/data.json?url';

// emoji-picker-element 实例上需经 property 设置的复杂字段（不能走 attribute）
type EmojiPickerElement = HTMLElement & {
  locale: string;
  dataSource: string;
  i18n: typeof zhI18n;
};

interface EmojiPickerPanelProps {
  onPick: (emoji: string) => void;
}

export default function EmojiPickerPanel({ onPick }: EmojiPickerPanelProps) {
  const ref = useRef<HTMLElement>(null);
  // onPick 每次渲染可能变，用 ref 锁住最新值，保证 effect 只跑一次（不重复拉 data）
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;

  useEffect(() => {
    const picker = ref.current as EmojiPickerElement | null;
    if (!picker) return;
    // 注入中文：CLDR 中文词库做搜索 + 简体中文 UI 文案
    picker.locale = 'zh';
    picker.dataSource = zhDataUrl;
    picker.i18n = zhI18n;

    // 让分类栏(nav)可横向滚动：库未暴露 ::part，经 shadowRoot 注入官方支持的 <style>
    // grid(均分挤、点不准) → flex + 固定按钮宽 + overflow-x；隐藏滚动条，改用滚轮驱动
    const root = picker.shadowRoot;
    if (root && !root.querySelector('style[data-nav-scroll]')) {
      const style = document.createElement('style');
      style.dataset.navScroll = '';
      style.textContent = `
        .nav {
          display: flex !important;
          overflow-x: auto !important;
          overflow-y: hidden !important;
          justify-content: flex-start !important;
          scrollbar-width: none;
          border-bottom: 1px solid var(--border-color);
        }
        .nav::-webkit-scrollbar { display: none; }
        .nav-button { flex: 0 0 auto !important; width: 2.75rem !important; }
        /* 原 indicator 按均分定位、且不跟 nav 滚动，flex 布局下必错位 → 隐藏 */
        .indicator-wrapper { display: none !important; }
        /* 改用激活分类按钮背景高亮，随 nav 滚动跟随，永远对得上选中项 */
        .nav-button[aria-selected="true"] { background: #e2e8f0 !important; border-radius: 8px; }
      `;
      root.appendChild(style);
    }

    // 悬停分类栏时，垂直滚轮 → 横向滚动（wheel 穿透 shadow 边界冒泡到 host）
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      const nav = event
        .composedPath()
        .find((el): el is HTMLElement => el instanceof HTMLElement && el.classList.contains('nav'));
      if (!nav) return;
      event.preventDefault();
      nav.scrollLeft += event.deltaY;
    };
    picker.addEventListener('wheel', onWheel, { passive: false });

    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ unicode?: string }>).detail;
      if (detail?.unicode) onPickRef.current(detail.unicode);
    };
    picker.addEventListener('emoji-click', handler);
    return () => {
      picker.removeEventListener('wheel', onWheel);
      picker.removeEventListener('emoji-click', handler);
    };
  }, []);

  // 320 宽 + 分类按钮固定 2.75rem×10 必然溢出 → 触发横向滑轨；图标恢复正常大小点得准
  const pickerStyle = {
    width: '320px',
    height: '380px',
    '--emoji-size': '1.25rem',
    '--category-emoji-size': '1.25rem',
    '--num-columns': 8,
  } as CSSProperties;

  return <emoji-picker ref={ref} class="light" style={pickerStyle} />;
}
