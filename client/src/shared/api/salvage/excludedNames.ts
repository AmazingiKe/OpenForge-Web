/**
 * 职责: 非项目名称黑名单 REST API（手动登记「肯定不是项目」的文件夹名）
 * 场景: 设置页统一管理 + 雷达卡片「标记为非项目」快捷加黑
 * 可替换性: 纯 CRUD，后端 salvage_excluded_names 表
 */

import { salvageHttp } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";

export interface ExcludedName {
  id: string;
  name: string;
  reason: string | null;
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

interface ListResponse {
  items: ExcludedName[];
  total: number;
}

export const excludedNamesApi = {
  async list(onlyEnabled = false): Promise<ExcludedName[]> {
    const res = await salvageHttp.get<ListResponse>(SALVAGE_ENDPOINTS.excludedNames(), {
      query: { only_enabled: onlyEnabled || undefined },
    });
    return res.items;
  },

  create(name: string, reason?: string): Promise<ExcludedName> {
    return salvageHttp.post<ExcludedName>(SALVAGE_ENDPOINTS.excludedNames(), {
      body: { name, reason },
    });
  },

  remove(id: string): Promise<void> {
    return salvageHttp.delete<void>(SALVAGE_ENDPOINTS.excludedName(id));
  },
};
