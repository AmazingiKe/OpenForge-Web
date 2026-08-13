/**
 * TopBarSlots
 * 职责：为 GlobalSwitchBar 提供机制层槽位（center / right），模块按需用 portal 投递节点
 * 场景：MainLayout 顶级包裹；GlobalSwitchBar 注册目标 DOM；各 feature 在自身 fiber 树内调用
 *       useTopBarSlot 投递节点 → DOM 走 createPortal 进 TopBar，但 fiber 仍在 feature 树内
 *       （保证 feature Provider 的 React Context 可达，避免 useXxx 报「必须在 Provider 内」）
 * 可替换性：纯机制；不耦合任何业务
 */
import {
  createContext,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';

interface TopBarSlotContextValue {
  centerEl: HTMLElement | null;
  rightEl: HTMLElement | null;
  registerCenter: (el: HTMLElement | null) => void;
  registerRight: (el: HTMLElement | null) => void;
}

const TopBarSlotContext = createContext<TopBarSlotContextValue | null>(null);

interface TopBarSlotProviderProps {
  children: ReactNode;
}

export function TopBarSlotProvider({ children }: TopBarSlotProviderProps) {
  const [centerEl, setCenterEl] = useState<HTMLElement | null>(null);
  const [rightEl, setRightEl] = useState<HTMLElement | null>(null);

  const value = useMemo<TopBarSlotContextValue>(
    () => ({
      centerEl,
      rightEl,
      registerCenter: setCenterEl,
      registerRight: setRightEl,
    }),
    [centerEl, rightEl],
  );

  return (
    <TopBarSlotContext.Provider value={value}>
      {children}
    </TopBarSlotContext.Provider>
  );
}

/**
 * GlobalSwitchBar 专用：拿 ref-callback 注册自身两个槽 div 作为 portal target
 */
export function useTopBarSlotTargets(): {
  setCenterRef: (el: HTMLDivElement | null) => void;
  setRightRef: (el: HTMLDivElement | null) => void;
} {
  const ctx = useContext(TopBarSlotContext);
  if (!ctx) {
    return { setCenterRef: () => undefined, setRightRef: () => undefined };
  }
  return { setCenterRef: ctx.registerCenter, setRightRef: ctx.registerRight };
}

/**
 * Feature 注入器：返回 portal 节点，**必须由调用方在其 JSX 里渲染**（哪怕渲染到隐藏角落）
 * 这样 portal fiber 锚定在 feature 树，React Context 可达；DOM 出现在 TopBar 的 target div
 *
 * 用法：
 *   const topBarPortals = useTopBarSlot({ center: <Menu />, right: <Btn /> });
 *   return (<>{topBarPortals}<MainUI/></>);
 */
export function useTopBarSlot(content: {
  center?: ReactNode;
  right?: ReactNode;
}): ReactNode {
  const ctx = useContext(TopBarSlotContext);
  if (!ctx) return null;

  const nodes: ReactNode[] = [];
  if (content.center != null && ctx.centerEl) {
    nodes.push(createPortal(content.center, ctx.centerEl, 'topbar-center'));
  }
  if (content.right != null && ctx.rightEl) {
    nodes.push(createPortal(content.right, ctx.rightEl, 'topbar-right'));
  }
  if (nodes.length === 0) return null;
  return <>{nodes}</>;
}
