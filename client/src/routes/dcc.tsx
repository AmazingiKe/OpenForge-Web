import { createBrowserRouter } from 'react-router-dom';
import DccLayout from '../layouts/DccLayout';
import DccDashboard from '../features/dcc/pages/DccDashboard';

/**
 * DCC 面板路由配置
 * DCC 面板通过独立的 dcc.html 入口加载，不需要 basename 前缀
 * DCC Python 脚本通过 URL hash 或 path 指定加载的面板
 */
export const dccRouter = createBrowserRouter([
  {
    path: '/',
    element: <DccLayout />,
    children: [
      {
        index: true,
        element: <DccDashboard />,
      },
    ],
  },
]);
