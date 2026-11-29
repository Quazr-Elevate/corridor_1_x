"""0048 on a 0047 database: the security log (guarded) and alerts, reversibly."""
from __future__ import annotations

import sqlite3

import pytest
from test_migration_0020 import _alembic, _build_0019


def test_0048_adds_a_guarded_security_log_and_takes_it_back(tmp_path):
    db = tmp_path / "v47.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0047_escrow_and_clocks").returncode == 0
    proc = _alembic(db, "upgrade", "0048_security_log")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    con.execute("INSERT INTO security_events (id, kind, actor_type, method, route, status, created_at) "
                "VALUES ('a', 'download', 'anonymous', 'GET', '/v1/x', 200, datetime('now'))")
    con.execute("INSERT INTO security_events (id, kind, actor_type, method, route, status, created_at) "
                "VALUES ('b', 'download', 'anonymous', 'GET', '/v1/x', 200, datetime('now', '-200 days'))")
    with pytest.raises(sqlite3.IntegrityError):
        con.execute("DELETE FROM security_events WHERE id = 'a'")
    with pytest.raises(sqlite3.IntegrityError):
        con.execute("UPDATE security_events SET status = 500")
    con.execute("DELETE FROM security_events WHERE id = 'b'")
    con.commit()
    con.close()
    assert _alembic(db, "downgrade", "0047_escrow_and_clocks").returncode == 0
    con = sqlite3.connect(db)
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type IN ('table', 'trigger')")}
    assert not {"security_events", "security_alerts", "trg_security_events_keep_floor"} & names
    con.close()
