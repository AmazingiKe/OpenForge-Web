import React from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Lock, Sliders, MonitorSmartphone } from 'lucide-react';
import { ROUTES } from '@/routes/constants';

/**
 * 账户首页 (Apple 账户外观)
 *
 * 职责: /account/home 路由出口; 标题 + 副文案 + 2 列卡片网格 (各子页入口)
 * 场景: /account 默认重定向目标
 * 可替换性: 入口卡片由 QUICK_ENTRIES 数组驱动, 新增模块只改数组
 * 设计参考: Apple 账户个人信息页布局 (大标题 + 浅灰副文案 + 等宽 2 列卡片)
 * 视觉 token: 颜色统一走 styles/tokens.css 的 account-* (禁止页面内硬编码 hex)
 */

interface QuickEntry {
  label: string;
  desc: string;
  icon: React.ElementType;
  to: string;
}

const QUICK_ENTRIES: QuickEntry[] = [
  { label: '个人信息', desc: '管理你的姓名、邮箱、电话与头像。', icon: User, to: ROUTES.ACCOUNT_INFO },
  { label: '登录和安全', desc: '修改密码、查看登录历史与双因素。', icon: Lock, to: ROUTES.ACCOUNT_SECURITY },
  { label: '偏好设置', desc: '调整主题、通知与界面语言。', icon: Sliders, to: ROUTES.ACCOUNT_PREFERENCES },
  { label: '登录设备', desc: '查看当前在线会话并远程吊销。', icon: MonitorSmartphone, to: ROUTES.ACCOUNT_SESSIONS },
];

export const AccountHome: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="w-full px-8 py-12">
      <header className="mb-8">
        <h2 className="text-[28px] font-semibold tracking-tight text-account-text">
          账户概览
        </h2>
        <p className="mt-2 text-[15px] text-account-muted">
          管理你的账户信息、登录安全与偏好设置。
        </p>
      </header>

      <section className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {QUICK_ENTRIES.map((entry) => {
          const Icon = entry.icon;
          return (
            <button
              key={entry.to}
              type="button"
              onClick={() => navigate(entry.to)}
              className="rounded-2xl border border-account-border bg-surface-elevated p-6 text-left transition-shadow hover:shadow-[0_2px_8px_rgba(0,0,0,0.04)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="text-[17px] font-semibold text-account-text">
                  {entry.label}
                </div>
                <Icon
                  className="w-5 h-5 flex-shrink-0 mt-0.5 text-account-accent"
                  strokeWidth={1.75}
                />
              </div>
              <div className="mt-3 text-[13px] text-account-muted leading-relaxed">
                {entry.desc}
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
};

export default AccountHome;
