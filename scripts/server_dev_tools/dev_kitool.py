"""
职责: 本地 dev / 测试场景的统一 CLI (typer + REPL + Tab 补全)
场景: 一键 start/stop/restart 任意服务子集, kill-port 抢占, 一屏 status 总览
可替换性: 服务清单走 _services.SERVICES_REGISTRY, 增删服务无需改本文件; CLI 子命令各自独立

⚠️ Windows 杀进程铁律: 一律走 _services/port_utils.py 的 taskkill /F /T, 禁止 pkill / Stop-Process
"""
from __future__ import annotations

import shlex
import sys
from pathlib import Path
from typing import Optional

# Windows 控制台 UTF-8 化, 避免 typer help / rich 表格中文乱码
# 仅在 Python ≥ 3.7 + 当前流支持 reconfigure 时执行, 失败静默 (不阻断)
for _stream_name in ("stdout", "stderr"):
    _stream = getattr(sys, _stream_name, None)
    if _stream is not None and hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8")
        except Exception:  # noqa: BLE001
            pass

# 让 from _services import ... 能跑 (本文件位于 scripts/server_dev_tools/)
sys.path.insert(0, str(Path(__file__).resolve().parent))

import typer  # noqa: E402
from rich.console import Console  # noqa: E402
from rich.prompt import Confirm  # noqa: E402
from rich.table import Table  # noqa: E402

from _services import (  # noqa: E402
    RunMode,
    ServiceOrchestrator,
    port_utils,
)
from _services._orchestrator import (  # noqa: E402
    SERVICES_REGISTRY,
    all_service_names,
    build_services,
)


# REPL 提示符 + 历史文件路径
REPL_PROMPT = "dev> "
HISTORY_FILE = Path(__file__).resolve().parent / "logs" / ".repl_history"
# 日志默认尾巴行数
DEFAULT_LOG_TAIL = 50


app = typer.Typer(
    name="dev",
    help="Forge 本地 dev / 测试统一 CLI (无参数进入 REPL 模式)",
    no_args_is_help=False,
    add_completion=False,
)
console = Console()


# =========================================================================
# 内部工具
# =========================================================================

# 预设组合: 快捷别名 → 服务名列表
# 职责: 让常用组合用一个词表达, 不用每次拼服务名
# 可替换性: 新增/删除组合只改本字典, 不影响 CLI 主流程
PRESETS: dict[str, list[str]] = {
    "all": ["forge-api", "wecom", "client"],
    "server": ["forge-api", "wecom"],       # 仅后端两个 (前端走 IDE 或其他终端)
    "web": ["forge-api", "client"],         # 前端 + 主 API (不要 wecom)
    "api": ["forge-api"],                    # 仅主 API
}


def _normalize_services(names: list[str]) -> list[str]:
    """展开服务名: 空 / 'all' → 全部; 'server'/'web'/'api' → 预设组合; 其他原样"""
    if not names:
        return PRESETS["all"]
    if len(names) == 1 and names[0] in PRESETS:
        return PRESETS[names[0]]
    return names


# 选单取消哨兵: 用户输入任一即视为放弃选择, 返回上一层 (REPL / shell)
PICKER_CANCEL_TOKENS = frozenset({"q", "quit", "exit", "back", "b", "0"})


class PickerCancelled(Exception):
    """用户在交互选单里主动放弃 (返回菜单 / 退出)"""


def _pick_services_interactive() -> list[str]:
    """无参数 start 时弹交互式选单, 让用户按数字勾选服务

    职责: 把"记不住服务名 + 不想拼命令"的场景变成 1 秒钟选完
    场景: 直接跑 `dev_kitool start` 或 REPL 里输入 start (无参数)
    可替换性: 改用 questionary / inquirer 等富 UI 库时只动本函数
    返回菜单: 输入 q / quit / back / 0 / Ctrl-C → 抛 PickerCancelled, 由调用方决定回哪
    """
    table = Table(title="选择要启动的服务", show_lines=False)
    table.add_column("#", style="cyan", justify="right")
    table.add_column("服务", style="green")
    table.add_column("端口/说明", justify="left")
    names = all_service_names()
    for idx, name in enumerate(names, start=1):
        port = SERVICES_REGISTRY[name].port
        table.add_row(str(idx), name, str(port))
    # 预设组合行 (用字母, 与数字隔开)
    for letter, preset_name in zip("abcd", PRESETS.keys()):
        members = ", ".join(PRESETS[preset_name])
        table.add_row(letter, f"[bold]{preset_name}[/bold] (预设)", f"[dim]{members}[/dim]")
    # 返回/退出 (独立一行, 视觉上与服务/预设分隔)
    table.add_row("q", "[yellow]返回[/yellow]", "[dim]放弃选择, 回上层 (REPL/shell)[/dim]")
    console.print(table)
    console.print(
        "[dim]输入: 数字 (1 3) / 预设字母 (b) / 回车 = all / q = 返回[/dim]"
    )
    try:
        raw = console.input("[cyan]选择 > [/cyan]").strip().lower()
    except (KeyboardInterrupt, EOFError):
        raise PickerCancelled
    if raw in PICKER_CANCEL_TOKENS:
        raise PickerCancelled
    if not raw:
        return PRESETS["all"]
    tokens = raw.split()
    selected: list[str] = []
    for tok in tokens:
        if tok in PICKER_CANCEL_TOKENS:
            raise PickerCancelled
        if tok.isdigit():
            i = int(tok)
            if 1 <= i <= len(names):
                selected.append(names[i - 1])
                continue
            raise ValueError(f"数字越界: {tok} (有效 1-{len(names)})")
        if tok in PRESETS:
            selected.extend(PRESETS[tok])
            continue
        # 兼容直接输入字母快捷键 (a/b/c/d 对应 PRESETS 的 key 顺序)
        if len(tok) == 1 and tok.isalpha():
            mapping = dict(zip("abcd", PRESETS.keys()))
            if tok in mapping:
                selected.extend(PRESETS[mapping[tok]])
                continue
        raise ValueError(f"无法识别: {tok}")
    # 去重保序
    seen: set[str] = set()
    result: list[str] = []
    for n in selected:
        if n not in seen:
            seen.add(n)
            result.append(n)
    return result


def _service_log_path(name: str) -> Path:
    """preview 模式日志路径; dev 模式无文件 (直出终端)"""
    log_dir = Path(__file__).resolve().parent / "logs"
    return log_dir / f"{name}.log"


# =========================================================================
# 子命令: start
# =========================================================================

@app.command()
def start(
    services: list[str] = typer.Argument(
        None,
        help=(
            "服务名 / 预设组合; 空格分隔. "
            "服务: " + ", ".join(all_service_names()) + ". "
            "预设: " + ", ".join(PRESETS.keys()) + ". "
            "完全留空 → 弹交互式选单"
        ),
    ),
    mode: RunMode = typer.Option(
        RunMode.DEV,
        "-m", "--mode",
        help="dev=热更新 / preview=日志写文件",
    ),
) -> None:
    """🚀 启动服务 (无参 → 交互式选单 / 支持预设 server/web/api/all)"""
    if not services:
        try:
            names = _pick_services_interactive()
        except PickerCancelled:
            console.print("[dim]↩ 返回[/dim]")
            raise typer.Exit(code=0)
        except ValueError as exc:
            console.print(f"[red]❌ {exc}[/red]")
            raise typer.Exit(code=2)
    else:
        names = _normalize_services(services)
    try:
        svcs = build_services(mode, names)
    except ValueError as exc:
        console.print(f"[red]❌ {exc}[/red]")
        raise typer.Exit(code=2)
    ServiceOrchestrator(svcs).start_all()


# =========================================================================
# 子命令: status
# =========================================================================

@app.command()
def status() -> None:
    """📊 一屏看全部服务的端口/PID/进程名"""
    table = Table(title="服务端口状态", show_lines=False)
    table.add_column("服务", style="cyan")
    table.add_column("端口", justify="right")
    table.add_column("状态", justify="center")
    table.add_column("PID", justify="right")
    table.add_column("进程名")

    for name, svc_cls in SERVICES_REGISTRY.items():
        port = svc_cls.port
        occupant = port_utils.query_port(port)
        if occupant is None:
            table.add_row(name, str(port), "[dim]空闲[/dim]", "-", "-")
        else:
            table.add_row(
                name,
                str(port),
                "[green]● 运行中[/green]",
                str(occupant.pid),
                occupant.process_name or "?",
            )
    console.print(table)


# =========================================================================
# 子命令: ports
# =========================================================================

@app.command()
def ports() -> None:
    """📋 列出已注册服务的端口 (纯配置, 不查占用)"""
    table = Table(title="已注册服务端口")
    table.add_column("服务", style="cyan")
    table.add_column("端口", justify="right")
    for name, svc_cls in SERVICES_REGISTRY.items():
        table.add_row(name, str(svc_cls.port))
    console.print(table)


# =========================================================================
# 子命令: kill-port
# =========================================================================

@app.command("kill-port")
def kill_port(
    port: int = typer.Argument(..., help="要清理的端口号"),
    yes: bool = typer.Option(False, "-y", "--yes", help="跳过 y/N 确认"),
) -> None:
    """🔪 强杀占用指定端口的进程 (taskkill /F /T)"""
    occupant = port_utils.query_port(port)
    if occupant is None:
        console.print(f"[dim]端口 {port} 当前无人占用, 无需清理[/dim]")
        return
    console.print(
        f"[yellow]端口 {port} 被 pid={occupant.pid} ({occupant.process_name or '?'}) 占用[/yellow]"
    )
    if not yes and not Confirm.ask(f"确定强杀 pid={occupant.pid}?", default=False):
        console.print("[dim]已取消[/dim]")
        return
    ok, msg = port_utils.kill_pid(occupant.pid)
    if ok:
        console.print(f"[green]✅ {msg or '已杀'}[/green]")
    else:
        console.print(f"[red]❌ {msg}[/red]")
        raise typer.Exit(code=1)


# =========================================================================
# 子命令: kill-all (一键清空所有服务端口)
# =========================================================================

@app.command("kill-all")
def kill_all(
    yes: bool = typer.Option(False, "-y", "--yes", help="跳过 y/N 确认"),
) -> None:
    """🧹 一键清场所有已注册服务端口 (反复重启 dev 后用)"""
    occupants = []
    for name, svc_cls in SERVICES_REGISTRY.items():
        occ = port_utils.query_port(svc_cls.port)
        if occ is not None:
            occupants.append((name, occ))
    if not occupants:
        console.print("[dim]全部服务端口均空闲, 无需清理[/dim]")
        return
    for name, occ in occupants:
        console.print(
            f"  [yellow]· {name} (port {occ.port}) ← pid={occ.pid} ({occ.process_name or '?'})[/yellow]"
        )
    if not yes and not Confirm.ask("确定全部强杀?", default=False):
        console.print("[dim]已取消[/dim]")
        return
    for name, occ in occupants:
        ok, msg = port_utils.kill_pid(occ.pid)
        marker = "[green]✅[/green]" if ok else "[red]❌[/red]"
        console.print(f"  {marker} {name}: {msg}")


# =========================================================================
# 子命令: stop (按服务名找端口 → taskkill, 等价于多次 kill-port)
# =========================================================================

@app.command()
def stop(
    services: list[str] = typer.Argument(
        None,
        help="服务名 (留空=全部 / all=全部); 多个空格分隔",
    ),
    yes: bool = typer.Option(False, "-y", "--yes", help="跳过 y/N 确认"),
) -> None:
    """🛑 按服务名停 (查端口 → taskkill /F /T)"""
    names = _normalize_services(services)
    unknown = [n for n in names if n not in SERVICES_REGISTRY]
    if unknown:
        console.print(f"[red]❌ 未知服务名: {unknown}, 可选: {all_service_names()}[/red]")
        raise typer.Exit(code=2)
    occupants = []
    for name in names:
        occ = port_utils.query_port(SERVICES_REGISTRY[name].port)
        if occ is not None:
            occupants.append((name, occ))
    if not occupants:
        console.print("[dim]指定服务端口均空闲, 无需停止[/dim]")
        return
    for name, occ in occupants:
        console.print(
            f"  [yellow]· {name} (port {occ.port}) ← pid={occ.pid} ({occ.process_name or '?'})[/yellow]"
        )
    if not yes and not Confirm.ask("确定全部强杀?", default=False):
        console.print("[dim]已取消[/dim]")
        return
    for name, occ in occupants:
        ok, msg = port_utils.kill_pid(occ.pid)
        marker = "[green]✅[/green]" if ok else "[red]❌[/red]"
        console.print(f"  {marker} {name}: {msg}")


# =========================================================================
# 子命令: restart
# =========================================================================

@app.command()
def restart(
    services: list[str] = typer.Argument(
        None,
        help="服务名 (留空=全部 / all=全部); 多个空格分隔",
    ),
    mode: RunMode = typer.Option(
        RunMode.DEV,
        "-m", "--mode",
        help="重启时使用的模式",
    ),
    yes: bool = typer.Option(False, "-y", "--yes", help="跳过 kill 确认"),
) -> None:
    """🔄 重启 (先 kill 端口占用 + 再 start)"""
    names = _normalize_services(services)
    try:
        svcs = build_services(mode, names)
    except ValueError as exc:
        console.print(f"[red]❌ {exc}[/red]")
        raise typer.Exit(code=2)

    # Phase 1: 清场
    occupants = [(s.name, port_utils.query_port(s.port)) for s in svcs]
    occupants = [(n, o) for n, o in occupants if o is not None]
    if occupants:
        console.print("[yellow]检测到端口占用, 重启前需先清场:[/yellow]")
        for n, o in occupants:
            console.print(f"  · {n} (port {o.port}) ← pid={o.pid} ({o.process_name or '?'})")
        if not yes and not Confirm.ask("继续 kill + 重启?", default=False):
            console.print("[dim]已取消[/dim]")
            return
        for _, o in occupants:
            ok, msg = port_utils.kill_pid(o.pid)
            marker = "[green]✅[/green]" if ok else "[red]❌[/red]"
            console.print(f"  {marker} kill pid={o.pid}: {msg}")

    # Phase 2: 启动
    ServiceOrchestrator(svcs).start_all()


# =========================================================================
# 子命令: logs (查 preview 模式日志, dev 无文件)
# =========================================================================

@app.command()
def logs(
    service: str = typer.Argument(..., help="服务名, 可选: " + ", ".join(all_service_names())),
    tail: int = typer.Option(DEFAULT_LOG_TAIL, "-n", "--tail", help="显示尾部行数"),
) -> None:
    """📜 看 preview 模式日志尾部 (dev 模式无文件, 直出终端)"""
    if service not in SERVICES_REGISTRY:
        console.print(f"[red]❌ 未知服务名: {service}, 可选: {all_service_names()}[/red]")
        raise typer.Exit(code=2)
    log_path = _service_log_path(service)
    if not log_path.exists():
        console.print(f"[dim]日志文件不存在: {log_path}[/dim]")
        console.print("[dim]提示: dev 模式日志直出终端, 仅 preview 模式才写文件[/dim]")
        return
    content = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
    show = content[-tail:] if tail > 0 else content
    console.print(f"[cyan]── {log_path} (尾 {len(show)} 行) ──[/cyan]")
    for line in show:
        console.print(line)


# =========================================================================
# REPL (无参数时进入)
# =========================================================================

def _run_repl() -> None:
    """无参数调用时进入 REPL; Tab 补全子命令 + 服务名, 历史持久化"""
    from prompt_toolkit import PromptSession
    from prompt_toolkit.auto_suggest import AutoSuggestFromHistory
    from prompt_toolkit.completion import WordCompleter
    from prompt_toolkit.history import FileHistory

    HISTORY_FILE.parent.mkdir(exist_ok=True)
    HISTORY_FILE.touch(exist_ok=True)

    commands = ["start", "stop", "restart", "status", "ports", "kill-port", "kill-all", "logs", "help", "exit", "quit"]
    completer = WordCompleter(
        commands + all_service_names() + ["--mode", "dev", "preview", "-y", "--yes", "all"],
        ignore_case=True,
        match_middle=True,
    )
    session: PromptSession = PromptSession(
        message=REPL_PROMPT,
        history=FileHistory(str(HISTORY_FILE)),
        auto_suggest=AutoSuggestFromHistory(),
        completer=completer,
        complete_while_typing=True,
    )

    console.print(
        f"[cyan]Forge dev kitool REPL[/cyan] · 输入 [bold]help[/bold] 看命令, [bold]exit[/bold] 退出"
    )
    while True:
        try:
            raw = session.prompt()
        except (EOFError, KeyboardInterrupt):
            console.print("\n[dim]bye[/dim]")
            return
        line = raw.strip()
        if not line:
            continue
        if line in ("exit", "quit"):
            return
        if line == "help":
            # typer 的 help 走 sys.argv, 直接调命令更稳
            console.print(app.info.help or "")
            console.print("子命令: " + ", ".join(commands[:-3]))
            continue
        # 把 REPL 这一行当 argv 喂给 typer
        argv = shlex.split(line)
        try:
            app(argv, standalone_mode=False)
        except SystemExit:
            # typer 的 Exit 异常被 standalone_mode=False 转成 SystemExit, REPL 吞掉, 不能死
            pass
        except Exception as exc:  # noqa: BLE001
            console.print(f"[red]❌ {exc}[/red]")


# =========================================================================
# 入口
# =========================================================================

def main() -> None:
    """根入口: 无参数 → REPL, 有参数 → typer 派发"""
    if len(sys.argv) == 1:
        _run_repl()
        return
    app()


if __name__ == "__main__":
    main()
