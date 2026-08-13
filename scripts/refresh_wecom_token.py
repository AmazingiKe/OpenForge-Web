#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
企业微信 Access Token 强制刷新脚本
直接调用后端 TokenManager 逻辑，向企业微信 API 请求新 Token 并持久化。
"""

import asyncio
import sys
import os
from pathlib import Path

# 设置根目录
root = Path(__file__).resolve().parents[1]
# 将 server 目录添加到 sys.path 以便导入 forge_server
sys.path.insert(0, str(root / "server"))

# 导入必要的模块
from sqlmodel import Session
from forge_server.core.database import engine
from forge_server.modules.wechat.core.token_manager import TokenManager
from forge_server.core.config import config

async def force_refresh():
    """
    强制执行 Token 刷新
    """
    print("=" * 50)
    print("🚀 企业微信 Access Token 强制刷新工具")
    print("=" * 50)
    
    # 检查配置
    if not config.WECHAT_CORP_ID or not config.WECHAT_CORP_SECRET:
        print("❌ 错误: 环境变量 WECHAT_CORP_ID 或 WECHAT_CORP_SECRET 未设置")
        print("请检查根目录下的 .env 文件")
        return

    print(f"📡 目标 CorpID: {config.WECHAT_CORP_ID}")
    
    try:
        with Session(engine) as session:
            manager = TokenManager(session)
            
            print("⏳ 正在请求企业微信 API...")
            # 直接调用私有方法执行强制刷新并保存
            # 注意：_fetch_and_save_token 会自动更新数据库记录
            token = await manager._fetch_and_save_token()
            
            print("\n✅ 刷新成功！")
            print(f"🔑 New Token: {token[:10]}...{token[-10:]}")
            print(f"📊 长度: {len(token)} 字节")
            print("-" * 50)
            print("💡 提示: 数据库已同步，业务服务下次调用时将自动使用此 Token。")
            
    except Exception as e:
        print(f"\n❌ 刷新失败: {str(e)}")
        import traceback
        traceback.print_exc()

if __name__ == "__main__":
    # 确保在 Windows 上支持 ProactorEventLoop (如果需要)
    if sys.platform == 'win32':
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    
    asyncio.run(force_refresh())
