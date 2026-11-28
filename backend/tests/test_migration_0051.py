"""0051 on a 0050 database: shipments and shipping documents, reversibly."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019

TABLES = ("shipments", "shipping_documents")


def test_0051_adds_shipments_and_takes_them_back(tmp_path):
    db = tmp_path / "v50.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0050_inspections").returncode == 0
    proc = _alembic(db, "upgrade", "0051_shipments")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert set(TABLES) <= {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
    assert _alembic(db, "downgrade", "0050_inspections").returncode == 0
    con = sqlite3.connect(db)
    assert not set(TABLES) & {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
