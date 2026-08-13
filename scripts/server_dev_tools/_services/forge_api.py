from pathlib import Path
from .base import BaseService, RunMode


class ForgeAPIService(BaseService):
    """
    职责: 管理 ForgeAPI (uvicorn) 进程的启动与停止
    场景: dev 带热更新，preview 无热更新
    可替换性: 端口/应用路径通过类属性集中管理
    """

    name = "forge-api"
    port = 8000
    APP = "forge_server.main:app"

    def command(self) -> list[str]:
        cmd = ["uvicorn", self.APP, "--host", "0.0.0.0", "--port", str(self.port)]
        if self.mode == RunMode.DEV:
            cmd.append("--reload")
        return cmd

    def cwd(self) -> Path:
        return self.root / "server"
