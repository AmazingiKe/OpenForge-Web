import React, { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { AgentChatDialog } from '@/features/flow/components/financial-center/AgentChatDialog';
import { DemoTrigger } from '../components/DemoTrigger';
import { DemoEcho } from '../components/DemoEcho';

/**
 * 职责：AI 助手浮层（AG-UI 正式版）的自包含 live demo。
 * 场景：DebugPanel 预览通用问答（SSE 流式）与排期工具调用，mock 项目上下文。
 * 可替换性：上下文经 initialState 注入后端；正式入口由业务页传真实项目数据。
 */
export const AgentChatDemo: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [appliedCount, setAppliedCount] = useState(0);

  return (
    <div className="space-y-4">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        通用问答 + 排期：SSE 流式回答；说「分 4 段，前期投入大」出里程碑卡片（金额走前端分制闭合引擎）。
      </p>
      <DemoTrigger
        onClick={() => setIsOpen(true)}
        className="bg-violet-600 text-white hover:bg-violet-700"
        icon={<Sparkles size={14} />}
      >
        打开 AI 助手
      </DemoTrigger>
      <DemoEcho>上次应用 {appliedCount} 个里程碑</DemoEcho>
      {isOpen && (
        <AgentChatDialog
          projectName="Demo 项目"
          totalCost={1_000_000}
          projectStart="2026-01-01"
          projectEnd="2026-12-31"
          canApply
          onClose={() => setIsOpen(false)}
          onApply={(ms) => {
            setAppliedCount(ms.length);
            setIsOpen(false);
          }}
        />
      )}
    </div>
  );
};
