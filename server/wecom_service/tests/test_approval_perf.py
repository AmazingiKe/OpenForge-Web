"""
[职责] 测试审批列表拉取的串行 vs 并发性能
[场景] 诊断 fetch_approval_sp_no_list_all 的速度瓶颈
[用法] python test_approval_perf.py
"""

import sys
import asyncio
import time
from pathlib import Path
from datetime import datetime, timedelta
from typing import Optional, Tuple, Dict, Any

# 处理 Windows 下的 UTF-8 输出
import io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# 添加 server 目录到 sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent))

from wecom_service.services.wecom.approvals import fetch_approval_sp_no_list_all, fetch_approval_detail


async def test_single_request(
    starttime: int,
    endtime: int,
) -> Dict[str, Any]:
    """
    [职责] 单个请求的精确计时（第一页）
    [说明] 衡量企微代理的单次响应延迟
    """
    print("\n📊 [单个请求延迟] 计时一次 API 调用...")
    start = time.time()

    try:
        from wecom_service.services.wecom.approvals import fetch_approval_list

        result = await fetch_approval_list(
            starttime=starttime,
            endtime=endtime,
            new_cursor="",
            size=100,
        )

        elapsed = time.time() - start

        if result.get("errcode") != 0:
            print(f"❌ 单个请求失败: {result.get('errmsg')}")
            return {
                "success": False,
                "elapsed": elapsed,
                "error": result.get('errmsg'),
            }

        sp_count = len(result.get("sp_no_list", []))
        print(f"✅ 单个请求完成")
        print(f"   - 网络延迟: {elapsed:.3f}s = {elapsed * 1000:.0f}ms")
        print(f"   - 本页审批数: {sp_count} 条")
        print(f"   - 下一页游标: {('有' if result.get('new_next_cursor') else '无')}")

        if sp_count > 0:
            print(f"   - 平均单条耗时: {elapsed / sp_count * 1000:.1f}ms")

        return {
            "success": True,
            "elapsed": elapsed,
            "sp_count": sp_count,
            "elapsed_ms": elapsed * 1000,
        }

    except Exception as e:
        elapsed = time.time() - start
        print(f"❌ 异常: {e}")
        return {
            "success": False,
            "elapsed": elapsed,
            "error": str(e),
        }


async def test_serial_fetch(
    starttime: int,
    endtime: int,
    size: int = 100,
    max_items: int = 500,
) -> Dict[str, Any]:
    """
    [职责] 串行拉取审批列表（当前实现方式）
    [测量] 总耗时 + 页数 + 网络往返次数
    """
    print("\n📊 [串行模式] 开始拉取所有审批列表...")
    start = time.time()

    try:
        error_result, sp_list_data = await fetch_approval_sp_no_list_all(
            starttime=starttime,
            endtime=endtime,
            size=size,
            max_items=max_items,
        )

        elapsed = time.time() - start

        if error_result:
            print(f"❌ 拉取失败: {error_result.get('errmsg')}")
            return {
                "mode": "serial",
                "success": False,
                "elapsed": elapsed,
                "error": error_result.get('errmsg'),
            }

        sp_count = len(sp_list_data.get("sp_no_list", []))
        truncated = sp_list_data.get("truncated", False)
        pages = (sp_count + size - 1) // size if sp_count > 0 else 0

        print(f"✅ 串行完成")
        print(f"   - 总耗时: {elapsed:.2f}s")
        print(f"   - 总审批数: {sp_count} 条")
        print(f"   - 分页数（size={size}）: {pages} 页")
        print(f"   - 平均单页耗时: {elapsed / pages:.2f}s (若{pages}页)" if pages > 0 else "")
        print(f"   - 平均单条耗时: {elapsed / sp_count * 1000:.1f}ms" if sp_count > 0 else "")
        print(f"   - 是否截断: {truncated}")

        return {
            "mode": "serial",
            "success": True,
            "elapsed": elapsed,
            "sp_count": sp_count,
            "truncated": truncated,
            "pages": pages,
            "avg_per_page": elapsed / pages if pages > 0 else 0,
        }

    except Exception as e:
        elapsed = time.time() - start
        print(f"❌ 异常: {e}")
        return {
            "mode": "serial",
            "success": False,
            "elapsed": elapsed,
            "error": str(e),
        }


async def test_parallel_single_page(
    starttime: int,
    endtime: int,
    size: int = 100,
    num_workers: int = 3,
) -> Dict[str, Any]:
    """
    [职责] 并发拉取多个时间段的审批列表（模拟并发）
    [说明] 由于单个时间段的分页必须串行，这里模拟拉同一时间段的多次请求
    [场景] 验证并发 I/O 是否能提高吞吐量
    """
    print(f"\n📊 [并发模式（{num_workers}并发）] 开始拉取审批列表...")
    start = time.time()

    async def fetch_once(worker_id: int):
        """单个 worker 执行一次拉取"""
        try:
            error_result, sp_list_data = await fetch_approval_sp_no_list_all(
                starttime=starttime,
                endtime=endtime,
                size=size,
            )

            if error_result:
                return {
                    "worker_id": worker_id,
                    "success": False,
                    "error": error_result.get('errmsg'),
                }

            sp_count = len(sp_list_data.get("sp_no_list", []))
            return {
                "worker_id": worker_id,
                "success": True,
                "sp_count": sp_count,
            }
        except Exception as e:
            return {
                "worker_id": worker_id,
                "success": False,
                "error": str(e),
            }

    try:
        # 并发执行 num_workers 个请求
        tasks = [fetch_once(i) for i in range(num_workers)]
        results = await asyncio.gather(*tasks)

        elapsed = time.time() - start

        success_count = sum(1 for r in results if r.get("success"))
        total_sp = sum(r.get("sp_count", 0) for r in results if r.get("success"))

        print(f"✅ 并发完成（{num_workers} 个 worker）")
        print(f"   - 耗时: {elapsed:.2f}s")
        print(f"   - 成功: {success_count}/{num_workers}")
        print(f"   - 累计审批数: {total_sp} 条")
        print(f"   - 平均单个耗时: {elapsed / num_workers:.2f}s")

        return {
            "mode": "parallel",
            "workers": num_workers,
            "success": True,
            "elapsed": elapsed,
            "success_count": success_count,
            "total_sp": total_sp,
            "avg_per_worker": elapsed / num_workers,
        }

    except Exception as e:
        elapsed = time.time() - start
        print(f"❌ 异常: {e}")
        return {
            "mode": "parallel",
            "workers": num_workers,
            "success": False,
            "elapsed": elapsed,
            "error": str(e),
        }


async def test_size_impact(
    starttime: int,
    endtime: int,
    sizes: list = [50, 100, 200, 500],
) -> Dict[str, Any]:
    """
    [职责] 测试不同分页大小对性能的影响
    [说明] 越大的 size，分页次数越少，总耗时应该越短
    """
    print(f"\n📊 [分页大小测试] 测试 size 参数影响...")
    results = {}

    for size in sizes:
        print(f"\n   🔹 测试 size={size}...")
        start = time.time()

        try:
            error_result, sp_list_data = await fetch_approval_sp_no_list_all(
                starttime=starttime,
                endtime=endtime,
                size=size,
                max_items=1000,
            )

            elapsed = time.time() - start

            if error_result:
                results[size] = {"success": False, "error": error_result.get('errmsg')}
                continue

            sp_count = len(sp_list_data.get("sp_no_list", []))
            pages = (sp_count + size - 1) // size if sp_count > 0 else 0

            print(f"      耗时 {elapsed:.2f}s，{sp_count} 条，约 {pages} 页")
            results[size] = {
                "success": True,
                "elapsed": elapsed,
                "sp_count": sp_count,
                "pages": pages,
                "speed": sp_count / elapsed if elapsed > 0 else 0,  # 条/秒
            }

        except Exception as e:
            results[size] = {"success": False, "error": str(e)}

    return results


async def main():
    """主测试流程"""
    print("=" * 60)
    print("🚀 审批列表拉取性能测试")
    print("=" * 60)

    # 从命令行参数读取时间范围，否则用过去 3 小时
    if len(sys.argv) > 2:
        # python test_approval_perf.py <starttime> <endtime>
        start_time = int(sys.argv[1])
        end_time = int(sys.argv[2])
    else:
        # 默认：过去 3 小时
        now = datetime.now()
        end_time = int(now.timestamp())
        start_time = int((now - timedelta(hours=3)).timestamp())

    print(f"\n⏰ 时间范围: {datetime.fromtimestamp(start_time)} ~ {datetime.fromtimestamp(end_time)}")
    print(f"   用法: python test_approval_perf.py <starttime> <endtime>")

    # 测试 0: 单个请求延迟（基准）
    print("\n" + "─" * 60)
    single_result = await test_single_request(
        starttime=start_time,
        endtime=end_time,
    )

    # 测试 1: 串行拉取
    print("\n" + "─" * 60)
    serial_result = await test_serial_fetch(
        starttime=start_time,
        endtime=end_time,
        size=100,
        max_items=5000,
    )

    if not serial_result.get("success"):
        print("\n❌ 串行测试失败，停止其他测试")
        return

    # 测试 2: 分页大小影响
    print("\n" + "─" * 60)
    size_results = await test_size_impact(
        starttime=start_time,
        endtime=end_time,
        sizes=[50, 100, 200, 500],
    )

    # 测试 3: 并发拉取（多 worker）
    print("\n" + "─" * 60)
    parallel_results = []
    for workers in [2, 3, 5]:
        result = await test_parallel_single_page(
            starttime=start_time,
            endtime=end_time,
            size=100,
            num_workers=workers,
        )
        parallel_results.append(result)

    # 总结
    print("\n" + "=" * 60)
    print("📈 性能测试总结")
    print("=" * 60)

    if single_result.get("success"):
        print("\n✅ 单个请求延迟（代理响应时间）:")
        print(f"   网络延迟: {single_result['elapsed_ms']:.0f}ms")
        print(f"   本页审批数: {single_result['sp_count']} 条")

    print("\n✅ 全量串行拉取:")
    if serial_result.get("success"):
        print(f"   总耗时: {serial_result['elapsed']:.2f}s")
        print(f"   总审批数: {serial_result.get('sp_count', '?')} 条")
        print(f"   分页数: {serial_result.get('pages', '?')} 页")
        if serial_result.get('pages', 0) > 0:
            print(f"   平均单页耗时: {serial_result.get('avg_per_page', 0):.2f}s")
    else:
        print(f"   ❌ 失败: {serial_result.get('error', 'Unknown')}")

    print("\n📊 分页大小影响:")
    for size, result in size_results.items():
        if result.get("success"):
            print(f"   size={size:3d}: {result['elapsed']:6.2f}s, {result['sp_count']:4d} 条, {result['pages']} 页, {result['speed']:.1f} 条/s")

    print("\n🔄 并发测试结果:")
    if serial_result.get("sp_count"):
        for pr in parallel_results:
            if pr.get("success"):
                workers = pr["workers"]
                elapsed = pr["elapsed"]
                print(f"   {workers} workers: {elapsed:.2f}s ({serial_result['elapsed'] / elapsed:.2f}x 加速)")

    print("\n" + "=" * 60)
    print("💡 建议:")
    print("   1. 如果增大 size 后速度明显改善 → 改用 size=500")
    print("   2. 如果速度无改善 → 瓶颈在网络延迟，无法优化")
    print("   3. 如果并发有帮助 → 可以并发拉多个用户维度的审批")
    print("=" * 60)


if __name__ == "__main__":
    asyncio.run(main())
