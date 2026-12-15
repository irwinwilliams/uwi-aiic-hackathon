# SPDX-License-Identifier: Apache-2.0
"""Keep catalogue checks, bookings and their history consistent in SQLite."""

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path


AST = timezone(timedelta(hours=-4), "AST")
PROVIDER = "Sample Equipment Library"
LOCATION = "Demo library, Chaguanas"
FRESHNESS = timedelta(days=7)


class StoreError(Exception):
    def __init__(self, message, status=409):
        super().__init__(message)
        self.status = status


def now():
    return datetime.now(timezone.utc).replace(microsecond=0)


def availability(item, when):
    checked = datetime.fromisoformat(item["checked_at"])
    if when - checked > FRESHNESS:
        return "stale", "Availability needs checking"
    if item["status"] == "on_loan":
        return "on-loan", "On loan"
    return "available", "Listed for a trial"


def trial_slots(when):
    local = when.astimezone(AST)
    slots = []
    for days_ahead in range(1, 8):
        day = local + timedelta(days=days_ahead)
        if day.weekday() < 5:
            slots.extend(day.replace(hour=hour, minute=0, second=0).isoformat() for hour in (10, 14))
    return slots


SCHEMA = """
CREATE TABLE IF NOT EXISTS inventory (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    task TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('available', 'on_loan')),
    checked_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS trials (
    code TEXT PRIMARY KEY,
    original_item TEXT NOT NULL REFERENCES inventory(id),
    item TEXT NOT NULL REFERENCES inventory(id),
    alternative TEXT REFERENCES inventory(id),
    status TEXT NOT NULL CHECK (status IN ('requested', 'offered', 'confirmed', 'completed', 'cancelled', 'closed')),
    slot TEXT,
    updated_at TEXT NOT NULL,
    CHECK ((status = 'offered') = (alternative IS NOT NULL)),
    CHECK ((status IN ('confirmed', 'completed')) = (slot IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS active_slot ON trials(slot) WHERE slot IS NOT NULL;
CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL REFERENCES trials(code),
    label TEXT NOT NULL,
    occurred_at TEXT NOT NULL
);
"""


class Store:
    def __init__(self, database):
        self.database = Path(database)
        self.database.parent.mkdir(parents=True, exist_ok=True)
        items = json.loads(Path(__file__).with_name("catalogue.json").read_text(encoding="utf-8"))
        with self.connection() as db:
            db.executescript(SCHEMA)
            db.executemany(
                "INSERT OR IGNORE INTO inventory VALUES (?, ?, ?, ?, ?, ?)",
                [
                    (item["id"], item["name"], item["task"], item["description"], item["status"],
                     (now() - timedelta(days=item["days_since_check"])).isoformat())
                    for item in items
                ],
            )

    @contextmanager
    def connection(self):
        db = sqlite3.connect(self.database)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        try:
            with db:
                yield db
        finally:
            db.close()

    def items(self, task=None):
        with self.connection() as db:
            if task:
                return db.execute("SELECT * FROM inventory WHERE task = ? ORDER BY rowid", (task,)).fetchall()
            return db.execute("SELECT * FROM inventory ORDER BY rowid").fetchall()

    @staticmethod
    def _item(db, item):
        result = db.execute("SELECT * FROM inventory WHERE id = ?", (item,)).fetchone()
        if result is None:
            raise StoreError("That item is outside the sample catalogue.", 404)
        return result

    @staticmethod
    def _trial(db, code):
        trial = db.execute("SELECT * FROM trials WHERE code = ?", (code,)).fetchone()
        if trial is None:
            raise StoreError("That trial reference could not be found.", 404)
        return trial

    @staticmethod
    def _event(db, code, label, when):
        db.execute("INSERT INTO events (code, label, occurred_at) VALUES (?, ?, ?)",
                   (code, label, when.isoformat()))

    def trial(self, code):
        with self.connection() as db:
            db.execute("BEGIN")
            trial = self._trial(db, code)
            events = db.execute("SELECT * FROM events WHERE code = ? ORDER BY id", (code,)).fetchall()
            return trial, events

    def queue(self):
        with self.connection() as db:
            return db.execute("""
                SELECT * FROM trials
                ORDER BY CASE status WHEN 'requested' THEN 1 WHEN 'offered' THEN 2
                                     WHEN 'confirmed' THEN 3 ELSE 4 END,
                         updated_at DESC
            """).fetchall()

    def request(self, code, item, when):
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            prior = db.execute("SELECT original_item FROM trials WHERE code = ?", (code,)).fetchone()
            if prior is not None:
                if prior["original_item"] != item:
                    raise StoreError("This request reference belongs to another item. Open the catalogue and try again.")
                return
            listing = self._item(db, item)
            if availability(listing, when)[0] == "on-loan":
                raise StoreError("The desk lists this item as on loan. Choose another catalogue item.")
            db.execute("INSERT INTO trials VALUES (?, ?, ?, NULL, 'requested', NULL, ?)",
                       (code, item, item, when.isoformat()))
            self._event(db, code, "Family requested " + listing["name"], when)

    def check_stock(self, item, status, when):
        if status not in ("available", "on_loan"):
            raise StoreError("Select a stock status.", 400)
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            self._item(db, item)
            if status == "on_loan" and db.execute(
                "SELECT 1 FROM trials WHERE item = ? AND status = 'confirmed'", (item,)
            ).fetchone():
                raise StoreError("Reopen or complete confirmed trials for this item before marking it on loan.")
            db.execute("UPDATE inventory SET status = ?, checked_at = ? WHERE id = ?",
                       (status, when.isoformat(), item))

    def change(self, code, action, value, when):
        with self.connection() as db:
            db.execute("BEGIN IMMEDIATE")
            trial = self._trial(db, code)
            status = trial["status"]
            item = self._item(db, trial["item"])
            next_item, alternative, slot = item["id"], None, None

            if action == "offer" and status == "requested":
                substitute = self._item(db, value)
                if substitute["id"] == item["id"] or substitute["task"] != item["task"]:
                    raise StoreError("Choose a different item for the same task.", 400)
                if availability(substitute, when)[0] != "available":
                    raise StoreError("Record a current available stock check for the alternative first.")
                next_status, alternative = "offered", value
                event = "Desk offered " + substitute["name"]
            elif action == "accept" and status == "offered":
                substitute = self._item(db, trial["alternative"])
                if availability(substitute, when)[0] == "on-loan":
                    raise StoreError("The alternative is now on loan. The desk can reopen this request or you can cancel it.")
                next_status, next_item = "requested", substitute["id"]
                event = "Family accepted " + substitute["name"]
            elif action == "reopen" and status == "offered":
                next_status, event = "requested", "Desk withdrew the alternative and reopened the request"
            elif action == "reopen" and status == "confirmed":
                next_status, event = "requested", "Desk released the appointment and reopened the request"
            elif action == "confirm" and status == "requested":
                if availability(item, when)[0] != "available":
                    raise StoreError("Record a current available stock check before confirming a trial.")
                if value not in trial_slots(when):
                    raise StoreError("Choose a trial time from the current list.", 400)
                if db.execute("SELECT 1 FROM trials WHERE slot = ?", (value,)).fetchone():
                    raise StoreError("That time has already been booked. Choose another time.")
                next_status, slot, event = "confirmed", value, "Desk confirmed the trial"
            elif action == "complete" and status == "confirmed":
                if when < datetime.fromisoformat(trial["slot"]):
                    raise StoreError("Record attendance once the trial time has arrived.")
                next_status, slot, event = "completed", trial["slot"], "Desk recorded that the trial took place"
            elif action == "cancel" and status in ("requested", "offered", "confirmed"):
                next_status, event = "cancelled", "Family cancelled the trial request"
            elif action == "close" and status in ("requested", "offered"):
                next_status, event = "closed", "Desk closed the request without a trial"
            else:
                raise StoreError("This request has changed. Review its current status before trying again.")

            db.execute("""
                UPDATE trials SET item = ?, alternative = ?, status = ?, slot = ?, updated_at = ?
                WHERE code = ?
            """, (next_item, alternative, next_status, slot, when.isoformat(), code))
            self._event(db, code, event, when)
