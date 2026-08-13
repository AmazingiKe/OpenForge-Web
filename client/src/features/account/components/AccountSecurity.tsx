import React, { useState } from 'react';
import { Lock, AlertCircle, CheckCircle2 } from 'lucide-react';
import { changePassword, parseAuthError } from '@/shared/api/auth';

/**
 * 账号安全
 *
 * 职责: 修改密码 / (未来) 双因素 / 登录历史
 * 场景: /account/security 路由出口
 * 可替换性: 各能力独立成卡片, 单独接入对应后端接口
 *
 * 改密成功后后端会 revoke 其它 session (保留当前), 用户无感; 失败按
 * 后端 code 分类提示 (INVALID_OLD_PASSWORD / WEAK_PASSWORD / SAME_AS_LAST).
 */

export const AccountSecurity: React.FC = () => {
  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <header>
        <h2 className="text-lg font-semibold text-text-base">账号安全</h2>
        <p className="text-sm text-text-muted mt-1">密码 / 双因素 / 登录历史</p>
      </header>

      <ChangePasswordCard />
      <Placeholder title="双因素认证" desc="TOTP / 安全密钥 (未规划)" />
      <Placeholder title="登录历史" desc="user_sessions 表已记录, 列表 UI 待做" />
    </div>
  );
};

// ============================================================
// 修改密码卡片
// ============================================================

const ChangePasswordCard: React.FC = () => {
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const reset = () => {
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (newPassword.length < 8) {
      setErrorMsg('新密码至少 8 位');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('两次输入的新密码不一致');
      return;
    }
    if (newPassword === oldPassword) {
      setErrorMsg('新密码不能与旧密码相同');
      return;
    }

    setSubmitting(true);
    try {
      await changePassword({ old_password: oldPassword, new_password: newPassword });
      setSuccessMsg('密码已更新, 其它设备的会话已自动登出');
      reset();
    } catch (err) {
      const authErr = parseAuthError(err);
      if (authErr) {
        setErrorMsg(authErr.message);
      } else {
        setErrorMsg('修改密码失败, 请稍后再试');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="p-6 bg-surface-base rounded-xl border border-border-base">
      <h3 className="text-sm font-medium text-text-base flex items-center gap-2">
        <Lock size={14} className="text-text-muted" />
        修改密码
      </h3>
      <p className="text-xs text-text-muted mt-1">
        修改成功后, 其它设备 / 浏览器的登录会话将被自动登出, 本设备保留登录态
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <Field
          label="旧密码"
          value={oldPassword}
          onChange={setOldPassword}
          placeholder="当前使用的密码"
          autoComplete="current-password"
        />
        <Field
          label="新密码"
          value={newPassword}
          onChange={setNewPassword}
          placeholder="至少 8 位"
          autoComplete="new-password"
          minLength={8}
        />
        <Field
          label="确认新密码"
          value={confirmPassword}
          onChange={setConfirmPassword}
          placeholder="再次输入新密码"
          autoComplete="new-password"
          minLength={8}
        />

        {errorMsg && (
          <p className="text-xs text-rose-500 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" /> {errorMsg}
          </p>
        )}
        {successMsg && (
          <p className="text-xs text-emerald-600 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> {successMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || !oldPassword || !newPassword || !confirmPassword}
          className="px-4 py-2 text-xs font-medium text-white bg-primary hover:bg-primary-dark disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors"
        >
          {submitting ? '提交中…' : '更新密码'}
        </button>
      </form>
    </section>
  );
};

interface FieldProps {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
  minLength?: number;
}

const Field: React.FC<FieldProps> = ({ label, value, onChange, placeholder, autoComplete, minLength }) => (
  <div className="flex items-center gap-3">
    <label className="text-xs text-text-muted w-20 flex-shrink-0">{label}</label>
    <input
      type="password"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      autoComplete={autoComplete}
      minLength={minLength}
      required
      className="flex-1 px-3 py-1.5 text-sm bg-surface-elevated border border-border-base rounded-md focus:outline-none focus:ring-2 focus:ring-primary/30"
    />
  </div>
);

const Placeholder: React.FC<{ title: string; desc: string }> = ({ title, desc }) => (
  <section className="p-6 bg-surface-base rounded-xl border border-border-base border-dashed">
    <h3 className="text-sm font-medium text-text-base">{title}</h3>
    <p className="text-xs text-text-muted mt-1">{desc}</p>
    <p className="text-xs text-text-muted mt-2 opacity-60">⏳ 待实现</p>
  </section>
);

export default AccountSecurity;
