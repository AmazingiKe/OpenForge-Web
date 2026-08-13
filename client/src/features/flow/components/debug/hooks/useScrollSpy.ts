import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * 职责：在指定滚动容器内追踪当前可视的锚点 section，返回其 id。
 * 场景：DebugPanel 左侧大纲高亮跟随右侧文档滚动。
 * 可替换性：纯机制，不依赖具体业务；root 容器与 id 列表由调用方注入。
 */
export const useScrollSpy = (
  scrollRef: RefObject<HTMLElement | null>,
  ids: string[],
): string => {
  const [activeId, setActiveId] = useState('');
  // 用 ref 兜住最新 ids，避免 observer 因数组身份变化反复重建
  const idsRef = useRef(ids);
  idsRef.current = ids;

  useEffect(() => {
    const root = scrollRef.current;
    if (!root) {
      return;
    }

    const visible = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            visible.set(entry.target.id, entry.intersectionRatio);
          } else {
            visible.delete(entry.target.id);
          }
        });
        // 命中多个时取「在 ids 顺序中最靠前」的可视项，滚动方向无歧义
        let nextId = '';
        for (const id of idsRef.current) {
          if (visible.has(id)) {
            nextId = id;
            break;
          }
        }
        if (nextId) {
          setActiveId(nextId);
        }
      },
      {
        root,
        // 顶部留 buffer：section 进入容器上 1/3 即视为激活
        rootMargin: '0px 0px -66% 0px',
        threshold: [0, 1],
      },
    );

    const nodes = ids
      .map((id) => root.querySelector(`#${CSS.escape(id)}`))
      .filter((node): node is Element => node !== null);
    nodes.forEach((node) => observer.observe(node));

    return () => observer.disconnect();
    // ids 变更（控件增减）时重建 observer
  }, [scrollRef, ids]);

  return activeId;
};
