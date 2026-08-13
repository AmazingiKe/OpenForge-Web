import { AiConversationDetail, AiConversationSnapshot, AiConversationSummary } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// --- Mappers ---

function mapConversationSummaryFromApi(data: any): AiConversationSummary {
  return {
    id: data.id,
    title: data.title,
    projectId: data.project_id,
    updatedAt: data.updated_at,
  };
}

function mapConversationDetailFromApi(data: any): AiConversationDetail {
  return {
    ...mapConversationSummaryFromApi(data),
    messages: {
      turns: data.messages?.turns ?? [],
      agentMessages: data.messages?.agent_messages ?? [],
    },
  };
}

function mapSnapshotToApi(snapshot: AiConversationSnapshot): any {
  return {
    turns: snapshot.turns,
    agent_messages: snapshot.agentMessages,
  };
}

// --- API ---

export const aiConversationsApi = {
  /** 当前用户最近会话列表（不带快照） */
  list: async (): Promise<AiConversationSummary[]> => {
    const data = await fetchJson<any[]>(`${BASE_API}/ai/conversations`);
    return data.map(mapConversationSummaryFromApi);
  },
  /** 取单个会话完整快照 */
  get: async (id: string): Promise<AiConversationDetail> => {
    const data = await fetchJson<any>(`${BASE_API}/ai/conversations/${id}`);
    return mapConversationDetailFromApi(data);
  },
  /** 新建会话（首轮对话结束后调用） */
  create: async (input: {
    title: string;
    projectId?: string | null;
    snapshot: AiConversationSnapshot;
  }): Promise<AiConversationDetail> => {
    const data = await fetchJson<any>(`${BASE_API}/ai/conversations`, {
      method: 'POST',
      body: JSON.stringify({
        title: input.title,
        project_id: input.projectId ?? null,
        messages: mapSnapshotToApi(input.snapshot),
      }),
    });
    return mapConversationDetailFromApi(data);
  },
  /** 覆写会话快照（每轮对话结束后调用） */
  update: async (
    id: string,
    input: { title?: string; snapshot?: AiConversationSnapshot },
  ): Promise<AiConversationSummary> => {
    const apiData: any = {};
    if (input.title !== undefined) {
      apiData.title = input.title;
    }
    if (input.snapshot !== undefined) {
      apiData.messages = mapSnapshotToApi(input.snapshot);
    }
    const data = await fetchJson<any>(`${BASE_API}/ai/conversations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(apiData),
    });
    return mapConversationSummaryFromApi(data);
  },
  /** 软删除会话 */
  remove: async (id: string): Promise<void> => {
    await fetchJson<any>(`${BASE_API}/ai/conversations/${id}`, { method: 'DELETE' });
  },
};
