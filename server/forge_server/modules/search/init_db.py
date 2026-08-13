# 搜索模块数据库初始化脚本
# Database Initialization Script for Search Module

"""
使用说明：
1. 确保PostgreSQL数据库已启动
2. 在Python环境中运行此脚本创建搜索相关表

运行方式：
python -m forge_server.modules.search.init_db
"""

from sqlmodel import SQLModel, create_engine
from forge_server.core.config import settings
from forge_server.modules.search.models import SearchIndex, SearchAuditLog, SearchSynonym


def init_search_tables():
    """初始化搜索模块相关表"""

    # 创建数据库引擎
    engine = create_engine(str(settings.DATABASE_URL), echo=True)

    print("开始创建搜索模块数据表...")

    # 创建所有搜索相关表
    # 注意：这只会创建SearchIndex、SearchAuditLog、SearchSynonym这三张表
    SQLModel.metadata.create_all(
        engine,
        tables=[
            SearchIndex.__table__,
            SearchAuditLog.__table__,
            SearchSynonym.__table__
        ]
    )

    print("✓ 搜索模块数据表创建成功！")
    print("\n创建的表：")
    print("  - search_indexes (搜索索引表)")
    print("  - search_audit_logs (搜索审计日志表)")
    print("  - search_synonyms (同义词配置表)")
    print("\n创建的索引：")
    print("  - idx_search_vector_gin (GIN索引，用于全文搜索)")
    print("  - idx_indexed_data_gin (GIN索引，用于JSONB查询)")
    print("  - idx_entity_type_rank (BTREE索引，用于排序)")
    print("  - idx_indexed_at (BTREE索引，用于增量更新)")
    print("  - idx_entity_unique (唯一索引)")


def install_postgres_extensions():
    """安装PostgreSQL扩展（需要超级用户权限）"""

    print("\n=== PostgreSQL扩展安装指南 ===")
    print("\n为了支持中文全文搜索，需要安装以下扩展之一：")
    print("\n方案1：pg_jieba (推荐，结巴分词)")
    print("  安装步骤：")
    print("  1. git clone https://github.com/jaiminpan/pg_jieba")
    print("  2. cd pg_jieba && make && make install")
    print("  3. 在PostgreSQL中执行：CREATE EXTENSION pg_jieba;")
    print("\n方案2：zhparser (简化版)")
    print("  安装步骤：")
    print("  1. git clone https://github.com/amutu/zhparser")
    print("  2. cd zhparser && make && make install")
    print("  3. 在PostgreSQL中执行：CREATE EXTENSION zhparser;")
    print("\n方案3：使用simple配置（无需安装，但分词效果较差）")
    print("  当前代码默认使用此方案，适合开发测试")
    print("\n推荐在生产环境使用方案1或方案2")


if __name__ == "__main__":
    print("=" * 60)
    print("搜索模块数据库初始化")
    print("=" * 60)

    try:
        init_search_tables()
        install_postgres_extensions()

        print("\n" + "=" * 60)
        print("初始化完成！")
        print("=" * 60)

    except Exception as e:
        print(f"\n❌ 初始化失败: {str(e)}")
        print("\n请检查：")
        print("  1. PostgreSQL数据库是否已启动")
        print("  2. 数据库连接配置是否正确")
        print("  3. 数据库用户是否有CREATE TABLE权限")
