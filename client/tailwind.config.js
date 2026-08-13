/** @type {import('tailwindcss').Config} */
export default {
  content: [
    // 1. 根 HTML 入口文件
    "./index.html", 
    // 2. 扫描 src/ 目录下所有可能包含类名的文件
    // 这里的 **/{...} 确保它找到 src/pages, src/components 等所有子目录
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class', // 使用 class 策略而不是 media，这样只有手动添加 dark class 才会应用暗色模式
  theme: {
    extend: {},
  },
  plugins: [],
}

