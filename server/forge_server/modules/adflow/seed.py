# Forge AdFlow Module - Seed
# 系统默认标签 upsert（启动时调用一次）
# 职责：保证 27 个 is_system=true 的标签始终存在（缺什么补什么，不覆盖）
# 场景：main.py lifespan 启动钩子或建表后立即调用
# 可替换性：迁移到 forge PipelineStep 后整体下线

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine
from forge_server.modules.adflow.constants import DEFAULT_TAGS


def init_system_tags() -> None:
    """upsert 系统默认标签（按 id 不存在则插入，已存在则跳过）

    幂等语义：用户/老板手动删了某个 system tag，重启后会回来；
    新增 DEFAULT_TAGS 条目下次启动自动补齐；不会覆盖用户对 name/color 的改动。
    """
    with engine.begin() as conn:
        for tag in DEFAULT_TAGS:
            conn.execute(
                text(
                    """
                    INSERT INTO adflow_tags
                        (id, name, phase, code, color, icon, sort, is_system, is_active, project_type)
                    SELECT
                        :id, :name, :phase, :code, :color, :icon, :sort, TRUE, TRUE, :project_type
                    WHERE NOT EXISTS (
                        SELECT 1 FROM adflow_tags WHERE id = :id
                    )
                    """
                ),
                {
                    "id": tag["id"],
                    "name": tag["name"],
                    "phase": tag["phase"],
                    "code": tag["code"],
                    "color": tag["color"],
                    "icon": tag["icon"],
                    "sort": tag["sort"],
                    "project_type": tag["project_type"],
                },
            )
    logger.info("AdFlow 系统标签初始化完成（共 %d 个）", len(DEFAULT_TAGS))
