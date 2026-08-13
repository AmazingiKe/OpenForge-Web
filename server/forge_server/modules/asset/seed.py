# Forge Asset Module - Seed
# 默认标签组 upsert（启动时调用一次）
# 职责：保证 4 个 is_group=true 的标签组始终存在（缺什么补什么，不覆盖）
# 场景：main.py 启动块在 create_all 之后调用

from sqlalchemy import text

from forge_core.logger import logger
from forge_server.core.database import engine
from forge_server.modules.asset.constants import DEFAULT_TAG_GROUPS


def init_asset_tag_groups() -> None:
    """upsert 默认标签组（按 id 不存在则插入，已存在则跳过）

    幂等语义：手动删了某个组，重启后会回来；
    新增 DEFAULT_TAG_GROUPS 条目下次启动自动补齐；不覆盖用户对 name/icon 的改动。
    """
    with engine.begin() as conn:
        for group in DEFAULT_TAG_GROUPS:
            conn.execute(
                text(
                    """
                    INSERT INTO asset_tags
                        (id, parent_id, name, is_group, is_active, icon, sort)
                    SELECT
                        :id, NULL, :name, TRUE, TRUE, :icon, :sort
                    WHERE NOT EXISTS (
                        SELECT 1 FROM asset_tags WHERE id = :id
                    )
                    """
                ),
                {
                    "id": group["id"],
                    "name": group["name"],
                    "icon": group["icon"],
                    "sort": group["sort"],
                },
            )
    logger.info("Asset 默认标签组初始化完成（共 %d 个）", len(DEFAULT_TAG_GROUPS))
