# SPDX-License-Identifier: Apache-2.0
"""Render the family catalogue, trial status, and provider desk."""

import secrets
from datetime import datetime
from html import escape

from matching import TASKS
from store import AST, LOCATION, PROVIDER, availability, trial_slots


STATUSES = {
    "requested": ("Awaiting the provider", "The desk will check the item and respond here."),
    "offered": ("Alternative offered", "Review the alternative. The desk can then confirm a time."),
    "confirmed": ("Trial confirmed", "The provider has reserved an in-person trial."),
    "completed": ("Trial took place", "The provider has recorded the visit."),
    "cancelled": ("Request cancelled", "This request is closed."),
    "closed": ("Closed without a trial", "You can look for another item in the catalogue."),
}


def layout(title, body, view="", *, live=False):
    family_current = ' aria-current="page"' if view == "catalogue" else ""
    desk_current = ' aria-current="page"' if view == "desk" else ""
    live_script = '<script src="/live.js" defer></script>' if live else ""
    return f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{escape(title)} · Equipment Finder</title>
  <link rel="stylesheet" href="/style.css">
  {live_script}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header">
    <div class="wrap header-inner">
      <a class="brand" href="/">Equipment Finder</a>
      <nav aria-label="Main">
        <a href="/"{family_current}>Catalogue</a>
        <a href="/desk"{desk_current}>Provider desk</a>
      </nav>
    </div>
  </header>
  <main id="main" class="wrap">{body}</main>
  <footer class="wrap site-footer">INCLUDE-TT proof of concept · Fictional provider and equipment data</footer>
</body>
</html>"""


LIVE_FEEDBACK = '''<p class="meta" data-live-state role="status" hidden></p>
<p class="sr-only" data-live-announcement role="status"></p>'''


def hidden(name, value):
    return f'<input type="hidden" name="{escape(name)}" value="{escape(value)}">'


def formatted_date(value, include_time=False):
    local = datetime.fromisoformat(value).astimezone(AST)
    day = f"{local:%a}, {local.day} {local:%b %Y}"
    if not include_time:
        return day
    hour = local.hour % 12 or 12
    return f"{day} at {hour}:{local:%M %p} AST"


def status_badge(text, tone="neutral"):
    return f'<span class="status {tone}">{escape(text)}</span>'


def catalogue_page(items, current, token, task=None, search=None):
    filters = []
    for value, label in [("", "All equipment"), *TASKS.items()]:
        path = f"/?task={value}" if value else "/"
        selected = value == (task or "") and (search is None or task is not None)
        state = ' aria-current="true"' if selected else ""
        filters.append(f'<a class="filter" href="{path}#catalogue"{state}>{escape(label)}</a>')
    heading = "Catalogue" if task is None else TASKS[task]
    if search is None:
        result = f"{len(items)} sample items"
    elif task is None:
        result = "The finder couldn’t match this description. Choose a task above to browse the catalogue."
    else:
        result = f"Matched to {TASKS[task].lower()} · {len(items)} {'item' if len(items) == 1 else 'items'}"

    cards = []
    for item in items:
        tone, state = availability(item, current)
        action = ""
        if tone != "on-loan":
            action = f"""<form action="/requests" method="post">
              {hidden("form_token", token)}{hidden("item", item["id"])}{hidden("code", secrets.token_urlsafe(18))}
              <button type="submit" class="button secondary"
                      aria-label="Request a trial of {escape(item['name'])}">Request a trial</button>
            </form>"""
        cards.append(f"""<li class="card item">
          {status_badge(state, tone)}
          <h3>{escape(item["name"])}</h3>
          <p>{escape(item["description"])}</p>
          <p class="meta">Stock checked <time datetime="{escape(item['checked_at'])}">{formatted_date(item["checked_at"])}</time></p>
          {action}
        </li>""")

    results = '<ul class="catalogue-grid">' + "".join(cards) + "</ul>" if cards else ""
    return layout("Catalogue", f"""
      <section class="hero" aria-labelledby="page-title">
        <p class="kicker">School computer access</p>
        <h1 id="page-title">Find equipment your child can try</h1>
        <p>Start with what your child wants to do. The {PROVIDER} checks availability and confirms trials.</p>
        <form class="search" action="/search#catalogue" method="post">
          {hidden("form_token", token)}
          <label for="task">What would your child like to do?</label>
          <div class="search-row">
            <input id="task" name="task" type="search" maxlength="160" required
                   placeholder="For example, type with one hand" value="{escape(search or '')}"
                   aria-describedby="task-help">
            <button type="submit" class="button">Find equipment</button>
          </div>
          <p id="task-help" class="meta">Describe the task without including names or medical information.</p>
        </form>
      </section>
      <section id="catalogue" class="section" aria-labelledby="catalogue-title">
        <nav class="filters" aria-label="Browse by task">{"".join(filters)}</nav>
        <h2 id="catalogue-title">{escape(heading)}</h2>
        <p class="result" role="status">{escape(result)}</p>
        {results}
      </section>
    """, "catalogue")


def trial_page(trial, events, items, current, token):
    inventory = {item["id"]: item for item in items}
    item = inventory[trial["item"]]
    state, detail = STATUSES[trial["status"]]
    code = trial["code"]
    route = "/trial/" + code
    actions = []
    alternative = ""
    booking = ""
    if trial["status"] == "offered":
        offered = inventory[trial["alternative"]]
        tone, listing = availability(offered, current)
        alternative = f"""<section class="inset">
          <h2>{escape(offered["name"])}</h2>
          <p>{escape(offered["description"])}</p>
          <p>{status_badge(listing, tone)}</p>
        </section>"""
        if tone != "on-loan":
            actions.append('<button class="button" name="action" value="accept">Accept alternative</button>')
        else:
            detail = "The alternative is now on loan. Check back for a new offer, or cancel this request."
    if trial["slot"]:
        booking = f"""<dl class="booking">
          <div><dt>When</dt><dd><time datetime="{escape(trial['slot'])}">{formatted_date(trial["slot"], True)}</time></dd></div>
          <div><dt>Where</dt><dd>{LOCATION}</dd></div>
        </dl>"""
    if trial["status"] in ("requested", "offered", "confirmed"):
        actions.append('<button class="button secondary" name="action" value="cancel">Cancel request</button>')
    if trial["status"] in ("requested", "offered"):
        actions.append(f'<a class="button secondary" href="{route}">Check for an update</a>')
    action_form = (
        f'<form class="actions" method="post" action="{route}">{hidden("form_token", token)}{"".join(actions)}</form>'
        if actions else ""
    )
    history = "".join(f"""<li><span>{escape(event["label"])}</span>
      <time datetime="{escape(event['occurred_at'])}" class="meta">{formatted_date(event["occurred_at"], True)}</time>
    </li>""" for event in reversed(events))
    return layout("Trial status", f"""
      <div class="detail">
        <a class="back" href="/">Back to catalogue</a>
        <h1>Trial status</h1>
        <p class="lead" id="trial-equipment" data-live>{escape(item["name"])} · {PROVIDER}</p>
        <p class="meta">Reference {escape(code[-6:])}</p>
        {LIVE_FEEDBACK}
        <section class="card case" id="trial-details" data-live>
          <div>{status_badge(state, trial["status"])}<p>{escape(detail)}</p></div>
          {alternative}{booking}{action_form}
        </section>
        <p class="meta">Bookmark or keep this link to check for a response. Anyone with the link can open this demo request.</p>
        <h2>Request history</h2>
        <ol class="history" id="trial-history" data-live>{history}</ol>
      </div>
    """, live=True)


def desk_form(kind, code, controls, token):
    return f"""<form class="desk-action" method="post" action="/desk/trial">
      {hidden("form_token", token)}{hidden("code", code)}{hidden("action", kind)}{controls}
    </form>"""


def desk_page(trials, items, current, token):
    inventory = {item["id"]: item for item in items}
    booked_slots = {trial["slot"] for trial in trials if trial["slot"]}
    times = [slot for slot in trial_slots(current) if slot not in booked_slots]
    requests = []
    for trial in trials:
        item = inventory[trial["item"]]
        status = trial["status"]
        code = trial["code"]
        tone, stock = availability(item, current)
        heading = escape(item["name"])
        controls = []
        if status == "requested":
            if tone == "available" and times:
                options = "".join(f'<option value="{slot}">{formatted_date(slot, True)}</option>' for slot in times)
                controls.append(desk_form("confirm", code, f"""
                  <label for="slot-{code}">Trial time</label>
                  <select id="slot-{code}" name="value" required><option value="">Choose a time</option>{options}</select>
                  <button class="button">Confirm trial</button>
                """, token))
            elif tone != "available":
                controls.append('<p>Check stock in the inventory below, or offer a different item.</p>')
            else:
                controls.append('<p>All trial times for the next seven days are booked.</p>')
            substitutes = [
                other for other in items if other["id"] != item["id"] and other["task"] == item["task"]
                and availability(other, current)[0] == "available"
            ]
            if substitutes:
                options = "".join(f'<option value="{escape(other["id"])}">{escape(other["name"])}</option>' for other in substitutes)
                controls.append(desk_form("offer", code, f"""
                  <label for="alternative-{code}">Alternative equipment</label>
                  <select id="alternative-{code}" name="value" required><option value="">Choose an item</option>{options}</select>
                  <button class="button secondary">Offer alternative</button>
                """, token))
        if status == "offered":
            controls.append(f'<p>Offered {escape(inventory[trial["alternative"]]["name"])}</p>')
            controls.append(desk_form("reopen", code, '<button class="button secondary">Withdraw offer</button>', token))
        if status in ("requested", "offered"):
            controls.append(desk_form("close", code, '<button class="button secondary">Close without trial</button>', token))
        if status == "confirmed":
            controls.append(desk_form("reopen", code, '<button class="button secondary">Reopen trial request</button>', token))
            if current >= datetime.fromisoformat(trial["slot"]):
                controls.append(desk_form("complete", code, '<button class="button">Record trial attendance</button>', token))
            else:
                controls.append('<p>Attendance can be recorded after the trial time.</p>')
        booking = f'<p>{formatted_date(trial["slot"], True)}</p>' if trial["slot"] else ""
        requests.append(f"""<li class="card desk-request" id="request-{code}">
          <div class="request-heading"><h3>{heading}</h3>{status_badge(STATUSES[status][0], status)}</div>
          <p class="meta">Reference {escape(code[-6:])} · {escape(stock)}</p>
          {booking}{"".join(controls)}
        </li>""")
    stock_rows = []
    for item in items:
        item_id, name = escape(item["id"]), escape(item["name"])
        tone, state = availability(item, current)
        available = ' selected' if item["status"] == "available" else ""
        on_loan = ' selected' if item["status"] == "on_loan" else ""
        stock_rows.append(f"""<li class="card stock-row" id="inventory-{item_id}">
          <div><h3>{name}</h3><p>{status_badge(state, tone)}</p>
          <p class="meta">Last checked {formatted_date(item["checked_at"], True)}</p></div>
          <form class="desk-action" method="post" action="/desk/stock">
            {hidden("form_token", token)}{hidden("item", item["id"])}
            <label for="stock-{item_id}">Stock status<span class="sr-only"> for {name}</span></label>
            <select id="stock-{item_id}" name="status">
              <option value="available"{available}>Available to try</option>
              <option value="on_loan"{on_loan}>On loan</option>
            </select>
            <button class="button secondary" aria-label="Save stock check for {name}">Save stock check</button>
          </form>
        </li>""")
    requests_html = "".join(requests) or '<li class="card" id="empty-requests">Family requests will appear here.</li>'
    return layout("Provider desk", f"""
      <div class="desk-title">
        <div><h1>Provider desk</h1><p class="lead">{PROVIDER}</p></div>
        <form action="/desk/sign-out" method="post">{hidden("form_token", token)}<button class="button secondary">Sign out</button></form>
      </div>
      <nav class="desk-links" aria-label="Desk sections"><a href="#requests">Trial requests</a><a href="#inventory">Inventory</a></nav>
      <div class="desk-live">{LIVE_FEEDBACK}</div>
      <section class="section" id="requests">
        <h2>Trial requests</h2><ul class="desk-list" id="request-list" data-live data-live-list="Trial requests">{requests_html}</ul>
      </section>
      <section class="section" id="inventory">
        <h2>Inventory</h2><ul class="desk-list" id="inventory-list" data-live data-live-list="Inventory">{"".join(stock_rows)}</ul>
      </section>
    """, "desk", live=True)


def sign_in_page(token, error=""):
    message = f'<p class="error" role="alert">{escape(error)}</p>' if error else ""
    return layout("Provider desk", f"""
      <div class="detail">
        <h1>Provider desk</h1>
        <p class="lead">{PROVIDER}</p>
        <form class="card sign-in" action="/desk/sign-in" method="post">
          {hidden("form_token", token)}
          {message}
          <label for="desk-key">Demo access key</label>
          <input type="password" id="desk-key" name="key" aria-describedby="key-help" required>
          <p class="meta" id="key-help">Use the access key printed in the server terminal.</p>
          <button class="button">Open provider desk</button>
        </form>
      </div>
    """, "desk")


def error_page(message, back):
    return layout("Unable to continue", f"""
      <div class="detail">
        <h1>Unable to continue</h1>
        <p role="alert">{escape(message)}</p>
        <a class="button secondary" href="{escape(back)}">Go back</a>
      </div>
    """)
