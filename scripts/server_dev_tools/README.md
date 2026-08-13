# Forge Dev Kitool

> 本地 dev / 测试场景的统一 CLI — typer + REPL + Tab 补全

替代散落的 `python server_dev.py` / `python client_dev.py` 等入口, 提供一站式服务/端口管理.

---

## 📁 目录结构

```
scripts/server_dev_tools/
├── dev_kitool.py          # ⭐ 统一入口 (typer + REPL)
├── _services/
│   ├── base.py            #   BaseService 抽象 + RunMode 枚举 (dev / preview)
│   ├── _orchestrator.py   #   并发启停 + SERVICES_REGISTRY (服务清单)
│   ├── client_vite.py     #   前端 Vite (port 25566 / preview 25565)
│   ├── forge_api.py       #   ForgeAPI uvicorn (port 8000)
│   ├── wecom.py           #   WeCom uvicorn (port 21868)
│   └── port_utils.py      #   Windows 端口诊断 + taskkill 清理
├── logs/                  # preview 模式日志 + REPL 历史
└── requirements.txt
```

> 新增服务: 在 `_services/` 加一个继承 `BaseService` 的类 → 在 `_orchestrator.SERVICES_REGISTRY` 注册一行 → 完事.

---

## 🚀 快速上手

### 安装依赖

```bash
pip install -r scripts/server_dev_tools/requirements.txt
```

### 子命令一览

```bash
# 启动 (无参 → 弹交互式选单, 按数字勾选 / 按字母选预设)
python scripts/server_dev_tools/dev_kitool.py start

# 启动 (指定服务名, 任意组合)
python scripts/server_dev_tools/dev_kitool.py start forge-api
python scripts/server_dev_tools/dev_kitool.py start forge-api wecom
python scripts/server_dev_tools/dev_kitool.py start client -m preview

# 启动 (预设组合: all / server / web / api)
python scripts/server_dev_tools/dev_kitool.py start server   # forge-api + wecom (仅后端)
python scripts/server_dev_tools/dev_kitool.py start web      # forge-api + client (前端 + 主 API)
python scripts/server_dev_tools/dev_kitool.py start api      # 仅 forge-api
python scripts/server_dev_tools/dev_kitool.py start all      # 全部

# 状态 (查实际端口占用 + PID + 进程名)
python scripts/server_dev_tools/dev_kitool.py status

# 端口清单 (纯配置视图)
python scripts/server_dev_tools/dev_kitool.py ports

# 杀端口 (默认 y/N 确认; -y 跳过)
python scripts/server_dev_tools/dev_kitool.py kill-port 8000
python scripts/server_dev_tools/dev_kitool.py kill-port 8000 -y

# 一键清场 (全部已注册服务端口)
python scripts/server_dev_tools/dev_kitool.py kill-all -y

# 按服务名停 (== 按服务名找端口 → taskkill)
python scripts/server_dev_tools/dev_kitool.py stop forge-api
python scripts/server_dev_tools/dev_kitool.py stop          # 全部

# 重启 (kill 占用 → 启动 mode)
python scripts/server_dev_tools/dev_kitool.py restart forge-api -y
python scripts/server_dev_tools/dev_kitool.py restart -m preview -y

# 看 preview 日志 (dev 模式直出终端, 无文件)
python scripts/server_dev_tools/dev_kitool.py logs forge-api -n 100

# 无参 → 进 REPL
python scripts/server_dev_tools/dev_kitool.py
dev> start forge-api
dev> kill-port 8000 -y
dev> status
dev> exit
```

### 别名 (推荐)

```powershell
# PowerShell $PROFILE
function fdev { python D:\dev\amazing_ike_code_hub\forge_web\scripts\server_dev_tools\dev_kitool.py $args }
# fdev start / fdev status / fdev (进 REPL)
```

```bash
# bash ~/.bashrc
alias fdev='python /d/dev/amazing_ike_code_hub/forge_web/scripts/server_dev_tools/dev_kitool.py'
```

---

## 🧱 设计要点

### 服务清单 = 单一真源

`_services/_orchestrator.py` 的 `SERVICES_REGISTRY: dict[str, type[BaseService]]` 是所有服务的唯一注册中心. CLI / REPL 自动补全 / status 都从它派生.

### RunMode

- `dev`: uvicorn `--reload` / vite `npm run dev`, 输出直出终端
- `preview`: 无热更新 / vite `npm run preview`, 日志写 `logs/<svc>.log` (供 NSSM / 长跑用)

### 端口运维: 必须 taskkill /F /T

- `Get-NetTCPConnection -LocalPort N -State Listen` 查占用
- `taskkill /F /T /PID <pid>` 杀进程 + 子进程 (uvicorn `--reload` 会 fork reloader, 必须连带)
- ⚠️ 严禁用 `pkill` / `Stop-Process` — Git Bash 下会假成功留 zombie 占端口

### 默认 y/N 防误触

`kill-port` / `kill-all` / `restart` / `stop` 默认都弹 y/N, 加 `-y` 跳过 (自动化 / CI 用).

---

## 🩹 排查

| 现象 | 处理 |
|---|---|
| 中文乱码 | 入口文件已 `sys.stdout.reconfigure(encoding="utf-8")`; 若仍乱码切到 Windows Terminal / 升级 Python |
| `Get-NetTCPConnection` 找不到 | Windows 8 以下不支持; 改用 `netstat -ano \| findstr :PORT` 的实现 |
| `npm.cmd` 未找到 | 装 Node.js, 确保 PATH; client_vite.py 优先 `npm.cmd` 后 `npm` |
| REPL Tab 不补全 | 装 `prompt_toolkit>=3`; Windows 旧 cmd 可能不支持, 切到 Windows Terminal |
