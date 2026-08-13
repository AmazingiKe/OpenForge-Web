import { motion } from 'motion/react';

// 职责：鉴权场景共享的暖色调背景层
// 场景：登录 / 注册 / 找回密码等鉴权页面统一背景
// 可替换性：替换 NOISE_SVG 改变颗粒质感；改 BLOBS 配色即可换主题色调
//
// 视觉构成：
//   1. 三团暖色光斑，各自缓慢漂移制造"呼吸"
//   2. 一层 SVG fractalNoise 颗粒，制造胶片磨砂质感

// 噪点纹理：内联 SVG，避免外部资源依赖
// baseFrequency 越高颗粒越细，0.9 接近 Apple 系统壁纸的颗粒密度
const NOISE_SVG =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

// 单个光斑的动画/样式配置
interface BlobConfig {
  className: string;
  drift: { x: number[]; y: number[] };
  duration: number;
}

// 三个光斑的位置 / 颜色 / 漂移轨迹
// 漂移幅度刻意控制在 ±30px 内，保证"似动非动"而非明显移动
const BLOBS: BlobConfig[] = [
  {
    className:
      'absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-orange-200/50 blur-[100px]',
    drift: { x: [0, 30, -10, 0], y: [0, -20, 20, 0] },
    duration: 28,
  },
  {
    className:
      'absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-amber-200/45 blur-[100px]',
    drift: { x: [0, -25, 15, 0], y: [0, 25, -15, 0] },
    duration: 32,
  },
  {
    className:
      'absolute top-[20%] right-[10%] w-[30%] h-[30%] rounded-full bg-rose-200/30 blur-[100px]',
    drift: { x: [0, 18, -28, 0], y: [0, -18, 12, 0] },
    duration: 24,
  },
];

export function AuthBackground() {
  return (
    <>
      {/* 暖色光斑：每团独立周期漂移，避免整体同步呈现机械感 */}
      {BLOBS.map((blob, i) => (
        <motion.div
          key={i}
          animate={{ x: blob.drift.x, y: blob.drift.y }}
          transition={{ duration: blob.duration, repeat: Infinity, ease: 'easeInOut' }}
          className={`${blob.className} pointer-events-none`}
        />
      ))}

      {/* 噪点颗粒层：静态 SVG，混合模式 overlay，透明度极低保持克制 */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.07] mix-blend-overlay"
        style={{ backgroundImage: NOISE_SVG }}
      />
    </>
  );
}
