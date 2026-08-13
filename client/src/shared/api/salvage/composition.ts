/**
 * 职责: 项目构成扫描 REST API（读取 + 手动单项目/全局触发）
 * 场景: ProjectDetail 拉构成、卡片/详情页触发扫描、雷达页触发全局扫描
 * 可替换性: 构成为只读展示数据，后端已返回 camel 无关的 snake_case，前端类型直接对齐，无映射层
 */

import type { ProjectComposition } from "@/shared/types/salvage";
import { salvageHttp, SalvageApiError } from "./_client";
import { SALVAGE_ENDPOINTS } from "./_endpoints";
import type { ScanTriggerResponse } from "./projects";

// 构成扫描深度：shallow 仅一层快速估算 / deep 全量递归（缺省 deep）
export type CompositionScanKind = "shallow" | "deep";

export const compositionApi = {
  /** 读取项目构成；从未扫描过时后端 404 → 返回 null（调用方区分"未扫描"与"出错"） */
  async get(projectId: string): Promise<ProjectComposition | null> {
    try {
      return await salvageHttp.get<ProjectComposition>(
        SALVAGE_ENDPOINTS.projectComposition(projectId),
      );
    } catch (err) {
      if (err instanceof SalvageApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  },

  /** 触发单项目构成扫描（异步；已在跑时后端 409）；kind 缺省 deep */
  scan(
    projectId: string,
    kind: CompositionScanKind = "deep",
  ): Promise<ScanTriggerResponse> {
    return salvageHttp.post<ScanTriggerResponse>(
      SALVAGE_ENDPOINTS.projectCompositionScan(projectId),
      { query: { kind } },
    );
  },

  /** 触发全局构成扫描（异步顺序逐项目；已在跑时后端 409）；kind 缺省 deep */
  scanAll(kind: CompositionScanKind = "deep"): Promise<ScanTriggerResponse> {
    return salvageHttp.post<ScanTriggerResponse>(
      SALVAGE_ENDPOINTS.projectsCompositionScanAll(),
      { query: { kind } },
    );
  },
};
