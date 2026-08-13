from datetime import datetime, timedelta
from pathlib import Path
import sys

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from wecom_service.services import approval_service


def test_build_hourly_sync_params_uses_recent_apply_window_and_effective_window():
    now = datetime(2026, 3, 16, 10, 30, 0)

    params = approval_service.build_hourly_sync_params(now)

    assert params["task_type"] == "scheduler_hourly"
    assert params["sync_scope"] == "hourly_recent_apply_plus_effective_window"
    assert params["starttime"] == int((now - timedelta(days=30)).timestamp())
    assert params["endtime"] == int(now.timestamp())
    assert params["effective_start"] == now - timedelta(days=15)
    assert params["effective_end"] == now + timedelta(days=15)


def test_build_nightly_sync_params_uses_six_month_backfill():
    now = datetime(2026, 3, 16, 4, 0, 0)

    params = approval_service.build_nightly_sync_params(now)

    assert params["task_type"] == "scheduler_nightly"
    assert params["sync_scope"] == "nightly_six_month_backfill"
    assert params["starttime"] == int((now - timedelta(days=183)).timestamp())
    assert params["endtime"] == int(now.timestamp())
    assert params["effective_start"] is None
    assert params["effective_end"] is None


@pytest.mark.parametrize(
    ("start_time", "end_time", "expected"),
    [
        (datetime(2026, 3, 10), datetime(2026, 3, 12), True),
        (datetime(2026, 2, 20), datetime(2026, 3, 2), True),
        (datetime(2026, 4, 1), datetime(2026, 4, 3), False),
        (None, None, True),
    ],
)
def test_should_persist_hourly_record_prefers_effective_window(start_time, end_time, expected):
    effective_start = datetime(2026, 3, 1)
    effective_end = datetime(2026, 3, 31)

    record = {
        "start_time": start_time,
        "end_time": end_time,
        "apply_time": datetime(2026, 1, 1),
    }

    assert (
        approval_service.should_persist_record(
            result=record,
            existing=False,
            effective_start=effective_start,
            effective_end=effective_end,
        )
        is expected
    )


def test_should_persist_hourly_record_keeps_existing_rows_even_when_outside_effective_window():
    result = {
        "start_time": datetime(2025, 12, 1),
        "end_time": datetime(2025, 12, 2),
        "apply_time": datetime(2025, 12, 1),
    }

    assert approval_service.should_persist_record(
        result=result,
        existing=True,
        effective_start=datetime(2026, 3, 1),
        effective_end=datetime(2026, 3, 31),
    )


def test_should_persist_hourly_record_falls_back_to_apply_time_when_effective_time_missing():
    result = {
        "start_time": None,
        "end_time": None,
        "apply_time": datetime(2026, 3, 20),
    }

    assert approval_service.should_persist_record(
        result=result,
        existing=False,
        effective_start=datetime(2026, 3, 1),
        effective_end=datetime(2026, 3, 31),
    )
