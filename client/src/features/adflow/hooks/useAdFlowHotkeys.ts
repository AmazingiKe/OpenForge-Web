/**
 * useAdFlowHotkeys
 * 职责：AdFlow 全局键盘快捷键（Delete / Ctrl+N / T）
 * 场景：AdFlowShell 内调用一次
 * 可替换性：把快捷键和具体业务回调解耦，未来可换库（如 mousetrap）
 *
 * 快捷键定义：
 *   - Delete：删除选中任务（由甘特发布的 window.__adflowSelectedTaskId 状态读取）
 *   - Ctrl+N / Cmd+N：新建项目
 *   - T：跳到今天
 *
 * 注意：焦点在 input/textarea/select/contenteditable 时一律放行原生处理
 */
import { useEffect } from 'react';

interface Options {
  onCreateProject: () => void;
}

function isEditableFocused(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if ((el as HTMLElement).isContentEditable) return true;
  return false;
}

export function useAdFlowHotkeys({ onCreateProject }: Options) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableFocused()) return;

      const isMod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Ctrl+N → 新建项目
      if (isMod && key === 'n' && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        onCreateProject();
        return;
      }

      // T → 跳到今天
      if (!isMod && !e.shiftKey && !e.altKey && key === 't') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('adflow:scroll-to-today'));
        return;
      }

      // Delete → 派事件，AdFlowGantt 接事件后删除当前选中任务
      if (key === 'delete' && !isMod) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('adflow:delete-selected-task'));
        return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCreateProject]);
}
