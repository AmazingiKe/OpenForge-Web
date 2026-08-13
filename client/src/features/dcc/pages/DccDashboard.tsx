// DCC 页: v3 权限模型下不再挂权限码, 登录即可访问
// 待该页正式开工时再纳入新权限矩阵 (DCC.VIEW / EDIT)
export default function DccDashboard() {
  return (
    <div>
      <h1 className="text-2xl font-bold mb-4">Forge DCC</h1>
      <div className="bg-surface-elevated p-6 rounded-lg shadow">
        <p>DCC 内嵌工具模块正在开发中...</p>
      </div>
    </div>
  );
}
