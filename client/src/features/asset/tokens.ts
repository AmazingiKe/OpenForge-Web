// ForgeAsset Demo 模块专用设计令牌 —— 仅在 features/asset/ 内使用，不入全局 shared

export const COLORS = {
  bg: {
    primary: '111215',
    secondary: '18191c',
    tertiary: '242528',
    card: '161719',
    hover: '202226',
  },
  border: {
    light: '3a3a3a',
    default: '242528',
  },
  accent: '0ea5e9',
  accentDark: '2088df',
  accentLight: '2faaff',
} as const;

export const ColorClasses = {
  bgPrimary: 'bg-[#111215]',
  bgSecondary: 'bg-[#18191c]',
  bgTertiary: 'bg-[#242528]',
  bgCard: 'bg-[#161719]',
  bgHover: 'bg-[#202226]',
  borderDefault: 'border-[#242528]',
  borderLight: 'border-[#3a3a3a]',
  borderSubtle: 'border-white/[0.06]',
  borderHover: 'hover:border-white/20',
  accentBase: 'bg-[#0ea5e9]',
  accentDark: 'bg-[#2088df]',
  accentLight: 'bg-[#20a3ff]',
  accentLightHover: 'hover:bg-[#2faaff]',
  accentBoth: 'bg-[#2088df] hover:bg-[#2faaff]',
  accentBothLight: 'bg-[#20a3ff] hover:bg-[#2faaff]',
  textPrimary: 'text-[#ffffff]',
  textSecondary: 'text-[#a0a0a0]',
  navBtnActive: 'bg-[#2088df] text-white shadow-md',
  navBtnInactive: 'text-gray-500 hover:text-gray-300 hover:bg-[#202226]',
} as const;
