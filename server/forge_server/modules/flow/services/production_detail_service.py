# Forge Flow Module - Production Detail Service
# 制作类业务明细服务

from typing import Type, Dict, Any
from fastapi import HTTPException
from sqlmodel import Session, select
from forge_server.modules.flow.services.base_detail_service import BaseDetailService
from forge_server.modules.flow.models import ProductionDetail, WorkUnit


class ProductionDetailService(BaseDetailService[ProductionDetail]):
    """
    制作类业务明细服务
    
    处理内部制作任务（如镜头、资产等）的扩展数据，包含：
    - item_name: 制作对象标识（如镜号SC01_010）
    - pipeline_step_id: 关联的制作环节
    - priority: 业务优先级
    - target_version: 预期交付版本
    """
    
    def get_model_class(self) -> Type[ProductionDetail]:
        return ProductionDetail
    
    def get_detail_table_code(self) -> str:
        return 'PRODUCTION'

    def check_conflict(self, session: Session, unit: Any, detail_data: Dict[str, Any]) -> None:
        """
        制作任务唯一性校验：(project_id, code, pipeline_step_id) 不可重复

        职责：注入 PRODUCTION 的去重规则（机制层不感知）
        场景：同项目同编码下，一个制作环节只能建一个任务
        可替换性：规则变更只改此处，入口与其他业务不受影响
        """
        step_id = detail_data.get('pipeline_step_id') or detail_data.get('pipelineStepId')
        if not step_id:
            return None
        if not unit.code:
            return None
        if not unit.project_id:
            return None

        existing = session.exec(
            select(ProductionDetail)
            .join(WorkUnit, ProductionDetail.work_unit_id == WorkUnit.id)
            .where(
                WorkUnit.project_id == unit.project_id,
                WorkUnit.code == unit.code,
                WorkUnit.is_active == True,
                ProductionDetail.pipeline_step_id == step_id,
            )
        ).first()
        if existing:
            raise HTTPException(status_code=409, detail="DUPLICATE_TASK")
        return None
    
    def validate_create_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        验证ProductionDetail创建数据

        必填字段：pipeline_step_id（制作任务必须归属流程环节）
        废弃字段：item_name（兼容旧数据，新建传空即可）
        默认值：priority = 3
        """
        validated = {}

        # pipeline_step_id 改为必填（制作任务必须归属流程环节）
        if not data.get('pipeline_step_id'):
            raise ValueError("pipeline_step_id is required for ProductionDetail")
        validated['pipeline_step_id'] = data['pipeline_step_id']

        # item_name 渐进废弃：新建传空字符串占位，不再强制
        item_name = data.get('item_name')
        validated['item_name'] = str(item_name) if item_name else ''

        # 默认值处理
        validated['priority'] = data.get('priority', 3)
        if not isinstance(validated['priority'], int) or not (1 <= validated['priority'] <= 5):
            validated['priority'] = 3

        # 显式设置为 None（如果未提供）
        validated['target_version'] = str(data['target_version']) if data.get('target_version') else None

        return validated

    def upsert(
        self,
        session: Session,
        work_unit_id: str,
        semantic_kind_id: str,
        detail_data: Dict[str, Any]
    ) -> ProductionDetail:
        """
        创建或更新 ProductionDetail
        
        如果记录存在则更新，否则创建新记录。
        创建时如果 item_name 为空，会从 work_unit 的 code 或 name 获取默认值。
        """
        existing = self.get_by_work_unit_id(session, work_unit_id)
        if existing:
            return self.update(session, work_unit_id, detail_data)
        else:
            # item_name 已废弃，不再从 work_unit 回填，传空占位即可
            return self.create(session, work_unit_id, semantic_kind_id, detail_data)

    def validate_update_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        验证 ProductionDetail 更新数据（部分字段可选，仅传入的才更新）
        
        如果 item_name 为空字符串，不更新该字段（保留原值）
        """
        validated = {}
        if 'item_name' in data and data['item_name']:
            # 只有当 item_name 非空时才更新
            validated['item_name'] = str(data['item_name'])
        if 'pipeline_step_id' in data:
            validated['pipeline_step_id'] = data['pipeline_step_id'] or None
        if 'priority' in data:
            p = data['priority']
            validated['priority'] = int(p) if isinstance(p, int) and 1 <= p <= 5 else 3
        if 'target_version' in data:
            validated['target_version'] = str(data['target_version']) if data.get('target_version') else None
        return validated
