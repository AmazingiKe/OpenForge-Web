import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/shared/components/ui/Button';
import { Input } from '@/shared/components/ui/Input';
import { Hexagon, ArrowRight, Mail, Lock, User, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';
import { Mascot } from '../components/Mascot';
import { AuthBackground } from '../components/AuthBackground';
import { ROUTES } from '@/routes/constants';
import { register, parseAuthError } from '@/shared/api/auth';

// 职责：注册页面
// 场景：新用户使用邮箱 + 密码创建账号
// 可替换性：默认调用 shared/api/auth.register；若父级注入 onSubmit 则优先用注入版本
interface RegisterPageProps {
  onSubmit?: (payload: RegisterPayload) => Promise<void> | void;
}

export interface RegisterPayload {
  realName: string;
  nickname: string;
  email: string;
  password: string;
}

// 密码最小长度，避免硬编码散落
const PASSWORD_MIN_LENGTH = 8;

// 客户端表单错误结构
interface FormErrors {
  realName?: string;
  email?: string;
  password?: string;
  confirm?: string;
}

export default function RegisterPage({ onSubmit }: RegisterPageProps) {
  const navigate = useNavigate();
  const [realName, setRealName] = useState('');
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [success, setSuccess] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  // 客户端校验：仅做最小可用校验，真实校验由后端兜底
  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (realName.trim().length < 2) {
      next.realName = '请输入真实姓名（至少 2 个字符）';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      next.email = '邮箱格式不正确';
    }
    if (password.length < PASSWORD_MIN_LENGTH) {
      next.password = `密码至少 ${PASSWORD_MIN_LENGTH} 位`;
    }
    if (confirm !== password) {
      next.confirm = '两次输入的密码不一致';
    }
    return next;
  };

  // 密码强度提示：长度 + 字符多样性的轻量评估
  const passwordHint = useMemo(() => {
    if (!password) return null;
    const hasLetter = /[A-Za-z]/.test(password);
    const hasDigit = /\d/.test(password);
    const hasSymbol = /[^A-Za-z0-9]/.test(password);
    const score = [password.length >= PASSWORD_MIN_LENGTH, hasLetter, hasDigit, hasSymbol].filter(Boolean).length;
    if (score <= 1) return { label: '太弱', color: 'text-rose-500' };
    if (score === 2) return { label: '一般', color: 'text-amber-500' };
    if (score === 3) return { label: '不错', color: 'text-orange-600' };
    return { label: '很强', color: 'text-emerald-600' };
  }, [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setSuccess(null);
    const next = validate();
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      if (onSubmit) {
        await onSubmit({
          realName: realName.trim(),
          nickname: nickname.trim(),
          email: email.trim(),
          password,
        });
      } else {
        const result = await register({
          real_name: realName.trim(),
          nickname: nickname.trim() || null,
          email: email.trim(),
          password,
        });
        setSuccess(result.message);
      }
    } catch (err) {
      const authErr = parseAuthError(err);
      setServerError(authErr ? authErr.message : '注册失败，请稍后再试');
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
            <Mascot isPasswordFocused={isPasswordFocused} />
          </div>

          <div className="text-center mt-auto">
            <h2 className="text-lg font-medium text-zinc-900">加入 Forge</h2>
            <p className="text-sm text-zinc-500 mt-1">欢迎你同志，我们是站在一边的！</p>
          </div>
        </div>

        {/* 右侧：注册表单 */}
        <div className="w-full md:w-7/12 p-8 md:p-12 flex flex-col justify-center">
          <div className="mb-8">
            <h1 className="text-2xl font-semibold text-zinc-900 tracking-tight mb-2">创建账号</h1>
            <p className="text-zinc-500 text-sm">填写以下信息开始使用</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* 真实姓名（必填）：用于权限、审计、对接 HR 系统 */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-zinc-700 ml-1">真实姓名</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <User className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                </div>
                <Input
                  type="text"
                  placeholder="张三（需要真实姓名哦，不然校验会失败哦）"
                  className="pl-10 bg-zinc-50/50 focus:bg-white"
                  value={realName}
                  onChange={(e) => setRealName(e.target.value)}
                  maxLength={32}
                  required
                />
              </div>
              {errors.realName && (
                <p className="text-xs text-rose-500 ml-1 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> {errors.realName}
                </p>
              )}
            </div>

            {/* 花名（可选）：展示在协作场景，默认回退到真实姓名 */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-zinc-700 ml-1">
                花名 <span className="text-zinc-400 font-normal">（可选，emm最好填吧！可以叫我小名我叫小G嘿嘿）</span>
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Sparkles className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                </div>
                <Input
                  type="text"
                  placeholder="小G"
                  className="pl-10 bg-zinc-50/50 focus:bg-white"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  maxLength={32}
                />
              </div>
            </div>

            {/* 邮箱 */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-zinc-700 ml-1">邮箱</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Mail className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                </div>
                <Input
                  type="email"
                  placeholder="xx@qq.com（可以使用你的qq邮箱等）"
                  className="pl-10 bg-zinc-50/50 focus:bg-white"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              {errors.email && (
                <p className="text-xs text-rose-500 ml-1 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> {errors.email}
                </p>
              )}
            </div>

            {/* 密码 */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between ml-1">
                <label className="text-sm font-medium text-zinc-700">密码</label>
                {passwordHint && (
                  <span className={`text-xs font-medium ${passwordHint.color}`}>
                    强度：{passwordHint.label}
                  </span>
                )}
              </div>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Lock className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                </div>
                <Input
                  type="password"
                  placeholder={`至少 ${PASSWORD_MIN_LENGTH} 位`}
                  className="pl-10 bg-zinc-50/50 focus:bg-white"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onFocus={() => setIsPasswordFocused(true)}
                  onBlur={() => setIsPasswordFocused(false)}
                  minLength={PASSWORD_MIN_LENGTH}
                  required
                />
              </div>
              {errors.password && (
                <p className="text-xs text-rose-500 ml-1 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> {errors.password}
                </p>
              )}
            </div>

            {/* 确认密码 */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-zinc-700 ml-1">确认密码</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                  <Lock className="h-5 w-5 text-zinc-400" strokeWidth={1.5} />
                </div>
                <Input
                  type="password"
                  placeholder="再次输入密码"
                  className="pl-10 bg-zinc-50/50 focus:bg-white"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  onFocus={() => setIsPasswordFocused(true)}
                  onBlur={() => setIsPasswordFocused(false)}
                  required
                />
                {confirm && confirm === password && (
                  <div className="absolute inset-y-0 right-0 pr-3.5 flex items-center pointer-events-none">
                    <CheckCircle2 className="w-5 h-5 text-emerald-500" strokeWidth={1.8} />
                  </div>
                )}
              </div>
              {errors.confirm && (
                <p className="text-xs text-rose-500 ml-1 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5" /> {errors.confirm}
                </p>
              )}
            </div>

            {serverError && (
              <p className="text-xs text-rose-500 ml-1 flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" /> {serverError}
              </p>
            )}
            {success && (
              <p className="text-xs text-emerald-600 ml-1 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {success}
              </p>
            )}

            <Button type="submit" className="w-full mt-4 group" disabled={submitting || !!success}>
              {submitting ? '创建中…' : success ? '已提交审批' : '创建账号'}
              {!submitting && !success && <ArrowRight className="ml-2 w-4 h-4 group-hover:translate-x-1 transition-transform" />}
            </Button>
          </form>

          <div className="mt-8 text-center">
            <p className="text-sm text-zinc-500">
              已有账号？{' '}
              <button
                type="button"
                onClick={() => navigate(ROUTES.AUTH_LOGIN)}
                className="text-orange-600 font-medium hover:text-orange-700 hover:underline transition-colors"
              >
                返回登录
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
