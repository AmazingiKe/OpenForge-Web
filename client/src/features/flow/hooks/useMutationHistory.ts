import { useCallback, useEffect, useRef } from 'react';

/**
 * 撤销 / 重做的命令栈（Optimistic Mutation Queue 模式）
 * 职责：把"撤销 = 派发逆向 mutation"这一语义建模为单一来源
 * 场景：Timeline 拖拽、任务编辑等可逆操作的统一历史管理
 * 可替换性：
 *   - 不依赖任何具体业务字段；调用方只需传 forward / inverse 两个闭包
 *   - 若未来要落地 redo 持久化、分组事务等，扩展本 hook 即可，不动业务代码
 */

/** 已记录的可撤销 mutation：forward 用于 redo，inverse 用于 undo */
export interface RecordedMutation {
  /** 唯一 id，便于调试和日志关联 */
  id: string;
  /** 创建时间戳 */
  ts: number;
  /** 人类可读的描述，用于 toast 或调试面板 */
  label?: string;
  /** 重做闭包：再次执行原 mutation */
  forward: () => Promise<void>;
  /** 撤销闭包：派发逆向 mutation，必须走和 forward 同一条更新管线 */
  inverse: () => Promise<void>;
}

interface UseMutationHistoryOptions {
  /** 历史栈最大长度，超出从头丢弃 */
  maxStackSize?: number;
  /** 失败提示，比如 console.warn 或 toast */
  onFailure?: (err: unknown, kind: 'undo' | 'redo') => void;
  /** 派发成功提示：让用户知道刚才 Ctrl+Z/Y 撤销/重做了哪个操作（策略由调用方注入） */
  onReplay?: (label: string | undefined, kind: 'undo' | 'redo') => void;
}

const DEFAULT_MAX_STACK_SIZE = 50;

/** 当前焦点处于可输入元素时，不应拦截 Ctrl+Z（让浏览器原生撤销文本） */
function isEditableTargetFocused(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if ((el as HTMLElement).isContentEditable) return true;
  return false;
}

export function useMutationHistory(options: UseMutationHistoryOptions = {}) {
  const maxStackSize = options.maxStackSize ?? DEFAULT_MAX_STACK_SIZE;
  const onFailure = options.onFailure;
  const onReplay = options.onReplay;

  const undoStackRef = useRef<RecordedMutation[]>([]);
  const redoStackRef = useRef<RecordedMutation[]>([]);
  /** 重入锁：长按 Ctrl+Z 顺序串行，避免并发派发逆向 mutation */
  const isReplayingRef = useRef(false);

  /** 记录一次可撤销操作；replay 期间调用会被跳过，防止 undo 自身入栈 */
  const record = useCallback(
    (m: Omit<RecordedMutation, 'id' | 'ts'>) => {
      if (isReplayingRef.current) return;
      const entry: RecordedMutation = {
        id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        ts: Date.now(),
        ...m,
      };
      undoStackRef.current.push(entry);
      if (undoStackRef.current.length > maxStackSize) {
        undoStackRef.current.shift();
      }
      // 任何新操作都清空 redo 栈，符合大多数 IDE / 编辑器的直觉
      redoStackRef.current = [];
    },
    [maxStackSize],
  );

  const canUndo = useCallback(() => undoStackRef.current.length > 0, []);
  const canRedo = useCallback(() => redoStackRef.current.length > 0, []);

  /**
   * 关键设计：锁只守同步关键区（stack 操作），不 await 派发结果
   *   - inverse / forward 内部应做"同步乐观更新 + 异步落库"，业务侧保证调用一返回就视觉到位
   *   - 服务端失败通过 .catch 异步回滚 stack，不阻塞用户继续 Ctrl+Z
   *   - 否则连按多次 Ctrl+Z 会因为锁未释放被静默丢弃 → 用户看起来像撤销失灵
   */
  const undo = useCallback(() => {
    if (isReplayingRef.current) return;
    const entry = undoStackRef.current.pop();
    if (!entry) return;
    isReplayingRef.current = true;
    // 立即推到 redoStack，保持顺序正确，与异步失败回滚解耦
    redoStackRef.current.push(entry);
    if (redoStackRef.current.length > maxStackSize) {
      redoStackRef.current.shift();
    }
    let p: Promise<void>;
    try {
      p = Promise.resolve(entry.inverse());
    } catch (err) {
      // 同步抛错（极少见）→ 立即回滚 stack
      const idx = redoStackRef.current.indexOf(entry);
      if (idx >= 0) redoStackRef.current.splice(idx, 1);
      undoStackRef.current.push(entry);
      isReplayingRef.current = false;
      onFailure?.(err, 'undo');
      return;
    }
    isReplayingRef.current = false;
    onReplay?.(entry.label, 'undo');
    p.catch((err) => {
      // 异步失败 → 回滚 stack，让用户能再试一次
      const idx = redoStackRef.current.indexOf(entry);
      if (idx >= 0) redoStackRef.current.splice(idx, 1);
      undoStackRef.current.push(entry);
      onFailure?.(err, 'undo');
    });
  }, [maxStackSize, onFailure, onReplay]);

  const redo = useCallback(() => {
    if (isReplayingRef.current) return;
    const entry = redoStackRef.current.pop();
    if (!entry) return;
    isReplayingRef.current = true;
    undoStackRef.current.push(entry);
    if (undoStackRef.current.length > maxStackSize) {
      undoStackRef.current.shift();
    }
    let p: Promise<void>;
    try {
      p = Promise.resolve(entry.forward());
    } catch (err) {
      const idx = undoStackRef.current.indexOf(entry);
      if (idx >= 0) undoStackRef.current.splice(idx, 1);
      redoStackRef.current.push(entry);
      isReplayingRef.current = false;
      onFailure?.(err, 'redo');
      return;
    }
    isReplayingRef.current = false;
    onReplay?.(entry.label, 'redo');
    p.catch((err) => {
      const idx = undoStackRef.current.indexOf(entry);
      if (idx >= 0) undoStackRef.current.splice(idx, 1);
      redoStackRef.current.push(entry);
      onFailure?.(err, 'redo');
    });
  }, [maxStackSize, onFailure, onReplay]);

  /** 绑定全局 Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y 快捷键 */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod) return;
      // 焦点在可编辑元素 → 让浏览器自己处理原生撤销，避免吞掉用户输入历史
      if (isEditableTargetFocused()) return;

      const key = e.key.toLowerCase();
      const isUndo = key === 'z' && !e.shiftKey;
      const isRedo = (key === 'z' && e.shiftKey) || key === 'y';
      if (!isUndo && !isRedo) return;
      e.preventDefault();
      if (isUndo) {
        undo();
      } else {
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  /** 主动清空历史（如切项目时） */
  const clear = useCallback(() => {
    undoStackRef.current = [];
    redoStackRef.current = [];
  }, []);

  return { record, undo, redo, canUndo, canRedo, clear };
}
