import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/Input';
import { Hexagon, ArrowRight, Mail, Lock, AlertCircle, KeyRound } from 'lucide-react';
import { Mascot } from '../components/Mascot';
import { AuthBackground } from '../components/AuthBackground';
import { ROUTES } from '@/routes/constants';
import { login, setupPassword, parseAuthError } from '@/shared/api/auth';
import { useAuth } from '@/shared/context/AuthContext';

/**
 * 登录页
 *
 * 职责: 邮箱密码登录, 自动识别"首次登录无密码"分支转设密
 * 场景: /auth/login
 * 可替换性: API 走 shared/api/auth, 跳转走 routes/constants
 *
 * 两种 UI 模式:
 *   - login (默认): 邮箱 + 密码
 *   - setup: 提交后端发现账号无 credential, 后端发回 setup_token, 此处
 *     无缝切换为"新密码 + 确认密码"卡片; 提交完成自动登录
 */

type Mode = 'login' | 'setup';

export default function LoginPage() {
  const navigate = useNavigate();
  const { refresh } = useAuth();

  const [mode, setMode] = useState<Mode>('login');

  // login mode 状态
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);

  // setup mode 状态
  const [setupToken, setSetupToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const result = await login({ email: email.trim(), password });
      if (result.needsInitialPassword) {
        // 切换到设密分支, 持住 token, 清空密码字段
        setSetupToken(result.setupToken);
        setMode('setup');
        setPassword('');
        setNewPassword('');
        setConfirmPassword('');
        return;
      }
      // 正常成功
      await refresh();
      navigate(ROUTES.FLOW, { replace: true });
    } catch (err) {
      const authErr = parseAuthError(err);
      if (authErr) {
        setErrorMsg(authErr.message);
      } else {
        setErrorMsg('登录失败，请稍后再试');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!setupToken) {
      setErrorMsg('设密链接已失效, 请重新登录');
      setMode('login');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('密码至少 8 位');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('两次输入的密码不一致');
      return;
    }
    setSubmitting(true);
    try {
      await setupPassword({ setup_token: setupToken, new_password: newPassword });
      await refresh();
      navigate(ROUTES.FLOW, { replace: true });
    } catch (err) {
      const authErr = parseAuthError(err);
      if (authErr) {
        setErrorMsg(authErr.message);
        if (authErr.code === 'INVALID_SETUP_TOKEN') {
          // token 失效就回退到登录分支让用户重来
          setMode('login');
          setSetupToken(null);
        }
      } else {
        setErrorMsg('设置密码失败, 请稍后再试');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#faf6f1] relative overflow-hidden font-sans p-4 md:p-8">
      <AuthBackground />

      <div className="w-full max-w-[900px] bg-white/80 backdrop-blur-xl rounded-[2rem] shadow-[0_8px_40px_rgba(0,0,0,0.04)] border border-white/50 relative z-10 flex flex-col md:flex-row overflow-hidden">

        {/* 左侧：吉祥物动画区 */}
        <div className="w-full md:w-5/12 bg-orange-50/40 p-8 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-zinc-200/50 relative">
          <div className="absolute top-8 left-8 flex items-center gap-2">
            <div className="w-8 h-8 bg-zinc-900 rounded-lg flex items-center justify-center shadow-md">
              <Hexagon className="w-5 h-5 text-white" strokeWidth={2} />
            </div>
            <span className="font-semibold text-zinc-900 tracking-tight">Forge</span>
          </div>

          <div className="mt-12 mb-4 w-full">
            <Mascot isPasswordFocused={isPasswordFocused || mode === 'setup'} />
          </div>

          <div className="text-center mt-auto">
            <h2 className="text-lg font-medium text-zinc-900">欢迎使用 Forge平台</h2>
            <p className="text-sm text-zinc-500 mt-1">艺术挑战技术，技术启发艺术</p>
          </div>
        </div>

        {/* 右侧：表单区, 按 mode 切换 */}
        <div className="w-full md:w-7/12 p-8 md:p-12 flex flex-col justify-center">
          {mode === 'login' && (
            <>
              <div className="mb-8">
                <h1 className="text-2xl font-semibold text-zinc-900 tracking-tight mb-2">登录</h1>
                <p className="text-zinc-500 text-sm">请输入你的账号信息以继续</p>
              </div>

              <form onSubmit={handleLogin} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-zinc-700 ml-1">邮箱</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <Mail className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                    </div>
                    <Input
                      type="email"
                      placeholder="name@forge.com"
                      className="pl-10 bg-zinc-50/50 focus:bg-white"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-zinc-700 ml-1">密码</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <Lock className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                    </div>
                    <Input
                      type="password"
                      placeholder="••••••••"
                      className="pl-10 bg-zinc-50/50 focus:bg-white"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onFocus={() => setIsPasswordFocused(true)}
                      onBlur={() => setIsPasswordFocused(false)}
                      required
                    />
                  </div>
                  <p className="text-[11px] text-zinc-400 ml-1 mt-1">
                    首次登录请随意输入, 系统会自动引导你设置密码
                  </p>
                </div>

                {errorMsg && (
                  <p className="text-xs text-rose-500 ml-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> {errorMsg}
                  </p>
                )}

                <Button type="submit" className="w-full mt-4 group" disabled={submitting}>
                  {submitting ? '登录中…' : '登录'}
                  {!submitting && (
                    <ArrowRight className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  )}
                </Button>
              </form>

              <div className="mt-8 text-center">
                <p className="text-sm text-zinc-500">
                  还没有账号？{' '}
                  <button
                    type="button"
                    onClick={() => navigate(ROUTES.AUTH_REGISTER)}
                    className="text-orange-600 font-medium hover:text-orange-700 hover:underline transition-colors"
                  >
                    创建账号
                  </button>
                </p>
              </div>
            </>
          )}

          {mode === 'setup' && (
            <>
              <div className="mb-8">
                <h1 className="text-2xl font-semibold text-zinc-900 tracking-tight mb-2 flex items-center gap-2">
                  <KeyRound className="w-6 h-6 text-orange-600" />
                  首次登录
                </h1>
                <p className="text-zinc-500 text-sm">
                  你的账号 <span className="font-medium text-zinc-700">{email}</span> 还未设置密码,
                  请创建你的首次登录密码
                </p>
              </div>

              <form onSubmit={handleSetup} className="space-y-5">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-zinc-700 ml-1">新密码</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <Lock className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                    </div>
                    <Input
                      type="password"
                      placeholder="至少 8 位"
                      className="pl-10 bg-zinc-50/50 focus:bg-white"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={8}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-zinc-700 ml-1">确认密码</label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <Lock className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                    </div>
                    <Input
                      type="password"
                      placeholder="再次输入新密码"
                      className="pl-10 bg-zinc-50/50 focus:bg-white"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={8}
                    />
                  </div>
                </div>

                {errorMsg && (
                  <p className="text-xs text-rose-500 ml-1 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> {errorMsg}
                  </p>
                )}

                <Button type="submit" className="w-full mt-4 group" disabled={submitting}>
                  {submitting ? '提交中…' : '设置密码并登录'}
                  {!submitting && (
                    <ArrowRight className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  )}
                </Button>

                <button
                  type="button"
                  onClick={() => { setMode('login'); setErrorMsg(null); }}
                  className="w-full text-xs text-zinc-500 hover:text-zinc-700 underline mt-2"
                >
                  返回登录
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
