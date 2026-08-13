import json
from pathlib import Path
from typing import Optional, Dict, Any, AsyncGenerator
import httpx
from pydantic import BaseModel, Field


class DeepSeekMessage(BaseModel):
    """DeepSeek 消息模型"""
    role: str = Field(..., description="消息角色: system, user, assistant")
    content: str = Field(..., description="消息内容")


class DeepSeekConfig(BaseModel):
    """DeepSeek 配置"""
    api_key: str
    base_url: str = "https://api.deepseek.com/v1"
    model: str = "deepseek-chat"
    temperature: float = 0.7
    max_tokens: Optional[int] = None
    timeout: int = 30


class DeepSeekClient:
    """
    DeepSeek API 客户端
    
    职责：
    - 管理 DeepSeek API 的连接和认证
    - 提供同步和异步的消息发送接口
    - 支持流式和非流式响应
    
    使用场景：
    - 需要调用 DeepSeek 大模型进行对话、问答等任务
    - 需要流式输出以提升用户体验
    
    边界：
    - 不处理业务逻辑，仅负责 API 调用
    - 不管理会话状态，由调用方维护
    """

    def __init__(self, config_path: Optional[str] = None):
        """
        初始化 DeepSeek 客户端
        
        Args:
            config_path: env.json 文件路径，默认为 core/env.json
        """
        if config_path is None:
            config_path = str(Path(__file__).parent / "env.json")
        
        self.config = self._load_config(config_path)
        self._client: Optional[httpx.AsyncClient] = None

    def _load_config(self, config_path: str) -> DeepSeekConfig:
        """
        从 env.json 加载配置
        
        Args:
            config_path: 配置文件路径
            
        Returns:
            DeepSeekConfig: 配置对象
            
        Raises:
            FileNotFoundError: 配置文件不存在
            KeyError: 缺少必要的配置项
        """
        with open(config_path, "r", encoding="utf-8") as f:
            config_data = json.load(f)
        
        api_key = config_data.get("deepseek_api_key")
        if not api_key:
            raise KeyError("deepseek_api_key not found in env.json")
        
        return DeepSeekConfig(api_key=api_key)

    async def _get_client(self) -> httpx.AsyncClient:
        """
        获取或创建 HTTP 客户端
        
        使用单例模式避免重复创建连接
        
        Returns:
            httpx.AsyncClient: 异步 HTTP 客户端
        """
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=self.config.base_url,
                timeout=self.config.timeout,
                headers={
                    "Authorization": f"Bearer {self.config.api_key}",
                    "Content-Type": "application/json"
                }
            )
        return self._client

    async def chat(
        self,
        messages: list[DeepSeekMessage],
        model: Optional[str] = None,
        temperature: Optional[float] = None,
        max_tokens: Optional[int] = None,
        stream: bool = False
    ) -> Dict[str, Any] | AsyncGenerator[str, None]:
        """
        发送聊天请求到 DeepSeek API
        
        Args:
            messages: 消息列表
            model: 模型名称，默认使用配置中的模型
            temperature: 温度参数，控制随机性
            max_tokens: 最大生成 token 数
            stream: 是否使用流式输出
            
        Returns:
            非流式模式: 完整的 API 响应字典
            流式模式: 生成器，每次 yield 一个文本块
            
        Raises:
            httpx.HTTPError: HTTP 请求失败
            ValueError: 参数验证失败
        """
        client = await self._get_client()
        
        payload = {
            "model": model or self.config.model,
            "messages": [msg.model_dump() for msg in messages],
            "temperature": temperature if temperature is not None else self.config.temperature,
            "stream": stream
        }
        
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens
        
        if stream:
            return self._stream_response(client, payload)
        else:
            return await self._non_stream_response(client, payload)

    async def _non_stream_response(
        self,
        client: httpx.AsyncClient,
        payload: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        处理非流式响应
        
        Args:
            client: HTTP 客户端
            payload: 请求载荷
            
        Returns:
            Dict[str, Any]: API 响应
        """
        response = await client.post("/chat/completions", json=payload)
        response.raise_for_status()
        return response.json()

    async def _stream_response(
        self,
        client: httpx.AsyncClient,
        payload: Dict[str, Any]
    ) -> AsyncGenerator[str, None]:
        """
        处理流式响应
        
        Args:
            client: HTTP 客户端
            payload: 请求载荷
            
        Yields:
            str: 每次生成的内容块
        """
        async with client.stream("POST", "/chat/completions", json=payload) as response:
            response.raise_for_status()
            
            async for line in response.aiter_lines():
                if not line.startswith("data: "):
                    continue
                
                data = line[6:]  # 移除 "data: " 前缀
                
                if data == "[DONE]":
                    break
                
                try:
                    chunk = json.loads(data)
                    delta = chunk["choices"][0]["delta"]
                    if "content" in delta:
                        yield delta["content"]
                except (KeyError, json.JSONDecodeError):
                    continue

    async def close(self):
        """
        关闭 HTTP 客户端连接
        
        应在应用关闭时调用，释放资源
        """
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    async def __aenter__(self):
        """异步上下文管理器入口"""
        return self

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        """异步上下文管理器退出"""
        await self.close()
