from sqlalchemy import text

from .database import engine


def run_startup_migrations() -> None:
    """主业务库轻量迁移：仅维护业务表 schema 增量。

    wecom_sync_task_log 已物理迁移到日志库，相关迁移由 forge_core.log_db.init_log_tables 接管。
    """
    with engine.connect() as conn:
        conn.execute(
            text(
                """
                ALTER TABLE wecom_approval_detail
                  ADD COLUMN IF NOT EXISTS start_time TIMESTAMP WITHOUT TIME ZONE,
                  ADD COLUMN IF NOT EXISTS end_time TIMESTAMP WITHOUT TIME ZONE
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE INDEX IF NOT EXISTS ix_wecom_approval_detail_start_time
                  ON wecom_approval_detail (start_time)
                """
            )
        )
        conn.commit()
