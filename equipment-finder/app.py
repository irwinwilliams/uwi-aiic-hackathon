# SPDX-License-Identifier: Apache-2.0
"""Start the assistive equipment PoC with `python3 app.py`."""

import argparse
import re
import secrets
from hashlib import sha256
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from matching import TASKS, classify
from store import Store, StoreError, now
from views import catalogue_page, desk_page, error_page, sign_in_page, trial_page


ROOT = Path(__file__).parent
CODE = re.compile(r"[A-Za-z0-9_-]{24}")
FAMILY_ACTIONS = {"accept", "cancel"}
DESK_ACTIONS = {"offer", "reopen", "confirm", "complete", "close"}


class EquipmentServer(ThreadingHTTPServer):
    def __init__(self, port, database):
        super().__init__(("127.0.0.1", port), Handler)
        self.store = Store(database)
        self.desk_key = secrets.token_urlsafe(12)
        self.desk_session = secrets.token_urlsafe(24)
        self.form_token = secrets.token_urlsafe(24)
        self.hosts = {f"{host}:{self.server_port}" for host in ("127.0.0.1", "localhost")}
        self.styles = ROOT.joinpath("style.css").read_text(encoding="utf-8")
        self.live_script = ROOT.joinpath("live.js").read_text(encoding="utf-8")


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        # A family uses the unguessable reference in its status link.
        pass

    def send(self, status, body="", content_type="text/html; charset=utf-8", **headers):
        data = body.encode("utf-8")
        self.send_response(status)
        if status != 304:
            self.send_header("Content-Length", str(len(data)))
        for name, value in {
            "Content-Type": content_type,
            "Cache-Control": "no-store",
            "Content-Security-Policy": (
                "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; "
                "form-action 'self'; frame-ancestors 'none'; base-uri 'none'"
            ),
            "Referrer-Policy": "no-referrer",
            "X-Content-Type-Options": "nosniff",
            **headers,
        }.items():
            self.send_header(name, value)
        self.end_headers()
        if data:
            self.wfile.write(data)

    def live_page(self, body):
        tag = '"' + sha256(body.encode("utf-8")).hexdigest() + '"'
        if self.headers.get("If-None-Match") == tag:
            return self.send(304, ETag=tag)
        return self.send(200, body, ETag=tag)

    def redirect(self, location, **headers):
        self.send(303, Location=location, **headers)

    def is_provider(self):
        try:
            cookies = SimpleCookie(self.headers.get("Cookie", ""))
        except CookieError:
            return False
        session = cookies.get("equipment_desk")
        return bool(session and self.same_secret(session.value, self.server.desk_session))

    @staticmethod
    def same_secret(value, expected):
        return secrets.compare_digest(value.encode(), expected.encode())

    def form(self):
        if self.headers.get_content_type() != "application/x-www-form-urlencoded":
            raise StoreError("Use the form on the previous page to send this request.", 415)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 4096:
                raise ValueError()
            fields = parse_qs(self.rfile.read(length).decode(), keep_blank_values=True, max_num_fields=8)
        except (ValueError, UnicodeError):
            raise StoreError("The submitted form could not be read.", 400) from None
        return {key: values[0] for key, values in fields.items()}

    def dispatch(self, method):
        host = self.headers.get("Host", "")
        if host not in self.server.hosts:
            return self.send(400, error_page("Open this demo on its local address.", "/"))

        try:
            url = urlsplit(self.path)
        except ValueError:
            return self.send(400, error_page("The page address could not be read.", "/"))
        path = url.path
        safe_back = "/desk" if path.startswith("/desk") else "/"
        store, current = self.server.store, now()
        try:
            trial_route = re.fullmatch(r"/trial/([A-Za-z0-9_-]{24})", path)
            if trial_route:
                safe_back = path
            if method == "GET":
                return self.read_page(path, url.query, trial_route, store, current)

            origin = self.headers.get("Origin")
            fields = self.form()
            if ((origin not in (None, "null", f"http://{host}")) or
                    not self.same_secret(fields.get("form_token", ""), self.server.form_token) or
                    self.headers.get("Sec-Fetch-Site") == "cross-site"):
                raise StoreError("Open the form from this demo to continue.", 403)
            return self.write_page(path, trial_route, fields, store, current)
        except StoreError as error:
            return self.send(error.status, error_page(str(error), safe_back))

    def read_page(self, path, query, trial_route, store, current):
        token = self.server.form_token
        if path == "/style.css":
            return self.send(200, self.server.styles, "text/css; charset=utf-8")
        if path == "/live.js":
            return self.send(200, self.server.live_script, "text/javascript; charset=utf-8")
        if path == "/":
            try:
                task = parse_qs(query, max_num_fields=4).get("task", [""])[0]
            except ValueError:
                raise StoreError("Open the catalogue and choose a task.", 400) from None
            task = task if task in TASKS else None
            return self.send(200, catalogue_page(store.items(task), current, token, task=task))
        if trial_route:
            trial, events = store.trial(trial_route[1])
            return self.live_page(trial_page(trial, events, store.items(), current, token))
        if path == "/desk":
            if not self.is_provider():
                return self.send(200, sign_in_page(token))
            return self.live_page(desk_page(store.queue(), store.items(), current, token))
        raise StoreError("This page could not be found.", 404)

    def write_page(self, path, trial_route, fields, store, current):
        token = self.server.form_token
        if path == "/search":
            query = fields.get("task", "").strip()
            if not 1 <= len(query) <= 160:
                raise StoreError("Describe the task in 1 to 160 characters, or choose a task in the catalogue.", 400)
            category = classify(query)
            items = store.items(category) if category else []
            return self.send(200, catalogue_page(items, current, token, task=category, search=query))
        if path == "/requests":
            code = fields.get("code", "")
            if not CODE.fullmatch(code):
                raise StoreError("Open the catalogue to start a trial request.", 400)
            store.request(code, fields.get("item"), current)
            return self.redirect("/trial/" + code)
        if trial_route:
            action = fields.get("action")
            if action not in FAMILY_ACTIONS:
                raise StoreError("Choose an action shown on the trial page.", 400)
            store.change(trial_route[1], action, None, current)
            return self.redirect(path)
        if path == "/desk/sign-in":
            if not self.same_secret(fields.get("key", ""), self.server.desk_key):
                return self.send(403, sign_in_page(token, "That demo access key did not match. Check the server terminal."))
            cookie = f"equipment_desk={self.server.desk_session}; Path=/desk; HttpOnly; SameSite=Strict"
            return self.redirect("/desk", **{"Set-Cookie": cookie})
        if path.startswith("/desk/") and not self.is_provider():
            raise StoreError("Open the provider desk and enter the demo access key.", 403)
        if path == "/desk/sign-out":
            return self.redirect("/desk", **{"Set-Cookie": "equipment_desk=; Path=/desk; Max-Age=0; HttpOnly; SameSite=Strict"})
        if path == "/desk/stock":
            store.check_stock(fields.get("item"), fields.get("status"), current)
            return self.redirect("/desk#inventory")
        if path == "/desk/trial":
            action = fields.get("action")
            if action not in DESK_ACTIONS:
                raise StoreError("Choose an action shown on the provider desk.", 400)
            code = fields.get("code", "")
            store.change(code, action, fields.get("value"), current)
            return self.redirect("/desk#request-" + code)
        raise StoreError("This page could not be found.", 404)

    def do_GET(self):
        self.dispatch("GET")

    def do_POST(self):
        self.dispatch("POST")


def main():
    parser = argparse.ArgumentParser(description="Run the local assistive equipment finder PoC.")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--db", type=Path, default=ROOT / ".state" / "equipment.sqlite3")
    args = parser.parse_args()
    with EquipmentServer(args.port, args.db) as server:
        print(f"Equipment finder: http://127.0.0.1:{server.server_port}/", flush=True)
        print(f"Provider desk access key: {server.desk_key}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
