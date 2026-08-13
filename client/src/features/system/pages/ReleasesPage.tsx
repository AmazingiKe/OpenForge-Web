/**
 * 职责: 展示当前/历史版本列表 (来自后端 /system/versions)
 * 场景: 设置 → 系统 → 版本历史 入口; 也可直接访问 /system/releases
 * 可替换性: 数据来源全在 systemVersionApi, 视觉为纯展示, 无业务耦合
 */
import { useEffect, useState } from 'react';
import { systemVersionApi, type AppVersionInfo } from '@/shared/api/system';

const CLIENT_VERSION = __APP_VERSION__;
const CLIENT_UUID = __BUILD_UUID__;

export default function ReleasesPage() {
  const [list, setList] = useState<AppVersionInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    systemVersionApi
      .history()
      .then((rows) => {
        if (!cancelled) setList(rows);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err?.message || err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-4xl p-6">
      <h1 className="mb-4 text-2xl font-semibold">版本历史</h1>

      <div className="mb-6 rounded-lg border bg-gray-50 p-4 dark:bg-gray-800">
        <p className="text-sm text-gray-600 dark:text-gray-300">当前客户端</p>
        <p className="mt-1 font-mono text-sm">
          {CLIENT_VERSION} · {CLIENT_UUID}
        </p>
      </div>

      {loading && <p className="text-sm text-gray-500">加载中…</p>}
      {error && <p className="text-sm text-red-600">加载失败: {error}</p>}

      {!loading && !error && (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b bg-gray-100 text-left dark:bg-gray-800">
              <th className="px-3 py-2">版本</th>
              <th className="px-3 py-2">构建指纹</th>
              <th className="px-3 py-2">构建时间</th>
              <th className="px-3 py-2">Git</th>
              <th className="px-3 py-2">首次启用</th>
            </tr>
          </thead>
          <tbody>
            {list.map((row) => {
              const isCurrent = row.buildUuid === CLIENT_UUID;
              return (
                <tr
                  key={row.buildUuid}
                  className={`border-b ${isCurrent ? 'bg-emerald-50 dark:bg-emerald-900/30' : ''}`}
                >
                  <td className="px-3 py-2 font-medium">
                    {row.version}
                    {isCurrent && <span className="ml-2 text-xs text-emerald-700">● 当前</span>}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-gray-600">{row.buildUuid}</td>
                  <td className="px-3 py-2">{new Date(row.builtAt).toLocaleString()}</td>
                  <td className="px-3 py-2 font-mono text-xs">{row.gitCommit || '-'}</td>
                  <td className="px-3 py-2">
                    {row.releasedAt ? new Date(row.releasedAt).toLocaleString() : '-'}
                  </td>
                </tr>
              );
            })}
            {list.length === 0 && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-gray-500">
                  暂无历史记录
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}
