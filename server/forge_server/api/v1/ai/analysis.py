# Forge API V1 - AI 分析相关接口

import json
from datetime import datetime as dt
from time import perf_counter
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlmodel import Session, select

from forge_server.core.database import get_session
from forge_core.logger import logger
from forge_server.modules.ai.models import AIProviderConfig, FlowAnalysisResult, ProtocolType, StatusAdviceResult
from forge_server.modules.ai.provider_registry import ProviderRegistry
from forge_server.modules.ai.schemas import (
    AIAnalysisRequest,
    AIAnalysisResponse,
    AIChatRequest,
    AIChatResponse,
    AIProviderConfigCreate,
    AIProviderConfigResponse,
    AIProviderConfigUpdate,
    AISystemConfigResponse,
    AISystemConfigUpdate,
    AIProviderTestRequest,
    AIProviderTestResponse,
    AITaskRequest,
    AITaskType,
    FlowAnalysisResultItem,
    StatusAdviceResultItem,
)
from forge_server.modules.ai.service import AIService
from forge_server.modules.ai.system_config_store import SystemConfigStore
from forge_server.modules.ai.tasks import TaskRouter
from forge_server.modules.auth.constants import PERM_FLOW_STATUS_TEAM_VIEW
from forge_server.modules.auth.deps import get_current_user
from forge_server.modules.auth.guard import guarded_router
from forge_server.modules.auth.service import get_user_permissions
from forge_server.modules.organization.models import User

# v4: AI 供应商配置归 SETTINGS (GET→VIEW, 写→EDIT 自动挂); 业务分析路由 auth_only
router = guarded_router("SETTINGS", label="系统设置")

# v3: AI 供应商配置归入 SETTINGS 总闸; AI.ANALYSIS 跨页能力码已废 (B2 硬删),
# 业务分析接口 (analyze / tasks) 仅要求登录态 (router 级 get_current_user 已守)


def _normalize_tags(raw_tags) -> list[str]:
    """将 DB 的 tag 字段（字符串或列表）统一转为字符串列表。"""
    if raw_tags is None:
        return []
    if isinstance(raw_tags, list):
        return [str(t).strip() for t in raw_tags if str(t).strip()]
    if isinstance(raw_tags, str):
        return [t.strip() for t in raw_tags.split(",") if t.strip()]
    return []


def _parse_content_structured(content: str):
    """解析 content 为 JSON，成功返回 dict，失败返回 None"""
    if not content or not content.strip():
        return None
    content = content.strip()
    # 去除可能的 markdown 代码块
    if content.startswith("```"):
        lines = content.split("\n")
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip() == "```":
            lines = lines[:-1]
        content = "\n".join(lines)
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        return None


def _handle_ai_error(exc: Exception) -> None:
    """统一处理 AI 相关错误"""
    from forge_server.modules.ai.service import AIServiceError

    if isinstance(exc, AIServiceError):
        raise HTTPException(status_code=400, detail=exc.message) from exc
    if isinstance(exc, ValueError):
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if isinstance(exc, httpx.HTTPError):
        logger.error("AI 提供方请求失败: %s", exc)
        raise HTTPException(
            status_code=502, detail="AI provider request failed"
        ) from exc
    logger.error("AI 分析失败: %s", exc)
    raise HTTPException(
        status_code=500,
        detail="AI analysis failed",
    ) from exc


def _normalize_protocol(protocol: str) -> str:
    """协议类型不区分大小写，返回标准化的协议名称"""
    if not protocol:
        return protocol
    protocol_upper = protocol.strip()
    for p in ProtocolType:
        if p.value.lower() == protocol_upper.lower():
            return p.value
    return protocol


@router.get("/providers")
def get_providers(session: Session = Depends(get_session)):
    """获取已配置的 AI provider 列表"""
    registry = ProviderRegistry(session)
    return registry.get_providers_info()


@router.get("/system-config", response_model=AISystemConfigResponse)
def get_system_config(session: Session = Depends(get_session)):
    """获取 AI 全局配置（单例）；若不存在则插入默认行后返回"""
    store = SystemConfigStore(session)
    row = store.get_or_create()
    return AISystemConfigResponse(
        default_system_prompt=row.default_system_prompt,
        global_proxy_url=row.global_proxy_url,
        request_timeout_s=row.request_timeout_s,
    )


@router.put("/system-config", response_model=AISystemConfigResponse)
def update_system_config(
    payload: AISystemConfigUpdate,
    session: Session = Depends(get_session),
):
    """更新 AI 全局配置（单例）"""
    store = SystemConfigStore(session)
    row = store.update(**payload.model_dump(exclude_unset=True))
    return AISystemConfigResponse(
        default_system_prompt=row.default_system_prompt,
        global_proxy_url=row.global_proxy_url,
        request_timeout_s=row.request_timeout_s,
    )


@router.post("/analyze", response_model=AIAnalysisResponse, auth_only=True)
async def analyze(
    request: AIAnalysisRequest,
    session: Session = Depends(get_session),
):
    """通用 AI 分析"""
    service = AIService(session)
    try:
        result = await service.analyze(request)
        return AIAnalysisResponse(**result)
    except Exception as exc:
        _handle_ai_error(exc)


@router.post("/agent", auth_only=True)
async def agent_run(
    request: Request,
    session: Session = Depends(get_session),
):
    """AG-UI Agent 端点（spike）：Pydantic-AI 流式对话 + 工具调用，SSE 返回。

    模型按 DB provider 配置动态构造（缺省走全局默认 provider）。
    """
    # 延迟 import：pydantic-ai 未安装时不影响其余 AI 接口
    from pydantic_ai.ui.ag_ui import AGUIAdapter

    from forge_server.modules.ai.agent.forge_agent import (
        AgentDeps,
        ProjectContext,
        forge_agent,
    )
    from forge_server.modules.ai.agent.model_factory import (
        build_agent_model,
        read_default_provider_pref,
    )

    try:
        # 全局默认模型偏好优先，未设置落 provider 配置表 is_default
        model = build_agent_model(session, read_default_provider_pref(session))
    except Exception as exc:
        _handle_ai_error(exc)

    # 项目上下文由前端 AG-UI state 注入(adapter 自动 model_validate 填充)；session 供查询工具直查库
    return await AGUIAdapter.dispatch_request(
        request,
        agent=forge_agent,
        model=model,
        deps=AgentDeps(state=ProjectContext(), session=session),
    )


@router.post("/chat", response_model=AIChatResponse, auth_only=True)
async def chat(
    request: AIChatRequest,
    session: Session = Depends(get_session),
):
    """通用多轮对话：messages 原样透传（排期助手等 Agent 场景消费）"""
    service = AIService(session)
    try:
        result = await service.chat(
            messages=[m.model_dump() for m in request.messages],
            provider_name=request.provider,
            model=request.model,
            temperature=request.temperature,
        )
        return AIChatResponse(**result)
    except Exception as exc:
        _handle_ai_error(exc)


def _to_provider_config_response(row: AIProviderConfig) -> AIProviderConfigResponse:
    return AIProviderConfigResponse(
        id=row.id,
        name=row.name,
        code=row.code,
        note=row.note,
        tag=row.tag,
        protocol=row.protocol,
        api_base=row.api_base,
        api_key_masked=AIService.mask_api_key(row.api_key),
        has_api_key=bool(row.api_key),
        default_model=row.default_model,
        is_default=row.is_default,
        is_active=row.is_active,
        sort_order=row.sort_order,
        created_at=row.created_at.isoformat() if row.created_at else None,
        updated_at=row.updated_at.isoformat() if row.updated_at else None,
    )


def _clear_default_provider_flag(
    session: Session, keep_id: Optional[str] = None
) -> None:
    """清除其他 provider 的 is_default 标记，可选保留指定 id。"""
    rows = list(
        session.exec(
            select(AIProviderConfig).where(AIProviderConfig.is_default == True)
        ).all()
    )  # noqa: E712
    for row in rows:
        if keep_id and row.id == keep_id:
            continue
        row.is_default = False
        session.add(row)


@router.get("/providers/config", response_model=list[AIProviderConfigResponse])
def list_provider_configs(
    code: Optional[str] = Query(None, description="按归类码筛选"),
    tag: Optional[str] = Query(None, description="按单个标签筛选（tag 数组包含该值）"),
    session: Session = Depends(get_session),
):
    query = select(AIProviderConfig)
    if code:
        query = query.where(AIProviderConfig.code == code)
    # tag 改为数组，先按 code 过滤后在 Python 侧做包含判断，避免数据库方言差异
    query = query.order_by(
        AIProviderConfig.sort_order.asc(), AIProviderConfig.created_at.asc()
    )
    rows = list(session.exec(query).all())
    if tag:
        rows = [r for r in rows if tag in _normalize_tags(r.tag)]
    return [_to_provider_config_response(r) for r in rows]


@router.get("/providers/config/{config_id}", response_model=AIProviderConfigResponse)
def get_provider_config(config_id: str, session: Session = Depends(get_session)):
    row = session.get(AIProviderConfig, config_id)
    if not row:
        raise HTTPException(status_code=404, detail="Provider 配置不存在")
    return _to_provider_config_response(row)


@router.post("/providers/config", response_model=AIProviderConfigResponse)
def create_provider_config(
    payload: AIProviderConfigCreate,
    session: Session = Depends(get_session),
):
    # 验证并标准化协议类型（不区分大小写）
    normalized_protocol = _normalize_protocol(payload.protocol)
    if normalized_protocol not in [p.value for p in ProtocolType]:
        valid_protocols = [p.value for p in ProtocolType]
        raise HTTPException(
            status_code=400,
            detail=f"无效的协议类型。允许的值：{', '.join(valid_protocols)}",
        )

    # 使用标准化后的协议创建记录
    payload.protocol = ProtocolType(normalized_protocol)

    existing = session.exec(
        select(AIProviderConfig).where(AIProviderConfig.name == payload.name)
    ).first()
    if existing:
        raise HTTPException(status_code=400, detail="Provider name 已存在")

    if payload.is_default:
        _clear_default_provider_flag(session)

    row = AIProviderConfig.model_validate(payload)
    session.add(row)
    session.commit()
    session.refresh(row)
    return _to_provider_config_response(row)


@router.put("/providers/config/{config_id}", response_model=AIProviderConfigResponse)
def update_provider_config(
    config_id: str,
    payload: AIProviderConfigUpdate,
    session: Session = Depends(get_session),
):
    row = session.get(AIProviderConfig, config_id)
    if not row:
        raise HTTPException(status_code=404, detail="Provider 配置不存在")

    update_data = payload.model_dump(exclude_unset=True)

    # 验证协议类型（如果提供了）- 不区分大小写
    if "protocol" in update_data:
        normalized_protocol = _normalize_protocol(update_data["protocol"])
        if normalized_protocol not in [p.value for p in ProtocolType]:
            valid_protocols = [p.value for p in ProtocolType]
            raise HTTPException(
                status_code=400,
                detail=f"无效的协议类型。允许的值：{', '.join(valid_protocols)}",
            )
        update_data["protocol"] = normalized_protocol

    if "name" in update_data and update_data["name"] != row.name:
        name_conflict = session.exec(
            select(AIProviderConfig).where(AIProviderConfig.name == update_data["name"])
        ).first()
        if name_conflict and name_conflict.id != config_id:
            raise HTTPException(status_code=400, detail="Provider name 已存在")

    for key, value in update_data.items():
        setattr(row, key, value)

    if row.is_default:
        _clear_default_provider_flag(session, keep_id=row.id)

    session.add(row)
    session.commit()
    session.refresh(row)
    return _to_provider_config_response(row)


@router.delete("/providers/config/{config_id}")
def delete_provider_config(config_id: str, session: Session = Depends(get_session)):
    row = session.get(AIProviderConfig, config_id)
    if not row:
        raise HTTPException(status_code=404, detail="Provider 配置不存在")
    session.delete(row)
    session.commit()
    return {"message": "删除成功"}


@router.post(
    "/providers/config/{config_id}/test", response_model=AIProviderTestResponse, auth_only=True
)
async def test_provider_config(
    config_id: str,
    payload: AIProviderTestRequest,
    session: Session = Depends(get_session),
):
    row = session.get(AIProviderConfig, config_id)
    if not row:
        raise HTTPException(status_code=404, detail="Provider 配置不存在")
    if not row.is_active:
        raise HTTPException(status_code=400, detail="Provider 未启用，无法测试")

    row_tags = _normalize_tags(row.tag)
    selected_tag = payload.test_tag or (row_tags[0] if row_tags else "llm")
    tag = selected_tag.lower()
    service = AIService(session)
    start = perf_counter()
    try:
        if tag in ("llm", "multimodal", "chat", ""):
            result = await service.test_provider(row.name, payload.prompt)
            elapsed_ms = int((perf_counter() - start) * 1000)
            return AIProviderTestResponse(
                provider=result.get("provider", row.name),
                model=result.get("model", row.default_model),
                success=True,
                message="Provider 测试通过",
                elapsed_ms=elapsed_ms,
            )
        elapsed_ms = int((perf_counter() - start) * 1000)
        return AIProviderTestResponse(
            provider=row.name,
            model=row.default_model,
            success=True,
            message=f"当前仅实现 LLM 连通性测试；{tag} 已完成配置校验，可后续扩展专项测试。",
            elapsed_ms=elapsed_ms,
        )
    except Exception as exc:
        _handle_ai_error(exc)


def _date_from_str(s: str):
    """将 'YYYY-MM-DD' 字符串解析为 date。"""
    return dt.strptime(s[:10], "%Y-%m-%d").date()


def _week_start_from_str(s: str):
    """将 'YYYY-MM-DD' 解析为 date（周一起始）。"""
    return dt.strptime(s[:10], "%Y-%m-%d").date()


@router.post("/tasks/flow-analysis", response_model=AIAnalysisResponse, auth_only=True)
async def flow_analysis(
    request: AITaskRequest,
    session: Session = Depends(get_session),
):
    """流水分析任务。总资金（无 project_id）时使用结构化 prompt 并写入 DB。"""
    if request.task_type != AITaskType.FLOW_ANALYSIS:
        raise HTTPException(
            status_code=400,
            detail="此端点仅支持 task_type=flow_analysis",
        )
    router_task = TaskRouter()
    try:
        result = await router_task.run(request, session)

        # 总资金走向：写入 DB（scope=total）
        ctx = request.context or {}
        if not ctx.get("project_id"):
            date_range = ctx.get("date_range")
            if isinstance(date_range, (list, tuple)) and len(date_range) >= 2:
                start_s, end_s = str(date_range[0]), str(date_range[1])
                try:
                    row = FlowAnalysisResult(
                        date_range_start=_date_from_str(start_s),
                        date_range_end=_date_from_str(end_s),
                        scope="total",
                        provider=result.get("provider", ""),
                        model=result.get("model", ""),
                        content=result.get("content", ""),
                        usage=result.get("usage"),
                    )
                    session.add(row)
                    session.commit()
                except Exception as e:
                    logger.warning("保存流水分析结果失败: %s", e)
                    session.rollback()

        # 解析 content 为 content_structured（五维）供前端 5 张卡片
        content = result.get("content") or ""
        result["content_structured"] = _parse_content_structured(content)
        return AIAnalysisResponse(**result)
    except Exception as exc:
        _handle_ai_error(exc)


@router.get("/flow-analysis/results", response_model=list[FlowAnalysisResultItem], auth_only=True)
def get_flow_analysis_results(
    date_range_start: str = Query(..., description="分析区间起，如 2025-01-01"),
    date_range_end: str = Query(..., description="分析区间止，如 2025-12-31"),
    session: Session = Depends(get_session),
):
    """获取该时间段下已保存的总资金分析结果，按 created_at 倒序（最新在前）。"""
    try:
        start_d = _date_from_str(date_range_start)
        end_d = _date_from_str(date_range_end)
    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="date_range_start / date_range_end 格式须为 YYYY-MM-DD",
        )

    stmt = (
        select(FlowAnalysisResult)
        .where(
            FlowAnalysisResult.scope == "total",
            FlowAnalysisResult.date_range_start == start_d,
            FlowAnalysisResult.date_range_end == end_d,
        )
        .order_by(FlowAnalysisResult.created_at.desc())
    )
    rows = list(session.exec(stmt).all())

    out = []
    for r in rows:
        created_at_str = r.created_at.isoformat() if r.created_at else ""
        out.append(
            FlowAnalysisResultItem(
                id=r.id,
                date_range_start=r.date_range_start.isoformat()
                if hasattr(r.date_range_start, "isoformat")
                else str(r.date_range_start),
                date_range_end=r.date_range_end.isoformat()
                if hasattr(r.date_range_end, "isoformat")
                else str(r.date_range_end),
                scope=r.scope,
                provider=r.provider,
                model=r.model,
                content=r.content,
                usage=r.usage,
                created_at=created_at_str,
                content_structured=_parse_content_structured(r.content),
            )
        )
    return out


@router.get("/status-advice/results", response_model=list[StatusAdviceResultItem], auth_only=True)
def get_status_advice_results(
    user_id: str = Query(..., description="用户 ID"),
    week_start: str = Query(..., description="周一起，如 2025-02-03"),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    """获取该用户该周下已保存的状态建议结果，按 created_at 倒序（最新在前）。"""
    # 建议内容含个人工作压力评估, 查别人的需要团队视图权限; 查自己永远放行
    if user_id != current_user.id:
        _, perms = get_user_permissions(session, current_user.id)
        if PERM_FLOW_STATUS_TEAM_VIEW not in perms:
            raise HTTPException(status_code=403, detail="无权查看他人状态建议")
    try:
        week_d = _week_start_from_str(week_start)
    except ValueError:
        raise HTTPException(status_code=400, detail="week_start 格式须为 YYYY-MM-DD")
    stmt = (
        select(StatusAdviceResult)
        .where(
            StatusAdviceResult.user_id == user_id,
            StatusAdviceResult.week_start == week_d,
        )
        .order_by(StatusAdviceResult.created_at.desc())
    )
    rows = list(session.exec(stmt).all())
    out = []
    for r in rows:
        created_at_str = r.created_at.isoformat() if r.created_at else ""
        out.append(
            StatusAdviceResultItem(
                id=r.id,
                user_id=r.user_id,
                week_start=r.week_start.isoformat()
                if hasattr(r.week_start, "isoformat")
                else str(r.week_start),
                provider=r.provider,
                model=r.model,
                content=r.content,
                tone=r.tone,
                usage=r.usage,
                created_at=created_at_str,
            )
        )
    return out


@router.post("/tasks/crisis-analysis", response_model=AIAnalysisResponse, auth_only=True)
async def crisis_analysis(
    request: AITaskRequest,
    session: Session = Depends(get_session),
):
    """项目危机程度分析任务"""
    if request.task_type != AITaskType.CRISIS_ANALYSIS:
        raise HTTPException(
            status_code=400,
            detail="此端点仅支持 task_type=crisis_analysis",
        )
    router_task = TaskRouter()
    try:
        result = await router_task.run(request, session)
        return AIAnalysisResponse(**result)
    except Exception as exc:
        _handle_ai_error(exc)
