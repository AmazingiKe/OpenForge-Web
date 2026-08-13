# Forge AI Module - Task Router
# 根据 task_type 选择聚合器、构建 prompt、调用 AIService

import json
import re
from datetime import datetime as dt
from typing import Any, Dict, Optional

from sqlmodel import Session

from forge_server.modules.ai.schemas import AITaskRequest, AITaskType, AIAnalysisRequest
from forge_server.modules.ai.service import AIService
from forge_server.modules.ai.aggregators import (
    aggregate_flow_data,
    aggregate_crisis_data,
    aggregate_status_advice_context,
)
from forge_server.modules.ai.tasks.prompts import (
    FLOW_ANALYSIS_SYSTEM,
    FLOW_ANALYSIS_USER,
    FLOW_ANALYSIS_STRUCTURED_SYSTEM,
    FLOW_ANALYSIS_STRUCTURED_USER,
    CRISIS_ANALYSIS_SYSTEM,
    CRISIS_ANALYSIS_USER,
    STATUS_ADVICE_SYSTEM,
    STATUS_ADVICE_USER,
)


def _parse_week_start(week_start: Any) -> dt.date:
    """'YYYY-MM-DD' 或 date -> date"""
    if hasattr(week_start, "year"):
        return week_start
    s = str(week_start)[:10]
    return dt.strptime(s, "%Y-%m-%d").date()


class TaskRouter:
    """任务路由：根据 task_type 聚合数据、构建 prompt、调用 AI"""

    def __init__(self, ai_service: Optional[AIService] = None) -> None:
        self._ai = ai_service

    async def run(
        self,
        request: AITaskRequest,
        session: Session,
    ) -> Dict[str, Any]:
        """
        执行任务：聚合数据 -> 构建 prompt -> 调用 AI -> 返回结果
        """
        if self._ai is None:
            self._ai = AIService(session)
        ctx = request.context or {}
        extra = (request.extra_prompt or "").strip()
        extra_line = f"\n额外说明：{extra}" if extra else ""

        if request.task_type == AITaskType.FLOW_ANALYSIS:
            return await self._run_flow_analysis(
                session, ctx, request.provider, request.model, extra_line
            )
        elif request.task_type == AITaskType.CRISIS_ANALYSIS:
            project_id = ctx.get("project_id")
            if not project_id:
                raise ValueError("crisis_analysis 需要 context.project_id")
            return await self._run_crisis_analysis(
                project_id, session, request.provider, request.model, extra_line
            )
        elif request.task_type == AITaskType.STATUS_ADVICE:
            # context 可由定时任务传入 aggregator 结果，或由调用方传入
            user_id = ctx.get("user_id")
            week_start = ctx.get("week_start")
            if user_id and week_start:
                context = aggregate_status_advice_context(
                    session, str(user_id), _parse_week_start(week_start)
                )
            else:
                context = ctx
            return await self._run_status_advice(
                context, request.provider, request.model, extra_line
            )
        else:
            raise ValueError(f"Unsupported task_type: {request.task_type}")

    async def _run_flow_analysis(
        self,
        session: Session,
        ctx: Dict[str, Any],
        provider: Optional[str],
        model: Optional[str],
        extra_line: str,
    ) -> Dict[str, Any]:
        project_id = ctx.get("project_id")
        date_range = ctx.get("date_range")
        if isinstance(date_range, (list, tuple)) and len(date_range) >= 2:
            date_range = (str(date_range[0]), str(date_range[1]))
        else:
            date_range = None

        data = aggregate_flow_data(session, project_id=project_id, date_range=date_range)

        # 总资金走向（无 project_id）使用结构化 prompt，要求 AI 只输出 JSON 五维分析
        if not project_id:
            data_json = json.dumps(data, ensure_ascii=False, indent=2)
            user_prompt = FLOW_ANALYSIS_STRUCTURED_USER.format(
                data_json=data_json, extra_prompt=extra_line
            ).strip()
            req = AIAnalysisRequest(
                provider=provider,
                model=model,
                prompt=user_prompt,
                data=data,
                system_prompt=FLOW_ANALYSIS_STRUCTURED_SYSTEM,
            )
        else:
            user_prompt = FLOW_ANALYSIS_USER.format(extra_prompt=extra_line).strip()
            req = AIAnalysisRequest(
                provider=provider,
                model=model,
                prompt=user_prompt,
                data=data,
                system_prompt=FLOW_ANALYSIS_SYSTEM,
            )

        return await self._ai.analyze(req)

    async def _run_crisis_analysis(
        self,
        project_id: str,
        session: Session,
        provider: Optional[str],
        model: Optional[str],
        extra_line: str,
    ) -> Dict[str, Any]:
        data = aggregate_crisis_data(session, project_id=project_id)
        if not data:
            return {
                "provider": provider or "unknown",
                "model": "",
                "content": "项目未找到或无法获取数据。",
                "usage": None,
                "raw": None,
            }

        user_prompt = CRISIS_ANALYSIS_USER.format(extra_prompt=extra_line).strip()
        req = AIAnalysisRequest(
            provider=provider,
            model=model,
            prompt=user_prompt,
            data=data,
            system_prompt=CRISIS_ANALYSIS_SYSTEM,
        )
        return await self._ai.analyze(req)

    async def _run_status_advice(
        self,
        context: Dict[str, Any],
        provider: Optional[str],
        model: Optional[str],
        extra_line: str,
    ) -> Dict[str, Any]:
        """状态面板建议：用 context 构建 prompt，调用 AI，解析 content + tone"""
        context_json = json.dumps(context, ensure_ascii=False, indent=2)
        user_prompt = STATUS_ADVICE_USER.format(
            context_json=context_json, extra_prompt=extra_line
        ).strip()
        req = AIAnalysisRequest(
            provider=provider,
            model=model,
            prompt=user_prompt,
            data=context,
            system_prompt=STATUS_ADVICE_SYSTEM,
        )
        result = await self._ai.analyze(req)
        content = result.get("content") or ""
        # 解析最后一行作为 tone（positive / neutral / warning）
        tone = "positive"
        lines = [ln.strip() for ln in content.strip().splitlines() if ln.strip()]
        if lines:
            last = lines[-1].lower()
            if last in ("positive", "neutral", "warning"):
                tone = last
                # 内容取最后一行之前的所有段落
                result["content"] = "\n".join(lines[:-1]).strip() or content
        result["tone"] = tone
        return result
