"""0053 on a 0052 database: seller payouts, reversibly."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019

TABLES = ("seller_payouts", "payout_approvals")


def test_0053_adds_payouts_and_takes_them_back(tmp_path):
    db = tmp_path / "v52.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0052_document_releases").returncode == 0
    proc = _alembic(db, "upgrade", "0053_seller_payouts")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert set(TABLES) <= {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
    assert _alembic(db, "downgrade", "0052_document_releases").returncode == 0
    con = sqlite3.connect(db)
    assert not set(TABLES) & {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    con.close()
