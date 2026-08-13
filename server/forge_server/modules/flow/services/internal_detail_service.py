# Forge Flow Module - Internal Detail Service
# 内部事务类业务明细服务

from typing import Type, Dict, Any, List
from forge_server.modules.flow.services.base_detail_service import BaseDetailService
from forge_server.modules.flow.models import InternalDetail


class InternalDetailService(BaseDetailService[InternalDetail]):
    """
    内部事务类业务明细服务

    处理会议、假勤、行政事项等内部事务，包含：
    - attendee_ids: 参与人员ID列表
    排期时间由 work_time_links + time_spans 承载，不在此表存储。
    """

    def get_model_class(self) -> Type[InternalDetail]:
        return InternalDetail

    def get_detail_table_code(self) -> str:
        return 'INTERNAL'

    def validate_create_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        验证InternalDetail创建数据
        可选字段：attendee_ids
        """
        validated = {}

        # 参与人员列表
        if 'attendee_ids' in data:
            attendees = data['attendee_ids']
            if isinstance(attendees, list):
                validated['attendee_ids'] = [str(aid) for aid in attendees if aid]
            else:
                validated['attendee_ids'] = []
        else:
            validated['attendee_ids'] = []

        return validated

    def validate_update_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        验证InternalDetail更新数据（R2: 更新校验）
        """
        validated = {}

        # 参与人员列表
        if 'attendee_ids' in data:
            attendees = data['attendee_ids']
            if isinstance(attendees, list):
                validated['attendee_ids'] = [str(aid) for aid in attendees if aid]
            else:
                validated['attendee_ids'] = []

        return validated
