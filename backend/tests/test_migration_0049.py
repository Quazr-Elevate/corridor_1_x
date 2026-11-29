"""0049 on a 0048 database: production updates, shipment risk and the notice setting, reversibly."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019

TABLES = ("production_updates", "shipment_risks")


def test_0049_adds_production_and_takes_it_back(tmp_path):
    db = tmp_path / "v48.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0048_security_log").returncode == 0
    proc = _alembic(db, "upgrade", "0049_production")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert set(TABLES) <= names
    assert con.execute("SELECT value FROM trade_settings WHERE key = 'force_majeure_notice_days'").fetchone()[0] == 7
    con.close()
    assert _alembic(db, "downgrade", "0048_security_log").returncode == 0
    con = sqlite3.connect(db)
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert not set(TABLES) & names
    con.close()
