"""0055 on a 0054 database: the claims ladder, a guarded ledger with the reserve account, reversibly."""
from __future__ import annotations

import sqlite3

import pytest
from test_migration_0020 import _alembic, _build_0019

TABLES = ("claim_evidence", "child_claims", "claim_refunds", "refund_approvals")


def test_0055_adds_the_claims_ladder_keeps_the_ledger_guarded_and_takes_it_back(tmp_path):
    db = tmp_path / "v54.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0054_acceptance").returncode == 0
    proc = _alembic(db, "upgrade", "0055_claims_ladder")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type IN ('table', 'trigger')")}
    assert set(TABLES) <= names
    # The rebuilt ledger table is still insert-only.
    assert {"trg_ledger_entries_insert_only_update", "trg_ledger_entries_insert_only_delete"} <= names
    assert "deducted_minor" in {r[1] for r in con.execute("PRAGMA table_info(payment_milestones)")}
    ddl = con.execute("SELECT sql FROM sqlite_master WHERE name = 'ledger_entries'").fetchone()[0]
    assert "claim_reserve" in ddl
    con.execute("INSERT INTO ledger_entries (id, transaction_id, account, amount_minor, currency, created_at) "
                "VALUES ('e1', 't1', 'bank', 100, 'INR', datetime('now'))")
    with pytest.raises(sqlite3.IntegrityError, match="ledger_insert_only"):
        con.execute("DELETE FROM ledger_entries WHERE id = 'e1'")
    con.commit()
    con.close()
    proc = _alembic(db, "downgrade", "0054_acceptance")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    names = {r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type IN ('table', 'trigger')")}
    assert not set(TABLES) & names
    assert {"trg_ledger_entries_insert_only_update", "trg_ledger_entries_insert_only_delete"} <= names
    assert "claim_reserve" not in con.execute("SELECT sql FROM sqlite_master WHERE name = 'ledger_entries'").fetchone()[0]
    with pytest.raises(sqlite3.IntegrityError, match="ledger_insert_only"):
        con.execute("DELETE FROM ledger_entries WHERE id = 'e1'")  # the line kept through the downgrade
    con.close()
