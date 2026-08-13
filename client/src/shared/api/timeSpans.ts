import { TimeSpan } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

// =========================================================================
// Mappers
// =========================================================================

function mapTimeSpanFromApi(data: any): TimeSpan {
  return {
    id: data.id,
    startAt: data.start_at,
    endAt: data.end_at,
    isActive: data.is_active,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

// =========================================================================
// API 对象
// =========================================================================

export const timeSpansApi = {
  /**
   * 更新时间片
   * @param id - TimeSpan ID
   * @param data - 更新数据 { startAt?, endAt? }
   */
  update: async (id: string, data: { startAt?: string; endAt?: string }): Promise<TimeSpan> => {
    const apiData: any = {};
    if (data.startAt !== undefined) apiData.start_at = data.startAt;
    if (data.endAt !== undefined) apiData.end_at = data.endAt;

    const response = await fetchJson<any>(`${BASE_API}/flow/work-units/time-spans/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(apiData),
    });
    return mapTimeSpanFromApi(response);
  },

  /**
   * 软删 / 恢复一段时间（撤销 / 重做用）
   * 同步设 TimeSpan 与其 WorkTimeLink 的 is_active，不物理删除
   * @param id - TimeSpan ID
   * @param isActive - true 恢复 / false 软删
   */
  setActive: async (id: string, isActive: boolean): Promise<void> => {
    await fetchJson(`${BASE_API}/flow/work-units/spans/${id}/active`, {
      method: 'PATCH',
      body: JSON.stringify({ is_active: isActive }),
    });
  },

  /**
   * 检测重叠
   * @param data - { assigneeId, taskIds? }
   */
  detectOverlaps: async (data: {
    assigneeId: string;
    taskIds?: string[];
  }): Promise<{
    tasks: Array<{
      work_unit_id: string;
      work_unit_name: string;
      time_span_id: string;
      start_at: string;
      end_at: string;
    }>;
    overlaps: Array<{
      task_1: string;
      task_2: string;
      overlap_start: string;
      overlap_end: string;
      overlap_days: number;
    }>;
  }> => {
    return fetchJson(`${BASE_API}/flow/time-spans/detect-overlaps`, {
      method: 'POST',
      body: JSON.stringify({
        assignee_id: data.assigneeId,
        task_ids: data.taskIds,
      }),
    });
  },

  /**
   * 平分重叠时间
   * @param data - { assigneeId, taskIds }
   */
  distributeOverlaps: async (data: {
    assigneeId: string;
    taskIds: string[];
  }): Promise<{
    success: boolean;
    updated_spans: any[];
    summary: {
      tasks_affected: number;
    };
  }> => {
    return fetchJson(`${BASE_API}/flow/time-spans/distribute-overlaps`, {
      method: 'POST',
      body: JSON.stringify({
        assignee_id: data.assigneeId,
        task_ids: data.taskIds,
      }),
    });
  },
};
