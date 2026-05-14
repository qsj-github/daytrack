"""
LLM API 客户端 — DeepSeek / 通义千问

设计原则：
  ┌─────────────────────────────────────────────────────┐
  │  ● 统一接口：无论用 DeepSeek 还是通义，调用方式一致  │
  │  ● 都是 OpenAI 兼容 API，直接用 openai 库            │
  │  ● 支持流式和非流式两种模式                          │
  │  ● 自动重试 + 超时控制                              │
  └─────────────────────────────────────────────────────┘

为什么选 DeepSeek / 通义千问：
  - DeepSeek: 性价比极高，R1 推理能力强，中文理解优秀
  - 通义千问: 阿里云出品，国内访问稳定，qwen-turbo 便宜

配置方式（二选一）：
  方式 1: LLM_PROVIDER=deepseek，配 DEEPSEEK_API_KEY
  方式 2: LLM_PROVIDER=qwen，配 QWEN_API_KEY
"""

from __future__ import annotations
import logging
from typing import Optional
from openai import OpenAI, APIError, APITimeoutError, RateLimitError

from config import settings

logger = logging.getLogger(__name__)


class LLMClient:
    """LLM API 调用封装"""

    def __init__(self):
        self._client: Optional[OpenAI] = None
        self._setup_client()

    def _setup_client(self):
        provider = settings.LLM_PROVIDER

        if provider == "qwen":
            api_key = settings.QWEN_API_KEY
            base_url = settings.QWEN_BASE_URL
            self._model = settings.QWEN_MODEL
        else:
            api_key = settings.DEEPSEEK_API_KEY
            base_url = settings.DEEPSEEK_BASE_URL
            self._model = settings.DEEPSEEK_MODEL

        if not api_key:
            logger.warning("未配置 LLM API Key，请设置 %s_API_KEY 环境变量",
                           provider.upper())
            self._client = None
            return

        self._client = OpenAI(
            api_key=api_key,
            base_url=base_url,
            timeout=60,
            max_retries=2,
        )
        logger.info("LLM 客户端已初始化: provider=%s model=%s", provider, self._model)

    @property
    def is_ready(self) -> bool:
        return self._client is not None

    def chat(
        self,
        system_prompt: str,
        user_prompt: str,
        history: Optional[list[dict]] = None,
        max_tokens: int = 2048,
        temperature: float = 0.7,
    ) -> str:
        """
        通用对话接口

        Args:
            system_prompt: 系统提示词（角色设定 + RAG 上下文）
            user_prompt:   用户当前消息
            history:       历史对话（格式：[{role, content}, ...]）
            max_tokens:    最大生成长度
            temperature:   生成温度（0-1，越低越确定）

        Returns:
            AI 生成的回复文本
        """
        if not self._client:
            return "错误：LLM API 未配置，请在 .env 文件中设置 API Key。\n\n参考：\n  LLM_PROVIDER=deepseek\n  DEEPSEEK_API_KEY=sk-xxx"

        messages = [{"role": "system", "content": system_prompt}]

        if history:
            messages.extend(history)

        messages.append({"role": "user", "content": user_prompt})

        try:
            response = self._client.chat.completions.create(
                model=self._model,
                messages=messages,
                max_tokens=max_tokens,
                temperature=temperature,
            )
            return response.choices[0].message.content or ""

        except RateLimitError:
            logger.warning("API 速率限制触发")
            return "当前 API 请求过于频繁，请稍后再试。"
        except APITimeoutError:
            logger.warning("API 请求超时")
            return "API 请求超时，请检查网络连接后重试。"
        except APIError as e:
            logger.error("API 调用失败: %s", e)
            return f"API 调用出错：{e.message}"
        except Exception as e:
            logger.exception("LLM 调用异常")
            return f"抱歉，AI 服务暂时不可用：{str(e)}"
