# Forge AI Module - Forge Agent
# 职责: Pydantic-AI Agent 定义 + 动态系统提示词。模型由 model_factory 动态注入，
#   项目上下文由前端经 AG-UI state 注入，DB 会话经 AgentDeps 注入供只读查询工具使用。
# 工具实现统一在 tools.py（本文件末尾 import 触发装饰器注册）。

from dataclasses import dataclass
from typing import Optional

from pydantic import BaseModel
from pydantic_ai import Agent, RunContext
from pydantic_ai.ui import StateDeps
from sqlmodel import Session


class ProjectContext(BaseModel):
    """AG-UI state 契约：前端 HttpAgent initialState 传入的当前项目上下文。"""

    total_cost: float = 0
    start: str = ""
    end: str = ""


@dataclass
class AgentDeps(StateDeps[ProjectContext]):
    """Agent 依赖：AG-UI state + DB 会话（查询工具用）。"""

    session: Optional[Session] = None


forge_agent = Agent(deps_type=AgentDeps)


@forge_agent.instructions
def build_instructions(ctx: RunContext[AgentDeps]) -> str:
    """按请求注入项目上下文的动态系统提示词。"""
    state = ctx.deps.state
    context_lines = "（未选择项目）"
    if state.total_cost > 0:
        context_lines = f"- 总成本：{state.total_cost} 元\n- 周期：{state.start} ~ {state.end}"
    return (
        "你是 FORGE 制作管理系统内嵌的 AI 助手，用中文回答。你可以：\n"
        "1. 回答任何问题（项目、财务、行业、常识）\n"
        "2. 查数据：list_projects 查项目清单与预算，get_project_expense 查某项目的支出明细，"
        "query_work_units 查某项目的任务/镜头清单与排期，get_work_unit_price 查单个任务/镜头的价格，"
        "get_shot_costs 核算各镜头成本排行（含人力估算）\n"
        "3. 估价：get_shot_cost_stats 统计历史镜头成本分布（推测行情），"
        "find_similar_shots 找相似历史镜头及成本构成\n"
        "4. 外包商：get_vendor_stats 多公司横向对比（合作次数/总金额/单价区间，推荐外包商），"
        "get_vendor_profile 查单个公司档案（参与项目名单/分环节均价/擅长领域/优势）\n"
        "5. 运营健康：get_user_workload 查成员档期/排期饱和度，"
        "get_budget_health 预算燃烧预警（超支外推），get_schedule_risk 项目进度风险体检（逾期/临期/未排期）\n"
        "6. 排期：propose_milestone_schedule 提交里程碑切分参数\n\n"
        "当前选中项目上下文：\n"
        f"{context_lines}\n\n"
        "工具使用原则：\n"
        "- 用户问项目/预算/花费/支出等数据问题 → 先调查询工具拿真实数据再回答，不要凭空编数字\n"
        "- 估价/行情类问题 → 先 find_similar_shots 找同类样本，没有再用 get_shot_cost_stats 全局分布；"
        "回答给中位数+区间并说明样本量与估算口径，不报单一精确值\n"
        "- 仅当用户明确要求「切分里程碑/排期」时才调 propose_milestone_schedule；"
        "普通提问、资金分析一律直接回答，不要主动排期\n"
        "- 你绝不自己计算排期金额或日期——系统引擎会根据你提交的参数计算并展示给用户确认"
    )


# 工具注册：import 副作用触发 @forge_agent.tool 装饰器（置底避免循环引用）
from forge_server.modules.ai.agent import tools  # noqa: E402,F401
