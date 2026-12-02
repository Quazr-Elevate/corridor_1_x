"""0056 on a 0055 database: ratings, the retained sample's disposition, the close alert, reversibly."""
from __future__ import annotations

import sqlite3

import pytest
from test_migration_0020 import _alembic, _build_0019


def test_0056_adds_ratings_and_the_retained_sample_and_takes_them_back(tmp_path):
    db = tmp_path / "v55.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0055_claims_ladder").returncode == 0
    proc = _alembic(db, "upgrade", "0056_close_and_ratings")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert con.execute("SELECT name FROM sqlite_master WHERE name = 'deal_ratings'").fetchone()
    cols = {r[1] for r in con.execute("PRAGMA table_info(samples)")}
    assert {"retained_disposition", "retained_disposed_at", "retained_disposed_by", "retained_note"} <= cols
    con.execute("INSERT INTO finance_alerts (id, kind, message, created_at) VALUES ('a1', 'close_blocked', 'x', datetime('now'))")
    with pytest.raises(sqlite3.IntegrityError):
        con.execute("INSERT INTO finance_alerts (id, kind, message, created_at) VALUES ('a2', 'other', 'x', datetime('now'))")
    con.commit()
    con.close()
    proc = _alembic(db, "downgrade", "0055_claims_ladder")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert not con.execute("SELECT name FROM sqlite_master WHERE name = 'deal_ratings'").fetchone()
    assert "retained_disposition" not in {r[1] for r in con.execute("PRAGMA table_info(samples)")}
    assert not con.execute("SELECT 1 FROM finance_alerts WHERE kind = 'close_blocked'").fetchone()
    con.close()
