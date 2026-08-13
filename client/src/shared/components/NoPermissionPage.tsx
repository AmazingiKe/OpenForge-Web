import React from 'react';
import { useNavigate } from 'react-router-dom';

/**
 * 无权限兜底页
 *
 * 职责 (机制): 当用户访问的页面缺少 READ 权限时, 渲染统一的"无权限"占位
 * 场景: <PermissionGate code="xxx.READ"> 失败时的默认 fallback
 * 可替换性 (策略):
 *   - 缺失的权限码通过 prop 传入, 文案明确告诉用户"缺什么 / 找谁开通"
 *   - 调用方可自定义 actionLabel / onAction, 默认行为 = 返回上一页
 *
 * 设计取舍: 不做 redirect, 不藏 nav 入口; 撞墙后给出明确引导, 比 404 友好
 */
export interface NoPermissionPageProps {
  /** 缺失的权限码 (用于展示给用户/管理员沟通) */
  requiredCode?: string;
  /** 自定义动作按钮文案, 默认 "返回上一页" */
  actionLabel?: string;
  /** 自定义动作回调, 默认 history.back() */
  onAction?: () => void;
}

export const NoPermissionPage: React.FC<NoPermissionPageProps> = ({
  requiredCode,
  actionLabel = '返回上一页',
  onAction,
}) => {
  const navigate = useNavigate();

  const handleAction = () => {
    if (onAction) {
      onAction();
      return;
    }
    navigate(-1);
  };

  return (
    <div className="flex flex-col items-center justify-center h-full w-full px-6 py-12 text-center select-none">
      <div className="text-6xl mb-4 opacity-30">🔒</div>
      <h1 className="text-lg font-medium text-text-base dark:text-text-inverse mb-2">
        无权限访问
      </h1>
      <p className="text-sm text-text-muted dark:text-text-muted mb-1">
        当前账号未授予该页面的查看权限
      </p>
      {requiredCode && (
        <p className="text-xs text-text-muted dark:text-text-muted mb-6 font-mono">
          需要权限: <span className="text-text-base dark:text-text-inverse">{requiredCode}</span>
        </p>
      )}
      <p className="text-xs text-text-muted dark:text-text-muted mb-6 max-w-md">
        如需访问, 请联系管理员开通对应权限.
      </p>
      <button
        type="button"
        onClick={handleAction}
        className="px-4 py-2 text-sm rounded-md bg-surface-secondary dark:bg-surface-secondary hover:bg-surface-hover dark:hover:bg-surface-hover text-text-base dark:text-text-inverse transition-colors"
      >
        {actionLabel}
      </button>
    </div>
  );
};

export default NoPermissionPage;
