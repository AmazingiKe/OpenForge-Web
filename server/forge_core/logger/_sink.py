"""
职责: 日志数据库写入器，按级别与 event_type 路由到四张表
场景: 被 loguru sink 在独立线程中调用，不阻塞主业务；DB 不可用时启用容错缓冲
可替换性: 路由策略 / 缓冲策略可替换，对外只暴露 DatabaseSink.write 接口
"""
from __future__ import annotations

import atexit
import json
import logging
import os
import socket
import threading
import time
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import Any, Deque, Tuple

import psycopg2
import psycopg2.pool
from dotenv import load_dotenv

# server/.env 路径：从 server/forge_core/logger/_sink.py 上溯三层
load_dotenv(Path(__file__).resolve().parents[2] / ".env")

_LOG_DB_URL: str = os.getenv("PIPELINE_LOG_DB_URL", "")

# ---- 容错缓冲常量 ----
_PENDING_MAX: int = int(os.getenv("LOG_PENDING_MAX", "10000"))      # 内存队列上限
_RETRY_INTERVAL_SEC: float = float(os.getenv("LOG_RETRY_SEC", "5"))  # 后台重试间隔（秒）
_FALLBACK_STDERR = os.getenv("LOG_FALLBACK_STDERR", "1") == "1"      # sink 自身异常时兜底打印

# ---- 路径解析 ----
def _resolve_log_dir() -> Path:
    """
    LOG_DIR 未配置时兜底使用 ./runtime/logs（相对当前工作目录）。
    子目录规划：
      $LOG_DIR/wal/                  DB 不可用时的写前日志
      $LOG_DIR/service_events/       服务启停事件永久档
    """
    env_dir = os.getenv("LOG_DIR", "").strip()
    if env_dir:
        return Path(env_dir).resolve()
    return (Path.cwd() / "runtime" / "logs").resolve()


_LOG_DIR: Path = _resolve_log_dir()
_WAL_DIR: Path = _LOG_DIR / "wal"
_EVENTS_DIR: Path = _LOG_DIR / "service_events"
_WAL_DIR.mkdir(parents=True, exist_ok=True)
_EVENTS_DIR.mkdir(parents=True, exist_ok=True)


# ---- 表结构 ----
# 四张表：访问日志 / 应用日志 / 错误日志 / 服务事件
_CREATE_TABLES_SQL = """
CREATE TABLE IF NOT EXISTS access_logs (
    id           BIGSERIAL    PRIMARY KEY,
    ts           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    service      VARCHAR(50)  NOT NULL,
    method       VARCHAR(10),
    path         TEXT,
    status_code  INTEGER,
    duration_ms  NUMERIC(10,2),
    request_id   VARCHAR(36),
    user_id      VARCHAR(64),
    ip           VARCHAR(64)
);
CREATE INDEX IF NOT EXISTS idx_access_ts  ON access_logs (ts DESC);
CREATE INDEX IF NOT EXISTS idx_access_svc ON access_logs (service, ts DESC);

CREATE TABLE IF NOT EXISTS app_logs (
    id           BIGSERIAL    PRIMARY KEY,
    ts           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    service      VARCHAR(50)  NOT NULL,
    level        VARCHAR(20)  NOT NULL,
    logger       VARCHAR(100),
    event_type   VARCHAR(50),
    message      TEXT         NOT NULL,
    request_id   VARCHAR(36),
    extra        JSONB
);
CREATE INDEX IF NOT EXISTS idx_app_ts      ON app_logs (ts DESC);
CREATE INDEX IF NOT EXISTS idx_app_svc_lvl ON app_logs (service, level, ts DESC);

CREATE TABLE IF NOT EXISTS error_logs (
    id           BIGSERIAL    PRIMARY KEY,
    ts           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    service      VARCHAR(50)  NOT NULL,
    level        VARCHAR(20)  NOT NULL,
    logger       VARCHAR(100),
    message      TEXT         NOT NULL,
    traceback    TEXT,
    request_id   VARCHAR(36),
    extra        JSONB
);
CREATE INDEX IF NOT EXISTS idx_error_ts  ON error_logs (ts DESC);
CREATE INDEX IF NOT EXISTS idx_error_svc ON error_logs (service, ts DESC);

CREATE TABLE IF NOT EXISTS service_logs (
    id           BIGSERIAL    PRIMARY KEY,
    ts           TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    service      VARCHAR(50)  NOT NULL,
    event        VARCHAR(30)  NOT NULL,
    pid          INTEGER,
    hostname     VARCHAR(128),
    version      VARCHAR(50),
    message      TEXT,
    extra        JSONB
);
CREATE INDEX IF NOT EXISTS idx_service_ts  ON service_logs (ts DESC);
CREATE INDEX IF NOT EXISTS idx_service_svc ON service_logs (service, ts DESC);
CREATE INDEX IF NOT EXISTS idx_service_evt ON service_logs (service, event, ts DESC);
"""

# 不同保留期：access 7 天 / app 30 天 / error 90 天 / service 180 天
_CLEANUP_SQL = """
DELETE FROM access_logs  WHERE ts < NOW() - INTERVAL '7 days';
DELETE FROM app_logs     WHERE ts < NOW() - INTERVAL '30 days';
DELETE FROM error_logs   WHERE ts < NOW() - INTERVAL '90 days';
DELETE FROM service_logs WHERE ts < NOW() - INTERVAL '180 days';
"""

_INSERT_ACCESS_SQL = """
INSERT INTO access_logs (service, method, path, status_code, duration_ms, request_id, user_id, ip)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
"""

_INSERT_APP_SQL = """
INSERT INTO app_logs (service, level, logger, event_type, message, request_id, extra)
VALUES (%s, %s, %s, %s, %s, %s, %s)
"""

_INSERT_ERROR_SQL = """
INSERT INTO error_logs (service, level, logger, message, traceback, request_id, extra)
VALUES (%s, %s, %s, %s, %s, %s, %s)
"""

_INSERT_SERVICE_SQL = """
INSERT INTO service_logs (service, event, pid, hostname, version, message, extra)
VALUES (%s, %s, %s, %s, %s, %s, %s)
"""


_pool: psycopg2.pool.ThreadedConnectionPool | None = None
_pool_lock = threading.Lock()


def _get_pool() -> psycopg2.pool.ThreadedConnectionPool:
    """懒加载连接池；连接失效时由上层捕获 OperationalError 触发重建"""
    global _pool
    with _pool_lock:
        if _pool is None or _pool.closed:
            _pool = psycopg2.pool.ThreadedConnectionPool(1, 5, _LOG_DB_URL)
        return _pool


def _reset_pool() -> None:
    """连接池失效时重置，由后台重试循环调用"""
    global _pool
    with _pool_lock:
        if _pool is not None:
            try:
                _pool.closeall()
            except Exception:
                pass
            _pool = None


def init_tables() -> None:
    """启动时建表 + 清理过期日志（幂等）"""
    conn = psycopg2.connect(_LOG_DB_URL)
    try:
        with conn:
            with conn.cursor() as cur:
                cur.execute(_CREATE_TABLES_SQL)
                cur.execute(_CLEANUP_SQL)
    finally:
        conn.close()


# ---- 运行时异常类型：DB 不可用时进入缓冲 ----
_DB_UNAVAILABLE = (
    psycopg2.OperationalError,
    psycopg2.InterfaceError,
    psycopg2.pool.PoolError,
)


class DatabaseSink:
    """
    职责: loguru sink，按 level 和 event_type 路由到四张表，DB 不可用时缓冲
    场景: enqueue=True 模式下在独立线程执行
    路由策略（优先级从高到低）:
      - event_type == "service_event" → service_logs
      - level >= ERROR                → error_logs
      - event_type == "api_request"   → access_logs
      - 其他                          → app_logs
    容错策略:
      - DB 写失败 → 内存 deque(maxlen=_PENDING_MAX)
      - 队列溢出 → 溢出的一条追加到 wal/pending_logs.{service}.{pid}.jsonl
      - 后台线程每 _RETRY_INTERVAL_SEC 秒探测 DB，成功后 drain 内存 + 回放 WAL
      - atexit: 内存残留全部落盘 WAL，下次启动自动回放
    可替换性: 缓冲策略可换（当前: deque + JSONL WAL），上层 write() 接口不变
    """

    def __init__(self, service: str) -> None:
        self.service = service
        if not _LOG_DB_URL:
            raise RuntimeError("PIPELINE_LOG_DB_URL 未配置")

        # 尝试建表；失败不阻塞启动（DB 暂不可用时后续重试）
        try:
            init_tables()
        except _DB_UNAVAILABLE:
            pass

        # 容错缓冲：(sql, params) 二元组
        self._pending: Deque[Tuple[str, tuple]] = deque(maxlen=_PENDING_MAX)
        self._lock = threading.Lock()
        self._wal_path = _WAL_DIR / f"pending_logs.{service}.{os.getpid()}.jsonl"
        self._stopped = threading.Event()

        # 启动时回放同服务的所有历史 WAL 文件
        self._recover_wal()

        # 后台重试线程
        self._retry_thread = threading.Thread(
            target=self._retry_loop,
            name=f"log-retry-{service}",
            daemon=True,
        )
        self._retry_thread.start()

        # 进程退出时落盘
        atexit.register(self._dump_to_wal)

    # ---- 对外接口 ----
    def write(self, message: Any) -> None:
        """loguru sink 入口，message 为 loguru Message 对象"""
        try:
            record = message.record
            sql_row = self._serialize(record)
            if sql_row is None:
                return
            self._try_exec(sql_row)
        except Exception as exc:
            # 保护性兜底：sink 永远不能让 loguru 线程崩溃
            if _FALLBACK_STDERR:
                import sys
                print(f"[log-sink-error] {exc}", file=sys.stderr)

    # ---- 路由与序列化 ----
    def _serialize(self, record: Any) -> Tuple[str, tuple] | None:
        """将 loguru record 路由到具体表，返回 (sql, params)"""
        level_name = record["level"].name
        extra = {k: v for k, v in record["extra"].items() if k != "service"}
        request_id = extra.pop("request_id", None)
        event_type = extra.get("event_type")

        # 优先级：service_event > error > access > app
        if event_type == "service_event":
            return self._build_service(record, extra)
        if level_name in ("ERROR", "CRITICAL"):
            return self._build_error(record, level_name, request_id, extra)
        if event_type == "api_request":
            return self._build_access(record, request_id, extra)
        return self._build_app(record, level_name, request_id, extra)

    def _build_access(self, record, request_id, extra) -> Tuple[str, tuple]:
        params = (
            self.service,
            extra.pop("method", None),
            extra.pop("path", None),
            extra.pop("status_code", None),
            extra.pop("duration_ms", None),
            request_id,
            extra.pop("user_id", None),
            extra.pop("ip", None),
        )
        return (_INSERT_ACCESS_SQL, params)

    def _build_app(self, record, level_name, request_id, extra) -> Tuple[str, tuple]:
        event_type = extra.pop("event_type", None)
        params = (
            self.service,
            level_name,
            record["name"],
            event_type,
            record["message"],
            request_id,
            json.dumps(extra, default=str) if extra else None,
        )
        return (_INSERT_APP_SQL, params)

    def _build_error(self, record, level_name, request_id, extra) -> Tuple[str, tuple]:
        extra.pop("event_type", None)
        traceback_str = None
        if record.get("exception"):
            import traceback as tb_mod
            exc = record["exception"]
            traceback_str = "".join(
                tb_mod.format_exception(exc.type, exc.value, exc.traceback)
            )
        params = (
            self.service,
            level_name,
            record["name"],
            record["message"],
            traceback_str,
            request_id,
            json.dumps(extra, default=str) if extra else None,
        )
        return (_INSERT_ERROR_SQL, params)

    def _build_service(self, record, extra) -> Tuple[str, tuple]:
        """service_event 专用，额外同步追加到 service_events/{service}.log"""
        event = str(extra.pop("event", "unknown"))
        pid = extra.pop("pid", os.getpid())
        hostname = extra.pop("hostname", socket.gethostname())
        version = extra.pop("version", None)

        # 永久档：即便 DB 永远连不上，这份落盘记录也一定存在
        self._append_service_event_file({
            "ts": datetime.utcnow().isoformat(),
            "service": self.service,
            "event": event,
            "pid": pid,
            "hostname": hostname,
            "version": version,
            "message": record["message"],
            "extra": extra,
        })

        params = (
            self.service,
            event,
            pid,
            hostname,
            version,
            record["message"],
            json.dumps(extra, default=str) if extra else None,
        )
        return (_INSERT_SERVICE_SQL, params)

    def _append_service_event_file(self, payload: dict) -> None:
        """service_event 永久档，只追加不删；loguru rotation 由外部（运维）处理"""
        event_file = _EVENTS_DIR / f"{self.service}.log"
        try:
            with event_file.open("a", encoding="utf-8") as f:
                f.write(json.dumps(payload, default=str, ensure_ascii=False) + "\n")
        except OSError:
            # 磁盘写失败属于更严重的系统问题，不在本层处理
            pass

    # ---- 执行与缓冲 ----
    def _try_exec(self, row: Tuple[str, tuple]) -> None:
        """尝试直接写 DB；失败进缓冲队列"""
        try:
            self._exec(row)
            self._drain_pending()  # 顺手补发积压
        except _DB_UNAVAILABLE:
            self._enqueue(row)
            _reset_pool()

    def _exec(self, row: Tuple[str, tuple]) -> None:
        """单条执行，异常交由调用方处理"""
        sql, params = row
        pool = _get_pool()
        conn = pool.getconn()
        try:
            with conn.cursor() as cur:
                cur.execute(sql, params)
            conn.commit()
        finally:
            pool.putconn(conn)

    def _enqueue(self, row: Tuple[str, tuple]) -> None:
        """写入内存队列；满了把最老的一条追加到 WAL"""
        with self._lock:
            if len(self._pending) == self._pending.maxlen:
                overflowed = self._pending.popleft()
                self._append_wal_row(overflowed)
            self._pending.append(row)

    def _drain_pending(self) -> None:
        """尝试把内存队列全部写入 DB；任一失败则中断，下次重试"""
        with self._lock:
            while self._pending:
                self._exec(self._pending[0])  # 失败抛 OperationalError 中断
                self._pending.popleft()

    # ---- 后台重试线程 ----
    def _retry_loop(self) -> None:
        while not self._stopped.wait(_RETRY_INTERVAL_SEC):
            try:
                self._drain_pending()
                self._replay_wal()
            except _DB_UNAVAILABLE:
                _reset_pool()
            except Exception:
                pass

    # ---- WAL 操作 ----
    def _append_wal_row(self, row: Tuple[str, tuple]) -> None:
        sql, params = row
        payload = {"sql": sql, "params": list(params)}
        try:
            with self._wal_path.open("a", encoding="utf-8") as f:
                f.write(json.dumps(payload, default=str, ensure_ascii=False) + "\n")
        except OSError:
            pass

    def _dump_to_wal(self) -> None:
        """atexit: 把内存残留全部追加到 WAL"""
        self._stopped.set()
        with self._lock:
            if not self._pending:
                return
            try:
                with self._wal_path.open("a", encoding="utf-8") as f:
                    for row in self._pending:
                        payload = {"sql": row[0], "params": list(row[1])}
                        f.write(json.dumps(payload, default=str, ensure_ascii=False) + "\n")
                self._pending.clear()
            except OSError:
                pass

    def _recover_wal(self) -> None:
        """启动扫描同服务所有历史 WAL 文件，加载到内存队列"""
        for wal_file in _WAL_DIR.glob(f"pending_logs.{self.service}.*.jsonl"):
            try:
                with wal_file.open("r", encoding="utf-8") as f:
                    for line in f:
                        line = line.strip()
                        if not line:
                            continue
                        try:
                            obj = json.loads(line)
                            row = (obj["sql"], tuple(obj["params"]))
                        except (json.JSONDecodeError, KeyError):
                            continue
                        with self._lock:
                            if len(self._pending) < self._pending.maxlen:
                                self._pending.append(row)
                # 回放成功加载后重命名，避免下次重复读取；drain 后再删除
                wal_file.rename(wal_file.with_suffix(".jsonl.loaded"))
            except OSError:
                continue

    def _replay_wal(self) -> None:
        """DB 恢复后，把已加载完成的 WAL 文件清理掉"""
        for loaded in _WAL_DIR.glob(f"pending_logs.{self.service}.*.jsonl.loaded"):
            try:
                loaded.unlink()
            except OSError:
                pass
