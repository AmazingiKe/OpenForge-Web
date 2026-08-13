# Forge AI Module - Aggregators
# 数据聚合，供 AI 任务使用

from forge_server.modules.ai.aggregators.flow_aggregator import aggregate_flow_data
from forge_server.modules.ai.aggregators.crisis_aggregator import aggregate_crisis_data
from forge_server.modules.ai.aggregators.status_advice_aggregator import (
    aggregate_status_advice_context,
    get_user_ids_with_work_in_week,
)

__all__ = [
    "aggregate_flow_data",
    "aggregate_crisis_data",
    "aggregate_status_advice_context",
    "get_user_ids_with_work_in_week",
]
