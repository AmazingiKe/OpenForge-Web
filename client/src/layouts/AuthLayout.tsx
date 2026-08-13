import { Outlet } from 'react-router-dom';

export default function AuthLayout() {
  return (
    <div className="min-h-screen bg-bg-page-dark flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
           <h1 className="text-3xl font-bold bg-gradient-to-r from-primary-light to-primary-pale bg-clip-text text-transparent">{__FORGE_APP_NAME__}</h1>
           <p className="text-primary-pale mt-2">Pipeline Management System</p>
        </div>
        <div className="bg-surface-elevated rounded-xl shadow-2xl p-8">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
