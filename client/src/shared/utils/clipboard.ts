/**
 * 职责: 剪贴板写入的唯一住所（含非安全上下文降级）
 * 场景: navigator.clipboard 只在 HTTPS / localhost 存在；
 *       内网 http 访问（IP / 域名）时为 undefined，须降级 execCommand 方案
 * 可替换性: 全站复制一律走本函数，禁止业务组件直接调 navigator.clipboard
 */

export async function copyText(text: string): Promise<boolean> {
  // 安全上下文优先走标准 API
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 权限被拒等情况，落到降级方案
    }
  }

  // 降级：隐藏 textarea + execCommand（http 内网环境唯一可用手段）
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let succeeded = false;
  try {
    succeeded = document.execCommand('copy');
  } catch {
    succeeded = false;
  }
  document.body.removeChild(textarea);
  return succeeded;
}
