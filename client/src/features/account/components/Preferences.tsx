import React from 'react';

/**
 * 偏好设置
 *
 * 职责: 主题 / 语言 / 通知 等个人偏好 (MVP 占位)
 * 场景: /account/preferences 路由出口
 * 可替换性: 偏好持久化策略 (localStorage / 后端 user_preferences 表) 可后续替换
 */

export const Preferences: React.FC = () => {
  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <header>
        <h2 className="text-lg font-semibold text-text-base">偏好设置</h2>
        <p className="text-sm text-text-muted mt-1">主题 / 语言 / 通知</p>
      </header>

      <Placeholder title="外观主题" desc="深色 / 浅色 / 跟随系统 (设计 token 已就绪, UI 待做)" />
      <Placeholder title="通知偏好" desc="邮件 / 站内 / 企微 (后端通道未打通)" />
      <Placeholder title="语言" desc="项目当前硬编码中文, 国际化未启动" />
    </div>
  );
};

const Placeholder: React.FC<{ title: string; desc: string }> = ({ title, desc }) => (
  <section className="p-6 bg-surface-base rounded-xl border border-border-base border-dashed">
    <h3 className="text-sm font-medium text-text-base">{title}</h3>
    <p className="text-xs text-text-muted mt-1">{desc}</p>
    <p className="text-xs text-text-muted mt-2 opacity-60">⏳ 待实现</p>
  </section>
);

export default Preferences;
