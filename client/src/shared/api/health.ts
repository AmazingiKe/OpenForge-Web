import { fetchJson, BASE_API } from './_http';

// =========================================================================
// API 对象
// =========================================================================

export const healthApi = {
  /** 健康检查 */
  check: async (): Promise<{ status: string; database: boolean }> => {
    return fetchJson(`${BASE_API}/health`);
  },
};

/**
 * 时间线布局偏好 API（团队共享，支持乐观锁）
 */
export const timelineLayoutPrefsApi = {
  /** 获取所有布局偏好 */
  getAll: async (): Promise<Array<{
    id: string;
    work_unit_id: string;
    row_index: number | null;
    is_pinned: boolean;
    is_hidden: boolean;
    note: string | null;
    version: number;
    is_active: boolean;
    created_at: string;
    updated_at: string;
  }>> => {
    return fetchJson(`${BASE_API}/flow/timeline-layout-prefs`);
  },

  /** 获取指定 WorkUnit 的布局偏好 */
  getByWorkUnitId: async (workUnitId: string) => {
    return fetchJson(`${BASE_API}/flow/timeline-layout-prefs/${workUnitId}`);
  },

  /** 创建布局偏好 */
  create: async (pref: {
    work_unit_id: string;
    row_index?: number | null;
    is_pinned?: boolean;
    is_hidden?: boolean;
    note?: string | null;
  }) => {
    return fetchJson(`${BASE_API}/flow/timeline-layout-prefs`, {
      method: 'POST',
      body: JSON.stringify(pref),
    });
  },

  /** 更新布局偏好（带乐观锁检查） */
  update: async (id: string, pref: {
    row_index?: number | null;
    is_pinned?: boolean;
    is_hidden?: boolean;
    note?: string | null;
    version: number;
  }) => {
    const response = await fetch(`${BASE_API}/flow/timeline-layout-prefs/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(pref),
    });

    if (response.status === 409) {
      throw new Error('VERSION_CONFLICT');
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error('🚨 [API Error] Response:', {
        status: response.status,
        statusText: response.statusText,
        body: errorText
      });
      throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }

    return response.json();
  },

  /** 删除布局偏好 */
  delete: async (id: string) => {
    return fetchJson(`${BASE_API}/flow/timeline-layout-prefs/${id}`, {
      method: 'DELETE',
    });
  },
};
