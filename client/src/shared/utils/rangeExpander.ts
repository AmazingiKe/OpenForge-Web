/**
 * 批量 Code 录入展开
 *
 * 职责: 把多行 / 逗号分隔文本展开成去重有序的 code 列表
 *   - 普通行         → 原样作为一个 code（如 "sh010"）
 *   - 范围行          → 按数字区间展开（如 "sh010-sh030" / "sh010-030"）
 *   - 带步长范围行    → 末尾 x<步长> 控制递增（如 "shot0010-0100x10"，VFX 帧序列惯例）
 * 场景: 批量新建制作任务时，一次录入大量镜号 / 资产号
 * 可替换性: 纯函数，无副作用，独立可测
 */

/** 单个范围最多展开的条目数：防止 "sh1-sh99999" 误生成海量 code */
const MAX_RANGE_SIZE = 500;

/** 前缀 + 末尾连续数字的拆分（如 "sh010" → ["sh", "010"]） */
const PREFIX_WITH_NUMBER = /^(.*?)(\d+)$/;

/**
 * 右端步长后缀（如 "0100x10" 末尾的 "x10"），捕获步长数字
 * lookbehind 要求 x 前紧邻数字：避免把 "sfx100" 这类前缀含 x 的右端误判为步长
 */
const STEP_SUFFIX = /(?<=\d)x(\d+)$/i;

export interface ExpandCodeResult {
  /** 展开 + 去重后的 code 列表（保持首次出现顺序） */
  codes: string[];
  /** 无法解析的原始行（范围非法 / 超上限），供 UI 提示 */
  invalidLines: string[];
}

/**
 * 解析单条范围表达式，成功返回展开列表，失败返回 null
 * 约定: 左端必须是「前缀 + 数字」；右端可带相同前缀或仅数字
 *   补零位宽取左端数字字符串长度（"010" → 宽度 3）
 *   右端可追加 "x<步长>" 控制递增（缺省步长 1）：
 *     "shot0010-0100x10" → 0010,0020,...,0100
 */
function expandRangeExpression(raw: string): string[] | null {
  const parts = raw.split('-');
  if (parts.length !== 2) return null;

  const left = parts[0].trim();
  let right = parts[1].trim();

  const leftMatch = left.match(PREFIX_WITH_NUMBER);
  if (!leftMatch) return null;

  const prefix = leftMatch[1];
  const startStr = leftMatch[2];

  // 剥离右端步长后缀 "x<step>"（区分大小写不敏感），默认步长 1
  let step = 1;
  const stepMatch = right.match(STEP_SUFFIX);
  if (stepMatch) {
    step = parseInt(stepMatch[1], 10);
    if (step < 1) return null;
    right = right.slice(0, stepMatch.index).trim();
  }

  // 右端：可写 "sh030" 或纯数字 "030"
  let endStr = right;
  const rightMatch = right.match(PREFIX_WITH_NUMBER);
  if (rightMatch) {
    // 右端带前缀时必须与左端一致，否则视为非法
    if (rightMatch[1] !== '' && rightMatch[1] !== prefix) return null;
    endStr = rightMatch[2];
  }
  if (!/^\d+$/.test(endStr)) return null;

  const start = parseInt(startStr, 10);
  const end = parseInt(endStr, 10);
  if (end < start) return null;

  // 按实际生成条目数校验上限（步长会显著减少条目）
  const itemCount = Math.floor((end - start) / step) + 1;
  if (itemCount > MAX_RANGE_SIZE) return null;

  const width = startStr.length;
  const result: string[] = [];
  for (let n = start; n <= end; n += step) {
    result.push(`${prefix}${String(n).padStart(width, '0')}`);
  }
  return result;
}

/**
 * 把多行录入文本展开成 code 列表
 * @param text 多行文本（每行一个 code 或一段范围）
 */
export function expandCodeRange(text: string): ExpandCodeResult {
  const seen = new Set<string>();
  const codes: string[] = [];
  const invalidLines: string[] = [];

  // 分隔符：换行 / 英文逗号 / 中文逗号，三者等价（范围表达式内不含逗号，安全）
  const lines = text.split(/[\r\n,，]+/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let produced: string[];
    if (trimmed.includes('-')) {
      const expanded = expandRangeExpression(trimmed);
      if (expanded === null) {
        invalidLines.push(trimmed);
        continue;
      }
      produced = expanded;
    } else {
      produced = [trimmed];
    }

    for (const code of produced) {
      if (seen.has(code)) continue;
      seen.add(code);
      codes.push(code);
    }
  }

  return { codes, invalidLines };
}
