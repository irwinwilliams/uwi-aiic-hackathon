import { commitTurn, newShift, outcomes, pathClosed, references, scenarios, turnInfo } from "./game.mjs";
import { createBeach } from "./beach.mjs";

const byId = id => document.getElementById(id);
const panel = byId("decision-panel");
const fieldDialog = byId("field-dialog");
const resetDialog = byId("reset-dialog");
const tabs = [...document.querySelectorAll("[data-scenario]")];
const beach = createBeach(byId("beach"));
let state = newShift();
let choices = new Set();
let pendingReset = null;

function link(id) {
  const ref = references[id];
  return '<a href="' + ref.url + '" target="_blank" rel="noopener noreferrer">' + ref.name + "</a>";
}

function sourceList(ids) {
  return "<ul>" + ids.map(id => "<li>" + link(id) + "</li>").join("") + "</ul>";
}

function showBriefing(sourcesOnly) {
  const s = scenarios[state.id];
  byId("dialog-title").textContent = sourcesOnly ? "Historical sources" : "Field briefing";
  byId("dialog-body").innerHTML = (sourcesOnly ? "" :
    "<p>Spend two crew actions per turn. Keep visitors at the gate, protect the nesting stretch and confirm that responders received your handover.</p>") +
    "<p><strong>" + s.label + " · " + s.name + "</strong></p><p>" + s.briefing + "</p><p>" + s.weatherContext + "</p>" + sourceList(s.sources) +
    (state.done ? "<p><strong>After the shift</strong></p>" + sourceList(s.endSources) : "") +
    "<p>The patrol, map and effects of your choices are fictional. The source cards describe the recorded events.</p>";
  fieldDialog.showModal();
}

function logMarkup() {
  if (!state.log.length) return "";
  return '<details class="mission-note"><summary>Patrol log · ' + state.log.length +
    " actions</summary><ul>" +
    state.log.map(entry => "<li>Turn " + entry.turn + " · " + entry.message + "</li>").join("") +
    "</ul></details>";
}

function mapStatus() {
  const visitor = { due: "On the way", gate: state.counted ? "Counted at gate" : "Waiting at the gate", path: "At path entrance" }[state.visitor];
  const status = [
    ["River-end path", pathClosed(state) ? "Closed" : "At risk", "warn"],
    ["Visitors", visitor, state.visitor === "gate" ? "good" : ""],
    ["Nesting stretch", state.guided ? "Guide posted" : (state.turn > 0 ? "Turtle ashore" : "Patrol pending"), state.guided ? "good" : ""],
  ];
  byId("map-status").innerHTML = status.map(([name, value, tone]) =>
    '<div class="status-item" data-tone="' + tone + '"><small>' + name +
    "</small><strong>" + value + "</strong></div>"
  ).join("");
  byId("map-weather").textContent = scenarios[state.id].weather[state.turn];
  byId("path-label").textContent = pathClosed(state) ? "River Path Closed" : "River-End Path";
  byId("pin-path").classList.toggle("closed", pathClosed(state));
  beach.update(state);
}

function showTurn() {
  const info = turnInfo(state);
  const steps = Array.from({ length: 4 }, (_, index) => "<li class=\"" +
    (index === state.turn ? "now" : index < state.turn ? "past" : "") + "\"></li>").join("");
  panel.innerHTML = '<ol class="turn-progress" aria-hidden="true">' + steps +
    '</ol><p class="turn-meta">Turn ' + (state.turn + 1) + ' of 4</p><h2 id="turn-title" tabindex="-1">' + info.title +
    '</h2><p class="turn-story">' + info.story + '</p><div class="action-header"><strong>Choose two actions</strong><span id="action-count">0 / 2 selected</span></div>' +
    '<div class="action-list" role="group" aria-label="Crew actions">' +
    info.actions.map(action => '<button type="button" class="action" aria-pressed="false" data-action="' + action.id +
      '"><span class="check" aria-hidden="true">✓</span><span><strong>' + action.label + "</strong><small>" +
      action.detail + "</small></span></button>").join("") +
    '</div><div class="turn-footer"><button class="primary" type="button" id="commit" disabled>' +
    (state.turn === 3 ? "Finish shift" : "Confirm actions") + "</button>" + logMarkup() + "</div>";
}

function showDebrief() {
  const s = scenarios[state.id];
  const list = outcomes(state);
  const met = list.filter(item => item.met).length;
  panel.innerHTML = '<p class="turn-meta">Shift complete · ' + met + ' of 3 objectives</p>' +
    '<h2 id="turn-title" tabindex="-1">Patrol debrief</h2>' +
    '<ul class="score-list">' +
    list.map(item => '<li data-met="' + item.met + '"><span aria-hidden="true">' + (item.met ? "✓" : "○") +
      "</span><div><strong>" + item.label + "</strong><small>" + item.detail + "</small></div></li>").join("") +
    '</ul><div class="history-note"><strong>' + s.headline + "</strong><p>" + s.debrief + "</p><p>" +
    link(s.endSources[0]) + '</p></div><div class="turn-footer"><button type="button" class="primary" id="replay">Replay this shift</button>' +
    logMarkup() + "</div>";
}

function paint(focus = false) {
  tabs.forEach(tab => tab.setAttribute("aria-pressed", String(tab.dataset.scenario === state.id)));
  mapStatus();
  if (state.done) showDebrief();
  else showTurn();
  if (focus) {
    const heading = byId("turn-title");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "nearest" });
  }
}

function refreshSelections() {
  panel.querySelectorAll("[data-action]").forEach(button => {
    button.setAttribute("aria-pressed", String(choices.has(button.dataset.action)));
    const unavailable = choices.size === 2 && !choices.has(button.dataset.action);
    button.setAttribute("aria-disabled", String(unavailable));
  });
  byId("action-count").textContent = choices.size + " / 2 selected";
  byId("announcement").textContent = choices.size + " of 2 crew actions selected.";
  byId("commit").disabled = choices.size !== 2;
}

function start(id) {
  state = newShift(id);
  choices = new Set();
  paint(true);
}

function requestStart(id) {
  if (!state.done && (state.log.length || choices.size)) {
    pendingReset = id;
    resetDialog.returnValue = "";
    resetDialog.showModal();
    return;
  }
  start(id);
}

panel.addEventListener("click", event => {
  const button = event.target.closest("button");
  if (!button) return;
  const action = button.dataset.action;
  if (action) {
    if (choices.has(action)) choices.delete(action);
    else if (choices.size < 2) choices.add(action);
    refreshSelections();
  }
  if (button.id === "commit" && choices.size === 2) {
    state = commitTurn(state, [...choices]);
    choices = new Set();
    const recent = state.log.slice(-2).map(entry => entry.message).join(" ");
    byId("announcement").textContent = recent + (pathClosed(state) ? " The river-end path is closed." : "");
    paint(true);
  }
  if (button.id === "replay") start(state.id);
});

tabs.forEach(tab => tab.addEventListener("click", () => {
  if (tab.dataset.scenario !== state.id) requestStart(tab.dataset.scenario);
}));
byId("restart").addEventListener("click", () => requestStart(state.id));
byId("briefing").addEventListener("click", () => showBriefing(false));
byId("sources").addEventListener("click", () => showBriefing(true));
resetDialog.addEventListener("close", () => {
  if (resetDialog.returnValue === "confirm" && pendingReset) start(pendingReset);
  pendingReset = null;
});
document.querySelectorAll("dialog").forEach(dialog => {
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
});

paint();
