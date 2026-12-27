// CurbDash single-tab review build. State exists in memory only.
// Derived from 4onv/CurbDash 7ea3e895. No server, tokens or network calls.
import { atlas, progress, descriptions, trail } from "./atlas.js";
import { entrances } from "./landmarks.js";

const names = Object.fromEntries(
  Object.entries(entrances).map(([key, value]) => [key, value.name]),
);
const describe = (letter) => entrances[letter].landmark;

let listMode = false;
const landmark = (letter) => letter + " · " + describe(letter);
const $ = (selector) => document.querySelector(selector);
const main = $("main");
const error = $("#error");
$("#help").onclick = () => $("dialog").showModal();


let previous = "", session, state, last;
const demo = $("#demo");
const switcher = $("#switch");
const closureButton = $("#closure");
function home(message = "") {
  session = state = null;
  listMode = false;
  previous = "";
  demo.hidden = true;
  error.textContent = message;
  main.innerHTML = `<section class="hero">
  <div class="intro"><small class="line"><b>01</b>PINEVIEW &nbsp; / &nbsp; WINTER PICKUP</small>
  <h1>Wait inside.<br><em>Meet at the curb.</em></h1>
  <p>Meet at the same door after a cancer centre visit. Wait indoors until your driver confirms they’ve parked.</p></div>
  <img src="winter.svg" alt="A car at the clock tower entrance on a snowy day"></section>
  <div class="way"><span>Switch roles</span><span>Match doors</span><span>Confirm arrival</span></div>
  <section class="start">

  <article><small>01 &nbsp; / &nbsp; RIDER</small><h2>I’m waiting inside</h2>
    <p>Pick a door, then switch to the driver’s view.</p>
    <button id="start" class="primary">Start a pickup →</button></article>
  <article><small>02 &nbsp; / &nbsp; PARKED DRIVER</small><h2>I’m at the wrong door</h2>
    <p>The rider chose A. You’re parked at B.</p>
    <button id="example">Try a mismatch →</button></article>
  </section>
  <div class="ownership"><b>Interactive preview.</b> Play both roles in this tab. Refreshing clears the pickup.</div>`;
  $("#start").onclick = () => start(false);
  $("#example").onclick = () => start(true);
  scrollTo(0, 0);
}
function start(example) {
  const t = Date.now();
  session = {role: example ? "driver" : "rider"};
  state = {version:0, stage:"waiting", doors:{rider:null,driver:null},
           unavailable:[], events:[], until:t+1200000, delivered:false};
  error.textContent = "";
  demo.hidden = false;
  record("rider","created");
  record("rider","joined");
  if (example) {
    state.doors = {rider:"A",driver:"B"};
    record("rider","door","A");
    record("driver","door","B");
  }
  show(true);
}
function record(who, event, door=null, stage="waiting") {
  state.stage = stage;
  state.version++;
  state.delivered = event === "received";
  if (event !== "received") state.at = Date.now();
  state.events.push({who,event,door,t:Date.now()});
  state.events = state.events.slice(-40);
}
function current() {
  if (!state) return false;
  if (Date.now() >= state.until) {
    home("Preview expired. Start a new pickup.");
    return false;
  }
  if (["parked","ack"].includes(state.stage) && Date.now()-state.at >= 90000) {
    record("system","expired");
    show(true);
    return false;
  }
  return true;
}
function show(top=false) {
  switcher.textContent = session.role === "driver" ? "View rider →" : "View driver →";
  closureButton.textContent = state.unavailable.length ? "Reopen A" : "Close A";
  closureButton.hidden = state.stage === "done";
  last = Date.now();
  state.fresh = 90000-(last-state.at);
  state.remaining = state.until-last;
  render();
  if (top) {
    $("#status").focus({preventScroll:true});
    scrollTo(0,0);
  }
}
switcher.onclick = () => {
  if (!current()) return;
  const role = session.role = session.role === "rider" ? "driver" : "rider";
  if (!state.delivered && ((state.stage === "parked" && role === "rider") ||
                          (state.stage === "ack" && role === "driver")))
    record(role,"received",state.doors.rider,state.stage);
  show(true);
};
closureButton.onclick = () => {
  if (!current() || state.stage === "done") return;
  const closing = state.unavailable.length === 0;
  state.unavailable = closing ? ["A"] : [];
  if (closing && Object.values(state.doors).includes("A")) {
    for (const role of ["rider","driver"]) if (state.doors[role] === "A") state.doors[role] = null;
    record("system","closed","A");
  }
  show(true);
};
$("#restart").onclick = () => home();
setInterval(() => { if (current()) render(); },1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && current()) render();
});
// Match keyboard traversal to the diagram and list on the narrow layout.
const singleColumn = matchMedia(
  "(max-width: 559px), (max-width: 800px) and (min-height: 530px)",
);
function placeFigure() {
  const figure = $(".paired figure");
  if (!figure) return;
  const focused = figure.contains(document.activeElement)
    ? document.activeElement
    : null;
  if (singleColumn.matches) $(".signal").after(figure);
  else if (figure.parentElement !== $("aside")) $("aside").prepend(figure);
  focused?.focus({ preventScroll: true });
}
singleColumn.addEventListener("change", placeFigure);
function render() {
  if (!session) return;
  const { role } = session;
  const driver = role === "driver";
  const s = state || {};
  const doors = s.doors || {};
  const unavailable = s.unavailable || [];
  const closure =
    s.events?.at(-1)?.event === "closed" ? s.events.at(-1).door : null;
  const available = Object.keys(entrances).filter(
    (letter) => !unavailable.includes(letter),
  );
  const suspended = available.length === 0;
  const alternatives = available.map(landmark).join("   /   ");
  const a = doors.rider,
    b = doors.driver;
  const mismatch = a && b && a !== b;
  const matched = a && a === b;
  const done = s.stage === "done";
  let title,
    detail,
    op = "",
    label = "";
  if (done) {
    title = "Pickup complete";
    detail = "You met at " + landmark(a) + ". End the preview to clear the timeline.";
  } else if (closure) {
    title = unavailable.includes(closure)
      ? "Entrance " + closure + " closed"
      : "Choose again";
    detail =
      "No active arrival. " +
      (driver ? "Stay parked." : "Wait inside.") +
      " Agree on a door.";
  } else if (mismatch) {
    title = "Different entrances";
    detail = driver
      ? "Parking blocked. Check the rider’s door."
      : "Parking blocked. Switch to driver to match doors.";
  } else if (!matched) {
    title = doors[role]
      ? "Waiting for " + (driver ? "rider" : "driver")
      : "Choose your entrance";
    detail =
      a || b
        ? (a ? "Rider" : "Driver") +
          " chose " +
          landmark(a || b) +
          ". " + (doors[role] ? "Switch roles above." : "Choose your door.")
        : "Pick a landmark, then switch roles above.";
  } else if (s.stage === "parked") {
    title = driver
      ? s.delivered
        ? "Rider view opened"
        : "Arrival sent"
      : "Driver parked at " + a;
    detail = driver
      ? s.delivered
        ? "Preview delivered at " +
          landmark(a) +
          ". Awaiting the rider’s reply."
        : "Reported parking at " + landmark(a) + ". View rider to see the report."
      : "Your driver reported parking at the " +
        describe(a).toLowerCase() +
        ". Respond when ready.";
    if (!driver) {
      op = "ack";
      label = "I’m heading to door " + a;
    }
  } else if (s.stage === "ack") {
    title = driver
      ? "Rider on the way"
      : s.delivered
        ? "Driver notified"
        : "Response sent";
    detail =
      "Meeting point " +
      landmark(a) +
      ". " +
      (driver ? "Stay parked." : "Confirm once you’re together.");
    if (!driver) {
      op = "finish";
      label = "We’re together";
    }
  } else {
    title = driver ? "Same door confirmed" : "Wait inside";
    detail = driver
      ? "Confirm only when parked at " + landmark(a) + "."
      : "You both chose " +
        landmark(a) +
        ". View driver to confirm parking.";
    if (driver) {
      op = "park";
      label = "I’m parked at door " + a;
    }
  }

  const key = [s.version,role,unavailable.join("")].join(":");
  if (key !== previous) {
    previous = key;
    const focus = document.activeElement.id;
    const focused = main.contains(document.activeElement);

    const expanded = $("#history")?.open ?? false;
    const peer = driver ? a : b;
    const step = s.events?.at(-1)?.event;
    const reason = ["lost", "expired", "restart", "cancelled"].includes(step)
      ? descriptions[step]
      : "";

    const connected = done ? "Finished" : "Preview only";
    const mismatchView = mismatch && !done;
    const route = (side, letter) =>
      `<div class="stop ${side}"><b>${letter}</b><div><small>${side}</small><span>${describe(letter)}</span></div></div>`;
    const dock = op || (driver && mismatchView);
    const showAlternatives =
      closure && !suspended && !done;
    const toggleMap = !done;
    main.innerHTML = `<section class="trip ${listMode && toggleMap ? "listMode" : ""} paired ${driver ? "driving" : "riding"} ${dock ? "hasAction" : ""}">
    <div class="bar"><div><small>PINEVIEW CANCER CENTRE</small><h2>${driver ? "Driver" : "Rider"} pickup</h2></div><div class="connection"><b>${connected}</b><span id="time"></span></div></div>
    ${driver ? '<p class="parkOnly">Parked only · Put phone away to drive.</p>' : ""}
    ${progress(s, matched)}
    ${unavailable.length && !suspended && !unavailable.includes(closure) ? `<p class="closure">Out of service · ${unavailable.map((x) => x + " " + names[x]).join(" / ")}</p>` : ""}
    <div class="spread">
    <div class="controls">
    <article class="signal ${mismatchView ? "warn" : done || s.stage !== "waiting" ? "good" : ""}">
    <div class="message"><h1 tabindex="-1" id="status">${title}</h1>
    ${mismatchView ? `<div class="compare">${route("rider", a)}<i aria-hidden="true">≠</i>${route("driver", b)}</div>` : ""}
    <p>${detail}</p>
    ${showAlternatives ? `<p class="alternatives"><b>Open now</b> ${alternatives}</p>` : ""}</div>
    ${reason && !closure ? `<p class="reason">${reason}. Confirm parking again.</p>` : ""}
    ${dock ? `<div class="actionDock"><small>${driver ? "Parked use only" : "Rider · " + names[a]}</small>` : ""}
    ${driver && mismatchView ? `<button class="primary" id="match" data-op="door" data-door="${peer}">Switch to ${landmark(peer)}</button>` : ""}
    ${op ? `<button class="primary" id="${op === "finish" ? "finish" : "action"}" data-op="${op}">${label}</button>` : ""}
    ${dock ? "</div>" : ""}
    ${!done && s.stage !== "waiting" ? '<div class="count"><p id="fresh"></p><button id="reset" data-op="reset">Cancel arrival</button></div>' : ""}
    </article>
    ${
      done
        ? ""
        : `<div class="choices"><h2>Your entrance</h2>
    ${Object.entries(names)
      .map(
        ([letter, name]) =>
          `<button id="door${letter}" ${unavailable.includes(letter) ? "disabled" : ""} data-op="door" data-door="${letter}" aria-pressed="${doors[role] === letter}"><strong>${letter}</strong><div>${name}<small>${describe(letter)}</small></div><span>${unavailable.includes(letter) ? "Closed" : peer === letter ? (driver ? "Rider" : "Driver") : ""}${doors[role] === letter ? " ✓" : ""}</span></button>`,
      )
      .join("")}
    <p>${driver ? "Use only while parked. " : ""}Changing doors clears arrival.</p></div>`
    }
    </div>
    <aside><figure><div class="atlasHead"><b>Pickup loop <small>· No GPS</small></b>${toggleMap ? `<button id="mapMode" aria-controls="diagram" aria-expanded="${!listMode}">${listMode ? "Show map" : "Large text list"}</button>` : "<small>PINEVIEW / 01</small>"}</div><div id="diagram" ${toggleMap && listMode ? "hidden" : ""}>${atlas(doors, role, !done, unavailable)}<figcaption>${done ? "Fictional map" : "Select A, B or C on the map"} · No live tracking</figcaption></div></figure>
    <details id="history" ${expanded ? "open" : ""}><summary id="log">Pickup timeline</summary><ol>${trail(s.events)}</ol></details>

    </aside></div>
    <button id="end" data-op="end">End preview</button>
    </section>`;
    placeFigure();
    if ($("#mapMode"))
      $("#mapMode").onclick = () => {
        listMode = !listMode;
        $(".trip").classList.toggle("listMode", listMode);
        $("#diagram").hidden = listMode;
        $("#mapMode").setAttribute("aria-expanded", String(!listMode));
        $("#mapMode").textContent = listMode ? "Show map" : "Large text list";
        $("#announce").textContent = listMode
          ? "Map hidden. Large entrance list available."
          : "Map visible. The entrance list is also available.";
      };
    $("#announce").textContent =
      title +
      ". " +
      (mismatchView
        ? "Rider " + landmark(a) + ", driver " + landmark(b) + ". "
        : "") +
      detail +
      (showAlternatives ? " Open entrances " + alternatives + "." : "") +
      (unavailable.length
        ? " Closed: " + unavailable.join(", ")
        : "");
    if (
      (focus === "action" && !$("#action")) ||
      document.getElementById(focus)?.disabled
    )
      $("#status").focus();
    else if (focused) {
      const target = document.getElementById(focus);
      if (target) target.focus({ preventScroll: true });
      else $("#status").focus();
    }
  }
  const elapsed = Date.now() - last;
  const clock = (ms) => {
    const sec = Math.max(0, Math.ceil((ms - elapsed) / 1000));
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  };

  $("#time").textContent = clock(s.remaining) + " left";
  if ($("#fresh"))
    $("#fresh").textContent =
      "Expires in " + Math.max(0, Math.ceil((s.fresh - elapsed) / 1000)) + "s";
}

main.onkeydown = (e) => {
  const pin = e.target.closest(".mapPin");
  if (pin && ["Enter", " "].includes(e.key)) {
    e.preventDefault();
    pin.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }
};
main.onclick = async (e) => {
  const button = e.target.closest("[data-op]");
  if (!button) return;
  const op = button.dataset.op;

  if (!current()) return;
  const {role} = session;
  const {stage,doors} = state;
  const door = button.dataset.door;
  if (op === "end") return home("Preview cleared.");
  if (stage === "done") return;
  if (op === "door") {
    if (button.getAttribute("aria-pressed") === "true") return;
    const active = ["parked", "ack"].includes(state.stage);
    if (
      (active || button.id === "match") &&
      !confirm(
        "Choose " +
          names[button.dataset.door] +
          "? " +
          (active
            ? "This cancels the arrival for both people. Check with each other before meeting."
            : "This changes your selection only. Report arrival separately once parked there."),
      )
    )
      return;
  }
  if (
    op === "finish" &&
    !confirm("Are you physically together? Confirm to finish this pickup.")
  )
    return;

  if (!current()) return;
  if (op === "door" && entrances[door] && !state.unavailable.includes(door)) {
    doors[role] = door;
    record(role, "door", door);
  } else if (op === "reset") record(role,"cancelled");
  else if (doors.rider && doors.rider === doors.driver) {
    if (op === "park" && stage === "waiting" && role === "driver")
      record(role,"park",doors.rider,"parked");
    if (op === "ack" && stage === "parked" && role === "rider")
      record(role,"ack",doors.rider,"ack");
    if (op === "finish" && stage === "ack" && role === "rider") {
      record(role,"finish",doors.rider,"done");
      state.until = Math.min(state.until,Date.now()+120000);
    }
  }
  show(true);
};
home();
