/**
 * Kidoo 外部生产库·只读 API（唯一实现）
 *
 * 职责: 收敛 /api/v1/kidoo/* 端点，供批量创建拉镜头、Kidoo 面板等消费。
 * 边界: Kidoo 是外部系统，返回体沿用其 snake_case schema，不做 camelCase 映射。
 * 只读: 仅 GET；写操作不属于本模块。
 */
import type { KidooProject, KidooShot } from '@/shared/types';
import { fetchJson, BASE_API } from './_http';

const KIDOO_API = `${BASE_API}/kidoo`;

export const kidooApi = {
  /** Kidoo 项目列表（按创建时间倒序，由后端排） */
  getProjects: async (): Promise<KidooProject[]> => {
    return fetchJson<KidooProject[]>(`${KIDOO_API}/projects`);
  },

  /** 指定 Kidoo 项目的镜头列表（含帧范围、序列、集） */
  getShots: async (projectId: string): Promise<KidooShot[]> => {
    return fetchJson<KidooShot[]>(`${KIDOO_API}/projects/${projectId}/shots`);
  },
};
