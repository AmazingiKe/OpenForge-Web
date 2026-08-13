# Forge Flow Module - Detail Service Factory
# 工厂模式实现Detail服务的动态解析

from typing import Dict, Optional
from sqlmodel import Session, select

from forge_server.modules.flow.services.base_detail_service import BaseDetailService
from forge_server.modules.flow.services.production_detail_service import ProductionDetailService
from forge_server.modules.flow.services.outsource_detail_service import OutsourceDetailService
from forge_server.modules.flow.services.internal_detail_service import InternalDetailService
from forge_server.modules.flow.services.extra_detail_service import ExtraDetailService
from forge_server.modules.flow.models import WorkKindCategory


class DetailServiceFactory:
    """
    Detail服务工厂
    
    根据detail_table_code动态获取对应的服务实例，支持：
    - PRODUCTION -> ProductionDetailService
    - OUTSOURCE -> OutsourceDetailService
    - INTERNAL -> InternalDetailService
    - EXTRA -> ExtraDetailService
    
    使用示例:
        service = DetailServiceFactory.get_service('PRODUCTION')
        detail = service.create(session, work_unit_id, semantic_kind_id, data)
    """
    
    # 单例服务实例注册表
    _services: Dict[str, BaseDetailService] = {
        'PRODUCTION': ProductionDetailService(),
        'OUTSOURCE': OutsourceDetailService(),
        'INTERNAL': InternalDetailService(),
        'EXTRA': ExtraDetailService(),
    }
    
    @classmethod
    def get_service(cls, detail_table_code: str) -> Optional[BaseDetailService]:
        """
        根据detail_table_code获取对应的服务实例
        
        Args:
            detail_table_code: 明细表类型标识 (PRODUCTION/OUTSOURCE/INTERNAL/EXTRA)
        
        Returns:
            对应的服务实例，如果未找到则返回None
        """
        return cls._services.get(detail_table_code)
    
    @classmethod
    def get_service_or_raise(cls, detail_table_code: str) -> BaseDetailService:
        """
        获取服务实例，如果不存在则抛出异常
        """
        service = cls.get_service(detail_table_code)
        if not service:
            valid_codes = list(cls._services.keys())
            raise ValueError(
                f"Unknown detail_table_code: '{detail_table_code}'. "
                f"Valid codes are: {valid_codes}"
            )
        return service
    
    @classmethod
    def get_service_by_work_kind_id(
        cls, 
        session: Session, 
        work_kind_id: str
    ) -> Optional[BaseDetailService]:
        """
        根据work_kind_id自动解析对应的服务实例
        
        会查询WorkKindCategory的detail_table_code，并向上回溯父级
        直到找到有效的detail_table_code
        """
        current_id = work_kind_id
        visited = set()  # 防止循环引用
        
        while current_id and current_id not in visited:
            visited.add(current_id)
            kind = session.get(WorkKindCategory, current_id)
            
            if not kind:
                return None
            
            if kind.detail_table_code:
                return cls.get_service(kind.detail_table_code)
            
            # 向上回溯父级
            current_id = kind.parent_id
        
        return None
    
    @classmethod
    def get_detail_table_code_by_work_kind_id(
        cls,
        session: Session,
        work_kind_id: str
    ) -> Optional[str]:
        """
        根据work_kind_id获取detail_table_code
        
        会向上回溯父级直到找到有效的code
        """
        current_id = work_kind_id
        visited = set()
        
        while current_id and current_id not in visited:
            visited.add(current_id)
            kind = session.get(WorkKindCategory, current_id)
            
            if not kind:
                return None
            
            if kind.detail_table_code:
                return kind.detail_table_code
            
            current_id = kind.parent_id
        
        return None
    
    @classmethod
    def register_service(cls, detail_table_code: str, service: BaseDetailService):
        """
        注册新的Detail服务（用于扩展）
        
        允许动态添加新的Detail类型而无需修改工厂代码
        """
        cls._services[detail_table_code] = service
    
    @classmethod
    def get_all_codes(cls) -> list:
        """获取所有已注册的detail_table_code列表"""
        return list(cls._services.keys())
