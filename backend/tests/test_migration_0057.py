"""0057 on a 0056 database: pair watch, reports, the calendar, the flag and expiry, reversibly."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019

TABLES = {"pair_watches", "approach_reports", "obligations"}


def test_0057_adds_the_watch_and_the_calendar_and_takes_them_back(tmp_path):
    db = tmp_path / "v56.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0056_close_and_ratings").returncode == 0
    proc = _alembic(db, "upgrade", "0057_pair_watch_and_calendar")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert TABLES <= names
    assert {"circumvention_flagged_at", "circumvention_note"} <= {r[1] for r in con.execute("PRAGMA table_info(businesses)")}
    assert "expires_on" in {r[1] for r in con.execute("PRAGMA table_info(business_documents)")}
    settings = dict(con.execute("SELECT key, is_placeholder FROM trade_settings WHERE key IN "
                                "('reorder_cycle_days', 'report_credit')").fetchall())
    assert settings == {"reorder_cycle_days": 1, "report_credit": 1}
    con.close()
    proc = _alembic(db, "downgrade", "0056_close_and_ratings")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert not TABLES & {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert "circumvention_flagged_at" not in {r[1] for r in con.execute("PRAGMA table_info(businesses)")}
    assert not con.execute("SELECT 1 FROM trade_settings WHERE key = 'report_credit'").fetchone()
    con.close()
