import { fetchJson, BASE_API, WECOM_SERVICE_API } from './_http';

// =========================================================================
// Interfaces
// =========================================================================

/**
 * 企业微信审批时间线条目（来自 WeComService GET /api/v1/wecom/approvals/timeline）
 */
export interface WecomApprovalTimelineItem {
  sp_no: string;
  userid: string;
  forge_user_id: string;     // 已过滤掉 null，保证有值
  sp_type: number;           // 1=请假 3=出差 4=外出 5=加班 6=调班
  sp_name: string;
  sp_status: number;         // 2=已通过
  apply_time: string | null; // ISO 字符串
  start_time: string | null; // ISO 字符串，null 表示未解析
  end_time: string | null;   // ISO 字符串，null 表示未解析
}

// =========================================================================
// API 对象
// =========================================================================

export const wecomApprovalsApi = {
  /** 查询时间线视窗内的企业微信审批事件（请假/出差等） */
  getTimeline: async (params: {
    start_date: string;  // YYYY-MM-DD
    end_date: string;    // YYYY-MM-DD
    sp_types?: string;   // 逗号分隔，默认 "1,3,4,5,6"
    sp_status?: number;  // 默认 2（已通过）
  }): Promise<WecomApprovalTimelineItem[]> => {
    try {
      const query = new URLSearchParams({
        start_date: params.start_date,
        end_date:   params.end_date,
        sp_types:   params.sp_types  ?? '1,3,4,5,6',
        sp_status:  String(params.sp_status ?? 2),
      });
      const data = await fetchJson<{
        success: boolean;
        data: WecomApprovalTimelineItem[];
        total: number;
      }>(`${WECOM_SERVICE_API}/wecom/approvals/timeline?${query.toString()}`);
      return data.data ?? [];
    } catch (err) {
      console.warn('Failed to fetch wecom approval timeline:', err);
      return [];
    }
  },
};

export const vacationApi = {
  /** 获取用户的企业微信 userid */
  getWeComUserId: async (forgeUserId: string): Promise<string | null> => {
    try {
      const data = await fetchJson<{ user_id: string; wecom_userid: string | null }>(
        `${BASE_API}/organization/users/${forgeUserId}/wecom-link`
      );
      return data.wecom_userid;
    } catch (err) {
      console.warn(`Failed to fetch wecom_userid for user ${forgeUserId}:`, err);
      return null;
    }
  },

  /** 查询企业微信用户假期余额汇总 */
  getVacationSummary: async (wecomUserId: string) => {
    try {
      return await fetchJson<{
        userid: string;
        hours: number;
        days: number;
      }>(`${WECOM_SERVICE_API}/wecom/vacation/${wecomUserId}/summary`);
    } catch (err) {
      console.warn(`Failed to fetch wecom vacation summary for user ${wecomUserId}:`, err);
      return { userid: wecomUserId, hours: 0, days: 0 };
    }
  },
};
