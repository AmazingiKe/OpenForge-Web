import { useEffect, useState, useRef } from 'react';
import { motion } from 'motion/react';

// 职责：登录/注册页左侧吉祥物动画
// 场景：鉴权页面情感化交互——瞳孔跟随鼠标；密码输入时闭眼护隐私
// 可替换性：通过 isPasswordFocused 外部驱动闭眼；视觉参数集中在 eyeVariants / 模块顶部
export function Mascot({ isPasswordFocused }: { isPasswordFocused: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [pupilPos, setPupilPos] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isPasswordFocused || !containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2;
      const centerY = rect.top + rect.height / 2;

      const dx = e.clientX - centerX;
      const dy = e.clientY - centerY;

      const angle = Math.atan2(dy, dx);
      const distance = Math.min(5, Math.hypot(dx, dy) / 35); // 控制幅度，避免瞳孔飘出

      setPupilPos({
        x: Math.cos(angle) * distance,
        y: Math.sin(angle) * distance,
      });
    };

    window.addEventListener('mousemove', handleMouseMove);
    return () => window.removeEventListener('mousemove', handleMouseMove);
  }, [isPasswordFocused]);

  // 眼睛形态：睁眼为圆点，闭眼为细线
  const eyeVariants = {
    open: { height: 10, width: 10, borderRadius: 5, backgroundColor: '#27272a' }, // zinc-800
    closed: { height: 3, width: 16, borderRadius: 2, backgroundColor: '#71717a' }, // zinc-500
  };

  return (
    <div ref={containerRef} className="relative w-full h-full min-h-[300px] flex flex-col items-center justify-center">

      {/* 背景流光：缓慢旋转的暖冷对比光团，提供玻璃折射的视觉支撑 */}
      <div className="absolute inset-0 overflow-hidden flex items-center justify-center pointer-events-none">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 30, repeat: Infinity, ease: "linear" }}
          className="relative w-[120%] h-[120%]"
        >
          <div className="absolute top-[20%] left-[20%] w-32 h-32 bg-indigo-500/30 rounded-full blur-3xl mix-blend-multiply" />
          <div className="absolute bottom-[20%] right-[20%] w-40 h-40 bg-rose-400/30 rounded-full blur-3xl mix-blend-multiply" />
          <div className="absolute top-[40%] left-[50%] w-28 h-28 bg-cyan-400/30 rounded-full blur-3xl mix-blend-multiply" />
        </motion.div>
      </div>

      {/* 吉祥物容器 */}
      <div className="relative flex items-center justify-center z-10">

        {/* 角色 1：男孩——修长胶囊体 */}
        <motion.div
          animate={{ y: [0, -12, 0] }}
          transition={{ repeat: Infinity, duration: 5, ease: "easeInOut" }}
          className="relative w-24 h-40 bg-white/20 backdrop-blur-xl border border-white/40 shadow-[0_16px_40px_rgba(0,0,0,0.1),inset_0_1px_1px_rgba(255,255,255,0.8)] rounded-[3rem] flex flex-col items-center justify-center z-10 translate-x-6 -translate-y-4 overflow-hidden"
        >
          {/* 玻璃高光 */}
          <div className="absolute top-1 left-1 right-1 h-1/3 bg-gradient-to-b from-white/40 to-transparent rounded-t-[2.5rem] pointer-events-none" />

          {/* 眼睛 */}
          <div className="flex gap-4 mt-[-10px] z-10">
            <motion.div
              variants={eyeVariants}
              animate={isPasswordFocused ? "closed" : "open"}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="relative flex items-center justify-center shadow-sm"
            >
              <motion.div
                animate={{ x: isPasswordFocused ? 0 : pupilPos.x, y: isPasswordFocused ? 0 : pupilPos.y }}
                transition={{ type: "spring", stiffness: 400, damping: 25 }}
                className="w-full h-full bg-zinc-800 rounded-full"
              />
            </motion.div>
            <motion.div
              variants={eyeVariants}
              animate={isPasswordFocused ? "closed" : "open"}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="relative flex items-center justify-center shadow-sm"
            >
              <motion.div
                animate={{ x: isPasswordFocused ? 0 : pupilPos.x, y: isPasswordFocused ? 0 : pupilPos.y }}
                transition={{ type: "spring", stiffness: 400, damping: 25 }}
                className="w-full h-full bg-zinc-800 rounded-full"
              />
            </motion.div>
          </div>

          {/* 害羞腮红：密码 focus 时浮现 */}
          <motion.div
            animate={{ opacity: isPasswordFocused ? 1 : 0 }}
            transition={{ duration: 0.3 }}
            className="absolute top-20 flex gap-8"
          >
            <div className="w-5 h-3 bg-rose-400/40 rounded-full blur-[4px]" />
            <div className="w-5 h-3 bg-rose-400/40 rounded-full blur-[4px]" />
          </motion.div>
        </motion.div>

        {/* 角色 2：女孩——完美球体 */}
        <motion.div
          animate={{ y: [0, -10, 0] }}
          transition={{ repeat: Infinity, duration: 4.5, ease: "easeInOut", delay: 0.5 }}
          className="relative w-32 h-32 bg-white/30 backdrop-blur-2xl border border-white/50 shadow-[0_16px_40px_rgba(0,0,0,0.15),inset_0_1px_1px_rgba(255,255,255,0.9)] rounded-full flex flex-col items-center justify-center z-20 -translate-x-6 translate-y-6 overflow-hidden"
        >
          {/* 玻璃高光 */}
          <div className="absolute top-1 left-1 right-1 h-1/2 bg-gradient-to-b from-white/50 to-transparent rounded-t-full pointer-events-none" />

          {/* 眼睛 */}
          <div className="flex gap-5 mt-[-5px] z-10">
            <motion.div
              variants={eyeVariants}
              animate={isPasswordFocused ? "closed" : "open"}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="relative flex items-center justify-center shadow-sm"
            >
              <motion.div
                animate={{ x: isPasswordFocused ? 0 : pupilPos.x, y: isPasswordFocused ? 0 : pupilPos.y }}
                transition={{ type: "spring", stiffness: 400, damping: 25 }}
                className="w-full h-full bg-zinc-800 rounded-full"
              />
            </motion.div>
            <motion.div
              variants={eyeVariants}
              animate={isPasswordFocused ? "closed" : "open"}
              transition={{ type: "spring", stiffness: 300, damping: 20 }}
              className="relative flex items-center justify-center shadow-sm"
            >
              <motion.div
                animate={{ x: isPasswordFocused ? 0 : pupilPos.x, y: isPasswordFocused ? 0 : pupilPos.y }}
                transition={{ type: "spring", stiffness: 400, damping: 25 }}
                className="w-full h-full bg-zinc-800 rounded-full"
              />
            </motion.div>
          </div>

          {/* 害羞腮红 */}
          <motion.div
            animate={{ opacity: isPasswordFocused ? 1 : 0 }}
            transition={{ duration: 0.3 }}
            className="absolute top-[4.5rem] flex gap-10"
          >
            <div className="w-6 h-3 bg-rose-400/50 rounded-full blur-[5px]" />
            <div className="w-6 h-3 bg-rose-400/50 rounded-full blur-[5px]" />
          </motion.div>
        </motion.div>

      </div>

      {/* 地面投影：跟随浮动节奏的呼吸阴影 */}
      <motion.div
        animate={{ scale: [1, 0.85, 1], opacity: [0.15, 0.05, 0.15] }}
        transition={{ repeat: Infinity, duration: 4.5, ease: "easeInOut", delay: 0.25 }}
        className="absolute bottom-8 w-40 h-4 bg-zinc-500 rounded-full blur-md"
      />
    </div>
  );
}
