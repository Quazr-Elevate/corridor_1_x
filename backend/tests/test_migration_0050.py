"""0050 on a 0049 database: inspections, reversibly."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019


def test_0050_adds_inspections_and_takes_them_back(tmp_path):
    db = tmp_path / "v49.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0049_production").returncode == 0
    proc = _alembic(db, "upgrade", "0050_inspections")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert "inspections" in {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
    assert _alembic(db, "downgrade", "0049_production").returncode == 0
    con = sqlite3.connect(db)
    assert "inspections" not in {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
