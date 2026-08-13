"""
职责: Windows 端口诊断/清理工具 (Get-NetTCPConnection + taskkill /F)
场景: dev_kitool status / kill-port / restart 等命令
可替换性: 切换到 Linux 时改 _query_via_powershell 为 ss / lsof 实现

⚠️ Windows 必须用 taskkill /F /PID; pkill / Stop-Process 在 Git Bash 下可能假成功留 zombie
"""
from __future__ import annotations

import subprocess
from dataclasses import dataclass
from typing import Optional


# PowerShell 调用模板 (避免每条命令重复拼装)
_PS_WRAP = 'powershell -NoProfile -Command "{inner}"'
# 单次端口查询超时 (秒)
_PORT_QUERY_TIMEOUT = 10
# taskkill 超时 (秒)
_TASKKILL_TIMEOUT = 10


@dataclass(frozen=True)
class PortOccupant:
    """端口占用者快照"""
    port: int
    pid: int
    process_name: str  # 进程名 (如 python.exe / node.exe), 查不到为 ""


def _run_ps(inner: str, timeout: int = _PORT_QUERY_TIMEOUT) -> subprocess.CompletedProcess:
    """执行一条 PowerShell 命令, 内层双引号做转义"""
    escaped = inner.replace('"', '\\"')
    cmd = _PS_WRAP.format(inner=escaped)
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, shell=True)


def query_port(port: int) -> Optional[PortOccupant]:
    """查询端口占用; 没占用返回 None

    使用 Get-NetTCPConnection (Win8+); 找到第一个 Listen 状态的连接, 再用 Get-Process 拿进程名
    """
    ps = (
        f"$c = Get-NetTCPConnection -LocalPort {port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; "
        f"if (-not $c) {{ exit 0 }}; "
        f"$p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue; "
        f"$name = if ($p) {{ $p.ProcessName }} else {{ '' }}; "
        f"Write-Output ($c.OwningProcess.ToString() + '|' + $name)"
    )
    try:
        result = _run_ps(ps)
    except subprocess.TimeoutExpired:
        return None
    line = (result.stdout or "").strip()
    if not line or "|" not in line:
        return None
    pid_str, name = line.split("|", 1)
    try:
        pid = int(pid_str.strip())
    except ValueError:
        return None
    return PortOccupant(port=port, pid=pid, process_name=name.strip())


def kill_pid(pid: int) -> tuple[bool, str]:
    """taskkill /F /T /PID, 返回 (是否成功, 输出)

    /F = 强制, /T = 连带子进程 (uvicorn --reload 会 fork reloader, 必须连带杀)
    """
    try:
        result = subprocess.run(
            ["taskkill", "/F", "/T", "/PID", str(pid)],
            capture_output=True,
            text=True,
            timeout=_TASKKILL_TIMEOUT,
        )
    except subprocess.TimeoutExpired:
        return False, "taskkill 超时"
    output = (result.stdout or "") + (result.stderr or "")
    return result.returncode == 0, output.strip()


def kill_port(port: int) -> tuple[bool, str]:
    """杀掉占用指定端口的进程; 端口未被占用返回 (True, '...')

    职责: query + taskkill 的组合; 失败原因 (无人占用 / 杀失败) 由调用方按 message 区分
    """
    occupant = query_port(port)
    if occupant is None:
        return True, f"端口 {port} 当前无人占用"
    ok, msg = kill_pid(occupant.pid)
    if ok:
        return True, f"已杀 pid={occupant.pid} ({occupant.process_name or '?'}) 占用的端口 {port}"
    return False, f"杀 pid={occupant.pid} 失败: {msg}"
