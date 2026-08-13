import { AIProviderConfig } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// =========================================================================
// Mappers
// =========================================================================

function mapAIProviderConfigFromApi(data: any): AIProviderConfig {
  return {
    id: data.id,
    name: data.name,
    code: data.code,
    note: data.note,
    tag: Array.isArray(data.tag) ? data.tag : [],
    protocol: data.protocol,
    apiBase: data.api_base,
    apiKeyMasked: data.api_key_masked,
    hasApiKey: Boolean(data.has_api_key),
    defaultModel: data.default_model,
    isDefault: Boolean(data.is_default),
    isActive: Boolean(data.is_active),
    sortOrder: Number(data.sort_order || 0),
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

// =========================================================================
// API 对象
// =========================================================================

export const aiConfigApi = {
  /** 获取已配置的 AI provider 列表 */
  getProviders: async (): Promise<{ providers: string[]; default_provider: string }> => {
    return fetchJson(`${BASE_API}/ai/providers`);
  },

  /** 获取通用模型配置库 */
  config: {
    getAll: async (params?: { code?: string; tag?: string }): Promise<AIProviderConfig[]> => {
      const q = new URLSearchParams();
      if (params?.code) q.set('code', params.code);
      if (params?.tag) q.set('tag', params.tag);
      const suffix = q.toString() ? `?${q.toString()}` : '';
      const data = await fetchJson<any[]>(`${BASE_API}/ai/providers/config${suffix}`);
      return data.map(mapAIProviderConfigFromApi);
    },

    getById: async (id: string): Promise<AIProviderConfig> => {
      const data = await fetchJson<any>(`${BASE_API}/ai/providers/config/${id}`);
      return mapAIProviderConfigFromApi(data);
    },

    create: async (payload: {
      name: string;
      code?: string;
      note?: string;
      tag?: string[];
      protocol: string;
      api_base?: string;
      api_key?: string;
      default_model: string;
      is_default?: boolean;
      is_active?: boolean;
      sort_order?: number;
    }): Promise<AIProviderConfig> => {
      const data = await fetchJson<any>(`${BASE_API}/ai/providers/config`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      return mapAIProviderConfigFromApi(data);
    },

    update: async (
      id: string,
      payload: Partial<{
        name: string;
        code: string;
        note: string;
        tag: string[];
        protocol: string;
        api_base: string;
        api_key: string;
        default_model: string;
        is_default: boolean;
        is_active: boolean;
        sort_order: number;
      }>
    ): Promise<AIProviderConfig> => {
      const data = await fetchJson<any>(`${BASE_API}/ai/providers/config/${id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      return mapAIProviderConfigFromApi(data);
    },

    delete: async (id: string): Promise<void> => {
      await fetchJson(`${BASE_API}/ai/providers/config/${id}`, { method: 'DELETE' });
    },

    test: async (
      id: string,
      payload?: { test_tag?: string; prompt?: string }
    ): Promise<{ provider: string; model: string; success: boolean; message: string; elapsed_ms?: number }> => {
      return fetchJson(`${BASE_API}/ai/providers/config/${id}/test`, {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      });
    },
  },
};

export const aiChatApi = {
  /** 获取该用户该周下已保存的状态面板 AI 建议结果（最新在前） */
  getStatusAdviceResults: async (params: {
    user_id: string;
    week_start: string;
  }): Promise<Array<{
    id: string;
    user_id: string;
    week_start: string;
    provider: string;
    model: string;
    content: string;
    tone: string;
    usage?: Record<string, unknown>;
    created_at: string;
  }>> => {
    const q = new URLSearchParams({
      user_id: params.user_id,
      week_start: params.week_start,
    });
    return fetchJson(`${BASE_API}/ai/status-advice/results?${q}`);
  },
};
