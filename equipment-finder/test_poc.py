# SPDX-License-Identifier: Apache-2.0
"""Run workflow checks with `python3 -m unittest -v` from this directory."""

import http.client
import re
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode

from app import EquipmentServer
from matching import classify
from store import Store, StoreError, availability, now, trial_slots


class MatcherTests(unittest.TestCase):
    def test_task_examples_and_abstention(self):
        cases = {
            "My child wants to type with one hand.": "typing",
            "She catches the wrong keys when she types": "typing",
            "Our child needs to enter answers without stretching": "typing",
            "He's struggling to move a pointer when using a mouse": "pointing",
            "My child can't grip the mouse to move the cursor": "pointing",
            "My daughter can't read those tiny keyboard labels": "seeing",
            "Can I find music lessons?": None,
            "My child needs some help": None,
        }
        for phrase, expected in cases.items():
            with self.subTest(phrase=phrase):
                self.assertEqual(classify(phrase), expected)


class StoreTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "test.db"
        self.store = Store(self.path)
        self.when = datetime(2026, 12, 10, 15, tzinfo=timezone.utc)

    def test_retry_keeps_a_single_request_and_history_event(self):
        for _ in range(2):
            self.store.request("case", "compact-keyboard", self.when)
        reopened = Store(self.path)
        trial, history = reopened.trial("case")
        self.assertEqual(trial["status"], "requested")
        self.assertEqual(len(history), 1)
        self.assertEqual(len(reopened.queue()), 1)

    def test_concurrent_bookings_do_not_share_a_slot(self):
        for code in ("one", "two"):
            self.store.request(code, "compact-keyboard", self.when)
        self.store.check_stock("compact-keyboard", "available", self.when)
        slot = trial_slots(self.when)[0]

        def confirm(code):
            try:
                self.store.change(code, "confirm", slot, self.when)
                return code
            except StoreError as error:
                self.assertIn("already been booked", str(error))
                return None

        with ThreadPoolExecutor(max_workers=2) as pool:
            winners = [code for code in pool.map(confirm, ("one", "two")) if code]
        self.assertEqual(len(winners), 1)
        self.store.change(winners[0], "cancel", None, self.when)
        other = "two" if winners[0] == "one" else "one"
        self.store.change(other, "confirm", slot, self.when)
        self.assertEqual(self.store.trial(other)[0]["slot"], slot)

    def test_offer_can_be_reopened_if_stock_changes(self):
        self.store.request("case", "keyguard-keyboard", self.when)
        self.store.check_stock("compact-keyboard", "available", self.when)
        self.store.change("case", "offer", "compact-keyboard", self.when)
        self.store.check_stock("compact-keyboard", "on_loan", self.when)
        with self.assertRaisesRegex(StoreError, "alternative is now on loan"):
            self.store.change("case", "accept", None, self.when)
        self.store.change("case", "reopen", None, self.when)
        self.assertEqual(self.store.trial("case")[0]["status"], "requested")

    def test_stock_must_be_current_at_confirmation(self):
        self.store.request("case", "compact-keyboard", self.when)
        self.store.check_stock("compact-keyboard", "available", self.when)
        later = self.when + timedelta(days=8)
        item = next(item for item in self.store.items() if item["id"] == "compact-keyboard")
        self.assertEqual(availability(item, later)[0], "stale")
        with self.assertRaisesRegex(StoreError, "current available stock check"):
            self.store.change("case", "confirm", trial_slots(later)[0], later)

    def test_attendance_can_be_recorded_after_trial_time(self):
        self.store.request("case", "compact-keyboard", self.when)
        self.store.check_stock("compact-keyboard", "available", self.when)
        slot = trial_slots(self.when)[0]
        self.store.change("case", "confirm", slot, self.when)
        with self.assertRaisesRegex(StoreError, "once the trial time has arrived"):
            self.store.change("case", "complete", None, self.when)
        self.store.change("case", "complete", None, datetime.fromisoformat(slot) + timedelta(minutes=20))
        trial, history = self.store.trial("case")
        self.assertEqual(trial["status"], "completed")
        self.assertIn("trial took place", history[-1]["label"])

    def test_reopen_protects_an_existing_booking_when_stock_changes(self):
        self.store.request("case", "compact-keyboard", self.when)
        self.store.check_stock("compact-keyboard", "available", self.when)
        slot = trial_slots(self.when)[0]
        self.store.change("case", "confirm", slot, self.when)
        with self.assertRaisesRegex(StoreError, "Reopen or complete confirmed trials"):
            self.store.check_stock("compact-keyboard", "on_loan", self.when)
        self.store.change("case", "reopen", None, self.when)
        self.store.check_stock("compact-keyboard", "on_loan", self.when)
        trial, history = self.store.trial("case")
        self.assertEqual(trial["status"], "requested")
        self.assertIsNone(trial["slot"])
        self.assertIn("released the appointment", history[-1]["label"])


class HttpWorkflowTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        server = EquipmentServer(0, Path(temp.name) / "test.db")
        self.server = server
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()

        def close():
            server.shutdown()
            worker.join()
            server.server_close()

        self.addCleanup(close)

    def request(self, path, fields=None, cookie=None, origin=None, etag=None):
        headers = {"Cookie": cookie} if cookie else {}
        body = None
        if fields is not None:
            body = urlencode({"form_token": self.server.form_token, **fields})
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        if origin is not None:
            headers["Origin"] = origin
        if etag is not None:
            headers["If-None-Match"] = etag
        conn = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=3)
        try:
            conn.request("GET" if fields is None else "POST", path, body, headers)
            response = conn.getresponse()
            return response.status, dict(response.getheaders()), response.read().decode()
        finally:
            conn.close()

    def test_family_and_provider_complete_an_alternative_trial(self):
        status, _, page = self.request("/search", {"task": "I want to type with one hand"})
        self.assertEqual(status, 200)
        self.assertIn("Availability needs checking", page)
        self.assertNotIn("Large trackball", page)
        code = re.search(r'name="code" value="([A-Za-z0-9_-]{24})"', page)[1]
        status, headers, _ = self.request("/requests", {"item": "keyguard-keyboard", "code": code})
        self.assertEqual(status, 303)
        location = headers["Location"]
        self.assertIn("Awaiting the provider", self.request(location)[2])
        self.assertEqual(self.request("/desk/stock", {"item": "keyguard-keyboard", "status": "on_loan"})[0], 403)
        status, headers, _ = self.request("/desk/sign-in", {"key": self.server.desk_key})
        self.assertEqual(status, 303)
        cookie = headers["Set-Cookie"].split(";", 1)[0]
        self.assertEqual(self.request("/desk/stock", {"item": "keyguard-keyboard", "status": "on_loan"}, cookie)[0], 303)
        self.assertEqual(self.request("/desk/trial", {"code": code, "action": "offer", "value": "compact-keyboard"}, cookie)[0], 303)
        self.assertIn("Alternative offered", self.request(location)[2])
        self.assertEqual(self.request(location, {"action": "confirm"})[0], 400)
        self.assertEqual(self.request(location, {"action": "accept"})[0], 303)
        self.assertIn("Family accepted Compact keyboard", self.request(location)[2])
        slot = trial_slots(now())[0]
        self.assertEqual(self.request("/desk/trial", {"code": code, "action": "confirm", "value": slot}, cookie)[0], 303)
        self.assertIn("Trial confirmed", self.request(location)[2])
        self.assertEqual(self.request("/desk/trial", {"code": code, "action": "complete"}, cookie)[0], 409)
        self.assertIn("Trial confirmed", self.request(location)[2])

    def test_unknown_search_leaves_an_accessible_browse_path(self):
        status, _, page = self.request("/search", {"task": "music school"}, origin="null")
        self.assertEqual(status, 200)
        self.assertIn("couldn’t match", page)
        self.assertIn('/?task=typing#catalogue', page)
        self.assertNotIn("/requests", page)

    def test_forms_require_token_and_reject_unrelated_origins(self):
        self.assertEqual(self.request("/search", {"task": "typing", "form_token": ""}, origin="null")[0], 403)
        self.assertEqual(self.request("/search", {"task": "typing"}, origin="https://example.com")[0], 403)

    def test_live_pages_return_only_changed_snapshots(self):
        _, signed_in, _ = self.request("/desk/sign-in", {"key": self.server.desk_key})
        cookie = signed_in["Set-Cookie"].split(";", 1)[0]
        _, empty_desk, _ = self.request("/desk", cookie=cookie)
        unchanged, headers, body = self.request("/desk", cookie=cookie, etag=empty_desk["ETag"])
        self.assertEqual((unchanged, body), (304, ""))
        self.assertNotIn("Content-Length", headers)

        code = "A" * 24
        _, requested, _ = self.request("/requests", {"item": "keyguard-keyboard", "code": code})
        trial_path = requested["Location"]
        status, current_desk, desk_body = self.request("/desk", cookie=cookie, etag=empty_desk["ETag"])
        self.assertEqual(status, 200)
        self.assertIn("Awaiting the provider", desk_body)
        self.assertNotEqual(current_desk["ETag"], empty_desk["ETag"])
        self.assertNotIn("Awaiting the provider", self.request("/desk", etag=current_desk["ETag"])[2])

        _, family, _ = self.request(trial_path)
        self.assertEqual(self.request(trial_path, etag=family["ETag"])[0], 304)
        self.request("/desk/trial", {"code": code, "action": "offer", "value": "compact-keyboard"}, cookie)
        status, updated, body = self.request(trial_path, etag=family["ETag"])
        self.assertEqual(status, 200)
        self.assertIn("Alternative offered", body)
        self.assertNotEqual(updated["ETag"], family["ETag"])


if __name__ == "__main__":
    unittest.main()
