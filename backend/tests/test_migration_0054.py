"""0054 on a 0053 database: arrival columns, claims, the wider alert kind, reversibly."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019


def test_0054_adds_claims_and_settlement_alerts_and_takes_them_back(tmp_path):
    db = tmp_path / "v53.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0053_seller_payouts").returncode == 0
    proc = _alembic(db, "upgrade", "0054_acceptance")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert "deal_claims" in {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert {"arrived_at", "claim_window_ends_at"} <= {r[1] for r in con.execute("PRAGMA table_info(shipments)")}
    con.execute("INSERT INTO finance_alerts (id, kind, message, created_at) "
                "VALUES ('a', 'settlement_blocked', 'x', datetime('now'))")
    con.commit()
    con.close()
    proc = _alembic(db, "downgrade", "0053_seller_payouts")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert "deal_claims" not in {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
    assert "arrived_at" not in {r[1] for r in con.execute("PRAGMA table_info(shipments)")}
    con.close()
