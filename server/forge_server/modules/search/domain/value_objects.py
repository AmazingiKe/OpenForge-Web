# Search Domain - Value Objects
# 搜索领域值对象

from typing import List, Dict, Any, Optional
import re
from forge_server.modules.search.schemas import SearchQuery, SearchFilter, FilterOperator


class QueryParser:
    """查询解析器值对象

    职责：
    - 解析原始查询文本
    - 分词和标准化
    - 转换为PostgreSQL tsquery格式
    """

    # 中文停用词（简化版）
    STOP_WORDS = {
        "的", "了", "在", "是", "我", "有", "和", "就", "不", "人", "都", "一",
        "一个", "上", "也", "很", "到", "说", "要", "去", "你", "会", "着", "没有",
        "看", "好", "自己", "这"
    }

    @classmethod
    def parse(cls, query: SearchQuery) -> Dict[str, Any]:
        """解析查询

        Returns:
            {
                'raw_text': str,
                'normalized_text': str,
                'tokens': List[str],
                'tsquery': str  # PostgreSQL tsquery格式
            }
        """
        raw_text = query.text

        # 1. 标准化：去除多余空格、转小写
        normalized_text = cls._normalize(raw_text)

        # 2. 分词（简单按空格分词）
        tokens = cls._tokenize(normalized_text)

        # 3. 去停用词
        tokens = cls._remove_stop_words(tokens)

        # 4. 转换为tsquery格式
        tsquery = cls._to_tsquery(tokens, query.operator)

        return {
            'raw_text': raw_text,
            'normalized_text': normalized_text,
            'tokens': tokens,
            'tsquery': tsquery
        }

    @staticmethod
    def _normalize(text: str) -> str:
        """标准化文本"""
        # 去除多余空格
        text = re.sub(r'\s+', ' ', text)
        # 去除首尾空格
        text = text.strip()
        return text

    @staticmethod
    def _tokenize(text: str) -> List[str]:
        """分词（简单按空格分词）

        注意：生产环境应使用jieba或其他中文分词库
        """
        return [token for token in text.split() if token]

    @classmethod
    def _remove_stop_words(cls, tokens: List[str]) -> List[str]:
        """去停用词"""
        return [token for token in tokens if token not in cls.STOP_WORDS]

    @staticmethod
    def _to_tsquery(tokens: List[str], operator: str = "AND") -> str:
        """转换为PostgreSQL tsquery格式

        Args:
            tokens: 词列表
            operator: AND 或 OR

        Returns:
            tsquery格式字符串，如 "建模 & 任务" 或 "建模 | 任务"
        """
        if not tokens:
            return ""

        # PostgreSQL tsquery操作符
        op = "&" if operator == "AND" else "|"

        # 转义特殊字符
        escaped_tokens = [cls._escape_tsquery_token(token) for token in tokens]

        return f" {op} ".join(escaped_tokens)

    @staticmethod
    def _escape_tsquery_token(token: str) -> str:
        """转义tsquery特殊字符"""
        # 移除特殊字符：&, |, !, (, ), :, *
        special_chars = r'[&|!():*]'
        token = re.sub(special_chars, '', token)
        return token if token else ""


class FilterTranslator:
    """过滤器翻译器值对象

    职责：
    - 将SearchFilter转换为SQL WHERE子句
    - 处理JSONB路径查询
    - 处理数组包含查询
    """

    @classmethod
    def translate(cls, filter_obj: SearchFilter) -> Dict[str, Any]:
        """翻译过滤器为SQL条件

        Returns:
            {
                'field_path': str,         # 完整字段路径
                'operator': str,           # SQL操作符
                'value': Any,              # 值
                'sql_template': str        # SQL模板
            }
        """
        field_path = cls._parse_field_path(filter_obj.field)
        operator = filter_obj.operator
        value = filter_obj.value

        # 根据操作符生成SQL模板
        sql_template = cls._get_sql_template(field_path, operator, value)

        return {
            'field_path': field_path,
            'operator': operator.value,
            'value': value,
            'sql_template': sql_template
        }

    @staticmethod
    def _parse_field_path(field: str) -> str:
        """解析字段路径

        Examples:
            "budget" -> "indexed_data->>'budget'"
            "indexed_data.budget" -> "indexed_data->>'budget'"
            "text_fields.name" -> "indexed_data->'text_fields'->>'name'"
        """
        if field.startswith("indexed_data."):
            # 已经是JSONB路径
            path_parts = field.replace("indexed_data.", "").split(".")
        else:
            # 简单字段名，默认在indexed_data根级
            path_parts = [field]

        # 构建JSONB路径表达式
        if len(path_parts) == 1:
            return f"indexed_data->>'{path_parts[0]}'"
        else:
            # 嵌套路径: indexed_data->'text_fields'->>'name'
            nested_path = "->".join([f"'{p}'" for p in path_parts[:-1]])
            return f"indexed_data->{nested_path}->>'{path_parts[-1]}'"

    @classmethod
    def _get_sql_template(cls, field_path: str, operator: FilterOperator, value: Any) -> str:
        """获取SQL模板

        注意：实际使用时应使用参数化查询防止SQL注入
        """
        if operator == FilterOperator.EQ:
            return f"{field_path} = :value"
        elif operator == FilterOperator.NEQ:
            return f"{field_path} != :value"
        elif operator == FilterOperator.GT:
            return f"({field_path})::float > :value"
        elif operator == FilterOperator.GTE:
            return f"({field_path})::float >= :value"
        elif operator == FilterOperator.LT:
            return f"({field_path})::float < :value"
        elif operator == FilterOperator.LTE:
            return f"({field_path})::float <= :value"
        elif operator == FilterOperator.IN:
            return f"{field_path} = ANY(:value)"
        elif operator == FilterOperator.NOT_IN:
            return f"{field_path} != ALL(:value)"
        elif operator == FilterOperator.CONTAINS:
            # 文本包含（LIKE）或数组包含
            if isinstance(value, str):
                return f"{field_path} LIKE :value"
            else:
                return f"{field_path} @> :value"
        elif operator == FilterOperator.RANGE:
            return f"({field_path})::float BETWEEN :min_value AND :max_value"
        elif operator == FilterOperator.IS_NULL:
            return f"{field_path} IS NULL"
        elif operator == FilterOperator.IS_NOT_NULL:
            return f"{field_path} IS NOT NULL"
        else:
            return f"{field_path} = :value"


class ScoreCalculator:
    """评分计算器值对象

    职责：
    - 计算搜索结果的相关性评分
    - 合并文本相关性、业务权重、时效性等因子

    评分公式：
    总评分 = 文本相关性(40%) + 业务优先级(30%) + 时效性(20%) + 用户相关性(10%)
    """

    # 权重配置
    WEIGHTS = {
        'text_relevance': 0.4,    # 文本相关性
        'business_priority': 0.3,  # 业务优先级
        'timeliness': 0.2,         # 时效性
        'user_relevance': 0.1      # 用户相关性
    }

    @classmethod
    def calculate(
        cls,
        ts_rank: float,              # PostgreSQL ts_rank结果 (0-1)
        rank_weight: float = 1.0,    # 业务权重 (1-10)
        days_since_update: int = 0,  # 距离最后更新天数
        is_owner: bool = False,      # 是否为责任人
        is_same_dept: bool = False   # 是否同部门
    ) -> float:
        """计算综合评分

        Returns:
            float: 0-100分
        """
        # 1. 文本相关性分数 (0-100)
        text_score = cls._normalize_ts_rank(ts_rank)

        # 2. 业务优先级分数 (0-100)
        business_score = cls._normalize_rank_weight(rank_weight)

        # 3. 时效性分数 (0-100)
        timeliness_score = cls._calculate_timeliness(days_since_update)

        # 4. 用户相关性分数 (0-100)
        user_score = cls._calculate_user_relevance(is_owner, is_same_dept)

        # 加权求和
        total_score = (
            text_score * cls.WEIGHTS['text_relevance'] +
            business_score * cls.WEIGHTS['business_priority'] +
            timeliness_score * cls.WEIGHTS['timeliness'] +
            user_score * cls.WEIGHTS['user_relevance']
        )

        return round(total_score, 2)

    @staticmethod
    def _normalize_ts_rank(ts_rank: float) -> float:
        """归一化ts_rank到0-100

        PostgreSQL ts_rank通常在0-1之间，但可能超过1
        """
        return min(ts_rank * 100, 100)

    @staticmethod
    def _normalize_rank_weight(rank_weight: float) -> float:
        """归一化业务权重到0-100

        rank_weight范围：1-10
        """
        return (rank_weight - 1) / 9 * 100

    @staticmethod
    def _calculate_timeliness(days_since_update: int) -> float:
        """计算时效性分数

        使用指数衰减：score = 100 * exp(-days / 30)
        30天内的内容得分较高，之后逐渐衰减
        """
        import math
        if days_since_update < 0:
            days_since_update = 0
        return 100 * math.exp(-days_since_update / 30)

    @staticmethod
    def _calculate_user_relevance(is_owner: bool, is_same_dept: bool) -> float:
        """计算用户相关性分数"""
        score = 0
        if is_owner:
            score += 80  # 责任人加80分
        elif is_same_dept:
            score += 40  # 同部门加40分
        return min(score, 100)
