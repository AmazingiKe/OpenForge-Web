# Salvage 服务读取 SMB(IP) 路径失败排查

## 症状

- salvage 部署到服务器后，扫描/读取 `\\192.0.2.141\project_share` 这类 UNC(IP) 路径失败
- 但用 Administrator 远程登录服务器,资源管理器 / cmd **手动能直接访问**这些路径

## 根因

> SMB 共享的访问权限按「身份」走,而 Windows 服务默认的身份在网络上不是"你"。

1. UNC 路径 `\\IP\share` 不是本地文件,访问时要先拿一个身份去 NAS 做 SMB 认证,能否读取决于 NAS 认不认这个身份。
2. NSSM 服务默认跑在 `LocalSystem`(SYSTEM) 账户:本机权限极高,但**一出网络**对外出示的是「机器账户」(`域\机器名$`),而 NAS 共享只授权给了某个用户 → 拒绝访问 / 路径找不到。
3. 手动访问能成功,是因为用的是 Administrator 交互登录的用户凭证;NAS 认这个账户。

| 谁在访问 | 网络身份 | NAS 认不认 |
| --- | --- | --- |
| 人手动点(远程桌面/cmd) | Administrator(交互登录) | ✅ |
| 服务跑(改之前) | 机器账户(SYSTEM 对外) | ❌ |
| 服务跑(改之后) | Administrator | ✅ |

关键认知:**同一台服务器,"人在用"和"服务在用"是两个不同的网络身份。映射盘、SMB 凭证绑在登录用户会话上,服务不继承交互会话里的任何东西。**

技术背景:salvage 的 `dirscan/scanner.go` 用 `filepath.WalkDir(root, …)` 直接走 OS 文件系统读路径,root 是 DB 里存的 UNC 路径(见 `.env` 的 `SALVAGE_NAS_PATH_MAP` 左侧),因此读 UNC 时就是一次 SMB 认证。

## 诊断

```powershell
# 看 salvage 服务跑在哪个账户;输出 LocalSystem / NT AUTHORITY\SYSTEM 即坐实
sc.exe qc forge_salvage_service
nssm get forge_salvage_service ObjectName
```

## 修复

把服务改用有 SMB 权限的用户身份运行(`ObjectName` 必须**同时给用户名和密码**):

```powershell
nssm set forge_salvage_service ObjectName ".\Administrator" "<Administrator 密码>"
nssm restart forge_salvage_service
nssm get forge_salvage_service ObjectName   # 应回显 .\Administrator
```

> 公开部署时应使用专用的低权限服务账号，并通过部署平台的安全凭据存储提供密码；不要把密码写入仓库。

### 常见报错

- `Setting "ObjectName" requires both a username and password!` → 漏了密码,补上即可
- 密码不对 → 换服务器真实 Administrator 密码
- 账户缺少「作为服务登录」权限 → 本地安全策略 → 用户权限分配 → 作为服务登录 → 加 Administrator(nssm 通常会自动授予)

## 验证

```powershell
# 列得出来即说明凭证通了
Get-ChildItem "\\192.0.2.141\project_share" | Select-Object -First 5
```

再在 salvage 前端触发一次目录扫描,确认 UNC 路径不再报错。

## 注意:重新部署会被打回 LocalSystem

服务账户目前是手动改的。重建 / 重装服务后会回到默认 `LocalSystem`,需重跑上面的 `nssm set`,或把这一步固化进 `deploy/pusher` 部署脚本。

## 边界:这只解决 dirscan(SMB) 那块

TrueNAS 雷达横幅走的是 `wss://nas.example.com/websocket`（HTTP/WS，见 `.env` 的 `PROJECT_TRUENAS_WS_URL`），与服务账户**无关**。若 TrueNAS 也连不上，那是防火墙/TLS 的另一类问题，换账户无法解决，需单独排查。
