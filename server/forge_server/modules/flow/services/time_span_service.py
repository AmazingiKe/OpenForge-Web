# Forge Flow Module - TimeSpan Service
# 时间片服务，包含重叠检测、平分算法与有效工时（只读）计算

from datetime import datetime, timedelta
from typing import List, Tuple, Dict, Optional
from sqlmodel import Session, select
from forge_server.modules.flow.models import TimeSpan, WorkTimeLink, WorkUnit, WorkKindCategory
from forge_server.modules.flow.time_granularity import (
    decode_span_start,
    decode_span_end,
    encode_span_start,
    encode_span_end,
    unit_index,
    point_from_unit_index,
)
from forge_server.modules.flow.services.detail_service_factory import DetailServiceFactory


class TimeSpanService:
    """时间片服务，处理重叠检测和平分逻辑"""

    def __init__(self, session: Session):
        self.session = session

    def get_overlapping_tasks_for_user(
        self,
        assignee_id: str,
        task_ids: List[str] = None
    ) -> List[Dict]:
        """
        获取指定执行人的重叠任务

        Returns:
            [
                {
                    'work_unit_id': str,
                    'work_unit_name': str,
                    'time_span_id': str,
                    'start_at': datetime,
                    'end_at': datetime,
                }
            ]
        """
        # 查询该执行人的所有任务及其时间片
        query = (
            select(WorkUnit, TimeSpan, WorkTimeLink)
            .join(WorkTimeLink, WorkUnit.id == WorkTimeLink.work_unit_id)
            .join(TimeSpan, WorkTimeLink.time_span_id == TimeSpan.id)
            .where(WorkUnit.assignee_id == assignee_id)
            .where(WorkUnit.is_active == True)
            .where(TimeSpan.is_active == True)
        )

        if task_ids:
            query = query.where(WorkUnit.id.in_(task_ids))

        results = self.session.exec(query).all()

        return [
            {
                'work_unit_id': wu.id,
                'work_unit_name': wu.name,
                'time_span_id': ts.id,
                'start_at': ts.start_at,
                'end_at': ts.end_at,
            }
            for wu, ts, wtl in results
        ]

    def get_batch_time_spans_for_work_units(
        self,
        work_unit_ids: List[str],
        include_inactive: bool = False,
        range_start: Optional[datetime] = None,
        range_end: Optional[datetime] = None,
    ) -> List[Dict]:
        """按 work unit 批量获取时间片，返回稳定排序后的汇总结果。"""
        if not work_unit_ids:
            return []

        deduped_ids: List[str] = []
        seen_ids = set()
        for work_unit_id in work_unit_ids:
            if not work_unit_id or work_unit_id in seen_ids:
                continue
            seen_ids.add(work_unit_id)
            deduped_ids.append(work_unit_id)

        if not deduped_ids:
            return []

        query = (
            select(
                WorkTimeLink.id,
                WorkTimeLink.work_unit_id,
                WorkTimeLink.is_active,
                TimeSpan.id,
                TimeSpan.start_at,
                TimeSpan.end_at,
                TimeSpan.is_active,
                TimeSpan.created_at,
                TimeSpan.updated_at,
            )
            .join(TimeSpan, WorkTimeLink.time_span_id == TimeSpan.id)
            .where(WorkTimeLink.work_unit_id.in_(deduped_ids))
            .order_by(WorkTimeLink.work_unit_id, TimeSpan.start_at, TimeSpan.end_at, WorkTimeLink.id)
        )

        if not include_inactive:
            query = query.where(WorkTimeLink.is_active == True).where(TimeSpan.is_active == True)
        if range_start is not None:
            query = query.where(TimeSpan.end_at > range_start)
        if range_end is not None:
            query = query.where(TimeSpan.start_at < range_end)

        rows = self.session.exec(query).all()

        grouped: Dict[str, Dict] = {
            work_unit_id: {
                "work_unit_id": work_unit_id,
                "summary_start_at": None,
                "summary_end_at": None,
                "total_duration_seconds": 0,
                "span_count": 0,
                "active_span_count": 0,
                "time_spans": [],
            }
            for work_unit_id in deduped_ids
        }

        for (
            link_id,
            work_unit_id,
            link_is_active,
            span_id,
            start_at_raw,
            end_at_raw,
            span_is_active,
            span_created_at,
            span_updated_at,
        ) in rows:
            summary = grouped[work_unit_id]
            start_at = self._parse_datetime(start_at_raw)
            end_at = self._parse_datetime(end_at_raw)
            summary["time_spans"].append({
                "link_id": link_id,
                "work_unit_id": work_unit_id,
                "link_is_active": link_is_active,
                "time_span": {
                    "id": span_id,
                    "start_at": start_at,
                    "end_at": end_at,
                    "is_active": span_is_active,
                    "created_at": span_created_at,
                    "updated_at": span_updated_at,
                },
            })
            summary["span_count"] += 1
            if link_is_active and span_is_active:
                summary["active_span_count"] += 1
            if summary["summary_start_at"] is None or start_at < summary["summary_start_at"]:
                summary["summary_start_at"] = start_at
            if summary["summary_end_at"] is None or end_at > summary["summary_end_at"]:
                summary["summary_end_at"] = end_at

            duration_seconds = max(0, int((end_at - start_at).total_seconds()))
            summary["total_duration_seconds"] += duration_seconds

        return [grouped[work_unit_id] for work_unit_id in deduped_ids]

    def detect_overlaps(
        self,
        tasks: List[Dict]
    ) -> List[Tuple[str, str, datetime, datetime]]:
        """
        检测任务列表中的重叠区间

        Returns:
            [(task_id_1, task_id_2, overlap_start, overlap_end), ...]
        """
        overlaps = []

        for i, t1 in enumerate(tasks):
            for t2 in tasks[i+1:]:
                # 解析时间（支持字符串和 datetime）
                t1_start = self._parse_datetime(t1['start_at'])
                t1_end = self._parse_datetime(t1['end_at'])
                t2_start = self._parse_datetime(t2['start_at'])
                t2_end = self._parse_datetime(t2['end_at'])

                # 检测重叠
                overlap_start = max(t1_start, t2_start)
                overlap_end = min(t1_end, t2_end)

                if overlap_start < overlap_end:
                    overlaps.append((
                        t1['work_unit_id'],
                        t2['work_unit_id'],
                        overlap_start,
                        overlap_end,
                    ))

        return overlaps

    def _parse_datetime(self, dt) -> datetime:
        """解析时间，支持字符串和 datetime"""
        if isinstance(dt, str):
            # 尝试解析 ISO 格式
            try:
                return datetime.fromisoformat(dt.replace('Z', '+00:00'))
            except:
                return datetime.strptime(dt[:19], '%Y-%m-%dT%H:%M:%S')
        return dt

    def distribute_overlaps(
        self,
        assignee_id: str,
        task_ids: List[str]
    ) -> Dict:
        """
        平分指定任务的重叠时间

        算法：
        1. 收集所有时间区间
        2. 构建时间点列表
        3. 对每个时间段计算覆盖任务数
        4. 重叠段按任务数平分
        5. 更新 TimeSpan 的 start_at/end_at

        Returns:
            {
                'success': bool,
                'updated_spans': List[dict],
                'summary': {
                    'total_overlap_days': float,
                    'tasks_affected': int,
                }
            }
        """
        # 1. 获取任务时间片
        tasks = self.get_overlapping_tasks_for_user(assignee_id, task_ids)

        if len(tasks) < 2:
            return {
                'success': False,
                'message': '至少需要2个任务才能进行平分',
                'updated_spans': [],
            }

        # 2. 解码为半天单元半开区间 [start_unit, end_unit_exclusive)（ADR-0014：切分以单元为原子）
        task_units = []  # [(work_unit_id, time_span_id, su, eu_excl)]
        for t in tasks:
            start_day, start_slot = decode_span_start(self._parse_datetime(t['start_at']))
            end_day, end_slot = decode_span_end(self._parse_datetime(t['end_at']))
            su = unit_index(start_day, start_slot)
            eu_excl = unit_index(end_day, end_slot) + 1
            if eu_excl <= su:
                continue
            task_units.append((t['work_unit_id'], t['time_span_id'], su, eu_excl))

        # 3. 单元边界扫描线：相邻边界之间为一个原子片段
        unit_points = set()
        for _uid, _sid, su, eu_excl in task_units:
            unit_points.add(su)
            unit_points.add(eu_excl)
        unit_points = sorted(unit_points)

        segments = []  # [(seg_su, seg_eu_excl, [task_index])]
        for i in range(len(unit_points) - 1):
            seg_su = unit_points[i]
            seg_eu = unit_points[i + 1]
            covering = [
                idx for idx, (_uid, _sid, su, eu_excl) in enumerate(task_units)
                if su <= seg_su and eu_excl >= seg_eu
            ]
            if covering:
                segments.append((seg_su, seg_eu, covering))

        # 4. 重叠片段按任务数平分单元：整除分配，余数单元按序补给前几个任务
        task_new_units = {idx: [] for idx in range(len(task_units))}
        for seg_su, seg_eu, covering in segments:
            num_tasks = len(covering)
            if num_tasks == 1:
                task_new_units[covering[0]].append((seg_su, seg_eu))
            else:
                seg_units = seg_eu - seg_su
                base, remainder = divmod(seg_units, num_tasks)
                cursor = seg_su
                for order, idx in enumerate(covering):
                    share = base
                    if order < remainder:
                        share = share + 1
                    if share == 0:
                        # 单元不可再分：分不到整单元的任务在此片段出局
                        continue
                    task_new_units[idx].append((cursor, cursor + share))
                    cursor = cursor + share

        # 5. 合并连续单元区间并更新数据库（写回标准暗号）
        updated_spans = []

        for idx, (task_id, span_id, _su, _eu) in enumerate(task_units):
            merged = self._merge_unit_ranges(task_new_units[idx])

            if merged:
                # 更新第一个 TimeSpan（闭区间编码：止 = 末单元）
                new_su, new_eu_excl = merged[0]
                start_day, start_slot = point_from_unit_index(new_su)
                end_day, end_slot = point_from_unit_index(new_eu_excl - 1)
                new_start = encode_span_start(start_day, start_slot)
                new_end = encode_span_end(end_day, end_slot)
                span = self.session.get(TimeSpan, span_id)
                if span:
                    span.start_at = new_start
                    span.end_at = new_end
                    updated_spans.append({
                        'id': span.id,
                        'start_at': new_start.isoformat(),
                        'end_at': new_end.isoformat(),
                    })

        self.session.commit()

        return {
            'success': True,
            'updated_spans': updated_spans,
            'summary': {
                'tasks_affected': len(task_ids),
            }
        }

    def _merge_unit_ranges(
        self,
        ranges: List[Tuple[int, int]]
    ) -> List[Tuple[int, int]]:
        """合并连续/重叠的半开单元区间 [su, eu_excl)"""
        if not ranges:
            return []

        ranges = sorted(ranges, key=lambda x: x[0])
        merged = [ranges[0]]

        for su, eu in ranges[1:]:
            last_su, last_eu = merged[-1]
            if su <= last_eu:
                merged[-1] = (last_su, max(last_eu, eu))
            else:
                merged.append((su, eu))

        return merged

    def _merge_continuous_spans(
        self,
        spans: List[Tuple[datetime, datetime]]
    ) -> List[Tuple[datetime, datetime]]:
        """合并连续的时间段"""
        if not spans:
            return []

        spans = sorted(spans, key=lambda x: x[0])
        merged = [spans[0]]

        for start, end in spans[1:]:
            last_start, last_end = merged[-1]
            if start <= last_end:  # 连续或重叠
                merged[-1] = (last_start, max(last_end, end))
            else:
                merged.append((start, end))

        return merged

    # -------------------------------------------------------------------------
    # 有效工时（只读）：整数扫描线 + 余数分配，不写库
    # -------------------------------------------------------------------------

    def _get_production_internal_tasks_in_window(
        self,
        assignee_id: str,
        time_start: datetime,
        time_end: datetime,
    ) -> List[Dict]:
        """
        获取该执行人在时间窗口内所有 PRODUCTION/INTERNAL 任务及其时间片（全局上下文）。
        返回 [(work_unit_id, start_at, end_at), ...]，同一任务多 TimeSpan 未合并。
        """
        # 查询该执行人所有有 TimeSpan 的 WorkUnit，且 TimeSpan 与窗口相交
        query = (
            select(WorkUnit, TimeSpan, WorkTimeLink)
            .join(WorkTimeLink, WorkUnit.id == WorkTimeLink.work_unit_id)
            .join(TimeSpan, WorkTimeLink.time_span_id == TimeSpan.id)
            .where(WorkUnit.assignee_id == assignee_id)
            .where(WorkUnit.is_active == True)
            .where(TimeSpan.is_active == True)
            .where(TimeSpan.start_at < time_end)
            .where(TimeSpan.end_at > time_start)
        )
        results = self.session.exec(query).all()

        # 只保留 detail_table_code 为 PRODUCTION 或 INTERNAL 的任务
        allowed = {"PRODUCTION", "INTERNAL"}
        rows = []
        for wu, ts, wtl in results:
            code = DetailServiceFactory.get_detail_table_code_by_work_kind_id(
                self.session, wu.work_kind_id
            )
            if code in allowed:
                # 统一经 time_granularity 解码→编码归一：历史 A/B/C/D 编码全部落回标准网格（ADR-0014）
                start_day, start_slot = decode_span_start(self._parse_datetime(ts.start_at))
                end_day, end_slot = decode_span_end(self._parse_datetime(ts.end_at))
                start_at = encode_span_start(start_day, start_slot)
                end_at = encode_span_end(end_day, end_slot)
                rows.append({
                    "work_unit_id": wu.id,
                    "start_at": start_at,
                    "end_at": end_at,
                })
        return rows

    def _merge_spans_per_unit(
        self,
        rows: List[Dict],
    ) -> Dict[str, List[Tuple[datetime, datetime]]]:
        """按 work_unit_id 合并同一任务的多个时间片为区间并集。"""
        by_unit: Dict[str, List[Tuple[datetime, datetime]]] = {}
        for r in rows:
            uid = r["work_unit_id"]
            if uid not in by_unit:
                by_unit[uid] = []
            by_unit[uid].append((r["start_at"], r["end_at"]))
        for uid in by_unit:
            by_unit[uid] = self._merge_continuous_spans(by_unit[uid])
        return by_unit

    def compute_effective_seconds_for_assignee(
        self,
        assignee_id: str,
        time_start,
        time_end,
        work_unit_ids: Optional[List[str]] = None,
    ) -> Dict[str, int]:
        """
        按有效工时计算该执行人在时间窗口内各任务的有效秒数（只读，不写库）。
        同一执行人 PRODUCTION/INTERNAL 在重叠段只计一次，整数扫描线 + 余数分配。
        返回 { work_unit_id: effective_seconds }；若 work_unit_ids 有值则只返回这些 id 的结果。
        """
        t_start = self._parse_datetime(time_start)
        t_end = self._parse_datetime(time_end)
        rows = self._get_production_internal_tasks_in_window(assignee_id, t_start, t_end)
        if not rows:
            return {}

        # 按任务合并为区间并集
        unit_intervals = self._merge_spans_per_unit(rows)

        # 收集所有端点并排序，得到原子片段
        points = set()
        for intervals in unit_intervals.values():
            for s, e in intervals:
                points.add(s)
                points.add(e)
        points = sorted(points)

        # 只考虑落在 [t_start, t_end] 内的片段
        segments: List[Tuple[datetime, datetime, List[str]]] = []
        for i in range(len(points) - 1):
            seg_start = points[i]
            seg_end = points[i + 1]
            if seg_end <= t_start or seg_start >= t_end:
                continue
            seg_start_clamped = max(seg_start, t_start)
            seg_end_clamped = min(seg_end, t_end)
            if seg_start_clamped >= seg_end_clamped:
                continue
            # 覆盖该片段的 work_unit_id 列表
            covering = [
                uid for uid, intervals in unit_intervals.items()
                if any(s <= seg_start_clamped and e >= seg_end_clamped for s, e in intervals)
            ]
            if covering:
                seg_seconds = int((seg_end_clamped - seg_start_clamped).total_seconds())
                if seg_seconds > 0:
                    segments.append((seg_start_clamped, seg_end_clamped, covering))

        # 整数分配：每段 S 秒，k 个任务，base = S // k，r = S % k，前 r 个得 base+1，其余 base
        effective: Dict[str, int] = {}
        for seg_start, seg_end, covering in segments:
            S = int((seg_end - seg_start).total_seconds())
            k = len(covering)
            if k == 0:
                continue
            base = S // k
            r = S % k
            sorted_ids = sorted(covering)
            for i, uid in enumerate(sorted_ids):
                add = base + (1 if i < r else 0)
                effective[uid] = effective.get(uid, 0) + add

        if work_unit_ids is not None:
            effective = {uid: effective[uid] for uid in work_unit_ids if uid in effective}
        return effective
