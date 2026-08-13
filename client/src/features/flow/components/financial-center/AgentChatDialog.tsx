/**
 * AI 助手 · Notion AI 风格对话浮层（AG-UI 正式版）
 *
 * 职责: 通用问答 + 排期。经 AG-UI 协议连后端 Pydantic-AI Agent：SSE 流式回答；
 *   排期工具调用参数由前端唯一引擎 scheduleByBudget 计算并渲染卡片，确认后 onApply 写回。
 * 机制/策略: 本组件只管对话 UI（机制）；提示词/工具在后端 forge_agent，金额策略在前端引擎。
 * 上下文: totalCost/projectStart/projectEnd 经 AG-UI initialState 注入后端（ProjectContext 契约）。
 * 权限: canApply 注入「应用」门；无权限则按钮禁用。
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, X, ArrowUp, Check, Copy, History, Loader2, Plus, Trash2 } from 'lucide-react';
import { HttpAgent, randomUUID } from '@ag-ui/client';
import type { Message } from '@ag-ui/client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import clsx from 'clsx';
import { BASE_API } from '@/shared/api/_http';
import { aiConversationsApi } from '@/shared/api/aiConversations';
import { scheduleByBudget } from './engine/scheduleByBudget';
import { formatCurrency } from './utils';
import type { AiConversationSummary, AiConversationTurn, Milestone, WeightCurveKey } from '@/shared/types';

// 与后端 forge_agent 的工具名对齐
const SCHEDULE_TOOL_NAME = 'propose_milestone_schedule';

// 工具名 → 展示标签（未登记的工具回退显示原名）
const TOOL_LABELS: Record<string, string> = {
  list_projects: '查询项目清单',
  query_work_units: '查询任务/镜头',
  get_project_expense: '查询项目支出',
  get_work_unit_price: '查询任务价格',
  get_shot_costs: '核算镜头成本',
  get_shot_cost_stats: '统计镜头成本行情',
  find_similar_shots: '检索相似镜头',
  get_vendor_stats: '统计外包公司数据',
  get_vendor_profile: '查询外包公司档案',
  get_user_workload: '查询成员档期',
  get_budget_health: '体检预算健康',
  get_schedule_risk: '体检进度风险',
  [SCHEDULE_TOOL_NAME]: '生成排期方案',
};

const GREETING = '有什么想问的都可以~';

/** AI 回复的 markdown 渲染（紧凑聊天样式；项目无 typography 插件，按元素映射类名） */
const MarkdownContent: React.FC<{ text: string }> = ({ text }) => (
  <ReactMarkdown
    remarkPlugins={[remarkGfm]}
    components={{
      p: ({ children }) => <p className="leading-relaxed my-1 first:mt-0 last:mb-0">{children}</p>,
      strong: ({ children }) => <strong className="font-bold">{children}</strong>,
      ul: ({ children }) => <ul className="list-disc pl-4 my-1 space-y-0.5">{children}</ul>,
      ol: ({ children }) => <ol className="list-decimal pl-4 my-1 space-y-0.5">{children}</ol>,
      h1: ({ children }) => <p className="font-bold text-sm mt-2 mb-1">{children}</p>,
      h2: ({ children }) => <p className="font-bold text-sm mt-2 mb-1">{children}</p>,
      h3: ({ children }) => <p className="font-bold mt-2 mb-1">{children}</p>,
      code: ({ children }) => (
        <code className="px-1 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[12px] font-mono">{children}</code>
      ),
      table: ({ children }) => (
        <div className="overflow-x-auto my-1.5">
          <table className="text-xs border-collapse w-full">{children}</table>
        </div>
      ),
      th: ({ children }) => (
        <th className="border border-surface-border dark:border-gray-600 px-2 py-1 bg-black/5 dark:bg-white/10 font-semibold text-left">
          {children}
        </th>
      ),
      td: ({ children }) => (
        <td className="border border-surface-border dark:border-gray-600 px-2 py-1">{children}</td>
      ),
      hr: () => <hr className="my-2 border-surface-border dark:border-gray-600" />,
      a: ({ children, href }) => (
        <a href={href} target="_blank" rel="noreferrer" className="text-violet-500 underline">
          {children}
        </a>
      ),
    }}
  >
    {text}
  </ReactMarkdown>
);

/** 会话标题：首条用户消息截断；纯问候会话回退固定名 */
const deriveConversationTitle = (turns: AiConversationTurn[]): string => {
  for (const turn of turns) {
    if (turn.role === 'user') {
      return turn.text.slice(0, 30);
    }
  }
  return '新对话';
};

/** 历史列表时间展示：ISO → "MM-DD HH:mm" */
const formatConversationTime = (iso?: string | null): string => {
  if (!iso) {
    return '';
  }
  return iso.slice(5, 16).replace('T', ' ');
};

export interface AgentChatDialogProps {
  projectName?: string; // 当前项目名（上下文条展示用；金额不外显只作引擎输入）
  projectId?: string; // 当前项目 id（会话持久化关联用，可空）
  totalCost: number; // 项目总成本(元)；<=0 视为无项目上下文
  projectStart: string; // 项目起始日 YYYY-MM-DD
  projectEnd: string; // 项目结束日 YYYY-MM-DD
  onClose: () => void;
  onApply?: (milestones: Milestone[]) => void; // 应用：写回时间线；缺省 = 无写回目标，隐藏应用按钮
  canApply?: boolean; // 是否有「应用」权限（默认放行）
}

export const AgentChatDialog: React.FC<AgentChatDialogProps> = ({
  projectName,
  projectId,
  totalCost,
  projectStart,
  projectEnd,
  onClose,
  onApply,
  canApply,
}) => {
  const applyEnabled = canApply ?? true;

  const [turns, setTurns] = useState<AiConversationTurn[]>([{ role: 'assistant', text: GREETING }]);
  const [streamingText, setStreamingText] = useState('');
  const [input, setInput] = useState('');
  const [running, setRunning] = useState(false);
  const [activeTool, setActiveTool] = useState<string | null>(null); // 进行中的工具标签
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null); // 刚复制的气泡序号（回执 1.5s 后复位）
  // 会话持久化：当前会话 id（null = 尚未落库）、历史下拉、删除二次确认
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyItems, setHistoryItems] = useState<AiConversationSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [deleteArmedId, setDeleteArmedId] = useState<string | null>(null);
  const dirtyRef = useRef(false); // 本轮有新消息待保存（恢复/初始渲染不触发保存）
  const bottomRef = useRef<HTMLDivElement>(null);

  const handleCopy = async (idx: number, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedIdx(idx);
    window.setTimeout(() => {
      setCopiedIdx((current) => {
        if (current === idx) {
          return null;
        }
        return current;
      });
    }, 1500);
  };

  // 拖拽：null = 默认右下角停靠；拖动后切换为 left/top 绝对定位（视口内 clamp）
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number } | null>(null);

  const handleDragStart = (e: React.PointerEvent) => {
    // 标题栏内的按钮（关闭等）不触发拖拽
    if ((e.target as HTMLElement).closest('button')) {
      return;
    }
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) {
      return;
    }
    dragOffsetRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleDragMove = (e: React.PointerEvent) => {
    const offset = dragOffsetRef.current;
    const root = rootRef.current;
    if (!offset || !root) {
      return;
    }
    const width = root.offsetWidth;
    const height = root.offsetHeight;
    let x = e.clientX - offset.dx;
    let y = e.clientY - offset.dy;
    x = Math.min(Math.max(x, 8), window.innerWidth - width - 8);
    y = Math.min(Math.max(y, 8), window.innerHeight - height - 8);
    setPos({ x, y });
  };

  const handleDragEnd = () => {
    dragOffsetRef.current = null;
  };

  // HttpAgent 持久实例：自管多轮历史；项目上下文经 AG-UI state 传后端（snake_case 对齐 ProjectContext）
  const agent = useMemo(
    () =>
      new HttpAgent({
        url: `${BASE_API}/ai/agent`,
        initialState: { total_cost: totalCost, start: projectStart, end: projectEnd },
      }),
    [totalCost, projectStart, projectEnd],
  );

  // 每轮对话结束后保存整包快照（存储与推理解耦：失败只记日志不打断聊天，下一轮会再存）
  useEffect(() => {
    if (running || !dirtyRef.current) {
      return;
    }
    dirtyRef.current = false;
    const snapshot = { turns, agentMessages: [...agent.messages] };
    const title = deriveConversationTitle(turns);
    void (async () => {
      try {
        if (conversationId) {
          await aiConversationsApi.update(conversationId, { title, snapshot });
        } else {
          const created = await aiConversationsApi.create({ title, projectId, snapshot });
          setConversationId(created.id);
        }
      } catch (err) {
        console.warn('[AgentChat] 会话保存失败，下一轮重试', err);
      }
    })();
  }, [running, turns, conversationId, agent, projectId]);

  const toggleHistory = async () => {
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    setHistoryOpen(true);
    setDeleteArmedId(null);
    setHistoryLoading(true);
    try {
      setHistoryItems(await aiConversationsApi.list());
    } catch (err) {
      console.warn('[AgentChat] 历史会话加载失败', err);
      setHistoryItems([]);
    }
    setHistoryLoading(false);
  };

  // 恢复会话：turns 灌回 UI，agent_messages 灌回模型上下文，续聊无缝衔接
  const handleSelectConversation = async (id: string) => {
    try {
      const detail = await aiConversationsApi.get(id);
      setTurns(detail.messages.turns);
      agent.setMessages(detail.messages.agentMessages as Message[]);
      setConversationId(id);
      setHistoryOpen(false);
    } catch (err) {
      let msg = String(err);
      if (err instanceof Error) {
        msg = err.message;
      }
      setTurns((prev) => [...prev, { role: 'error', text: `会话恢复失败：${msg}` }]);
    }
  };

  const handleNewConversation = () => {
    setTurns([{ role: 'assistant', text: GREETING }]);
    agent.setMessages([]);
    setConversationId(null);
    setHistoryOpen(false);
  };

  // 删除：第一次点武装（按钮变红），第二次点才真删（外向动作二次确认）
  const handleDeleteConversation = async (id: string) => {
    if (deleteArmedId !== id) {
      setDeleteArmedId(id);
      return;
    }
    await aiConversationsApi.remove(id);
    setDeleteArmedId(null);
    setHistoryItems((prev) => prev.filter((item) => item.id !== id));
    if (conversationId === id) {
      handleNewConversation();
    }
  };

  // ESC 关闭
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // 新消息滚到底
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, streamingText, running]);

  const handleApply = (ms: Milestone[]) => {
    if (!applyEnabled || !onApply) {
      return;
    }
    onApply(ms);
  };

  const handleSend = async () => {
    const text = input.trim();
    if (text.length === 0 || running) {
      return;
    }
    setInput('');
    setTurns((prev) => [...prev, { role: 'user', text }]);
    setRunning(true);
    dirtyRef.current = true; // 本轮结束后触发快照保存

    agent.addMessage({ id: randomUUID(), role: 'user', content: text });

    // 网络/模型异常属必要边界处理：失败降级为错误气泡
    try {
      await agent.runAgent(
        {},
        {
          onTextMessageContentEvent: ({ textMessageBuffer }) => {
            setStreamingText(textMessageBuffer);
          },
          onTextMessageEndEvent: ({ textMessageBuffer }) => {
            setTurns((prev) => [...prev, { role: 'assistant', text: textMessageBuffer }]);
            setStreamingText('');
          },
          onToolCallStartEvent: ({ event }) => {
            // 展示「正在调用什么」；未登记工具回退原名
            setActiveTool(TOOL_LABELS[event.toolCallName] ?? event.toolCallName);
          },
          onToolCallResultEvent: () => {
            // 工具执行完成：落一条灰色记录并清除进行中状态
            setActiveTool((current) => {
              if (current) {
                setTurns((prev) => [...prev, { role: 'tool', text: current }]);
              }
              return null;
            });
          },
          onToolCallEndEvent: ({ toolCallName, toolCallArgs }) => {
            if (toolCallName !== SCHEDULE_TOOL_NAME) {
              return;
            }
            // 金额/日期由前端唯一引擎计算（后端工具只回执参数）
            const milestones = scheduleByBudget(totalCost, {
              milestoneCount: Number(toolCallArgs.milestone_count),
              weightCurve: toolCallArgs.weight_curve as WeightCurveKey,
              start: projectStart,
              end: projectEnd,
            });
            setTurns((prev) => [...prev, { role: 'assistant', text: '排期方案：', milestones }]);
          },
          onRunFailed: ({ error }) => {
            setTurns((prev) => [...prev, { role: 'error', text: `运行失败：${error.message}` }]);
          },
        },
      );
    } catch (err) {
      let msg = String(err);
      if (err instanceof Error) {
        msg = err.message;
      }
      setTurns((prev) => [...prev, { role: 'error', text: `请求失败：${msg}` }]);
    }
    setStreamingText('');
    setActiveTool(null);
    setRunning(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void handleSend();
    }
  };

  const sendDisabled = running || input.trim().length === 0;

  let applyTitle = '';
  if (!applyEnabled) {
    applyTitle = '无「应用」权限';
  }

  // 权重条宽度（每组独立取 max，避免除零）
  const milestoneBar = (weight: number, group: Milestone[]): number => {
    const max = group.reduce((acc, m) => Math.max(acc, m.weight), 0);
    if (max <= 0) {
      return 0;
    }
    return (weight / max) * 100;
  };

  // 拖拽前停靠右下角；拖拽后 left/top 定位
  let containerClass = 'fixed z-50 bottom-6 right-6';
  let containerStyle: React.CSSProperties | undefined;
  if (pos) {
    containerClass = 'fixed z-50';
    containerStyle = { left: pos.x, top: pos.y };
  }

  return (
    // Notion 式浮动小窗：悬浮、无遮罩，页面保持可交互；标题栏可拖拽移动
    <div ref={rootRef} className={containerClass} style={containerStyle}>
      {/* 展开动画：以右下角(悬浮球位置)为原点缩放+淡入；resize 原生拖角缩放（右下锚定时向左上生长不出屏） */}
      <div className="relative w-[380px] h-[560px] min-w-[320px] min-h-[360px] max-w-[92vw] max-h-[calc(100vh-6rem)] resize overflow-hidden bg-surface-elevated dark:bg-gray-800 rounded-2xl shadow-2xl ring-1 ring-black/5 dark:ring-white/10 origin-bottom-right animate-in fade-in zoom-in-90 slide-in-from-bottom-3 duration-300 ease-out flex flex-col">
        {/* 标题（拖拽把手） */}
        <div
          onPointerDown={handleDragStart}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragEnd}
          className="px-5 py-4 flex items-center gap-2 border-b border-surface-border dark:border-gray-700 shrink-0 cursor-move select-none touch-none"
        >
          <Sparkles size={18} className="text-violet-500" />
          <h3 className="font-semibold text-text-base dark:text-white flex-1">Forge-Ai-Agent</h3>
          <button
            onClick={handleNewConversation}
            title="新对话"
            className="text-text-muted hover:text-text-secondary dark:hover:text-gray-300"
          >
            <Plus size={16} />
          </button>
          <button
            onClick={() => void toggleHistory()}
            title="历史会话"
            className={clsx(
              'hover:text-text-secondary dark:hover:text-gray-300',
              historyOpen && 'text-violet-500',
              !historyOpen && 'text-text-muted',
            )}
          >
            <History size={16} />
          </button>
          <button onClick={onClose} className="text-text-muted hover:text-text-secondary dark:hover:text-gray-300">
            <X size={18} />
          </button>
        </div>

        {/* 历史会话下拉：悬浮于对话区上方 */}
        {historyOpen && (
          <div className="absolute top-14 right-3 z-10 w-72 max-h-80 overflow-y-auto custom-scrollbar rounded-xl border border-surface-border dark:border-gray-700 bg-surface-elevated dark:bg-gray-800 shadow-xl py-1">
            {historyLoading && (
              <div className="flex items-center gap-2 px-3 py-2.5 text-xs text-text-muted">
                <Loader2 size={12} className="animate-spin" />
                加载中…
              </div>
            )}
            {!historyLoading && historyItems.length === 0 && (
              <div className="px-3 py-2.5 text-xs text-text-muted">暂无历史会话</div>
            )}
            {!historyLoading &&
              historyItems.map((item) => {
                let deleteTitle = '删除会话';
                if (deleteArmedId === item.id) {
                  deleteTitle = '再点一次确认删除';
                }
                return (
                  <div
                    key={item.id}
                    className={clsx(
                      'group/item flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-surface-base dark:hover:bg-gray-900/40',
                      item.id === conversationId && 'bg-surface-base dark:bg-gray-900/40',
                    )}
                    onClick={() => void handleSelectConversation(item.id)}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-text-base dark:text-white truncate">{item.title}</p>
                      <p className="text-[10px] text-text-muted">{formatConversationTime(item.updatedAt)}</p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteConversation(item.id);
                      }}
                      title={deleteTitle}
                      className={clsx(
                        'shrink-0 opacity-0 group-hover/item:opacity-100 transition-opacity',
                        deleteArmedId === item.id && 'text-rose-500 opacity-100',
                        deleteArmedId !== item.id && 'text-text-muted hover:text-rose-500',
                      )}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
          </div>
        )}

        {/* 上下文条：显示当前项目与周期（金额不外显，仅作引擎输入） */}
        <div className="px-5 py-2.5 flex items-center justify-between text-xs bg-surface-base dark:bg-gray-900/40 border-b border-surface-border dark:border-gray-700 shrink-0">
          {projectName && (
            <>
              <span className="font-bold text-text-base dark:text-white truncate">{projectName}</span>
              <span className="text-text-muted shrink-0 ml-2">
                {projectStart} ~ {projectEnd}
              </span>
            </>
          )}
          {!projectName && <span className="text-text-muted">未关联项目（可在顶栏选择项目后重新打开）</span>}
        </div>

        {/* 对话区 */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-3">
          {turns.map((turn, idx) => {
            const isUser = turn.role === 'user';
            const ms = turn.milestones;
            // 工具调用记录：居中灰色小字条
            if (turn.role === 'tool') {
              return (
                <div key={idx} className="flex justify-center">
                  <span className="flex items-center gap-1.5 text-[11px] text-text-muted bg-surface-base dark:bg-gray-900/40 rounded-full px-3 py-1">
                    <Check size={11} className="text-emerald-500" />
                    已{turn.text}
                  </span>
                </div>
              );
            }
            return (
              <div key={idx} className={clsx('group flex', isUser && 'justify-end', !isUser && 'justify-start')}>
                <div className={clsx('max-w-[86%] flex flex-col', isUser && 'items-end', !isUser && 'items-start')}>
                <div
                  className={clsx(
                    'rounded-2xl px-4 py-2.5 text-sm select-text',
                    isUser && 'bg-gray-900 text-white dark:bg-white dark:text-gray-900',
                    turn.role === 'assistant' && 'bg-surface-base dark:bg-gray-900/40 text-text-base dark:text-white',
                    turn.role === 'error' && 'bg-rose-50 text-rose-600 border border-rose-200',
                  )}
                >
                  {turn.role === 'assistant' && <MarkdownContent text={turn.text} />}
                  {turn.role !== 'assistant' && <p className="whitespace-pre-wrap leading-relaxed">{turn.text}</p>}

                  {ms && (
                    <div className="mt-3 space-y-2">
                      {ms.map((m) => (
                        <div key={m.index} className="rounded-xl bg-surface-elevated dark:bg-gray-800 px-3 py-2 border border-surface-border dark:border-gray-700">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-text-base dark:text-white text-xs">{m.name}</span>
                            <span className="font-bold text-text-base dark:text-white text-xs">{formatCurrency(m.amount)}</span>
                          </div>
                          <div className="flex items-center justify-between mt-0.5 text-[11px] text-text-muted">
                            <span>
                              {m.start} ~ {m.end}
                            </span>
                            <span>{m.days} 天</span>
                          </div>
                          <div className="mt-1.5 h-1 rounded-full bg-surface-border dark:bg-gray-700 overflow-hidden">
                            <div className="h-full rounded-full bg-violet-500/80" style={{ width: `${milestoneBar(m.weight, ms)}%` }} />
                          </div>
                        </div>
                      ))}
                      {onApply && (
                      <button
                        onClick={() => handleApply(ms)}
                        disabled={!applyEnabled}
                        title={applyTitle}
                        className={clsx(
                          'w-full mt-1 py-2 rounded-xl font-semibold text-xs text-white flex items-center justify-center gap-1.5 transition-colors',
                          applyEnabled && 'bg-violet-600 hover:bg-violet-700 active:scale-[0.99]',
                          !applyEnabled && 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed',
                        )}
                      >
                        <Check size={14} />
                        应用这个排期
                      </button>
                      )}
                    </div>
                  )}
                </div>

                {/* 复制按钮：悬停气泡时出现，复制原始 markdown 文本 */}
                {turn.role === 'assistant' && (
                  <button
                    onClick={() => void handleCopy(idx, turn.text)}
                    title="复制回答"
                    className="mt-1 flex items-center gap-1 text-[11px] text-text-muted opacity-0 group-hover:opacity-100 transition-opacity hover:text-text-secondary dark:hover:text-gray-300"
                  >
                    {copiedIdx === idx && (
                      <>
                        <Check size={11} className="text-emerald-500" />
                        已复制
                      </>
                    )}
                    {copiedIdx !== idx && (
                      <>
                        <Copy size={11} />
                        复制
                      </>
                    )}
                  </button>
                )}
                </div>
              </div>
            );
          })}

          {/* 流式中的当前回答 */}
          {streamingText.length > 0 && (
            <div className="flex justify-start">
              <div className="max-w-[86%] rounded-2xl px-4 py-2.5 text-sm bg-surface-base dark:bg-gray-900/40 text-text-base dark:text-white">
                <MarkdownContent text={streamingText} />
              </div>
            </div>
          )}

          {/* 工具调用进行中：显示正在调用什么 */}
          {activeTool && (
            <div className="flex justify-center">
              <span className="flex items-center gap-1.5 text-[11px] text-text-muted bg-surface-base dark:bg-gray-900/40 rounded-full px-3 py-1">
                <Loader2 size={11} className="animate-spin" />
                正在{activeTool}…
              </span>
            </div>
          )}

          {running && streamingText.length === 0 && !activeTool && (
            <div className="flex justify-start">
              <div className="rounded-2xl px-4 py-2.5 bg-surface-base dark:bg-gray-900/40 flex items-center gap-2 text-sm text-text-muted">
                <Loader2 size={14} className="animate-spin" />
                思考中…
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* 输入行 */}
        <div className="px-4 py-3 border-t border-surface-border dark:border-gray-700 flex items-center gap-2 shrink-0">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={running}
            placeholder="说说你的问题或排期需求…"
            className="flex-1 bg-transparent text-sm text-text-base dark:text-white placeholder:text-text-muted outline-none"
          />
          <button
            onClick={() => void handleSend()}
            disabled={sendDisabled}
            className={clsx(
              'w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors',
              sendDisabled && 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed',
              !sendDisabled && 'bg-gray-900 hover:bg-gray-800 dark:bg-white',
            )}
          >
            <ArrowUp size={15} className="text-white dark:text-gray-900" />
          </button>
        </div>
      </div>
    </div>
  );
};
