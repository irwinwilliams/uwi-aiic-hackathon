// SPDX-License-Identifier: Apache-2.0

const regions = [...document.querySelectorAll("[data-live]")];
const connection = document.querySelector("[data-live-state]");
const announcement = document.querySelector("[data-live-announcement]");
const pageUrl = window.location.pathname + window.location.search;
const ready = "Updates automatically";
let version;
let timer;
let polling = false;

function showConnection(message) {
  connection.hidden = false;
  if (connection.textContent !== message) connection.textContent = message;
}

function restoreSelections(previous, next) {
  for (const select of previous.querySelectorAll("select[id]")) {
    const options = [...select.options];
    const initial = options.find((option) => option.defaultSelected) ?? options[0];
    if (select.value === initial.value) continue;

    const replacement = next.querySelector("#" + CSS.escape(select.id));
    if (replacement && [...replacement.options].some((option) => option.value === select.value && !option.disabled)) {
      replacement.value = select.value;
    }
  }
}

function updateList(region, refreshed) {
  const current = new Map([...region.children].map((row) => [row.id, row]));
  const refreshedIds = new Set([...refreshed.children].map((row) => row.id));
  for (const row of current.values()) {
    if (!refreshedIds.has(row.id)) row.remove();
  }
  for (const [index, row] of [...refreshed.children].entries()) {
    const previous = current.get(row.id);
    let next = previous;
    if (!previous?.isEqualNode(row)) {
      next = document.importNode(row, true);
      if (previous) {
        restoreSelections(previous, next);
        previous.replaceWith(next);
      }
    }
    if (region.children[index] !== next) region.insertBefore(next, region.children[index] ?? null);
  }
}

function focusKey(control) {
  return control.id || control.tagName + control.textContent.trim();
}

function updateRegion(region, refreshed) {
  if (region.isEqualNode(refreshed)) return false;

  const focused = region.contains(document.activeElement) ? document.activeElement : null;
  const rowId = focused?.closest("li[id]")?.id;
  if (region.hasAttribute("data-live-list")) {
    updateList(region, refreshed);
  } else {
    region.replaceChildren(...[...refreshed.childNodes].map((child) => document.importNode(child, true)));
  }
  if (focused && document.activeElement !== focused) {
    const row = rowId ? document.getElementById(rowId) : region;
    const equivalent = row && [...row.querySelectorAll("button, select, a")].find(
      (control) => focusKey(control) === focusKey(focused),
    );
    const target = equivalent ?? row?.querySelector("h3") ?? region;
    if (!equivalent) target.setAttribute("tabindex", "-1");
    target.focus({preventScroll: true});
    if (!equivalent) target.removeAttribute("tabindex");
  }
  return true;
}

function schedule(delay) {
  clearTimeout(timer);
  timer = setTimeout(poll, delay);
}

async function poll() {
  if (polling) return;
  polling = true;
  let delay = 2000;
  const timeout = new AbortController();
  const deadline = setTimeout(() => timeout.abort(), 8000);
  try {
    const headers = version ? {"If-None-Match": version} : {};
    const response = await fetch(pageUrl, {headers, cache: "no-store", signal: timeout.signal});
    if (response.status === 304) {
      showConnection(ready);
      return;
    }
    if (!response.ok) throw new Error("Update unavailable");

    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const refreshed = regions.map((region) => page.getElementById(region.id));
    if (refreshed.some((region) => !region)) {
      showConnection("Live updates paused. Open Provider desk to sign in again.");
      delay = 6000;
      return;
    }

    const changed = regions.filter((region, index) => updateRegion(region, refreshed[index]));
    if (changed.length) {
      const familyStatus = document.querySelector("#trial-details .status");
      announcement.textContent = familyStatus
        ? "Trial updated. " + familyStatus.textContent + "."
        : changed.map((region) => region.dataset.liveList + " updated.").join(" ");
    }
    version = response.headers.get("ETag");
    showConnection(ready);
  } catch {
    showConnection("Live updates paused. Retrying.");
    delay = 6000;
  } finally {
    clearTimeout(deadline);
    polling = false;
    schedule(document.hidden ? Math.max(delay, 5000) : delay);
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) schedule(0);
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted) schedule(0);
});
schedule(0);
