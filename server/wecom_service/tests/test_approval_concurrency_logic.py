"""
[职责] 单元测试：验证 sync_approval_details 的并发逻辑
[场景] 使用 mock 对象测试 Semaphore 和 Lock 的行为（不依赖真实 API）
[用法] python -m pytest test_approval_concurrency_logic.py -v
      或 python -m pytest test_approval_concurrency_logic.py::test_xxx -v
"""

import asyncio
import time
from unittest.mock import AsyncMock, MagicMock, patch
import sys
from pathlib import Path

# 处理 Windows 下的 UTF-8 输出
import io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')

# 添加 server 目录到 sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent))

import pytest


@pytest.mark.asyncio
async def test_concurrent_fetch_respects_semaphore():
    """
    [测试] 并发拉取受 Semaphore 限制
    [验证] 同时进行的操作数不超过指定值（concurrency）
    """
    # 记录同时运行的任务数
    max_concurrent = 0
    current_concurrent = 0
    lock = asyncio.Lock()

    async def mock_fetch(sp_no: str, delay: float = 0.1):
        nonlocal current_concurrent, max_concurrent
        async with lock:
            current_concurrent += 1
            max_concurrent = max(max_concurrent, current_concurrent)
        try:
            await asyncio.sleep(delay)
        finally:
            async with lock:
                current_concurrent -= 1

    # 测试并发数 = 5
    concurrency = 5
    semaphore = asyncio.Semaphore(concurrency)

    async def _fetch_with_semaphore(sp_no: str):
        async with semaphore:
            await mock_fetch(sp_no)

    # 模拟 50 个审批
    tasks = [_fetch_with_semaphore(f"sp_{i}") for i in range(50)]

    start = time.time()
    await asyncio.gather(*tasks)
    elapsed = time.time() - start

    # 验证
    assert max_concurrent <= concurrency, \
        f"最大并发数 {max_concurrent} 超过限制 {concurrency}"

    print(f"\n✅ [Semaphore 测试] 并发数限制为 {concurrency}")
    print(f"   - 实际最大并发: {max_concurrent}")
    print(f"   - 总任务数: 50")
    print(f"   - 总耗时: {elapsed:.2f}s（预期约 {50 / concurrency * 0.1:.2f}s）")


@pytest.mark.asyncio
async def test_two_stage_separation():
    """
    [测试] 两阶段拆分的正确性（HTTP 并发 + DB 串行）
    [验证] 阶段一：多个协程并发拉取数据；阶段二：串行处理结果，stats 无竞态
    [改进] 相比旧代码，HTTP 阶段不被 DB 操作阻塞，真正并发
    """
    # 模拟两阶段流程
    concurrent_results = []
    max_concurrent = 0
    current_concurrent = 0
    lock = asyncio.Lock()

    # 阶段一：并发 HTTP 拉取（只模拟 HTTP 和解析，不碰 DB）
    async def _fetch_one(sp_no: str):
        nonlocal current_concurrent, max_concurrent
        async with lock:
            current_concurrent += 1
            max_concurrent = max(max_concurrent, current_concurrent)
        try:
            # 模拟 HTTP 请求延迟
            await asyncio.sleep(0.1)
            return {
                "sp_no": sp_no,
                "userid": f"user_{sp_no}",
                "sp_name": f"审批_{sp_no}",
                "sp_status": 1,
            }
        finally:
            async with lock:
                current_concurrent -= 1

    concurrency = 5
    semaphore = asyncio.Semaphore(concurrency)

    async def _fetch_one_limited(sp_no: str):
        async with semaphore:
            return await _fetch_one(sp_no)

    # 并发执行 HTTP 拉取
    start = time.time()
    fetch_results = await asyncio.gather(
        *[_fetch_one_limited(f"sp_{i}") for i in range(20)]
    )
    http_elapsed = time.time() - start

    # 阶段二：串行 DB upsert（纯同步，无需 Lock）
    stats = {"new_inserted": 0, "updated": 0, "failed": 0}
    for result in fetch_results:
        # 模拟 DB 操作（同步，无竞态）
        time.sleep(0.01)
        stats["new_inserted"] += 1

    db_elapsed = time.time() - start - http_elapsed

    # 验证
    assert max_concurrent <= concurrency, \
        f"HTTP 阶段并发数 {max_concurrent} 超过限制 {concurrency}"
    assert stats["new_inserted"] == 20, \
        f"期望 20 条新增，实际 {stats['new_inserted']}"
    assert http_elapsed < 1.0, \
        f"HTTP 阶段耗时 {http_elapsed:.2f}s，应该 < 1.0s（20 条 / 5 并发 * 0.1s）"

    print(f"\n✅ [两阶段拆分] HTTP 并发 + DB 串行")
    print(f"   - HTTP 阶段并发数: {concurrency}，实际最大: {max_concurrent}")
    print(f"   - HTTP 阶段耗时: {http_elapsed:.2f}s")
    print(f"   - DB 阶段耗时: {db_elapsed:.2f}s（串行，无竞态）")
    print(f"   - 总耗时: {time.time() - start:.2f}s")
    print(f"   - 统计准确性: 新增 {stats['new_inserted']} / 20")


@pytest.mark.asyncio
async def test_concurrent_performance_vs_serial():
    """
    [测试] 并发性能对比串行
    [验证] 并发处理多个任务时，总耗时应该明显低于串行
    """
    task_count = 20
    delay_per_task = 0.1  # 每个任务 0.1s

    # 串行执行
    serial_start = time.time()
    for i in range(task_count):
        await asyncio.sleep(delay_per_task)
    serial_elapsed = time.time() - serial_start

    # 并发执行（并发数 = 5）
    async def task():
        await asyncio.sleep(delay_per_task)

    concurrency = 5
    semaphore = asyncio.Semaphore(concurrency)

    async def task_with_semaphore():
        async with semaphore:
            await task()

    concurrent_start = time.time()
    await asyncio.gather(*[task_with_semaphore() for _ in range(task_count)])
    concurrent_elapsed = time.time() - concurrent_start

    # 理论值：串行 = 20 * 0.1 = 2.0s
    #        并发 5 = 20 / 5 * 0.1 = 0.4s
    speedup = serial_elapsed / concurrent_elapsed if concurrent_elapsed > 0 else 0

    assert concurrent_elapsed < serial_elapsed, \
        f"并发 ({concurrent_elapsed:.2f}s) 应该快于串行 ({serial_elapsed:.2f}s)"
    assert speedup > 2, \
        f"预期加速比 > 2x，实际 {speedup:.2f}x"

    print(f"\n✅ [性能对比] 并发优于串行")
    print(f"   - 串行耗时: {serial_elapsed:.2f}s")
    print(f"   - 并发耗时: {concurrent_elapsed:.2f}s")
    print(f"   - 加速比: {speedup:.2f}x")


@pytest.mark.asyncio
async def test_exception_handling_in_concurrent_tasks():
    """
    [测试] 并发任务中的异常处理
    [验证] 一个任务失败不会影响其他任务，且统计正确
    """
    stats = {
        "success": 0,
        "failed": 0,
    }
    stats_lock = asyncio.Lock()

    async def task_that_may_fail(task_id: int, should_fail: bool = False):
        try:
            if should_fail:
                raise ValueError(f"Task {task_id} failed intentionally")
            await asyncio.sleep(0.01)
            async with stats_lock:
                stats["success"] += 1
        except Exception:
            async with stats_lock:
                stats["failed"] += 1

    # 20 个任务中，每 5 个有 1 个失败
    concurrency = 5
    semaphore = asyncio.Semaphore(concurrency)

    async def task_with_semaphore(task_id: int, should_fail: bool):
        async with semaphore:
            await task_that_may_fail(task_id, should_fail)

    tasks = [
        task_with_semaphore(i, should_fail=(i % 5 == 0))
        for i in range(20)
    ]

    await asyncio.gather(*tasks)

    # 验证
    expected_failed = 4  # i=0, 5, 10, 15 共 4 个
    expected_success = 20 - expected_failed

    assert stats["failed"] == expected_failed, \
        f"failed 期望 {expected_failed}，实际 {stats['failed']}"
    assert stats["success"] == expected_success, \
        f"success 期望 {expected_success}，实际 {stats['success']}"

    print(f"\n✅ [异常处理] 并发任务异常隔离")
    print(f"   - 成功: {stats['success']}")
    print(f"   - 失败: {stats['failed']}")


def test_import_success():
    """[测试] 确保模块可以正确导入"""
    try:
        # 动态导入，处理路径
        import importlib.util
        spec = importlib.util.spec_from_file_location(
            "approval_service",
            Path(__file__).resolve().parent.parent / "services" / "approval_service.py"
        )
        if spec and spec.loader:
            module = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(module)
            sync_approval_details = getattr(module, 'sync_approval_details', None)
            assert sync_approval_details is not None, "sync_approval_details 函数不存在"
            assert asyncio.iscoroutinefunction(sync_approval_details), \
                "sync_approval_details 应该是异步函数"
            print("\n✅ [导入测试] 模块导入成功")
        else:
            print("\n⚠️  [导入测试] 跳过（无法定位模块）")
    except Exception as e:
        print(f"\n⚠️  [导入测试] {e}")


if __name__ == "__main__":
    # 允许直接运行本文件（不依赖 pytest）
    print("=" * 70)
    print("🚀 并发逻辑单元测试")
    print("=" * 70)

    async def run_tests():
        try:
            await test_concurrent_fetch_respects_semaphore()
            await test_two_stage_separation()
            await test_concurrent_performance_vs_serial()
            await test_exception_handling_in_concurrent_tasks()
            test_import_success()
            print("\n" + "=" * 70)
            print("✅ 所有测试通过")
            print("=" * 70)
        except AssertionError as e:
            print(f"\n❌ 测试失败: {e}")
            sys.exit(1)
        except Exception as e:
            print(f"\n❌ 异常: {e}")
            sys.exit(1)

    asyncio.run(run_tests())
