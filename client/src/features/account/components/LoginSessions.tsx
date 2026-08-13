import React, { useCallback, useEffect, useState } from 'react';
import { Monitor, Smartphone, Tablet, Loader2 } from 'lucide-react';
import { listMySessions, revokeMySession, type SessionItem } from '@/shared/api/account';
import { parseUserAgent, type DeviceType } from '@/shared/utils/uaParser';
import { useToast } from '@/shared/components/Toast';

/**
 * 登录设备 / 会话
 *
 * 职责: 列出当前用户所有活跃 session, 支持远程退出 (当前设备除外)
 * 场景: /account/sessions 路由出口
 * 可替换性:
 *   - 数据/吊销走 shared/api/account, UA 解析走 shared/utils/uaParser, 本组件只管渲染交互
 *   - 设备图标按 deviceType 查表 (DEVICE_ICON), 新增类型只加一项
 * 备注: 后端时间为 naive UTC, 此处按 UTC 解析后算相对时间
 */

const DEVICE_ICON: Record<DeviceType, React.ElementType> = {
  desktop: Monitor,
  mobile: Smartphone,
  tablet: Tablet,
};

// 相对时间阈值 (秒)
const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86400;

// 是否带时区信息 (Z 或 ±HH:MM); 后端 naive UTC 无后缀, 需补 Z 再解析
const TZ_SUFFIX_RE = /[zZ]|[+-]\d{2}:?\d{2}$/;

function parseUtc(iso: string): number {
  if (TZ_SUFFIX_RE.test(iso)) {
    return new Date(iso).getTime();
  }
  return new Date(`${iso}Z`).getTime();
}

function formatRelative(iso: string | null): string {
  if (!iso) {
    return '未知';
  }
  const diffSec = Math.floor((Date.now() - parseUtc(iso)) / 1000);
  if (diffSec < SECONDS_PER_MINUTE) {
    return '刚刚';
  }
  if (diffSec < SECONDS_PER_HOUR) {
    return `${Math.floor(diffSec / SECONDS_PER_MINUTE)} 分钟前`;
  }
  if (diffSec < SECONDS_PER_DAY) {
    return `${Math.floor(diffSec / SECONDS_PER_HOUR)} 小时前`;
  }
  return `${Math.floor(diffSec / SECONDS_PER_DAY)} 天前`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

// 绝对时间 (本地时区): YYYY-MM-DD HH:mm
function formatAbsolute(iso: string | null): string {
  if (!iso) {
    return '未知';
  }
  const d = new Date(parseUtc(iso));
  const date = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return `${date} ${time}`;
}

export const LoginSessions: React.FC = () => {
  const { show } = useToast();
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  // 两段式确认: 记录当前正在确认退出的会话 id
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listMySessions();
      setSessions(rows);
    } catch {
      setError('加载登录设备失败, 请稍后重试');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    try {
      await revokeMySession(id);
      setSessions((prev) => prev.filter((s) => s.sessionId !== id));
      show('success', '已退出该设备');
    } catch {
      show('error', '退出失败, 请重试');
    } finally {
      setRevokingId(null);
      setConfirmingId(null);
    }
  };

  return (
    <div className="w-full px-8 py-12">
      <header className="mb-8">
        <h2 className="text-[22px] font-semibold tracking-tight text-account-text">
          登录设备
        </h2>
        <p className="mt-2 text-[15px] text-account-muted">
          查看并管理所有正在登录的设备 / 浏览器, 可远程退出非当前设备。
        </p>
      </header>

      {loading && (
        <div className="flex items-center gap-2 text-[14px] text-account-muted">
          <Loader2 className="h-4 w-4 animate-spin" />
          加载中…
        </div>
      )}

      {!loading && error && (
        <div className="rounded-xl border border-account-border bg-surface-elevated p-6 text-[14px] text-account-muted">
          {error}
          <button
            type="button"
            onClick={() => void load()}
            className="ml-3 text-account-accent hover:underline"
          >
            重试
          </button>
        </div>
      )}

      {!loading && !error && (
        <section className="flex flex-col gap-4">
          {sessions.map((s) => {
            const ua = parseUserAgent(s.userAgent);
            const Icon = DEVICE_ICON[ua.deviceType];
            const confirming = confirmingId === s.sessionId;
            const revoking = revokingId === s.sessionId;
            return (
              <div
                key={s.sessionId}
                className="flex items-center gap-4 rounded-2xl border border-account-border bg-surface-elevated p-5"
              >
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-account-border/40">
                  <Icon className="h-5 w-5 text-account-text" strokeWidth={1.75} />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-account-text">
                      {ua.browser} · {ua.os}
                    </span>
                    {s.isCurrent && (
                      <span className="flex-shrink-0 rounded-full bg-account-accent/10 px-2 py-0.5 text-[11px] font-medium text-account-accent">
                        当前设备
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-[13px] text-account-muted">
                    {s.ipAddress || '未知 IP'}
                  </div>
                  {/* 创建时间(首次登录) + 更新时间(最后活跃); 绝对时间为主, 活跃附相对感知 */}
                  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-account-muted">
                    <span>首次登录 {formatAbsolute(s.issuedAt)}</span>
                    <span>
                      最后活跃 {formatAbsolute(s.lastSeenAt)}
                      <span className="ml-1 opacity-70">({formatRelative(s.lastSeenAt)})</span>
                    </span>
                  </div>
                </div>

                {/* 当前设备不在此退出 (会把自己踢下线), 引导走右上角退出登录 */}
                {!s.isCurrent && !confirming && (
                  <button
                    type="button"
                    onClick={() => setConfirmingId(s.sessionId)}
                    className="flex-shrink-0 rounded-full border border-account-border px-3.5 py-1.5 text-[13px] font-medium text-account-text transition-colors hover:bg-account-border/40"
                  >
                    退出此设备
                  </button>
                )}

                {!s.isCurrent && confirming && (
                  <div className="flex flex-shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={revoking}
                      onClick={() => void handleRevoke(s.sessionId)}
                      className="flex items-center gap-1.5 rounded-full bg-danger px-3.5 py-1.5 text-[13px] font-medium text-text-inverse transition-opacity hover:opacity-90 disabled:opacity-60"
                    >
                      {revoking && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      确认退出
                    </button>
                    <button
                      type="button"
                      disabled={revoking}
                      onClick={() => setConfirmingId(null)}
                      className="rounded-full px-3 py-1.5 text-[13px] font-medium text-account-muted transition-colors hover:text-account-text disabled:opacity-60"
                    >
                      取消
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {sessions.length === 0 && (
            <div className="rounded-xl border border-dashed border-account-border bg-surface-elevated p-6 text-[14px] text-account-muted">
              暂无活跃会话。
            </div>
          )}
        </section>
      )}
    </div>
  );
};

export default LoginSessions;
