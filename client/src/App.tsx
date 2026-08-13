import { RouterProvider } from 'react-router-dom';
import { router } from './routes';
import { ToastProvider } from '@/shared/components/Toast';
import { VersionUpdateBanner } from '@/shared/components/VersionUpdateBanner';
import { AuthProvider } from '@/shared/context/AuthContext';
import { CategoryProvider } from '@/shared/context/CategoryContext';

/**
 * Provider 顺序约定:
 * - AuthProvider 必须最外: 全局登录态
 * - CategoryProvider 在内: 依赖 useAuth(), 登录后才拉分类字典
 *   (放外面会在未登录态拿到 401 然后陷入空数据, 登录后无人触发重试)
 * - ToastProvider 在 Router 外, 任意页面都能弹
 */
function App() {
  return (
    <AuthProvider>
      <CategoryProvider>
        <ToastProvider>
          <RouterProvider router={router} />
          <VersionUpdateBanner />
        </ToastProvider>
      </CategoryProvider>
    </AuthProvider>
  );
}

export default App;
