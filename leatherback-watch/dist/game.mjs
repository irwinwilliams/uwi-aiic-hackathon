export const references = {
  ima: {
    name: "IMA · Grande Rivière coastal assessment",
    url: "https://www.ima.gov.tt/grande-riviere-beach-shifting-a-dynamic-coastline-that-requires-coastal-zone-planning/",
  },
  study: {
    name: "Coastal research · the 2012 erosion event",
    url: "https://doi.org/10.1016/j.jenvman.2016.05.014",
  },
  guides: {
    name: "Local guides · timeline of the 2012 response",
    url: "https://www.widecast.org/What/AnnualMeeting/2013/2013_GRNTGA_Grande_Riviere_TT.pdf#page=18",
  },
  flood: {
    name: "Living World · July 2012 wet-season flood",
    url: "https://www.livingworld.ttfnc.org/index.php/lwj/article/download/shaw2013/150/178#page=3",
  },
  press: {
    name: "Trinidad Express · 9 July 2012 report via Stabroek News",
    url: "https://www.stabroeknews.com/2012/07/09/news/guyana/thousands-of-turtle-hatchlings-crushed-to-death-in-tt/",
  },
  warning: {
    name: "National Hurricane Center · warning update",
    url: "https://www.nhc.noaa.gov/archive/2022/al02/al022022.fstadv.006.shtml",
  },
  rainfall: {
    name: "National Hurricane Center · 29 June rainfall forecast",
    url: "https://www.nhc.noaa.gov/archive/2022/al02/al022022.public_a.007.shtml",
  },
  roads: {
    name: "Ministry of Works · 30 June 2022 road update",
    url: "https://www.mowt.gov.tt/getattachment/50a206ef-e0a3-41b4-bc18-ced591223253/attachment.aspx#page=1",
  },
  news2022: {
    name: "TTT News · flood response briefing",
    url: "https://www.ttt.live/post-cabinet-media-briefing-thursday-june-30th-2022/",
  },
};

export const scenarios = {
  "2012": {
    label: "July 2012",
    name: "Shifting river",
    closeAt: 2,
    weather: ["Wet-season flood", "Bank erosion", "River path flooded", "Floodwater remains"],
    briefing: "In 2012 the river shifted west, cut a channel behind the beach and threatened nearby buildings. Local guides recorded the arrival of heavy equipment and the works that followed.",
    weatherContext: "This shift uses the documented wet-season flood and water building up behind the beach. Turn timing is simulated.",
    sources: ["study", "guides", "flood", "ima"],
    headline: "The July 2012 record",
    debrief: "Emergency works were undertaken to redirect the river. IMA documented damage to turtle nests, eggs and hatchlings during sand movement. These were historical impacts. Your patrol outcome is a simulation.",
    endSources: ["press", "ima"],
  },
  "2022": {
    label: "June 2022",
    name: "Flash flood",
    closeAt: 1,
    weather: ["Rain remains in the forecast", "Flash flooding", "Roads disrupted", "Road access pending"],
    briefing: "On 29 June, Trinidad and Tobago’s tropical storm warning was discontinued while the regional forecast still called for rain. Grande Rivière flooded. Landslips and flooding made main roads impassable to vehicles.",
    weatherContext: "The archived forecast and road reports inform this replay. The river path closes one turn earlier in the simulation.",
    sources: ["warning", "rainfall", "roads"],
    headline: "The June 2022 record",
    debrief: "Persistent rain brought flooding and landslips. On 30 June, the Ministry of Works said crews were working to restore vehicular access to Grande Rivière and Matelot.",
    endSources: ["news2022", "roads"],
  },
};

const actions = {
  observe: ["Check from the lookout", "Record the threatened approach from a safe point."],
  notify: ["Message the visitors", "Tell the tour group to wait at the Village Gate."],
  call: ["Call the response desk", "Open a report now and arrange a callback."],
  redirect: ["Redirect the group", "Move the visitors to the Village Gate by the dry approach."],
  protect: ["Guard the nesting stretch", "Post a guide to keep people back from the leatherback."],
  report: ["Send the incident report", "Share what you know about the approach and the turtle."],
  account: ["Account for the visitors", "Bring the group to the gate by the dry approach and count them."],
  brief: ["Brief the works and wildlife leads", "Share access and nesting observations and ask for a joint review."],
  roads: ["Brief the response desk", "Give the visitor count and nesting status while road access is checked."],
  postpone: ["Postpone the visit", "Account for the group at the gate and explain the change."],
  close: ["Close the handover", "Confirm the report receipt or log it as still pending."],
  incoming: ["Brief the incoming guide", "Confirm who takes over or assign a guide and log the gap."],
};

export function newShift(id = "2012") {
  if (!Object.hasOwn(scenarios, id)) throw new RangeError("Unknown historical scenario");
  return {
    id, turn: 0, done: false, observed: false, advanceMessage: false,
    reportOpen: false, reportSent: false, briefed: false, handover: false,
    visitor: "due", counted: false, guided: false, protectedOn: null,
    postponed: false, log: [],
  };
}

export function pathClosed(state) {
  return state.turn >= scenarios[state.id].closeAt;
}

export function turnInfo(state) {
  const fast = state.id === "2022";
  const stories = [
    ["The river is going the wrong way", fast
      ? "The storm warning has been lifted, but rain remains in the forecast. A guide reports water rising behind the beach. The evening tour group is on its way."
      : "A guide calls from the river end. Water is cutting into the back of the beach. The evening tour group is on its way, and a guesthouse is asking for help.",
    ["observe", "notify", "call"]],
    ["A leatherback comes ashore", fast
      ? "The river-end path is already cut off. A guide spots a nesting female as the tour group arrives. The village-side approach is still usable."
      : "A guide spots a leatherback coming ashore. The tour group has arrived. The river-end path is still passable, but the bank is eroding.",
    ["redirect", "protect", "report"]],
    [fast ? "Road access is cut" : "The path closes", fast
      ? "Flooding and landslips have blocked road access. The response desk asks how many visitors are waiting and where the patrol is working."
      : "Water cuts the river-end path. A works crew arrives to assess erosion near buildings. The leads need to know what your patrol has seen.",
    ["account", fast ? "roads" : "brief", "protect"]],
    ["Close the shift", "The river-end path is still closed. Visitors want to know if the tour will go ahead. The next patrol needs to know what is covered.",
    ["postpone", "close", "incoming"]],
  ];
  const [title, story, options] = stories[state.turn];
  return {
    title, story,
    actions: options.map(id => {
      let [label, detail] = actions[id];
      if (id === "redirect" && state.visitor === "gate") {
        label = "Check in with the group";
        detail = "Count the visitors already waiting at the Village Gate.";
      }
      if (id === "protect" && state.guided) {
        label = "Check in with the guide";
        detail = "Confirm the nesting stretch stays supervised.";
      }
      if (id === "account" && state.visitor === "gate") {
        detail = "Count the people already waiting at the Village Gate.";
      }
      if (id === "postpone" && state.visitor !== "gate") {
        detail = "Bring the group to the gate and explain the postponement.";
      }
      if (id === "report" && state.reportOpen) {
        label = "Take the response callback";
      }
      return { id, label, detail };
    }),
  };
}

function protect(state) {
  if (state.guided) return "The guide confirmed the nesting stretch is still clear.";
  state.guided = true;
  state.protectedOn = state.turn;
  return state.turn === 3
    ? "An incoming guide was assigned. The earlier supervision gap is recorded."
    : "A guide is keeping the nesting stretch clear.";
}

function account(state) {
  state.visitor = "gate";
  state.counted = true;
}

function applyAction(state, id) {
  switch (id) {
    case "observe":
      state.observed = true;
      return "The threatened river approach is recorded.";
    case "notify":
      state.advanceMessage = true;
      return "The tour group was told to wait at the Village Gate.";
    case "call":
      state.reportOpen = true;
      return "The response desk opened a report and will call back.";
    case "redirect":
    case "account":
      account(state);
      return "The visitors are together and accounted for at the Village Gate.";
    case "protect":
      return protect(state);
    case "report":
      state.reportSent = true;
      return state.observed
        ? "The desk received the river observation and nesting update."
        : "The desk received the nesting update. The initial bank condition remains unverified.";
    case "brief":
    case "roads":
      state.briefed = true;
      state.reportSent = true;
      return id === "roads"
        ? "The response desk received the visitor, access and nesting update."
        : "The leads were told about the closed path and nesting activity. A joint review was requested.";
    case "postpone":
      account(state);
      state.postponed = true;
      return "The visit was postponed and everyone was accounted for at the gate.";
    case "close":
      state.handover = state.briefed;
      state.reportSent = true;
      return state.handover
        ? "The leads confirmed receipt of route and nesting information."
        : "The report was sent. Acknowledgment is still pending.";
    case "incoming":
      return state.guided
        ? "The incoming guide accepted the nesting handover."
        : protect(state);
    default:
      throw new RangeError("Unknown patrol action");
  }
}

export function commitTurn(state, choices) {
  if (state.done) throw new RangeError("The shift is complete");
  const valid = turnInfo(state).actions.map(({ id }) => id);
  const selected = new Set(choices);
  if (choices.length !== 2 || selected.size !== 2 || choices.some(id => !valid.includes(id))) {
    throw new RangeError("Choose two different actions from this turn");
  }
  const next = { ...state, log: [...state.log] };
  for (const id of valid) {
    if (selected.has(id)) next.log.push({ turn: next.turn + 1, message: applyAction(next, id) });
  }
  if (next.turn === 3) {
    next.done = true;
  } else {
    next.turn += 1;
    if (next.turn === 1) next.visitor = next.advanceMessage ? "gate" : "path";
  }
  return next;
}

export function outcomes(state) {
  return [
    {
      met: state.counted, label: "Visitors accounted for",
      detail: state.counted ? "The group was counted at the Village Gate." : "The final visitor count was left open.",
    },
    {
      met: state.guided && state.protectedOn < 3, label: "Nesting stretch clear",
      detail: state.guided
        ? (state.protectedOn === 3 ? "A guide took over at close, after a gap in coverage." : "A guide covered the stretch before the shift ended.")
        : "The nesting stretch was left without a guide.",
    },
    {
      met: state.handover, label: "Handover acknowledged",
      detail: state.handover ? "The leads confirmed the access and nesting update."
        : (state.reportSent ? "The report was sent. Confirmation remains open." : "The incoming team still needs an access and nesting report."),
    },
  ];
}
