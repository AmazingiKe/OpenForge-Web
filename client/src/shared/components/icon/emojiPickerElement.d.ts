/**
 * emoji-picker-element 的 JSX 声明
 * 职责：把 web component <emoji-picker> 注册进 React 19 的 IntrinsicElements
 * 场景：EmojiPickerPanel 用 JSX 写 <emoji-picker>
 * 可替换性：换库即删
 */
import type { DetailedHTMLProps, HTMLAttributes, Ref } from 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'emoji-picker': DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
        class?: string;
        ref?: Ref<HTMLElement>;
      };
    }
  }
}
