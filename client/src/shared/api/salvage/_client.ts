/**
 * 职责: Salvage Service 底层 HTTP 客户端（fetch 封装 + 具名错误类）
 * 场景: 三 lane（Radar/Archive/Scavenge）所有 REST 调用统一走 request<T>
 * 可替换性: 后端协议 / 鉴权 / 拦截器变更只动本文件
 */

import { SALVAGE_API_BASE } from "./_endpoints";

// ============ 错误类型 ============

export interface SalvageApiErrorBody {
  error?: string;
  code?: string;
  [k: string]: unknown;
}

/** Salvage 后端业务错误：4xx/5xx 抛此 */
export class SalvageApiError extends Error {
  public readonly status: number;
  public readonly url: string;
  public readonly details: SalvageApiErrorBody | null;

  constructor(
    message: string,
    status: number,
    url: string,
    details: SalvageApiErrorBody | null,
  ) {
    super(message);
    this.name = "SalvageApiError";
    this.status = status;
    this.url = url;
    this.details = details;
  }
}

// ============ 内部工具 ============

const DEFAULT_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  Accept: "application/json",
};

// 后端语义：缺省 X-Actor = "system"；本前端尚未接入用户上下文，先固定占位
// TODO: 接入登录态后从 auth context 注入
const DEFAULT_ACTOR = "forge_web";

function isJsonResponse(res: Response): boolean {
  const ct = res.headers.get("content-type");
  if (!ct) {
    return false;
  }
  return ct.includes("application/json");
}

async function parseErrorBody(res: Response): Promise<SalvageApiErrorBody | null> {
  if (!isJsonResponse(res)) {
    return null;
  }
  // 读 body 失败属于罕见路径，直接放过：上层只关心主错误
  const data = (await res.json().catch(() => null)) as SalvageApiErrorBody | null;
  return data;
}

// ============ 请求入口 ============

export interface SalvageRequestInit extends Omit<RequestInit, "body"> {
  body?: unknown;
  /** 业务覆盖 X-Actor */
  actor?: string;
  /** 查询参数（自动 url-encode；undefined/null 跳过） */
  query?: Record<string, string | number | boolean | undefined | null>;
}

function buildUrl(path: string, query?: SalvageRequestInit["query"]): string {
  if (!query) {
    return path;
  }
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) {
      continue;
    }
    sp.append(k, String(v));
  }
  const qs = sp.toString();
  if (!qs) {
    return path;
  }
  return `${path}?${qs}`;
}

/**
 * 通用请求；非 2xx 抛 SalvageApiError
 * - 204/205 返回 undefined（调用方用 T = void 表达）
 * - 仅按 Content-Type 解析 JSON，其他类型当 text 返回（场景几乎无；保险用 unknown）
 */
export async function request<T>(
  path: string,
  init?: SalvageRequestInit,
): Promise<T> {
  const url = buildUrl(path, init?.query);

  const actor = init?.actor ?? DEFAULT_ACTOR;
  const headers: Record<string, string> = {
    ...DEFAULT_HEADERS,
    "X-Actor": actor,
    ...(init?.headers as Record<string, string> | undefined),
  };

  const bodyToSend = init?.body === undefined ? undefined : JSON.stringify(init.body);

  const res = await fetch(url, {
    method: init?.method ?? "GET",
    credentials: "same-origin",
    headers,
    body: bodyToSend,
    signal: init?.signal,
  });

  if (!res.ok) {
    const details = await parseErrorBody(res);
    const msg = details?.error ?? `${res.status} ${res.statusText}`;
    throw new SalvageApiError(`[salvage] ${msg}`, res.status, url, details);
  }

  // 无内容
  if (res.status === 204 || res.status === 205) {
    return undefined as unknown as T;
  }

  if (isJsonResponse(res)) {
    return (await res.json()) as T;
  }

  // 非 JSON 兜底：返回原始文本（极少见，保守处理）
  const text = await res.text();
  return text as unknown as T;
}

// 仅暴露最简别名，禁止业务文件直接 fetch
export const salvageHttp = {
  get<T>(path: string, init?: SalvageRequestInit): Promise<T> {
    return request<T>(path, { ...init, method: "GET" });
  },
  post<T>(path: string, init?: SalvageRequestInit): Promise<T> {
    return request<T>(path, { ...init, method: "POST" });
  },
  patch<T>(path: string, init?: SalvageRequestInit): Promise<T> {
    return request<T>(path, { ...init, method: "PATCH" });
  },
  put<T>(path: string, init?: SalvageRequestInit): Promise<T> {
    return request<T>(path, { ...init, method: "PUT" });
  },
  delete<T>(path: string, init?: SalvageRequestInit): Promise<T> {
    return request<T>(path, { ...init, method: "DELETE" });
  },
};

export { SALVAGE_API_BASE };
