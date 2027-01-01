"""0059 on a 0058 database: live listings take their current price as the approved one."""
from __future__ import annotations

import sqlite3

from test_migration_0020 import _alembic, _build_0019


def test_0059_takes_the_live_price_as_the_approved_one(tmp_path):
    db = tmp_path / "v58.db"
    _build_0019(db)
    assert _alembic(db, "upgrade", "0058_retention").returncode == 0
    con = sqlite3.connect(db)
    business = con.execute("SELECT id FROM businesses LIMIT 1").fetchone()[0]
    con.executemany(
        "INSERT INTO products (id, business_id, name, category, status, price_per_unit, price_max, photos) "
        "VALUES (?, ?, 'Rice', 'Rice', ?, 80, 90, '[]')",
        [("p1", business, "published"), ("p2", business, "paused"), ("p3", business, "draft")],
    )
    con.commit()
    con.close()
    proc = _alembic(db, "upgrade", "0059_approved_price")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    rows = con.execute("SELECT id, approved_price_min, approved_price_max FROM products WHERE id LIKE 'p_' ORDER BY id")
    assert rows.fetchall() == [("p1", 80, 90), ("p2", 80, 90), ("p3", None, None)]
    con.close()
    proc = _alembic(db, "downgrade", "0058_retention")
    assert proc.returncode == 0, proc.stderr
    con = sqlite3.connect(db)
    assert "approved_price_min" not in [c[1] for c in con.execute("PRAGMA table_info(products)")]
    con.close()
