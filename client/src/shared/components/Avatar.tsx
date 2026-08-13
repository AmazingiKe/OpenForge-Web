import React from 'react';
import BoringAvatar from 'boring-avatars';

/**
 * 通用头像组件
 *
 * 职责 (机制): 统一渲染规则 — 有 src 显示真实头像; 无 src 生成 boring-avatars 确定性 SVG
 * 场景: AvatarUploader 回落 / UserMenu / AccountHome / 任何需要展示用户头像的地方
 * 可替换性 (策略):
 *   - 调色板 / variant 默认值固定在本组件, 全站视觉一致; 个别场景可 override
 *   - seed 决定 SVG 模式, 优先用 user.id (跨设备稳定), 缺则用 name
 *   - 后续若换 UI 库, 改本文件即可, 上层组件零感知
 */

export interface AvatarProps {
  /** 已上传头像 URL (优先级最高); 为空则走 boring-avatars 生成 */
  src?: string | null;
  /** 显示名 (alt + boring-avatars fallback seed) */
  name?: string | null;
  /** 确定性种子, 建议传 user.id; 不传则用 name */
  seed?: string | null;
  /** 边长 px, 默认 40 */
  size?: number;
  /** boring-avatars 风格, 全站默认 marble */
  variant?: 'marble' | 'beam' | 'pixel' | 'sunset' | 'ring' | 'bauhaus';
  /** 自定义 className 拼到外层 div */
  className?: string;
  /** 是否带边框 (与上传/会员卡场景区分) */
  bordered?: boolean;
}

// 全站统一调色, 与 tokens 视觉调性对齐 (冷色 + 暖色点缀)
const DEFAULT_PALETTE = ['#3B82F6', '#06B6D4', '#10B981', '#F59E0B', '#EF4444'];

export const Avatar: React.FC<AvatarProps> = ({
  src,
  name,
  seed,
  size = 40,
  variant = 'marble',
  className = '',
  bordered = true,
}) => {
  const borderClass = bordered ? 'border border-surface-border' : '';
  // seed 优先级: 显式 seed > name > 占位字符串 (避免 boring-avatars 抛错)
  const finalSeed = seed || name || 'forge-anon';

  if (src) {
    return (
      <img
        src={src}
        alt={name || 'avatar'}
        width={size}
        height={size}
        className={`rounded-full object-cover ${borderClass} ${className}`}
        draggable={false}
      />
    );
  }

  // boring-avatars 输出的是 SVG; 用 div 包裹便于统一圆角和边框
  return (
    <div
      className={`rounded-full overflow-hidden inline-flex ${borderClass} ${className}`}
      style={{ width: size, height: size }}
      aria-label={name || 'avatar'}
    >
      <BoringAvatar
        size={size}
        name={finalSeed}
        variant={variant}
        colors={DEFAULT_PALETTE}
      />
    </div>
  );
};

export default Avatar;
