/**
 * User-Agent 轻量解析 (机制层)
 *
 * 职责: 把原始 UA 字符串归一成「浏览器 / 系统 / 设备类型」, 供 UI 粗粒度展示
 * 场景: 登录设备列表 (LoginSessions) 把 user_agent 显示成「Chrome · Windows」
 * 可替换性:
 *   - 规则纯数据驱动 (BROWSER_RULES / OS_RULES), 新增匹配只加一行, 不碰逻辑
 *   - 仅做展示级识别, 不解析版本号; 需要精确时整体换 ua-parser-js 不影响调用方
 */

export type DeviceType = 'desktop' | 'mobile' | 'tablet';

export interface ParsedUA {
  browser: string;
  os: string;
  deviceType: DeviceType;
}

interface UARule {
  test: RegExp;
  label: string;
}

const UNKNOWN_LABEL = '未知';

// 顺序敏感: 越具体越靠前 (Edge/Opera 基于 Chromium, UA 同时含 Chrome, 需先命中)
const BROWSER_RULES: UARule[] = [
  { test: /Edg\//i, label: 'Edge' },
  { test: /OPR\/|Opera/i, label: 'Opera' },
  { test: /Firefox\//i, label: 'Firefox' },
  { test: /Chrome\//i, label: 'Chrome' },
  { test: /Safari\//i, label: 'Safari' },
];

// 顺序敏感: iOS 设备 UA 含 "like Mac OS X", 需在 macOS 前命中
const OS_RULES: UARule[] = [
  { test: /Windows NT/i, label: 'Windows' },
  { test: /iPhone|iPad|iPod/i, label: 'iOS' },
  { test: /Mac OS X/i, label: 'macOS' },
  { test: /Android/i, label: 'Android' },
  { test: /Linux/i, label: 'Linux' },
];

const TABLET_RE = /iPad|Tablet/i;
const MOBILE_RE = /Mobile|iPhone|iPod/i;

function matchLabel(ua: string, rules: UARule[]): string {
  for (const rule of rules) {
    if (rule.test.test(ua)) {
      return rule.label;
    }
  }
  return UNKNOWN_LABEL;
}

function detectDeviceType(ua: string): DeviceType {
  // 平板优先于手机判定 (iPad 不含 "Mobile", 但需归类平板)
  if (TABLET_RE.test(ua)) {
    return 'tablet';
  }
  if (MOBILE_RE.test(ua)) {
    return 'mobile';
  }
  return 'desktop';
}

/**
 * 解析 UA → {浏览器, 系统, 设备类型}; 空值/无法识别均落「未知」
 */
export function parseUserAgent(ua: string | null): ParsedUA {
  if (!ua) {
    return { browser: UNKNOWN_LABEL, os: UNKNOWN_LABEL, deviceType: 'desktop' };
  }
  return {
    browser: matchLabel(ua, BROWSER_RULES),
    os: matchLabel(ua, OS_RULES),
    deviceType: detectDeviceType(ua),
  };
}
