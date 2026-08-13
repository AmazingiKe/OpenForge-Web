/**
 * 时间线条目复合身份 编解码（机制，无业务）
 * 职责：把 (unitId, spanId) 编成时间线一条 bar 的唯一 id，并可逆解码
 * 场景：一任务多段时，每段各自成条；选中/拖拽/删除以「条」为粒度（ADR-0009）
 * 可替换性：分隔符与编码规则集中此处，禁止业务侧硬拼字符串
 */

/** 复合 id 分隔符：选用双冒号，避免与 UUID 内的连字符冲突 */
const TASK_KEY_SEP = '::';

/** 时间线一条 bar 的复合身份来源 */
export interface TaskKeyParts {
  unitId: string; // 聚合根 WorkUnit id
  spanId: string; // 段 TimeSpan id
}

/**
 * 编码：(unitId, spanId) → 复合 id
 * 用于 selectedTaskIds / draggingIdRef 等以字符串为身份的场景
 */
export function encodeTaskKey(unitId: string, spanId: string): string {
  return `${unitId}${TASK_KEY_SEP}${spanId}`;
}

/**
 * 解码：复合 id → (unitId, spanId)
 * 兼容旧的「裸 unitId」：无分隔符时 spanId 返回空串，由调用方兜底
 */
export function decodeTaskKey(key: string): TaskKeyParts {
  const idx = key.indexOf(TASK_KEY_SEP);
  if (idx < 0) {
    return { unitId: key, spanId: '' };
  }
  const unitId = key.slice(0, idx);
  const spanId = key.slice(idx + TASK_KEY_SEP.length);
  return { unitId, spanId };
}
