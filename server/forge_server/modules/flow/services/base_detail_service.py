# Forge Flow Module - Base Detail Service
# Detail服务抽象基类，定义统一的CRUD接口

from abc import ABC, abstractmethod
from typing import Generic, TypeVar, Optional, Type, Dict, Any
from sqlmodel import Session, SQLModel, select
import uuid

T = TypeVar('T', bound=SQLModel)


class BaseDetailService(ABC, Generic[T]):
    """
    Detail服务抽象基类
    
    所有Detail类型（Production, Outsource, Internal, Extra）都需要继承此类，
    并实现对应的CRUD方法。这种设计允许我们：
    1. 统一Detail操作接口
    2. 通过工厂模式动态解析Detail类型
    3. 易于扩展新的Detail类型
    """
    
    @abstractmethod
    def get_model_class(self) -> Type[T]:
        """返回对应的SQLModel类"""
        pass
    
    @abstractmethod
    def get_detail_table_code(self) -> str:
        """返回对应的detail_table_code标识"""
        pass
    
    @abstractmethod
    def validate_create_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        验证并处理创建数据
        
        子类应实现具体的验证逻辑，例如：
        - 必填字段检查
        - 默认值填充
        - 字段格式验证
        - 外键有效性检查
        
        返回处理后的数据字典
        """
        pass
    
    def validate_update_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        验证并处理更新数据（R2: Detail 更新校验）
        
        默认实现调用 validate_create_data，子类可覆盖以实现更宽松的更新校验。
        与 validate_create_data 的区别：更新时可能只传部分字段，不需要必填校验。
        
        Returns:
            处理后的数据字典
        """
        # 默认复用 create 校验逻辑
        return self.validate_create_data(data)
    
    def get_by_work_unit_id(self, session: Session, work_unit_id: str) -> Optional[T]:
        """根据work_unit_id查询明细"""
        model_class = self.get_model_class()
        statement = select(model_class).where(model_class.work_unit_id == work_unit_id)
        return session.exec(statement).first()
    
    def get_by_id(self, session: Session, detail_id: str) -> Optional[T]:
        """根据ID查询明细"""
        model_class = self.get_model_class()
        return session.get(model_class, detail_id)
    
    def create(
        self, 
        session: Session, 
        work_unit_id: str,
        semantic_kind_id: str,
        detail_data: Dict[str, Any]
    ) -> T:
        """
        创建明细记录
        
        Args:
            session: 数据库会话
            work_unit_id: 关联的工作单元ID
            semantic_kind_id: 语义分类ID (通常与work_kind_id相同)
            detail_data: 业务字段数据
        
        Returns:
            创建的明细记录对象
        """
        # 验证并处理数据
        validated_data = self.validate_create_data(detail_data)
        
        # 构建完整数据
        model_class = self.get_model_class()
        full_data = {
            'id': str(uuid.uuid4()),
            'work_unit_id': work_unit_id,
            'semantic_kind_id': semantic_kind_id,
            'is_active': True,
            **validated_data
        }
        
        # 创建模型实例
        db_detail = model_class.model_validate(full_data)
        session.add(db_detail)

        return db_detail

    def expand_create(self, unit: Any) -> list:
        """
        将一次创建请求展开为 N 份 detail 数据

        职责：提供批量展开能力（机制默认单份）
        场景：OUTSOURCE 多分类一次建多个任务
        可替换性：子类覆盖即可改变展开策略，入口无需感知

        Args:
            unit: WorkUnitCreate 实例（机制层不反向依赖入口 schema，故用 Any）

        Returns:
            detail 数据字典列表；长度 1 表示单建，>1 表示批量
        """
        if unit.detail:
            return [unit.detail]
        return [{}]

    def check_conflict(self, session: Session, unit: Any, detail_data: Dict[str, Any]) -> None:
        """
        创建前冲突检测，命中则抛 HTTPException

        职责：业务唯一性校验（机制默认放行）
        场景：PRODUCTION 的 (project, code, pipeline_step) 不可重复
        可替换性：子类覆盖注入各自唯一规则，入口无需感知
        """
        return None

    def update(
        self, 
        session: Session, 
        work_unit_id: str, 
        detail_data: Dict[str, Any]
    ) -> Optional[T]:
        """
        更新明细记录（通过work_unit_id）
        
        R2: 更新时也会调用校验逻辑，防止写入非法数据
        如果记录不存在则返回None
        """
        db_detail = self.get_by_work_unit_id(session, work_unit_id)
        if not db_detail:
            return None
        
        # R2: 调用校验逻辑（可能抛出 ValueError）
        validated_data = self.validate_update_data(detail_data)
        
        # 更新字段（使用校验后的数据）
        for key, value in validated_data.items():
            if hasattr(db_detail, key) and key not in ['id', 'work_unit_id', 'semantic_kind_id']:
                setattr(db_detail, key, value)
        
        session.add(db_detail)
        return db_detail
    
    def delete_by_work_unit_id(self, session: Session, work_unit_id: str) -> bool:
        """
        删除明细记录（通过work_unit_id）
        
        Returns:
            True 如果删除成功，False 如果记录不存在
        """
        db_detail = self.get_by_work_unit_id(session, work_unit_id)
        if not db_detail:
            return False
        
        session.delete(db_detail)
        return True
    
    def upsert(
        self,
        session: Session,
        work_unit_id: str,
        semantic_kind_id: str,
        detail_data: Dict[str, Any]
    ) -> T:
        """
        创建或更新明细记录
        
        如果记录存在则更新，否则创建新记录
        """
        existing = self.get_by_work_unit_id(session, work_unit_id)
        if existing:
            return self.update(session, work_unit_id, detail_data)
        else:
            return self.create(session, work_unit_id, semantic_kind_id, detail_data)
