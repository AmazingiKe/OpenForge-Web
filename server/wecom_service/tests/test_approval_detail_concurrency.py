"""
[职责] 测试审批详情同步的串行 vs 并发性能
[场景] 验证 sync_approval_details 并发拉取详情的性能提升
[用法] python test_approval_detail_concurrency.py <starttime> <endtime> [max_items]
"""

import sys
import asyncio
import time
from pathlib import Path
from datetime import datetime, timedelta
from typing import Dict, Any

# 处理 Windows 下的 UTF-8 输出
import io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# 添加 server 目录到 sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent))

from wecom_service.services.approval_service import sync_approval_details


async def test_serial_sync(
    starttime: int,
    endtime: int,
    max_items: int = 50,
) -> Dict[str, Any]:
    """
    [职责] 测试串行拉取审批详情（concurrency=1）
    [说明] 建立性能基准线
    """
    print(f"\n📊 [串行模式（并发=1）] 开始同步审批详情（max_items={max_items}）...")
    start = time.time()

    try:
        result = await sync_approval_details(
            starttime=starttime,
            endtime=endtime,
            max_items=max_items,
            concurrency=1,  # 串行
        )

        elapsed = time.time() - start
        stats = result.get("stats", {})

        if not result.get("success"):
            print(f"❌ 串行同步失败: {result.get('message')}")
            return {
                "mode": "serial",
                "success": False,
                "elapsed": elapsed,
                "error": result.get('message'),
            }

        print(f"✅ 串行同步完成")
        print(f"   - 耗时: {elapsed:.2f}s")
        print(f"   - 总数: {stats.get('total')} 条")
        print(f"   - 新增: {stats.get('new_inserted')} 条")
        print(f"   - 更新: {stats.get('updated')} 条")
        print(f"   - 失败: {stats.get('failed')} 条")
        if stats.get('total') > 0:
            print(f"   - 平均单条耗时: {elapsed / stats.get('total'):.3f}s")

        return {
            "mode": "serial",
            "concurrency": 1,
            "success": True,
            "elapsed": elapsed,
            "stats": stats,
        }

    except Exception as e:
        elapsed = time.time() - start
        print(f"❌ 异常: {e}")
        return {
            "mode": "serial",
            "concurrency": 1,
            "success": False,
            "elapsed": elapsed,
            "error": str(e),
        }


async def test_concurrent_sync(
    starttime: int,
    endtime: int,
    max_items: int = 50,
    concurrency: int = 5,
) -> Dict[str, Any]:
    """
    [职责] 测试并发拉取审批详情
    [说明] 衡量并发优化的效果
    """
    print(f"\n📊 [并发模式（并发={concurrency}）] 开始同步审批详情（max_items={max_items}）...")
    start = time.time()

    try:
        result = await sync_approval_details(
            starttime=starttime,
            endtime=endtime,
            max_items=max_items,
            concurrency=concurrency,
        )

        elapsed = time.time() - start
        stats = result.get("stats", {})

        if not result.get("success"):
            print(f"❌ 并发同步失败: {result.get('message')}")
            return {
                "mode": "concurrent",
                "concurrency": concurrency,
                "success": False,
                "elapsed": elapsed,
                "error": result.get('message'),
            }

        print(f"✅ 并发同步完成")
        print(f"   - 耗时: {elapsed:.2f}s")
        print(f"   - 总数: {stats.get('total')} 条")
        print(f"   - 新增: {stats.get('new_inserted')} 条")
        print(f"   - 更新: {stats.get('updated')} 条")
        print(f"   - 失败: {stats.get('failed')} 条")
        if stats.get('total') > 0:
            print(f"   - 平均单条耗时: {elapsed / stats.get('total'):.3f}s")

        return {
            "mode": "concurrent",
            "concurrency": concurrency,
            "success": True,
            "elapsed": elapsed,
            "stats": stats,
        }

    except Exception as e:
        elapsed = time.time() - start
        print(f"❌ 异常: {e}")
        return {
            "mode": "concurrent",
            "concurrency": concurrency,
            "success": False,
            "elapsed": elapsed,
            "error": str(e),
        }


async def test_multiple_concurrency_levels(
    starttime: int,
    endtime: int,
    max_items: int = 50,
    concurrency_levels: list = None,
) -> Dict[int, Dict[str, Any]]:
    """
    [职责] 测试不同并发数的性能
    [说明] 找到最优并发数
    """
    if concurrency_levels is None:
        concurrency_levels = [1, 2, 3, 5, 10]

    print(f"\n📊 [并发级别测试] 测试不同并发数的性能...")
    results = {}

    for concurrency in concurrency_levels:
        print(f"\n   🔹 测试 concurrency={concurrency}...")
        result = await test_concurrent_sync(
            starttime=starttime,
            endtime=endtime,
            max_items=max_items,
            concurrency=concurrency,
        )
        results[concurrency] = result

    return results


async def main():
    """主测试流程"""
    print("=" * 70)
    print("🚀 审批详情同步并发性能测试")
    print("=" * 70)

    # 从命令行参数读取时间范围和最大项数
    if len(sys.argv) > 2:
        # python test_approval_detail_concurrency.py <starttime> <endtime> [max_items]
        starttime = int(sys.argv[1])
        endtime = int(sys.argv[2])
        max_items = int(sys.argv[3]) if len(sys.argv) > 3 else 50
    else:
        # 默认：过去 3 小时，50 条审批
        now = datetime.now()
        endtime = int(now.timestamp())
        starttime = int((now - timedelta(hours=3)).timestamp())
        max_items = 50

    print(f"\n⏰ 时间范围: {datetime.fromtimestamp(starttime)} ~ {datetime.fromtimestamp(endtime)}")
    print(f"📦 最大审批数: {max_items}")
    print(f"   用法: python test_approval_detail_concurrency.py <starttime> <endtime> [max_items]")

    # 测试 1: 串行拉取（基准线）
    print("\n" + "─" * 70)
    serial_result = await test_serial_sync(
        starttime=starttime,
        endtime=endtime,
        max_items=max_items,
    )

    if not serial_result.get("success"):
        print("\n❌ 串行测试失败，停止其他测试")
        return

    # 测试 2: 并发拉取（多个并发级别）
    print("\n" + "─" * 70)
    concurrent_results = await test_multiple_concurrency_levels(
        starttime=starttime,
        endtime=endtime,
        max_items=max_items,
        concurrency_levels=[1, 2, 3, 5, 10],
    )

    # 总结
    print("\n" + "=" * 70)
    print("📈 性能测试总结")
    print("=" * 70)

    if serial_result.get("success"):
        baseline_elapsed = serial_result["elapsed"]
        print(f"\n✅ 基准线（串行，并发=1）:")
        print(f"   总耗时: {baseline_elapsed:.2f}s")
        print(f"   总数: {serial_result['stats'].get('total')} 条")

    print("\n🔄 并发级别对比:")
    print(f"{'并发数':<8} {'耗时(s)':<10} {'加速比':<10} {'条/秒':<10}")
    print("─" * 40)

    for concurrency in sorted(concurrent_results.keys()):
        result = concurrent_results[concurrency]
        if result.get("success"):
            elapsed = result["elapsed"]
            total = result['stats'].get('total', 0)
            speedup = baseline_elapsed / elapsed if elapsed > 0 else 0
            speed = total / elapsed if elapsed > 0 else 0
            print(f"{concurrency:<8} {elapsed:<10.2f} {speedup:<10.2f}x {speed:<10.1f}")

    print("\n" + "=" * 70)
    print("💡 结论:")
    best_concurrency = max(
        (c for c, r in concurrent_results.items() if r.get("success")),
        key=lambda c: baseline_elapsed / concurrent_results[c].get("elapsed", float('inf')),
        default=5
    )
    if best_concurrency != 1:
        best_speedup = baseline_elapsed / concurrent_results[best_concurrency].get("elapsed", 1)
        print(f"   ✅ 最优并发数: {best_concurrency} （提速 {best_speedup:.2f}x）")
    print("   📌 默认配置: concurrency=5（折衷吞吐和资源）")
    print("=" * 70)


if __name__ == "__main__":
    asyncio.run(main())
