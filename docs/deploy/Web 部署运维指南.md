# Web 部署运维指南

## 文档信息

- **日期**: 2026-04-26
- **涉及组件**: deploy/pusher
- **状态**: 已确定
- **优先级**: 高

> 本文档面向**日常运维与故障应急**操作。设计原理与架构权衡见 [`Web 蓝绿部署方案`](./specs/Web%20蓝绿部署方案.md)。

## 1. 全栈架构速览

```
浏览器 :80 → docker nginx → 静态 dist (bind mount)
                          → /api/ → 宿主机 :8000 (NSSM forge_server)
                          → /wecom-service-api/ → 宿主机 :21868 (NSSM wecom_service)

C:\forge_web ─junction→ C:\forge_releases\<当前版本>
C:\forge_data\logs\server\{forge,wecom}\{out,err}.log    （跨版本持久日志）
```

## 2. 日常推送（按改动选 mode）

所有命令在**本机** `deploy/pusher/cli/` 目录下跑：

| 改了什么 | 命令 |
|---|---|
| `client/src/**` 前端代码 | `python push.py --mode frontend` |
| `server/forge_server/**` 后端代码 | `python push.py --mode backend` |
| `server/requirements.txt` 加新依赖 | `python push.py --mode backend` |
| 前端 + 后端一起 | `python push.py --mode fullstack`（默认）|
| `deploy/docker-compose.yml` | `python push.py --mode deploy` |
| `deploy/nginx/conf.d/*.conf` | `python push.py --mode deploy` |
| 大版本 / 不确定 | `python push.py --mode all` |

push 内部自动完成：build → 打包 → SFTP 上传 → 创建新 release → 解压 → pip install → 切 junction → 协调 docker → 重启服务 → 写 metadata → 清理旧版本。失败自动回滚。

## 3. 运维 CLI 速查

### 3.1 一键全栈快照

```bash
python ops_status.py
```

显示：当前 release / docker 容器状态 / NSSM 服务状态 / 关键端口监听 / 日志目录。**故障第一时间跑这个**。

### 3.2 Docker 编排

```bash
python docker.py up                       # 启全部容器
python docker.py down                     # 停并销毁全部
python docker.py restart [svc]            # 重启容器（不读新 yml）
python docker.py recreate [svc]           # 按最新 yml 重建容器
python docker.py status                   # ps + 容器健康
python docker.py logs <svc> --tail 200    # tail 容器日志
python docker.py logs <svc> -f            # 实时跟踪
python docker.py exec <svc> <cmd>         # 进容器执行命令
python docker.py reload-nginx             # 仅 reload 配置（不重启容器）
```

### 3.3 NSSM 服务

```bash
python service.py status [svc]            # 默认全部
python service.py start [svc]
python service.py stop [svc]
python service.py restart [svc]
python service.py logs <svc> --tail 200   # tail out + err 日志
python service.py inspect <svc>           # 打印服务全部参数
python service.py list                    # 列 config 声明的服务
```

### 3.4 蓝绿管理

```bash
python rollback.py                            # 回滚到 metadata.previous
python releases_cleanup.py                    # 默认 dry-run
python releases_cleanup.py --apply            # 真清理
python releases_cleanup.py --keep 3 --apply
```

### 3.5 故障诊断（只读，零副作用）

```bash
python diagnose.py                            # 14 项检查
python inspect_runtime.py                     # 运行时环境探针
```

## 4. 故障排查决策树

```
推送失败 / 服务异常
├── 推送过程中失败
│     push.py 内置就地回滚已自动跑；查 logs/push.log 定位
│
├── 推送成功但服务异常
│     ① python ops_status.py     看哪一层挂了
│     ② python service.py logs <svc> --tail 200   看具体错误
│     ③ python docker.py logs <container> --tail 200
│     ④ 想退版？python rollback.py
│
└── 部署目录被锁 / rename 失败
      python diagnose.py        定位锁源（docker / Defender / 残留进程）
      docker compose down       释放容器锁后重试
```

## 5. 一键回滚

```bash
python rollback.py
```

内部：读 `metadata.previous` → 切 junction 回上一版本 → `compose down + up` → 写 metadata（current/previous 互换）。**秒级生效**。回滚后再跑一次又能切回另一边（在两个版本间循环切换）。

## 6. 日志位置（远端）

```
C:\forge_data\logs\server\
├── forge\
│   ├── out.log        forge_server stdout（含 uvicorn / loguru 输出）
│   └── err.log        forge_server stderr
└── wecom\
    ├── out.log        wecom_service stdout
    └── err.log        wecom_service stderr
```

NSSM 自动按 10MB 大小轮转（旧文件 `out.log-1`、`out.log-2` ...）。

## 7. 首次部署 Checklist（新机器）

按顺序执行（每步独立可重试）：

### 7.1 远端环境前置确认

```powershell
python --version                           # 3.13+
python -c "import uvicorn, fastapi"        # 不报错
Get-Service com.docker.service             # Running, Automatic
docker ps                                  # 能列表
```

### 7.2 注册 NSSM 服务（一次性）

```bash
python nssm_register.py           # dry-run 看命令清单
python nssm_register.py --apply   # 真注册（不启动）
```

示例会创建 `forge_server` + `forge_wecom_service`。生产环境应使用专用的低权限服务账户并配置开机自启。

### 7.3 蓝绿迁移（一次性）

```bash
python releases_bootstrap.py
# 终端要求输入 MIGRATE 确认
```

把 `C:\forge_web` 真目录搬到 `C:\forge_releases\<v1>`，建立 junction。

### 7.4 首次完整推送

```bash
python push.py --mode all
```

### 7.5 验收

```bash
python ops_status.py    # 期望：3 个容器 Up + 2 个 NSSM 服务 RUNNING
                        # 端口 80 / 8000 / 21868 全部 LISTENING
```

浏览器访问 `https://forge.example.com`。

## 8. 常见坑速查

### 8.1 NSSM stop 已停止的服务报错

`nssm stop <svc>` 对一个本就 STOPPED 的服务调用会**返回非零**（"服务未启动"）。push.py 内部 `stop_services` 已容忍此错误，**手写脚本时要单独处理**，否则会被当作致命错误触发回滚。

### 8.2 wecom_service 启动几分钟后才能访问

`wecom_service` lifespan startup 阻塞执行立即同步任务，期间 21868 端口不监听。属于已知遗留问题，**等同步任务完成后端口自然可用**（看 `wecom/out.log` 最新一行判断进度）。

### 8.3 NSSM 服务起不来

可能原因排查顺序：

1. `python service.py logs <svc> --tail 100` 看错误堆栈
2. `python service.py inspect <svc>` 检查参数（路径 / 账户）
3. Administrator 密码是否改过？同步更新：
   ```powershell
   nssm set <svc> ObjectName .\Administrator <new_password>
   ```
4. Python 包是否齐？远端跑 `python -c "import xxx"` 验证

### 8.4 改 `nginx.conf` 用 reload，不要 restart

```bash
python docker.py reload-nginx       # ✅ 秒级零中断
python docker.py restart pipeline-nginx  # ❌ 5~10 秒 502
```

### 8.5 改 `docker-compose.yml` 必须 recreate

```bash
python docker.py recreate           # ✅ 按新 yml 销毁重建
python docker.py restart            # ❌ 容器复用，挂载/env 不会更新
```

或者跑 `python push.py --mode deploy` 让流程自动处理。

### 8.6 控制台中文乱码 / emoji 报 UnicodeEncodeError

Windows cmd 默认 GBK，emoji 写不进去。所有 CLI 顶部都加了：

```python
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
```

新加 CLI 文件记得带上，否则崩溃日志会被噪音淹没。

### 8.7 部署后端忘了改 `services` 列表

`config.json` 的 `services` 列表决定 push 的 backend mode 重启哪些 NSSM 服务。新增一个服务后**必须同步更新这个列表**，否则推后端不会触发该服务重启。

## 9. push 流程内部步骤（参考）

```
1. 本地 npm run build (含 frontend 时)
2. tar 打包 (按 mode include_groups 选)
3. SFTP 上传到 C:/forge_web_staging/
4. 远端创建 C:/forge_releases/<新ts>/ + tar 解压
5. 远端 pip install (含 backend 时)
6. compose down (含 deploy 时)
7. NSSM stop (含 backend 时)
8. 切 junction → 新 release
9. compose up / recreate nginx (按 mode)
10. NSSM start (含 backend 时)
11. 写 metadata.json
12. cleanup 超过 keep_count 的旧版本
```

任一步骤失败自动触发就地回滚。

## 10. 文件索引

```
deploy/pusher/
├── cli/                            所有可执行 CLI（用户调用入口）
│   ├── _bootstrap.py               共享：UTF-8 stdout + sys.path 注入
│   ├── push.py                     主入口（--mode）
│   ├── rollback.py                 一键回滚到 previous
│   ├── releases_bootstrap.py       一次性蓝绿迁移工具
│   ├── releases_cleanup.py         清理过期 release
│   ├── nssm_register.py            一次性 NSSM 服务注册
│   ├── service.py                  NSSM 服务管理
│   ├── docker.py                   docker compose 管理
│   ├── ops_status.py               全栈状态快照
│   ├── diagnose.py                 只读故障诊断
│   └── inspect_runtime.py          只读运行时侦察
├── steps/                          push 编排步骤（不直接调用）
│   ├── release_manager.py          蓝绿原语
│   ├── docker_ops.py               docker compose 编排原语
│   ├── remote_deploy.py            push 主流程的远端步骤
│   ├── rollback_step.py            push 失败时的就地回滚
│   ├── build.py                    本地前端构建
│   └── upload.py                   SFTP 上传
├── config.py / config.json         配置加载与样板
└── ssh_client.py / packager.py / context.py / logger.py
```
