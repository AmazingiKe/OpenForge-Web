#!/usr/bin/env python3
"""导出项目成本与时间重叠验算报表（只读查询，不写库）。"""

from __future__ import annotations

import argparse
import re
from collections import defaultdict
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple

import psycopg2
from dotenv import load_dotenv
from openpyxl import Workbook
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from psycopg2.extras import RealDictCursor


SECONDS_PER_DAY = 86400
THIN_SIDE = Side(style="thin", color="D9E2EC")
TABLE_BORDER = Border(left=THIN_SIDE, right=THIN_SIDE, top=THIN_SIDE, bottom=THIN_SIDE)
TITLE_FILL = PatternFill("solid", fgColor="1F4E78")
HEADER_FILL = PatternFill("solid", fgColor="D9EAF7")
TOTAL_FILL = PatternFill("solid", fgColor="E8F3EA")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="导出项目成本与人员重叠明细 Excel。")
    parser.add_argument("project_id", help="项目 ID，例如 00e1efb4-57e4-4b4b-a5a1-0049c3ba5f4d")
    parser.add_argument(
        "-o",
        "--output",
        help="输出 Excel 路径；默认写到 server/runtime/reports/",
    )
    parser.add_argument(
        "--generated-on",
        default=date.today().isoformat(),
        help="报表生成日期，默认今天，格式 YYYY-MM-DD",
    )
    return parser.parse_args()


def project_root() -> Path:
    return Path(__file__).resolve().parents[2]


def load_database_url() -> str:
    root = project_root()
    env_path = root / "server/.env"
    load_dotenv(env_path)
    env_text = env_path.read_text(encoding="utf-8")
    match = re.search(r"^DATABASE_URL\s*=\s*(.+)$", env_text, re.M)
    if not match:
        raise RuntimeError(f"在 {env_path} 中找不到 DATABASE_URL")
    db_url = match.group(1).strip()
    return db_url.replace("postgresql+asyncpg://", "postgresql://")


def resolve_detail_code(work_kind_id: Optional[str], kinds: Dict[str, Dict[str, Any]]) -> Optional[str]:
    seen = set()
    current_id = work_kind_id
    while current_id and current_id not in seen:
        seen.add(current_id)
        row = kinds.get(current_id)
        if not row:
            return None
        if row["detail_table_code"]:
            return row["detail_table_code"]
        current_id = row["parent_id"]
    return None


def normalize_end(start_at: datetime, end_at: datetime) -> datetime:
    if end_at.time() == time(0, 0, 0) and end_at > start_at:
        return end_at + timedelta(seconds=86400 - 1)
    return end_at


def merge_intervals(intervals: Iterable[Tuple[datetime, datetime]]) -> List[Tuple[datetime, datetime]]:
    items = sorted(intervals)
    if not items:
        return []
    merged = [items[0]]
    for start_at, end_at in items[1:]:
        last_start, last_end = merged[-1]
        if start_at <= last_end:
            merged[-1] = (last_start, max(last_end, end_at))
        else:
            merged.append((start_at, end_at))
    return merged


def get_rate_for_date(user_id: Optional[str], target_dt: datetime, rates_map: Dict[str, List[Dict[str, Any]]]) -> float:
    if not user_id:
        return 0.0
    for row in rates_map.get(user_id, []):
        effective_from = datetime.strptime(row["effective_from"][:10], "%Y-%m-%d").date()
        if target_dt.date() < effective_from:
            continue
        effective_to = row["effective_to"]
        if effective_to:
            effective_to_date = datetime.strptime(effective_to[:10], "%Y-%m-%d").date()
            if target_dt.date() > effective_to_date:
                continue
        return float(row["rate"] or 0)
    return 0.0


def fetch_report_data(project_id: str, generated_on: str) -> Dict[str, Any]:
    db_url = load_database_url()
    conn = psycopg2.connect(db_url, cursor_factory=RealDictCursor)
    conn.set_session(readonly=True, autocommit=False)
    cur = conn.cursor()
    cur.execute("SET TRANSACTION READ ONLY")

    cur.execute("SELECT id, parent_id, name, detail_table_code FROM work_kind_categories")
    kinds = {row["id"]: dict(row) for row in cur.fetchall()}

    cur.execute(
        """
        SELECT wu.id, wu.name, wu.project_id, wu.assignee_id, wu.work_kind_id,
               u.name AS assignee_name, p.name AS project_name, p.code AS project_code
        FROM work_units wu
        LEFT JOIN users u ON u.id = wu.assignee_id
        LEFT JOIN projects p ON p.id = wu.project_id
        WHERE wu.is_active = TRUE
        """
    )
    all_units = [dict(row) for row in cur.fetchall()]
    for unit in all_units:
        unit["detail_code"] = resolve_detail_code(unit["work_kind_id"], kinds)
    unit_by_id = {unit["id"]: unit for unit in all_units}

    project_units = [unit for unit in all_units if unit["project_id"] == project_id]
    if not project_units:
        raise RuntimeError(f"项目 {project_id} 不存在，或没有活跃 work_units")
    project_name = next((unit["project_name"] for unit in project_units if unit["project_name"]), "")
    project_code = next((unit["project_code"] for unit in project_units if unit["project_code"]), "")
    project_prod_units = [unit for unit in project_units if unit["detail_code"] == "PRODUCTION"]
    assignee_ids = sorted({unit["assignee_id"] for unit in project_prod_units if unit["assignee_id"]})

    cur.execute(
        """
        SELECT * FROM user_rates
        WHERE user_id = ANY(%s) AND is_active = TRUE
        ORDER BY user_id, effective_from DESC, created_at DESC
        """,
        (assignee_ids or [""],),
    )
    rates_map: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for row in cur.fetchall():
        rates_map[row["user_id"]].append(dict(row))

    cur.execute(
        """
        SELECT wtl.work_unit_id, ts.start_at, ts.end_at
        FROM work_time_links wtl
        JOIN time_spans ts ON ts.id = wtl.time_span_id
        WHERE wtl.is_active = TRUE AND ts.is_active = TRUE
        """
    )
    span_map: Dict[str, List[Tuple[datetime, datetime]]] = defaultdict(list)
    for row in cur.fetchall():
        span_map[row["work_unit_id"]].append((row["start_at"], row["end_at"]))

    cur.execute("SELECT work_unit_id, quantity, unit_price FROM work_outsource_details WHERE is_active = TRUE")
    outsource_details = {
        row["work_unit_id"]: {
            "quantity": float(row["quantity"] or 0),
            "unit_price": float(row["unit_price"] or 0),
        }
        for row in cur.fetchall()
    }
    cur.execute("SELECT work_unit_id, quantity, unit_price FROM work_extra_details WHERE is_active = TRUE")
    extra_details = {
        row["work_unit_id"]: {
            "quantity": float(row["quantity"] or 0),
            "unit_price": float(row["unit_price"] or 0),
        }
        for row in cur.fetchall()
    }

    conn.rollback()
    cur.close()
    conn.close()

    window_start = None
    window_end = None
    for unit in project_prod_units:
        for start_at, end_at in span_map.get(unit["id"], []):
            end_at = normalize_end(start_at, end_at)
            window_start = start_at if window_start is None else min(window_start, start_at)
            window_end = end_at if window_end is None else max(window_end, end_at)

    intervals_by_unit: Dict[str, List[Tuple[datetime, datetime]]] = defaultdict(list)
    meta_by_unit: Dict[str, Dict[str, Any]] = {}
    for unit in all_units:
        if unit["assignee_id"] not in assignee_ids:
            continue
        if unit["detail_code"] not in {"PRODUCTION", "INTERNAL"}:
            continue
        meta_by_unit[unit["id"]] = {
            "name": unit["name"],
            "assignee_id": unit["assignee_id"],
            "assignee_name": unit["assignee_name"],
            "project_id": unit["project_id"],
            "project_name": unit["project_name"],
            "detail_code": unit["detail_code"],
        }
        for start_at, end_at in span_map.get(unit["id"], []):
            end_at = normalize_end(start_at, end_at)
            if window_start and window_end:
                if start_at >= window_end or end_at <= window_start:
                    continue
                start_at = max(start_at, window_start)
                end_at = min(end_at, window_end)
            if start_at < end_at:
                intervals_by_unit[unit["id"]].append((start_at, end_at))

    for unit_id in list(intervals_by_unit.keys()):
        intervals_by_unit[unit_id] = merge_intervals(intervals_by_unit[unit_id])

    by_assignee: Dict[str, List[str]] = defaultdict(list)
    first_start_by_unit: Dict[str, datetime] = {}
    for unit_id, intervals in intervals_by_unit.items():
        by_assignee[meta_by_unit[unit_id]["assignee_id"]].append(unit_id)
        first_start_by_unit[unit_id] = min(start_at for start_at, _ in intervals)

    effective_seconds: Dict[str, int] = defaultdict(int)
    recorded_seconds: Dict[str, int] = defaultdict(int)
    segments: List[Dict[str, Any]] = []

    for unit_id, intervals in intervals_by_unit.items():
        recorded_seconds[unit_id] = sum(int((end_at - start_at).total_seconds()) for start_at, end_at in intervals)

    for assignee_id, unit_ids in by_assignee.items():
        points = sorted({point for unit_id in unit_ids for interval in intervals_by_unit.get(unit_id, []) for point in interval})
        for index in range(len(points) - 1):
            start_at, end_at = points[index], points[index + 1]
            if start_at >= end_at:
                continue
            covering = [
                unit_id
                for unit_id in unit_ids
                if any(seg_start <= start_at and seg_end >= end_at for seg_start, seg_end in intervals_by_unit.get(unit_id, []))
            ]
            if not covering:
                continue
            seconds = int((end_at - start_at).total_seconds())
            quotient, remainder = divmod(seconds, len(covering))
            covering = sorted(covering)
            allocation: Dict[str, int] = {}
            for idx, unit_id in enumerate(covering):
                add_seconds = quotient + (1 if idx < remainder else 0)
                effective_seconds[unit_id] += add_seconds
                allocation[unit_id] = add_seconds
            segments.append(
                {
                    "assignee_name": meta_by_unit[covering[0]]["assignee_name"],
                    "start_at": start_at,
                    "end_at": end_at,
                    "covering": covering,
                    "seconds": seconds,
                    "allocation": allocation,
                }
            )

    overlap_rows: List[Dict[str, Any]] = []
    for segment in segments:
        project_cover = [unit_id for unit_id in segment["covering"] if unit_by_id[unit_id]["project_id"] == project_id]
        if len(segment["covering"]) < 2 or not project_cover:
            continue
        current_day = segment["start_at"].date()
        while current_day <= segment["end_at"].date():
            day_start = datetime.combine(current_day, time.min, tzinfo=segment["start_at"].tzinfo)
            day_end = datetime.combine(current_day, time.max, tzinfo=segment["start_at"].tzinfo)
            start_at = max(segment["start_at"], day_start)
            end_at = min(segment["end_at"], day_end)
            if start_at < end_at:
                seconds = int((end_at - start_at).total_seconds())
                project_alloc = sum(segment["allocation"][unit_id] for unit_id in project_cover) * (seconds / segment["seconds"])
                project_recorded = len(project_cover) * seconds
                removed = max(0, project_recorded - project_alloc)
                overlap_rows.append(
                    {
                        "date": current_day.isoformat(),
                        "assignee": segment["assignee_name"],
                        "project_tasks": sorted(meta_by_unit[unit_id]["name"] for unit_id in project_cover),
                        "overlap_lines": sorted(
                            f'{meta_by_unit[unit_id]["name"]} ({meta_by_unit[unit_id]["project_name"] or meta_by_unit[unit_id]["project_id"] or "-"})'
                            for unit_id in segment["covering"]
                        ),
                        "overlap_count": len(segment["covering"]),
                        "segment_hours": round(seconds / 3600, 2),
                        "project_removed_hours": round(removed / 3600, 2),
                    }
                )
            current_day += timedelta(days=1)

    collapsed_rows: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for row in overlap_rows:
        key = (row["date"], row["assignee"])
        if key not in collapsed_rows:
            collapsed_rows[key] = {
                "date": row["date"],
                "assignee": row["assignee"],
                "project_tasks": set(row["project_tasks"]),
                "overlap_lines": set(row["overlap_lines"]),
                "overlap_count": row["overlap_count"],
                "segment_hours": row["segment_hours"],
                "project_removed_hours": row["project_removed_hours"],
            }
        else:
            collapsed_rows[key]["project_tasks"].update(row["project_tasks"])
            collapsed_rows[key]["overlap_lines"].update(row["overlap_lines"])
            collapsed_rows[key]["overlap_count"] = max(collapsed_rows[key]["overlap_count"], row["overlap_count"])
            collapsed_rows[key]["segment_hours"] = round(collapsed_rows[key]["segment_hours"] + row["segment_hours"], 2)
            collapsed_rows[key]["project_removed_hours"] = round(
                collapsed_rows[key]["project_removed_hours"] + row["project_removed_hours"], 2
            )

    overlap_detail_rows: List[Dict[str, Any]] = []
    for row in collapsed_rows.values():
        overlap_detail_rows.append(
            {
                "date": row["date"],
                "assignee": row["assignee"],
                "project_tasks": " / ".join(sorted(row["project_tasks"])),
                "overlap_lines": " | ".join(sorted(row["overlap_lines"])),
                "overlap_count": row["overlap_count"],
                "segment_hours": row["segment_hours"],
                "project_removed_hours": row["project_removed_hours"],
            }
        )
    overlap_detail_rows.sort(key=lambda row: (row["date"], row["assignee"]))

    overlap_by_person: Dict[str, Dict[str, Any]] = defaultdict(lambda: {"removed_hours": 0.0, "dates": set()})
    for row in overlap_detail_rows:
        overlap_by_person[row["assignee"]]["removed_hours"] += row["project_removed_hours"]
        overlap_by_person[row["assignee"]]["dates"].add(row["date"])

    overlap_person_rows = []
    for assignee, info in overlap_by_person.items():
        overlap_person_rows.append(
            {
                "assignee": assignee,
                "removed_hours": round(info["removed_hours"], 2),
                "removed_days": round(info["removed_hours"] / 24, 6),
                "date_count": len(info["dates"]),
                "dates": ", ".join(sorted(info["dates"])),
            }
        )
    overlap_person_rows.sort(key=lambda row: (-row["removed_hours"], row["assignee"]))

    production_rows = []
    production_cost = 0.0
    for unit in project_prod_units:
        rate = get_rate_for_date(unit["assignee_id"], first_start_by_unit[unit["id"]], rates_map) if unit["assignee_id"] and unit["id"] in first_start_by_unit else 0.0
        recorded_days = recorded_seconds.get(unit["id"], 0) / SECONDS_PER_DAY
        effective_days = effective_seconds.get(unit["id"], 0) / SECONDS_PER_DAY
        cost = round(effective_days * rate, 2)
        production_cost += cost
        production_rows.append(
            {
                "task": unit["name"],
                "assignee": unit["assignee_name"] or "",
                "recorded_days": round(recorded_days, 6),
                "effective_days": round(effective_days, 6),
                "removed_days": round(recorded_days - effective_days, 6),
                "rate": rate,
                "cost": cost,
            }
        )
    production_rows.sort(key=lambda row: (-row["cost"], row["task"]))
    production_cost = round(production_cost, 2)

    internal_rows = []
    internal_cost = 0.0
    for unit in project_units:
        if unit["detail_code"] != "INTERNAL":
            continue
        rate = get_rate_for_date(unit["assignee_id"], first_start_by_unit[unit["id"]], rates_map) if unit["assignee_id"] and unit["id"] in first_start_by_unit else 0.0
        effective_days = effective_seconds.get(unit["id"], 0) / SECONDS_PER_DAY
        cost = round(effective_days * rate, 2)
        internal_cost += cost
        internal_rows.append(
            {
                "task": unit["name"],
                "assignee": unit["assignee_name"] or "",
                "effective_days": round(effective_days, 6),
                "rate": rate,
                "cost": cost,
            }
        )
    internal_cost = round(internal_cost, 2)

    outsource_rows = []
    outsource_cost = 0.0
    for unit in project_units:
        if unit["detail_code"] != "OUTSOURCE":
            continue
        detail = outsource_details.get(unit["id"], {"quantity": 0.0, "unit_price": 0.0})
        cost = round(detail["quantity"] * detail["unit_price"], 2)
        outsource_cost += cost
        outsource_rows.append(
            {
                "task": unit["name"],
                "quantity": detail["quantity"],
                "unit_price": detail["unit_price"],
                "cost": cost,
            }
        )
    outsource_cost = round(outsource_cost, 2)

    extra_rows = []
    extra_cost = 0.0
    for unit in project_units:
        if unit["detail_code"] != "EXTRA":
            continue
        detail = extra_details.get(unit["id"], {"quantity": 0.0, "unit_price": 0.0})
        cost = round(detail["quantity"] * detail["unit_price"], 2)
        extra_cost += cost
        extra_rows.append(
            {
                "task": unit["name"],
                "quantity": detail["quantity"],
                "unit_price": detail["unit_price"],
                "cost": cost,
            }
        )
    extra_cost = round(extra_cost, 2)

    return {
        "project": {
            "id": project_id,
            "name": project_name,
            "code": project_code,
            "generated_on": generated_on,
        },
        "totals": {
            "production": production_cost,
            "internal": internal_cost,
            "outsource": outsource_cost,
            "extra": extra_cost,
            "grand_total": round(production_cost + internal_cost + outsource_cost + extra_cost, 2),
        },
        "overlap_person_rows": overlap_person_rows,
        "overlap_detail_rows": overlap_detail_rows,
        "production_rows": production_rows,
        "internal_rows": internal_rows,
        "outsource_rows": outsource_rows,
        "extra_rows": extra_rows,
    }


def style_title(ws, cell_range: str) -> None:
    ws.merge_cells(cell_range)
    cell = ws[cell_range.split(":")[0]]
    cell.fill = TITLE_FILL
    cell.font = Font(name="Calibri", size=16, bold=True, color="FFFFFF")
    cell.alignment = Alignment(vertical="center", horizontal="left")


def style_header_row(ws, row_index: int, max_col: int) -> None:
    for col in range(1, max_col + 1):
        cell = ws.cell(row=row_index, column=col)
        cell.fill = HEADER_FILL
        cell.font = Font(name="Calibri", size=11, bold=True, color="16324F")
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = TABLE_BORDER


def style_table(ws, start_row: int, end_row: int, max_col: int) -> None:
    for row in range(start_row, end_row + 1):
        for col in range(1, max_col + 1):
            cell = ws.cell(row=row, column=col)
            cell.border = TABLE_BORDER
            cell.alignment = Alignment(vertical="center", wrap_text=True)


def set_currency_format(ws, cell_range: str) -> None:
    for row in ws[cell_range]:
        for cell in row:
            cell.number_format = "#,##0.00"


def autofit_columns(ws, widths: Dict[str, int]) -> None:
    for col_letter, width in widths.items():
        ws.column_dimensions[col_letter].width = width


def build_summary_sheet(wb: Workbook, data: Dict[str, Any]) -> None:
    ws = wb.active
    ws.title = "Summary"
    style_title(ws, "A1:G2")
    ws["A1"] = f'{data["project"]["name"]} ({data["project"]["code"]}) 项目价钱验算表'

    meta_rows = [
        ("项目 ID", data["project"]["id"]),
        ("项目名称", data["project"]["name"]),
        ("项目编码", data["project"]["code"]),
        ("生成日期", data["project"]["generated_on"]),
        ("说明", "制作成本按当前数据库真实字段口径计算；重叠明细已按日期拉平。"),
    ]
    for idx, (label, value) in enumerate(meta_rows, start=4):
        ws.cell(row=idx, column=1, value=label).font = Font(bold=True, color="16324F")
        ws.cell(row=idx, column=2, value=value)
        ws.cell(row=idx, column=1).border = TABLE_BORDER
        ws.cell(row=idx, column=2).border = TABLE_BORDER
        ws.cell(row=idx, column=1).alignment = Alignment(vertical="center")
        ws.cell(row=idx, column=2).alignment = Alignment(vertical="center", wrap_text=True)

    summary_rows = [
        ("业务", "金额", "备注", "占总额"),
        ("制作", data["totals"]["production"], "含人员时间重叠折算", data["totals"]["production"] / data["totals"]["grand_total"] if data["totals"]["grand_total"] else 0),
        ("内部", data["totals"]["internal"], "当前项目无内部业务成本", data["totals"]["internal"] / data["totals"]["grand_total"] if data["totals"]["grand_total"] else 0),
        ("外包", data["totals"]["outsource"], "按数量 x 单价", data["totals"]["outsource"] / data["totals"]["grand_total"] if data["totals"]["grand_total"] else 0),
        ("额外", data["totals"]["extra"], "当前项目无额外成本", data["totals"]["extra"] / data["totals"]["grand_total"] if data["totals"]["grand_total"] else 0),
        ("总计", data["totals"]["grand_total"], "全部业务合计", 1),
    ]
    for row_offset, row_values in enumerate(summary_rows, start=4):
        for col_offset, value in enumerate(row_values, start=4):
            ws.cell(row=row_offset, column=col_offset, value=value)
    style_header_row(ws, 4, 7)
    style_table(ws, 5, 9, 7)
    for row in range(5, 10):
        ws.cell(row=row, column=5).number_format = "#,##0.00"
        if row < 9:
            ws.cell(row=row, column=7).number_format = "0.00%"
    for col in range(4, 8):
        cell = ws.cell(row=9, column=col)
        cell.fill = TOTAL_FILL
        cell.font = Font(bold=True, color="1C4532")

    ws["A11"] = "执行人"
    ws["B11"] = "重叠扣减小时"
    ws["C11"] = "重叠扣减天数"
    ws["D11"] = "涉及日期数"
    style_header_row(ws, 11, 4)
    for row_index, row in enumerate(data["overlap_person_rows"], start=12):
        ws.cell(row=row_index, column=1, value=row["assignee"])
        ws.cell(row=row_index, column=2, value=row["removed_hours"])
        ws.cell(row=row_index, column=3, value=row["removed_days"])
        ws.cell(row=row_index, column=4, value=row["date_count"])
    style_table(ws, 12, 11 + len(data["overlap_person_rows"]), 4)
    for row in range(12, 12 + len(data["overlap_person_rows"])):
        ws.cell(row=row, column=2).number_format = "#,##0.00"
        ws.cell(row=row, column=3).number_format = "#,##0.00"

    chart = BarChart()
    chart.title = "业务成本结构"
    chart.y_axis.title = "金额"
    chart.x_axis.title = "业务"
    chart.height = 7
    chart.width = 10
    data_ref = Reference(ws, min_col=5, min_row=5, max_row=8)
    cats_ref = Reference(ws, min_col=4, min_row=5, max_row=8)
    chart.add_data(data_ref, titles_from_data=False)
    chart.set_categories(cats_ref)
    ws.add_chart(chart, "E11")

    autofit_columns(ws, {"A": 14, "B": 20, "C": 4, "D": 12, "E": 14, "F": 24, "G": 12})
    ws.freeze_panes = "A4"


def build_detail_sheet(
    wb: Workbook,
    title: str,
    sheet_name: str,
    headers: List[str],
    rows: List[List[Any]],
    widths: Dict[str, int],
    currency_cols: Optional[List[int]] = None,
) -> None:
    ws = wb.create_sheet(sheet_name)
    style_title(ws, f"A1:{get_column_letter(len(headers))}2")
    ws["A1"] = title
    for col_idx, header in enumerate(headers, start=1):
        ws.cell(row=4, column=col_idx, value=header)
    style_header_row(ws, 4, len(headers))
    for row_idx, row_values in enumerate(rows, start=5):
        for col_idx, value in enumerate(row_values, start=1):
            ws.cell(row=row_idx, column=col_idx, value=value)
    last_row = max(5, 4 + len(rows))
    style_table(ws, 5, last_row, len(headers))
    if currency_cols:
        for col_idx in currency_cols:
            for row_idx in range(5, last_row + 1):
                ws.cell(row=row_idx, column=col_idx).number_format = "#,##0.00"
    autofit_columns(ws, widths)
    ws.freeze_panes = "A4"


def build_workbook(data: Dict[str, Any], output_path: Path) -> None:
    wb = Workbook()
    build_summary_sheet(wb, data)

    production_rows = [
        [
            row["task"],
            row["assignee"],
            row["recorded_days"],
            row["effective_days"],
            row["removed_days"],
            row["rate"],
            row["cost"],
        ]
        for row in data["production_rows"]
    ]
    build_detail_sheet(
        wb,
        "制作成本明细",
        "Production_Detail",
        ["任务", "执行人", "记录天数", "有效天数", "扣减天数", "日费率", "成本"],
        production_rows,
        {"A": 24, "B": 14, "C": 12, "D": 12, "E": 12, "F": 12, "G": 12},
        [3, 4, 5, 6, 7],
    )

    overlap_person_rows = [
        [row["assignee"], row["removed_hours"], row["removed_days"], row["date_count"], row["dates"]]
        for row in data["overlap_person_rows"]
    ]
    build_detail_sheet(
        wb,
        "按人汇总的时间重叠明细",
        "Overlap_By_Person",
        ["执行人", "扣减小时", "扣减天数", "涉及日期数", "涉及日期"],
        overlap_person_rows,
        {"A": 14, "B": 12, "C": 12, "D": 12, "E": 42},
        [2, 3],
    )

    overlap_date_rows = [
        [
            row["date"],
            row["assignee"],
            row["project_tasks"],
            row["overlap_lines"],
            row["overlap_count"],
            row["segment_hours"],
            row["project_removed_hours"],
        ]
        for row in data["overlap_detail_rows"]
    ]
    build_detail_sheet(
        wb,
        "按日期展开的时间线重叠明细",
        "Overlap_By_Date",
        ["日期", "执行人", "本项目任务", "叠加时间线", "叠加条数", "叠加时长(小时)", "本项目扣减(小时)"],
        overlap_date_rows,
        {"A": 12, "B": 12, "C": 28, "D": 72, "E": 10, "F": 14, "G": 16},
        [6, 7],
    )

    outsource_rows = [[row["task"], row["quantity"], row["unit_price"], row["cost"]] for row in data["outsource_rows"]]
    build_detail_sheet(
        wb,
        "外包成本明细",
        "Outsource_Detail",
        ["任务", "数量", "单价", "成本"],
        outsource_rows or [["当前项目无外包业务", 0, 0, 0]],
        {"A": 24, "B": 12, "C": 12, "D": 12},
        [2, 3, 4],
    )

    internal_rows = [[row["task"], row["assignee"], row["effective_days"], row["rate"], row["cost"]] for row in data["internal_rows"]]
    build_detail_sheet(
        wb,
        "内部业务成本明细",
        "Internal_Detail",
        ["任务", "执行人", "有效天数", "日费率", "成本"],
        internal_rows or [["当前项目无内部业务", "", 0, 0, 0]],
        {"A": 24, "B": 14, "C": 12, "D": 12, "E": 12},
        [3, 4, 5],
    )

    extra_rows = [[row["task"], row["quantity"], row["unit_price"], row["cost"]] for row in data["extra_rows"]]
    build_detail_sheet(
        wb,
        "额外业务成本明细",
        "Extra_Detail",
        ["任务", "数量", "单价", "成本"],
        extra_rows or [["当前项目无额外业务", 0, 0, 0]],
        {"A": 24, "B": 12, "C": 12, "D": 12},
        [2, 3, 4],
    )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(output_path)


def default_output_path(project_name: str, generated_on: str) -> Path:
    safe_project_name = project_name or "project"
    report_dir = project_root() / "server/runtime/reports"
    return report_dir / f"{safe_project_name}_项目价钱验算_{generated_on}.xlsx"


def main() -> None:
    args = parse_args()
    data = fetch_report_data(args.project_id, args.generated_on)
    output_path = Path(args.output) if args.output else default_output_path(data["project"]["name"], args.generated_on)
    build_workbook(data, output_path)
    print(output_path)


if __name__ == "__main__":
    main()
