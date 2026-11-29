"""0047 on a 0046 database: escrow, clocks, alerts and the completion setting, reversibly."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019

TABLES = ("escrow_releases", "release_approvals", "merchanting_clocks", "finance_alerts")


def test_0047_adds_escrow_and_clocks_and_takes_them_back(tmp_path):
    db = tmp_path / "v46.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0046_banking").returncode == 0
    proc = _alembic(db, "upgrade", "0047_escrow_and_clocks")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert set(TABLES) <= names
    assert con.execute("SELECT value FROM trade_settings WHERE key = 'merchanting_completion_months'").fetchone()[0] == 9
    con.close()
    assert _alembic(db, "downgrade", "0046_banking").returncode == 0
    con = sqlite3.connect(db)
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert not set(TABLES) & names
    con.close()
