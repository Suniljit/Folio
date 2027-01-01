"""Automatic copies of the database, kept in a backups folder beside it."""

import asyncio
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path

from loguru import logger

from backend import db

KEEP_RECENT = 10  # newest copies, whatever their age
KEEP_DAYS = 30  # plus the last copy of each of this many days
CHECK_EVERY_SECONDS = 60 * 60

_PREFIX = "portfolio-"
_STAMP = "%Y%m%d-%H%M%S-%f"


def backup_dir() -> Path:
    return db.DB_PATH.parent / "backups"


def _backups() -> list[Path]:
    """Existing copies, oldest first (the name is the time)."""
    return sorted(backup_dir().glob(f"{_PREFIX}*.db"))


def _prune() -> None:
    copies = _backups()
    last_of_day = {p.name[len(_PREFIX) : len(_PREFIX) + 8]: p for p in copies}
    keep = set(copies[-KEEP_RECENT:])
    keep.update(last_of_day[day] for day in sorted(last_of_day)[-KEEP_DAYS:])
    for path in copies:
        if path not in keep:
            path.unlink(missing_ok=True)


def back_up() -> Path | None:
    """Copy the database now. None if there is nothing new to copy."""
    if not db.DB_PATH.exists() or db.DB_PATH.stat().st_size == 0:
        return None
    backup_dir().mkdir(exist_ok=True)
    existing = _backups()
    target = backup_dir() / f"{_PREFIX}{datetime.now().strftime(_STAMP)}.db"
    partial = target.with_suffix(".partial")
    try:
        # SQLite's own backup gives a consistent copy even if a write is in progress.
        with closing(sqlite3.connect(db.DB_PATH)) as source:
            with closing(sqlite3.connect(partial)) as copy:
                source.backup(copy)
        if existing and existing[-1].read_bytes() == partial.read_bytes():
            return None
        partial.replace(target)
    finally:
        partial.unlink(missing_ok=True)
    _prune()
    return target


def try_back_up() -> None:
    """A failed backup must not stop the app from starting or running."""
    try:
        back_up()
    except (OSError, sqlite3.Error) as exc:
        logger.warning("Database backup failed: {}", exc)


async def back_up_regularly() -> None:
    while True:
        await asyncio.sleep(CHECK_EVERY_SECONDS)
        await asyncio.to_thread(try_back_up)
