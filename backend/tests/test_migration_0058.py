"""0058 on a 0057 database: the run log, the setting, and closed accounts' KYB numbers released."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019


def test_0058_adds_the_retention_log_and_releases_closed_accounts_numbers(tmp_path):
    db = tmp_path / "v57.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0057_pair_watch_and_calendar").returncode == 0
    con = sqlite3.connect(db)
    business = con.execute("SELECT id FROM businesses LIMIT 1").fetchone()
    con.execute("UPDATE businesses SET deleted_at = datetime('now') WHERE id = ?", business)
    con.execute(
        "INSERT INTO business_documents (id, business_id, doc_type, value_encrypted, value_key_version, value_hash, "
        "value_last4, value_unique, status, uploaded_at, updated_at) VALUES ('d1', ?, 'GSTIN', 'x', 1, ?, '1Z5A', 1, "
        "'approved', datetime('now'), datetime('now'))", (business[0], "1" * 64))
    con.commit()
    con.close()
    proc = _alembic(db, "upgrade", "0058_retention")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert con.execute("SELECT name FROM sqlite_master WHERE name = 'retention_runs'").fetchone()
    assert con.execute("SELECT is_placeholder FROM trade_settings WHERE key = 'kyb_retention_years'").fetchone() == (1,)
    assert con.execute("SELECT value_unique FROM business_documents WHERE id = 'd1'").fetchone() == (0,)
    con.close()
    proc = _alembic(db, "downgrade", "0057_pair_watch_and_calendar")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert not con.execute("SELECT name FROM sqlite_master WHERE name = 'retention_runs'").fetchone()
    assert not con.execute("SELECT 1 FROM trade_settings WHERE key = 'kyb_retention_years'").fetchone()
    con.close()
