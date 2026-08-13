# AI API 接口规范

## 一、设计原则

1. **请求时指定模型**：每次请求可通过 `provider` 和 `model` 明确指定使用哪个大模型，不依赖默认配置。
2. **未配置即提示**：若请求的 provider 未配置 API Key，返回明确的错误信息，告知用户需在 `.env` 中配置对应变量。

---

## 二、模型指定方式

### 2.1 provider（必选/可选）

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| provider | string | 否 | 指定使用的模型服务商。不传则使用 `AI_DEFAULT_PROVIDER` |
| model | string | 否 | 指定具体模型名，覆盖 provider 默认模型 |

### 2.2 有效 provider 列表

| provider | 说明 | 需配置环境变量 | 默认 model 示例 |
|----------|------|----------------|-----------------|
| openai | OpenAI | AI_OPENAI_API_KEY | gpt-4o-mini |
| dashscope | 阿里通义千问 | AI_DASHSCOPE_API_KEY | qwen-plus |
| deepseek | DeepSeek | AI_DEEPSEEK_API_KEY | deepseek-chat |
| zai | 智谱 GLM | AI_ZAI_API_KEY | glm-4.5 |
| volcengine | 火山引擎豆包 | AI_VOLCENGINE_API_KEY + AI_VOLCENGINE_MODEL | (endpoint_id) |
| moonshot | 月之暗面 | AI_MOONSHOT_API_KEY | moonshot-v1 |
| openai_compat | 通用 OpenAI 兼容 | AI_OPENAI_COMPAT_BASE_URL + API_KEY + MODEL | (自定义) |

### 2.3 model 格式

- **短名**：如 `qwen-turbo`、`glm-4-flash`，系统自动加上 provider 前缀（如 `dashscope/qwen-turbo`）
- **全名**：如 `dashscope/qwen-plus`，直接使用
- **不传**：使用该 provider 在 `.env` 中配置的默认模型

---

## 三、未配置时的错误提示

### 3.1 指定了未配置的 provider

**请求示例**：
```json
{ "provider": "dashscope", "prompt": "你好" }
```

**未配置时**（`AI_DASHSCOPE_API_KEY` 为空）：
- HTTP 状态码：`400`
- 响应体：
```json
{
  "detail": "AI provider 'dashscope' 未配置。请在 .env 中设置 AI_DASHSCOPE_API_KEY。"
}
```

### 3.2 未指定 provider 且默认 provider 未配置

**请求示例**：
```json
{ "prompt": "你好" }
```

**未配置时**（`AI_DEFAULT_PROVIDER=openai` 但 `AI_OPENAI_API_KEY` 为空）：
- HTTP 状态码：`400`
- 响应体：
```json
{
  "detail": "AI provider 'openai' 未配置。请在 .env 中设置 AI_OPENAI_API_KEY。"
}
```

### 3.3 获取已配置的 provider 列表

调用 `GET /api/v1/ai/providers` 可获取当前已配置的 provider 列表，便于前端展示可选模型。

**响应示例**：
```json
{
  "providers": ["openai", "dashscope"],
  "default_provider": "openai"
}
```

**全部未配置时**：
```json
{
  "providers": [],
  "default_provider": "openai"
}
```

---

## 四、接口定义

### 4.1 POST /api/v1/ai/analyze

通用分析接口。

**请求体**：
```json
{
  "provider": "dashscope",
  "model": "qwen-turbo",
  "prompt": "分析以下数据的趋势",
  "data": { "values": [1, 2, 3] },
  "system_prompt": "你是一位数据分析师",
  "temperature": 0.2,
  "max_tokens": 2000
}
```

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| provider | string | 否 | 模型服务商 |
| model | string | 否 | 具体模型名 |
| prompt | string | 是 | 用户提示 |
| data | any | 否 | 待分析数据 |
| system_prompt | string | 否 | 系统提示 |
| temperature | number | 否 | 采样温度 |
| max_tokens | number | 否 | 最大 token 数 |

**成功响应** (200)：
```json
{
  "provider": "dashscope",
  "model": "dashscope/qwen-turbo",
  "content": "根据数据...",
  "usage": { "prompt_tokens": 10, "completion_tokens": 50 },
  "raw": null
}
```

---

### 4.2 POST /api/v1/ai/tasks/flow-analysis

流水分析任务。

**请求体**：
```json
{
  "provider": "deepseek",
  "model": "deepseek-chat",
  "context": {
    "project_id": "proj-001",
    "date_range": ["2025-01-01", "2025-01-31"]
  },
  "extra_prompt": "重点关注外包成本"
}
```

---

### 4.3 POST /api/v1/ai/tasks/crisis-analysis

项目危机程度分析。

**请求体**：
```json
{
  "provider": "zai",
  "context": { "project_id": "proj-001" }
}
```

---

### 4.4 GET /api/v1/ai/providers

获取已配置的 provider 列表。

**响应**：
```json
{
  "providers": ["openai", "dashscope", "deepseek"],
  "default_provider": "openai"
}
```

---

## 五、错误码汇总

| 场景 | HTTP | detail 示例 |
|------|------|-------------|
| 指定 provider 未配置 | 400 | `AI provider 'xxx' 未配置。请在 .env 中设置 AI_XXX_API_KEY。` |
| provider 名称错误 | 400 | `Unknown or unconfigured AI provider: xxx. Available: openai, dashscope` |
| 模型调用失败 | 502 | `AI provider request failed` |
| 其他异常 | 500 | `AI analysis failed` |
