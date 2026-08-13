# Forge Flow Module - Outsource Detail Service
# 外包类业务明细服务

from typing import Type, Dict, Any, Optional
from sqlmodel import Session
from forge_server.modules.flow.services.base_detail_service import BaseDetailService
from forge_server.modules.flow.models import OutsourceDetail


class OutsourceDetailService(BaseDetailService[OutsourceDetail]):
    """
    外包类业务明细服务

    处理外包任务的订单信息，包含：
    - vendor_id: 外包供应商ID
    - quantity: 发包数量
    - unit_price: 单价
    - currency: 币种
    - contract_id: 关联合同

    注意：total_price 已移除，由前端实时计算 (quantity * unit_price)
    """

    def get_model_class(self) -> Type[OutsourceDetail]:
        return OutsourceDetail

    def get_detail_table_code(self) -> str:
        return 'OUTSOURCE'

    def expand_create(self, unit: Any) -> list:
        """
        外包多分类展开：每个分类建一个独立任务

        职责：注入 OUTSOURCE 的批量展开规则（机制层不感知）
        场景：一次勾选多个外包分类，需拆成多个独立 WorkUnit
        可替换性：展开规则变更只改此处，入口与其他业务不受影响
        """
        detail = unit.detail or {}
        category_ids = detail.get('outsourceCategoryId') or detail.get('outsource_category_id') or []
        if not isinstance(category_ids, list):
            return [detail]
        if len(category_ids) <= 1:
            return [detail]

        payloads = []
        for category_id in category_ids:
            single_detail = {**detail, 'outsourceCategoryId': category_id}
            payloads.append(single_detail)
        return payloads

    def validate_create_data(self, data: Dict[str, Any]) -> Dict[str, Any]:
        """
        验证OutsourceDetail创建数据

        ✅ 支持多选：outsource_category_id 可以是单值或数组
        自动计算：total_price = quantity * unit_price
        默认值：quantity = 0, unit_price = 0, currency = 'CNY'

        注意：前端使用 camelCase (outsourceCategoryId, vendorId)
              后端数据库使用 snake_case (outsource_category_id, vendor_id)
        """
        validated = {}

        # 处理 vendor_id
        # 支持 camelCase (vendorId) 和 snake_case (vendor_id)
        vendor_id = data.get('vendorId') or data.get('vendor_id')
        if vendor_id:
            validated['vendor_id'] = str(vendor_id)
        else:
            validated['vendor_id'] = None

        # 处理 outsource_category_id（支持多选）
        # 支持 camelCase (outsourceCategoryId) 和 snake_case (outsource_category_id)
        category_ids = data.get('outsourceCategoryId') or data.get(
            'outsource_category_id')
        if category_ids:
            if isinstance(category_ids, list):
                # ✅ 保持列表格式，数据库字段是 ARRAY(String)；单值不能存成 str 否则会按字符拆成数组
                validated['outsource_category_id'] = [str(cid) for cid in category_ids if cid]
            else:
                # 单个值也转换为单元素列表
                validated['outsource_category_id'] = [str(category_ids)]
        else:
            validated['outsource_category_id'] = []  # 空时为不包含内容的列表

        # 数值字段处理 (支持 camelCase)
        validated['quantity'] = float(data.get('quantity', 0))
        validated['unit_price'] = float(
            data.get('unitPrice') or data.get('unit_price', 0))

        # total_price 已移除 - 前端实时计算

        # 币种默认值
        validated['currency'] = data.get('currency', 'CNY')
        if validated['currency'] not in ['CNY', 'USD', 'JPY', 'EUR']:
            validated['currency'] = 'CNY'


        # 可选字段 (支持 camelCase)
        if 'contractId' in data:
            validated['contract_id'] = data['contractId']
        elif 'contract_id' in data:
            validated['contract_id'] = data['contract_id']
        else:
            # TODO
            # 因为目前前端未传入内容contract_id字段所以现在先强制给一个None
            # 放置后端数据库直接弹missing，需要这个字段但没有这个字段
            validated['contract_id'] = None

        return validated

    def _normalize_field(self, key: str, value: Any) -> tuple[str, Any]:
        """
        规范化字段名和值

        处理 camelCase -> snake_case 转换，并处理特殊值如空数组
        """
        # 字段名映射: camelCase -> snake_case
        field_map = {
            'vendorId': 'vendor_id',
            'outsourceCategoryId': 'outsource_category_id',
            'unitPrice': 'unit_price',
            'contractId': 'contract_id',
        }

        normalized_key = field_map.get(key, key)

        # 处理 outsource_category_id 特殊情况（数据库列为 ARRAY(String)，必须存列表不能存字符串，否则会按字符拆成数组）
        if normalized_key == 'outsource_category_id':
            if isinstance(value, list):
                # 空数组或只有空字符串 -> []，否则保持为列表
                filtered = [str(v).strip() for v in value if v and str(v).strip()]
                if not filtered:
                    return normalized_key, []
                return normalized_key, filtered
            elif value == '' or value is None:
                return normalized_key, []  # 空时为不包含内容的列表
            else:
                # 单值也存成单元素列表，避免 ARRAY 列把字符串当可迭代按字符拆分
                return normalized_key, [str(value)]

        # 处理 vendor_id 空字符串
        if normalized_key == 'vendor_id':
            if value == '' or value is None:
                return normalized_key, None
            return normalized_key, str(value)

        return normalized_key, value

    def update(
        self,
        session: Session,
        work_unit_id: str,
        detail_data: Dict[str, Any]
    ) -> Optional[OutsourceDetail]:
        """
        更新外包明细记录（重写基类方法以处理字段规范化）

        特别处理：
        - camelCase -> snake_case 字段名转换
        - 空数组 [] -> None（避免外键约束失败）
        - 空字符串 '' -> None
        """
        db_detail = self.get_by_work_unit_id(session, work_unit_id)
        if not db_detail:
            return None

        # 规范化并更新字段
        for key, value in detail_data.items():
            normalized_key, normalized_value = self._normalize_field(key, value)
            if hasattr(db_detail, normalized_key) and normalized_key not in ['id', 'work_unit_id', 'semantic_kind_id']:
                setattr(db_detail, normalized_key, normalized_value)

        session.add(db_detail)
        return db_detail

    # update 方法继承自基类，不再需要 total_price 计算逻辑
