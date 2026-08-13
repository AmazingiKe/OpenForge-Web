# Forge Flow Module - Extra Detail Service
# 额外收支类业务明细服务

from typing import Type, Dict, Any
from forge_server.modules.flow.services.base_detail_service import BaseDetailService
from forge_server.modules.flow.models import ExtraDetail


class ExtraDetailService(BaseDetailService[ExtraDetail]):
    """
    额外收支类业务明细服务
    
    处理杂项报销、采购、报账等额外开支，包含：
    - amount: 收支金额
    - currency: 币种
    - supplier: 收款对象名称（可选）
    - category_code: 财务科目编码
    - invoice: 发票/凭证
    时间由 time_spans 承载，不在此表存储。
    """
    
    def get_model_class(self) -> Type[ExtraDetail]:
        return ExtraDetail
    
    def get_detail_table_code(self) -> str:
        return 'EXTRA'
    
    def validate_create_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        验证ExtraDetail创建数据
        
        必填字段：quantity, unit_price
        默认值：currency = 'CNY'
        supplier 始终带默认 None，避免 model_validate 报缺键
        """
        validated = {}
        
        # 数量字段
        if 'quantity' not in data:
            validated['quantity'] = 1.0
        else:
            try:
                validated['quantity'] = float(data['quantity'])
            except (TypeError, ValueError):
                raise ValueError("quantity must be a valid number")

        # 单价字段
        if 'unit_price' not in data:
            # 兼容旧字段 amount
            if 'amount' in data:
                try:
                    validated['unit_price'] = float(data['amount'])
                except (TypeError, ValueError):
                    validated['unit_price'] = 0.0
            else:
                validated['unit_price'] = 0.0
        else:
            try:
                validated['unit_price'] = float(data['unit_price'])
            except (TypeError, ValueError):
                raise ValueError("unit_price must be a valid number")
        
        # 币种
        validated['currency'] = data.get('currency', 'CNY')
        if validated['currency'] not in ['CNY', 'USD', 'JPY', 'EUR']:
            validated['currency'] = 'CNY'
        
        # 收款对象
        validated['supplier'] = (str(data['supplier']).strip() or None) if data.get('supplier') else None
        
        # 财务科目
        validated['category_code'] = (str(data['category_code']).strip() or None) if data.get('category_code') else None
        
        # 发票/凭证
        validated['invoice'] = (str(data['invoice']).strip() or None) if data.get('invoice') else None
        
        return validated
    
    def validate_update_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        验证ExtraDetail更新数据（R2: 更新校验）
        
        更新时不强制必填字段
        """
        validated = {}
        
        # 数量
        if 'quantity' in data:
            try:
                validated['quantity'] = float(data['quantity'])
            except (TypeError, ValueError):
                raise ValueError("quantity must be a valid number")

        # 单价
        if 'unit_price' in data:
            try:
                validated['unit_price'] = float(data['unit_price'])
            except (TypeError, ValueError):
                raise ValueError("unit_price must be a valid number")
        elif 'amount' in data: # 兼容旧字段
            try:
                validated['unit_price'] = float(data['amount'])
            except (TypeError, ValueError):
                pass
        
        # 币种
        if 'currency' in data:
            currency = data['currency']
            if currency not in ['CNY', 'USD', 'JPY', 'EUR']:
                currency = 'CNY'
            validated['currency'] = currency
        
        # 收款对象
        if 'supplier' in data:
            validated['supplier'] = (str(data['supplier']).strip() or None) if data['supplier'] else None
        
        # 财务科目
        if 'category_code' in data:
            validated['category_code'] = (str(data['category_code']).strip() or None) if data['category_code'] else None
        
        # 发票/凭证
        if 'invoice' in data:
            validated['invoice'] = (str(data['invoice']).strip() or None) if data['invoice'] else None
        
        return validated
