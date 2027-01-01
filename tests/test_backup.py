import sqlite3
from contextlib import closing
from unittest.mock import patch

import pytest

from backend import backup, db


def _write(value: str) -> None:
    with closing(sqlite3.connect(db.DB_PATH)) as conn, conn:
        conn.execute("CREATE TABLE IF NOT EXISTS t (v TEXT)")
        conn.execute("INSERT INTO t VALUES (?)", (value,))


def _rows(path) -> list[str]:
    with closing(sqlite3.connect(path)) as conn:
        return [r[0] for r in conn.execute("SELECT v FROM t")]


@pytest.fixture
def database(temp_engine):
    _write("first")


def test_copies_the_database(database):
    path = backup.back_up()

    assert path is not None and path.parent == db.DB_PATH.parent / "backups"
    assert _rows(path) == ["first"]


def test_skips_when_nothing_changed(database):
    backup.back_up()

    assert backup.back_up() is None
    _write("second")
    assert backup.back_up() is not None


def test_nothing_to_copy_before_the_database_exists(temp_engine):
    assert backup.back_up() is None


def test_keeps_newest_copies_and_one_per_day(database):
    folder = backup.backup_dir()
    folder.mkdir()
    for day in range(1, 41):
        stamp = f"2026{1 + day // 29:02d}{1 + day % 28:02d}"
        for hour in (9, 10):
            (folder / f"portfolio-{stamp}-{hour:02d}0000-000000.db").write_bytes(b"x")

    backup.back_up()

    names = [p.name for p in backup._backups()]
    days = [n.split("-")[1] for n in names]
    assert len(set(days)) == backup.KEEP_DAYS
    # The 10 newest, plus one for each older day still inside the window.
    assert len(names) == backup.KEEP_RECENT + backup.KEEP_DAYS - len(set(days[-10:]))


def test_a_failed_backup_does_not_raise_at_startup(database):
    with patch("backend.backup.sqlite3.connect", side_effect=sqlite3.Error("disk full")):
        backup.try_back_up()

    assert backup._backups() == []


def test_start_up_backs_up_existing_data(database, client):
    assert [_rows(p) for p in backup._backups()] == [["first"]]
