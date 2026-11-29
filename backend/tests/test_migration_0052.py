"""0052 on a 0051 database: document releases, reversibly."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019

TABLES = ("document_releases", "document_release_approvals")


def test_0052_adds_document_releases_and_takes_them_back(tmp_path):
    db = tmp_path / "v51.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0051_shipments").returncode == 0
    proc = _alembic(db, "upgrade", "0052_document_releases")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert set(TABLES) <= {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
    assert _alembic(db, "downgrade", "0051_shipments").returncode == 0
    con = sqlite3.connect(db)
    assert not set(TABLES) & {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
