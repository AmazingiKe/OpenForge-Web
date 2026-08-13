# AI 模块

## 概述

AI 模块基于 LiteLLM 统一接入多协议大模型，支持 OpenAI、阿里通义、DeepSeek、智谱、火山引擎豆包、月之暗面等。

## 配置 (.env)

所有配置放在 `.env` 中，参考 `.env.example`：

| 变量 | 说明 |
|------|------|
| AI_DEFAULT_PROVIDER | 默认 provider：openai / dashscope / deepseek / zai / volcengine / moonshot / openai_compat |
| AI_OPENAI_API_KEY | OpenAI API Key |
| AI_DASHSCOPE_API_KEY | 阿里通义千问 API Key |
| AI_DEEPSEEK_API_KEY | DeepSeek API Key |
| AI_ZAI_API_KEY | 智谱 GLM API Key |
| AI_VOLCENGINE_API_KEY | 火山引擎豆包 API Key |
| AI_VOLCENGINE_MODEL | 豆包 endpoint_id |
| AI_MOONSHOT_API_KEY | 月之暗面 Moonshot API Key |
| AI_OPENAI_COMPAT_* | 通用 OpenAI 兼容 (base_url + api_key + model) |
| AI_GLOBAL_PROXY_URL | 代理 URL，如 http://127.0.0.1:7890 |

## 模块结构

```
ai/
├── __init__.py
├── schemas.py      # AIAnalysisRequest, AITaskRequest, AITaskType
├── service.py      # AIService (LiteLLM)
├── aggregators/    # 数据聚合
│   ├── flow_aggregator.py   # 流水数据
│   └── crisis_aggregator.py # 项目危机数据
└── tasks/          # 任务路由
    ├── router.py   # TaskRouter
    └── prompts.py  # prompt 模板
```

## 使用

### GET /api/v1/ai/providers

获取已配置的 provider 列表。

### 通用分析 (POST /api/v1/ai/analyze)

```json
{
  "provider": "dashscope",
  "model": "qwen-turbo",
  "prompt": "分析这段数据",
  "data": { ... }
}
```

### 任务 API

- **POST /api/v1/ai/tasks/flow-analysis**：流水分析，body: `{ task_type: "flow_analysis", provider?, model?, context: { project_id?, date_range? }, extra_prompt? }`
- **POST /api/v1/ai/tasks/crisis-analysis**：项目危机程度，body: `{ task_type: "crisis_analysis", provider?, model?, context: { project_id }, extra_prompt? }`

## 兼容说明

- 原 `china` provider 已移除，请使用 `openai_compat` 并配置 `AI_OPENAI_COMPAT_BASE_URL` 等
- 代理：设置 `HTTPS_PROXY` 或 `AI_GLOBAL_PROXY_URL`
