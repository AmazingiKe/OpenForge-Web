from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from wecom_service.services import sync_service


class _DummyExecResult:
    def first(self):
        return None


class _DummySession:
    def __init__(self):
        self.added = []
        self.commits = 0
        self.rollbacks = 0

    def exec(self, _query):
        return _DummyExecResult()

    def add(self, obj):
        self.added.append(obj)

    def commit(self):
        self.commits += 1

    def rollback(self):
        self.rollbacks += 1

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


def test_upsert_departments_persists_parentid_and_normalizes_root(monkeypatch):
    sessions = []

    def session_factory(_engine):
        session = _DummySession()
        sessions.append(session)
        return session

    monkeypatch.setattr(sync_service, "Session", session_factory)

    success_count, failed_count = sync_service._upsert_departments(
        department_rows=[
            {"id": 2, "name": "研发", "parentid": 1, "order": 10, "department_leader": ["u1"]},
            {"id": 3, "name": "根节点子部门", "parentid": "0", "order": 20, "department_leader": []},
        ],
        success_count=0,
        failed_count=0,
        force=False,
    )

    assert success_count == 2
    assert failed_count == 0

    inserted_rows = sessions[0].added
    assert inserted_rows[0].parentid == 1
    assert inserted_rows[1].parentid is None
