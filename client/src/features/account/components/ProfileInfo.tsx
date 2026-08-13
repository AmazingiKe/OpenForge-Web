import React, { useEffect, useState } from 'react';
import { useAuth } from '@/shared/context/AuthContext';
import { AvatarUploader } from '@/shared/components/AvatarUploader';
import { uploadMyAvatar, deleteMyAvatar } from '@/shared/api/account';

/**
 * 我的资料 (个人资料展示与编辑入口)
 *
 * 职责: 当前登录用户的基本信息 + 头像管理
 * 场景: /account/info 路由出口
 * 可替换性:
 *   - 头像策略走 account API; 通用控件复用 AvatarUploader
 *   - 用户身份从 useAuth() 读取 (单一事实源, 不再依赖 FlowProvider 的 mock currentUserId)
 */

export const ProfileInfo: React.FC = () => {
  const { currentUser: me, loading, refresh } = useAuth();

  // 本地副本: 上传成功后即时刷新头像显示, 避免等下一次拉 /account/info
  const [avatarUrl, setAvatarUrl] = useState<string | null>(me?.avatar ?? null);

  // me 从无到有时同步 (首次加载 / refresh 完成)
  useEffect(() => {
    setAvatarUrl(me?.avatar ?? null);
  }, [me?.avatar]);

  if (loading) {
    return <div className="p-6 text-text-muted">加载中...</div>;
  }

  if (!me) {
    return (
      <div className="p-6 text-text-muted">
        当前未登录, <a href="/auth/login" className="text-primary underline">去登录</a>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-8">
      <header>
        <h2 className="text-lg font-semibold text-text-base">我的资料</h2>
      </header>

      <section className="flex items-start gap-8 p-6 bg-surface-base rounded-xl border border-border-base">
        <AvatarUploader
          value={avatarUrl}
          size={120}
          seed={me.userId}
          name={me.name}
          onUpload={async (file) => {
            const result = await uploadMyAvatar(file);
            // 上传后立即拉一次最新账号信息 (avatar key 同步到 context)
            void refresh();
            return { url: result.url };
          }}
          onDelete={async () => {
            await deleteMyAvatar();
            void refresh();
          }}
          onChange={(url) => setAvatarUrl(url)}
        />

        <div className="flex-1 space-y-3">
          <Field label="真实姓名" value={me.name} />
          <Field label="花名" value={me.nickname || '—'} />
          <Field label="邮箱 / 账号" value={me.email || '—'} />
          <Field label="电话" value={me.phone || '—'} />
        </div>
      </section>
    </div>
  );
};

interface FieldProps {
  label: string;
  value: string;
  mono?: boolean;
}

const Field: React.FC<FieldProps> = ({ label, value, mono }) => (
  <div className="flex items-baseline gap-3">
    <span className="text-xs text-text-muted w-20 flex-shrink-0">{label}</span>
    <span className={`text-sm text-text-base ${mono ? 'font-mono break-all' : ''}`}>
      {value}
    </span>
  </div>
);

export default ProfileInfo;
