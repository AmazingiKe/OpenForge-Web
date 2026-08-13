import React, { useState } from 'react';
import { Layers } from 'lucide-react';
import { PipelineTemplateManager } from '@/features/flow/components/PipelineTemplateManager';
import { DemoTrigger } from '../components/DemoTrigger';

/**
 * 职责：制作环节预设编排器的自包含 live demo。
 * 场景：DebugPanel「业务·任务」分组预览；落库到真实 pipeline_templates。
 */
export const PipelineTemplateManagerDemo: React.FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500 dark:text-gray-400">
        制作环节预设的完整 CRUD + 拖拽排序，即时落库到 pipeline_templates（全局共享）。
      </p>
      <DemoTrigger
        onClick={() => setOpen(true)}
        className="bg-blue-600 text-white hover:bg-blue-700"
        icon={<Layers size={14} />}
      >
        打开预设编排器
      </DemoTrigger>
      <PipelineTemplateManager isOpen={open} onClose={() => setOpen(false)} />
    </div>
  );
};
