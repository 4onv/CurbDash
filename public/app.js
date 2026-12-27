import { atlas, progress, descriptions, trail } from "./atlas.js";
import { entrances } from "./landmarks.js";
const locked = document.body.hasAttribute("data-restricted");
const names = Object.fromEntries(
  Object.entries(entrances).map(([key, value]) => [key, value.name]),
);
const describe = (letter) => entrances[letter].landmark;
let resumeAt = 0;
let listMode = false;
const landmark = (letter) => letter + " · " + describe(letter);
const $ = (selector) => document.querySelector(selector);
const main = $("main");
const error = $("#error");
$("#help").onclick = () => $("dialog").showModal();

let incoming = location.hash.slice(1).toLowerCase();
const valid = (id) => /^[a-f0-9]{32}$/.test(id);
let session = null,
  deadline = 0,
  failed = false,
  resume = null;
const storageKey = "pickup-v2";
function keep(record) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(record));
  } catch {
    error.textContent = "Storage unavailable. Refreshing will lose this room.";
  }
}
function forget() {
  try {
    sessionStorage.removeItem(storageKey);
  } catch {}
}
try {
  const saved = JSON.parse(sessionStorage.getItem(storageKey));
  if (saved?.until && saved.until <= Date.now()) forget();
  else if (
    saved?.opening &&
    ["join", "create"].includes(saved.opening.action) &&
    /^[a-f0-9]{64}$/.test(saved.opening.key) &&
    (saved.opening.action === "create" || valid(saved.opening.id))
  )
    resume = saved.opening;
  else if (
    valid(saved?.id) &&
    /^[a-f0-9]{64}$/.test(saved?.key) &&
    ["rider", "driver"].includes(saved.role)
  ) {
    session = { id: saved.id, key: saved.key, role: saved.role };
    deadline = saved.until || 0;
  }
} catch {
  /* Storage can be disabled. Keep the current tab usable. */
}
let pending = null,
  starting = null;
function randomHex(bytes) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
function ignoreInvite() {
  history.replaceState(null, "", "/");
  incoming = "";
  error.textContent =
    "This tab already has a pickup. Open a different invitation in a new tab.";
}
if (incoming) {
  if (session || resume) ignoreInvite();
  else history.replaceState(null, "", "/");
}
window.addEventListener("hashchange", () => {
  if (!location.hash) return;
  if (session || busy) ignoreInvite();
  else {
    incoming = location.hash.slice(1).toLowerCase();
    history.replaceState(null, "", "/");
    home();
  }
});

let state,
  busy = false,
  last = 0,
  previous = "",
  offline = true;
// Keep a single live alert next to whichever entry form needs attention.
function resetAlert() {
  for (const input of main.querySelectorAll('[aria-describedby="error"]')) {
    input.removeAttribute("aria-describedby");
    input.removeAttribute("aria-invalid");
  }
  if (main.contains(error)) main.before(error);
  error.textContent = "";
}
function entryAlert(action, message, invalid = true) {
  resetAlert();
  const field = $(action === "join" ? "#join input" : "#pass");
  if (field) {
    if (action === "join") $("#join").before(error);
    else field.after(error);
    field.setAttribute("aria-describedby", "error");
    if (invalid) field.setAttribute("aria-invalid", "true");
    field.focus({ preventScroll: true });
  }
  error.textContent = message;
  error.scrollIntoView({ block: "center" });
}
function home(message = "") {
  resetAlert();
  main.innerHTML = `<section class="hero">
  <div class="intro"><small class="line"><b>01</b>PINEVIEW &nbsp; / &nbsp; WINTER PICKUP</small>
  <h1>Wait inside.<br><em>Meet at the curb.</em></h1>
  <p>Meet at the same door after a cancer centre visit. Wait indoors until your driver confirms they’ve parked.</p></div>
  <img src="winter.svg" alt="A car at the clock tower entrance on a snowy day"></section>
  <div class="way"><span>Pair privately</span><span>Match doors</span><span>Confirm arrival</span></div>
  <section class="start">
  <article><small>01 &nbsp; / &nbsp; RIDER</small><h2>I’m waiting inside</h2>
  <form id="create">${locked ? `<label for="pass">Single-use rider pass</label><input id="pass" type="password" placeholder="Paste your 32-character pass" required minlength="32" maxlength="32" autocomplete="off" spellcheck="false"><p>A private pass opens one room. Drivers use the invitation instead.</p>` : ""}<button class="primary" type="submit" id="start">Start a pickup <span>→</span></button></form></article>
  <article><small>02 &nbsp; / &nbsp; DRIVER · PARKED ONLY</small><h2>I’m picking up</h2>
  <form id="join"><input aria-label="Pickup code" autocomplete="off" placeholder="Link or code" maxlength="512" required value="${valid(incoming) ? incoming : ""}"><button>Join</button></form></article>
  </section>
  <div class="ownership"><b>Two people. Twenty minutes.</b> Either person can erase a verified pickup. No sign-in or tracking.</div>`;
  error.textContent = message;
  if (message) {
    error.tabIndex = -1;
    error.focus();
  }
  $(".start").oninput = () => {
    if (main.contains(error)) resetAlert();
  };
  $("#create").onsubmit = (e) => {
    e.preventDefault();
    const pass = $("#pass")?.value.trim().toLowerCase();
    if (locked && !valid(pass)) {
      entryAlert("create", "Enter the 32 characters from your rider pass.");
      return;
    }
    send("create", { pass });
  };
  $("#join").onsubmit = (e) => {
    e.preventDefault();
    const id = $("#join input")
      .value.split("#")
      .at(-1)
      .replace(/\s/g, "")
      .toLowerCase();
    if (!valid(id))
      entryAlert("join", "Enter all 32 characters of the pickup code.");
    else send("join", { id });
  };
  if (incoming) {
    $(".start").classList.add("invited");
    $(".hero").hidden = true;
    $(".way").hidden = true;
    $(".start article:last-child").insertAdjacentHTML(
      "beforeend",
      '<p class="invite-note">Join the fictional Pineview pickup as the driver. Use only while parked.</p><button data-op="cancelInvite">Back to start</button>',
    );
    $("#join input").focus();
    $("#join input").select();
    if (!valid(incoming))
      entryAlert("join", "This invitation is incomplete. Ask for another link.");
  }
}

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
  const { role, id } = session;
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
  const stale = offline || !state;
  const done = s.stage === "done";
  const restricted = !!s.challenge;
  const expiredLink = !s.invite && !s.pending && !s.paired && !restricted;
  const waitForPin = !stale && s.pending && !driver;
  const blocked = stale || !s.online;
  let title,
    detail,
    op = "",
    label = "";
  if (stale) {
    title =
      Date.now() < resumeAt
        ? "Updates paused"
        : state || failed
          ? "Connection lost"
          : "Connecting…";
    detail =
      Date.now() < resumeAt
        ? "The request limit was reached. Retrying automatically."
        : driver
          ? "Pickup status unavailable. Stay parked and check directly."
          : "Pickup status unavailable. Wait inside and check with your driver when parked.";
  } else if (done) {
    title = "Pickup complete";
    detail =
      "The rider confirmed pickup at " +
      names[a] +
      ". Delete the room to erase its timeline for both people.";
  } else if (restricted) {
    title = "Your pairing number";
    detail =
      "While parked, read these digits to the rider on a trusted call. Ignore requests from anyone else.";
  } else if (waitForPin) {
    title = "Check your driver";
    detail =
      "When your driver is parked, call their usual number. Enter the six digits they read to you, never a number from an unexpected message.";
  } else if (expiredLink) {
    title = "Invitation expired";
    detail = "Your room is still open. Issue a new invitation to continue.";
  } else if (!s.paired) {
    title = "Invite your driver";
    detail =
      "Send the link privately to your parked driver. To try both roles here, open the driver tab in a second window.";
  } else if (!s.online) {
    title = driver ? "Rider disconnected" : "Driver disconnected";
    detail =
      "Arrival unconfirmed. Wait for both screens to reconnect. Check directly only when the driver is parked.";
  } else if (suspended) {
    title = "All entrances closed";
    detail = driver
      ? "Stay parked. Check directly with the rider."
      : "Wait inside. Check directly with your driver when parked.";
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
      : "Wait inside. Parking is blocked until doors match.";
  } else if (!matched) {
    title = doors[role]
      ? "Waiting for " + (driver ? "rider" : "driver")
      : "Choose your entrance";
    detail =
      a || b
        ? (a ? "Rider" : "Driver") +
          " chose " +
          landmark(a || b) +
          ". No parking report yet."
        : "Both people need to pick the same door.";
  } else if (s.stage === "parked") {
    title = driver
      ? s.delivered
        ? "On rider’s screen"
        : "Arrival sent"
      : "Driver parked at " + a;
    detail = driver
      ? s.delivered
        ? "Delivery confirmed at " +
          landmark(a) +
          ". Awaiting the rider’s reply."
        : "Reported parking at " + landmark(a) + ". Awaiting device receipt."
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
        ". Your driver hasn’t confirmed parking.";
    if (driver) {
      op = "park";
      label = "I’m parked at door " + a;
    }
  }
  const key = [
    stale,
    Date.now() < resumeAt,
    failed,
    s.version,
    s.online,
    s.delivered,
    role,
    restricted,
    unavailable.join(""),
    expiredLink,
  ].join(":");
  if (key !== previous) {
    previous = key;
    const digits = $("#digits")?.value;
    const samePrompt =
      !!digits && waitForPin && $("#digits").dataset.rev === String(s.version);
    const focus = document.activeElement.id;
    const focused = main.contains(document.activeElement);
    const privacy = $("#privacy")?.open ?? false;
    const expanded = $("#history")?.open ?? false;
    const peer = driver ? a : b;
    const step = s.events?.at(-1)?.event;
    const reason = ["lost", "expired", "restart", "cancelled"].includes(step)
      ? descriptions[step]
      : "";
    const connected = stale
      ? "Sync paused"
      : done
        ? "Finished"
        : s.online
          ? "Both connected"
          : s.paired
            ? "Peer offline"
            : "Pairing";
    const mismatchView = !blocked && mismatch && !done;
    const route = (side, letter) =>
      `<div class="stop ${side}"><b>${letter}</b><div><small>${side}</small><span>${describe(letter)}</span></div></div>`;
    const dock = op || (driver && mismatchView);
    const showAlternatives =
      closure && !suspended && s.paired && !stale && !done;
    const toggleMap = !done && s.paired && !stale;
    main.innerHTML = `<section class="trip ${listMode && toggleMap ? "listMode" : ""} ${s.paired && !stale ? "paired" : ""} ${driver ? "driving" : "riding"} ${dock ? "hasAction" : ""}">
    <div class="bar"><div><small>PINEVIEW CANCER CENTRE</small><h2>${driver ? "Driver" : "Rider"} pickup</h2></div><div class="connection"><b>${connected}</b><span id="time"></span></div></div>
    ${driver ? '<p class="parkOnly">Parked only · Put phone away to drive.</p>' : ""}
    ${!stale && !restricted ? progress(s, matched) : ""}
    ${!stale && !restricted && unavailable.length && !suspended && !unavailable.includes(closure) ? `<p class="closure">Out of service · ${unavailable.map((x) => x + " " + names[x]).join(" / ")}</p>` : ""}
    <div class="spread ${restricted || stale ? "compact" : ""}">
    <div class="controls">
    <article class="signal ${stale || (!done && (mismatch || (s.paired && !s.online))) ? "warn" : done || s.stage !== "waiting" ? "good" : ""}">
    <div class="message"><h1 tabindex="-1" id="status">${title}</h1>
    ${mismatchView ? `<div class="compare">${route("rider", a)}<i aria-hidden="true">≠</i>${route("driver", b)}</div>` : ""}
    <p>${detail}</p>
    ${showAlternatives ? `<p class="alternatives"><b>Open now</b> ${alternatives}</p>` : ""}</div>
    ${!stale && reason && s.online && !closure ? `<p class="reason">${reason}. Confirm parking again.</p>` : ""}
    ${
      !stale && s.invite
        ? `<div class="pair"><button id="copy" data-op="copy">Copy link</button><a href="#${s.invite}" target="_blank" rel="noopener">Open driver tab ↗</a></div>
    <details><summary id="showCode">Use a code instead</summary><b id="code">${s.invite}</b></details>`
        : ""
    }
    ${waitForPin ? `<form id="verify"><input aria-label="Driver pairing number" id="digits" data-rev="${s.version}" inputmode="numeric" pattern="[0-9]{6}" autocomplete="off" required maxlength="6" placeholder="6 digits"><button class="primary">Verify driver</button></form><p role="alert" id="pinError"></p>` : ""}
    ${restricted && !stale ? `<b id="pin" role="img" aria-label="Pairing digits ${s.challenge.split("").join(" ")}">${s.challenge}</b>` : ""}
    ${!stale && !s.paired && !restricted ? `<div class="renew"><span id="linkClock"></span><button data-op="rotate" id="rotate">${waitForPin ? "Reject & replace" : expiredLink ? "New invitation" : "Replace link"}</button></div>` : ""}
    ${dock ? `<div class="actionDock"><small>${driver ? "Parked use only" : "Rider · " + names[a]}</small>` : ""}
    ${driver && mismatchView ? `<button class="primary" id="match" data-op="door" data-door="${peer}">Switch to ${landmark(peer)}</button>` : ""}
    ${op ? `<button class="primary" id="${op === "finish" ? "finish" : "action"}" data-op="${op}">${label}</button>` : ""}
    ${dock ? "</div>" : ""}
    ${!blocked && !done && s.stage !== "waiting" ? '<div class="count"><p id="fresh"></p><button id="reset" data-op="reset">Cancel arrival</button></div>' : ""}
    ${
      stale
        ? '<button data-op="poll" id="retry">Check connection</button><details class="fallback"><summary>Offline landmark guide</summary><p>Fictional map only. No current selections or arrival information.</p><ul>' +
          Object.entries(names)
            .map(
              ([letter, name]) =>
                "<li>" +
                letter +
                " · " +
                name +
                " · " +
                describe(letter) +
                "</li>",
            )
            .join("") +
          "</ul></details>"
        : ""
    }
    </article>
    ${
      done || stale || restricted || waitForPin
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
    <aside>${
      stale || restricted
        ? ""
        : `<figure><div class="atlasHead"><b>Pickup loop <small>· No GPS</small></b>${toggleMap ? `<button id="mapMode" aria-controls="diagram" aria-expanded="${!listMode}">${listMode ? "Show map" : "Large text list"}</button>` : "<small>PINEVIEW / 01</small>"}</div><div id="diagram" ${toggleMap && listMode ? "hidden" : ""}>${atlas(doors, role, !done && !waitForPin, unavailable)}<figcaption>${done || waitForPin ? "Fictional map" : "Select A, B or C on the map"} · No live tracking</figcaption></div></figure>
    <details id="history" ${expanded ? "open" : ""}><summary id="log">Pickup timeline</summary><ol>${trail(s.events)}</ol></details>
    <details id="privacy" ${privacy ? "open" : ""}><summary id="policy">Access & deletion</summary><p>The rider controls invitations. Both verified participants can end the room and erase the shared timeline. The server stores doors, roles and times until expiry. Your browser stores the access key for this tab. Closing the tab can lose access.</p>
    ${!driver && s.paired && !done ? '<button data-op="rotate" id="replace">Remove driver & replace link</button>' : ""}</details>`
    }</aside>
    </div>
    ${stale || restricted ? '<button data-op="leave">Forget access on this tab</button>' : '<button id="end" data-op="end">' + (done ? "Delete room for both" : "End for both") + "</button>"}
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
    if ($("#verify"))
      $("#verify").onsubmit = (e) => {
        e.preventDefault();
        send("approve", { pin: $("#digits").value });
      };
    if (samePrompt) $("#digits").value = digits;
    $("#announce").textContent =
      title +
      ". " +
      (mismatchView
        ? "Rider " + landmark(a) + ", driver " + landmark(b) + ". "
        : "") +
      detail +
      (showAlternatives ? " Open entrances " + alternatives + "." : "") +
      (unavailable.length && !stale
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
  $("#time").textContent =
    Date.now() < resumeAt
      ? "Retry in " + Math.ceil((resumeAt - Date.now()) / 1000) + "s"
      : stale
        ? "Retrying…"
        : (restricted ? "Code " : "Room ") + clock(s.remaining) + " left";
  if ($("#linkClock"))
    $("#linkClock").textContent = expiredLink
      ? "Link closed"
      : (s.pending ? "Code " : "Link ") + clock(s.linkRemaining) + " left";
  if ($("#fresh"))
    $("#fresh").textContent =
      "Expires in " + Math.max(0, Math.ceil((s.fresh - elapsed) / 1000)) + "s";
}

function leave(message) {
  listMode = false;
  forget();
  deadline = 0;
  failed = false;
  history.replaceState(null, "", "/");
  incoming = "";
  starting = session = state = null;
  previous = "";
  home(message);
}
async function send(action, extra = {}) {
  if (Date.now() < resumeAt) {
    if (action !== "poll")
      error.textContent = "Please wait for the request limit to reset.";
    return;
  }
  if (busy) {
    if (action !== "poll" && session && !pending)
      pending = { action, extra, version: state?.version, key: session.key };
    return;
  }
  busy = true;
  if (action !== "poll") resetAlert();
  const start = Date.now();
  if (!navigator.onLine) {
    busy = false;
    failed = true;
    offline = true;
    if (!session) entryAlert(action, "Offline. Reconnect and try again.", false);
    render();
    return;
  }
  const opening = action === "create" || action === "join";
  if (
    opening &&
    (!starting ||
      starting.action !== action ||
      starting.id !== extra.id ||
      starting.pass !== extra.pass)
  ) {
    starting = { action, id: extra.id, pass: extra.pass, key: randomHex(32) };
    keep({ opening: starting, until: Date.now() + 60000 });
  }
  const payload = opening
    ? starting
    : {
        action,
        ...session,
        version: state?.version,
        nonce: randomHex(16),
        received: !offline && !document.hidden ? state?.version : undefined,
        ...extra,
      };
  const original = session;
  try {
    const post = () =>
      fetch("/room", {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(2800),
      });
    // A dropped response may hide a successful write. Retry the identical
    // command once, without rebasing it onto a newer decision.
    let response;
    try {
      response = await post();
    } catch (err) {
      if (action === "poll" || !navigator.onLine || session !== original)
        throw err;
      offline = true;
      render();
      response = await post();
    }
    if (session !== original) return;
    if (response.status === 401) {
      forget();
      starting = null;
      if ($("#pass")) $("#pass").value = "";
      entryAlert(action, "Pass used or expired. Use a fresh rider pass.");
      return;
    }
    if ([403, 421].includes(response.status)) {
      offline = true;
      error.textContent =
        "This address is not allowed. Check the pickup site address.";
      return;
    }
    if (response.status === 429) {
      resumeAt =
        Date.now() +
        Math.max(1, Number(response.headers.get("Retry-After")) || 60) * 1000;
      offline = true;
      error.textContent = session
        ? "Updates paused by the server."
        : "Please wait " +
          Math.ceil((resumeAt - Date.now()) / 1000) +
          " seconds before trying again.";
      return;
    }
    if (response.status === 410) {
      if (!session) forget();
      if (session)
        leave(
          "This room has ended, expired or access was revoked. Ask the rider for a new link.",
        );
      else
        entryAlert(action, "Room not found, paired or expired. Ask for a fresh link.");
      return;
    }
    if (response.status === 422) {
      if ($("#pinError")) {
        $("#pinError").textContent =
          "Numbers don’t match. Check with your driver or replace the link.";
        $("#digits").setAttribute("aria-invalid", "true");
        $("#digits").setAttribute("aria-describedby", "pinError");
        $("#digits").oninput = (event) => {
          event.target.removeAttribute("aria-invalid");
          event.target.removeAttribute("aria-describedby");
          $("#pinError").textContent = "";
        };
        $("#digits").select();
      }
      return;
    }
    if (response.status === 409) {
      error.textContent = session
        ? "Pickup changed. Your action was not applied. Check the latest status."
        : "This driver code has already been used.";
      if (session) {
        error.tabIndex = -1;
        error.focus();
        offline = true;
        setTimeout(check, 0);
      }
      return;
    }
    if (!response.ok) throw Error();
    const data = await response.json();
    failed = false;
    if (session !== original) return;
    if (action === "end" && data.closed !== true) throw Error();
    if (session && action !== "end") {
      // A delayed snapshot cannot revive a closed entrance, erase a receipt
      // or replace the current session. Discard it without extending freshness.
      if (
        data.id !== session.id ||
        data.role !== session.role ||
        !Number.isSafeInteger(data.version) ||
        data.version < state?.version ||
        (data.version === state?.version && state?.delivered && !data.delivered)
      )
        return;
    }
    if (action === "end")
      return leave(
        "Room ended. Shared pickup history deleted for both people.",
      );
    if (action === "create" || action === "join") {
      session = { key: payload.key, role: data.role, id: data.id };
      starting = null;
      state = data;
      last = start;
      offline = !navigator.onLine || document.hidden;
      incoming = "";
      deadline = start + (data.recoveryFor ?? data.remaining);
      keep({ ...session, until: deadline });
      history.replaceState(null, "", "/");
      setTimeout(() => send("poll"), 0);
    } else {
      if (offline && !error.textContent.startsWith("Pickup changed"))
        error.textContent = "";
      if (
        !!data.challenge !== !!state?.challenge ||
        !deadline ||
        start + (data.recoveryFor ?? data.remaining) < deadline - 1000 ||
        !state
      ) {
        deadline = start + (data.recoveryFor ?? data.remaining);
        keep({ ...session, until: deadline });
      }
      state = data;
      last = start;
      offline = !navigator.onLine || document.hidden;
    }
  } catch {
    if (original !== session) return;
    failed = true;
    offline = true;
    if (!session)
      entryAlert(action, "Could not connect. Check your network and try again.", false);
    else if (action !== "poll")
      error.textContent =
        "Update unconfirmed. Check status after reconnecting.";
  } finally {
    if (
      state &&
      (Date.now() - last >= state.remaining ||
        (["parked", "ack"].includes(state.stage) &&
          Date.now() - last >= state.fresh))
    )
      offline = true;
    busy = false;
    render();
    // Never replay an intent against a changed pickup.
    const next = pending;
    pending = null;
    if (next && session?.key === next.key) {
      if (!offline && next.version === state?.version)
        send(next.action, next.extra);
      else
        error.textContent = "Pickup changed. Review the status and try again.";
    }
  }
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
  if (
    session &&
    !["poll", "leave", "copy"].includes(op) &&
    (offline || Date.now() - last >= 5000)
  ) {
    offline = true;
    check();
    error.textContent =
      "Checking connection. Review the latest status before trying again.";
    return;
  }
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
  if (
    op === "rotate" &&
    (state.pending || state.paired || state.invite) &&
    !confirm(
      "Replace this invitation? This removes the driver, clears the shared history and keeps your entrance.",
    )
  )
    return;
  if (op === "cancelInvite") {
    forget();
    incoming = "";
    home();
    return;
  }
  if (op === "copy") {
    try {
      await navigator.clipboard.writeText(
        location.origin + "/#" + state.invite,
      );
      button.textContent = "Copied ✓";
    } catch {
      const code = $("#code");
      if (code) {
        code.parentElement.open = true;
        $("#showCode").focus();
        error.textContent =
          "Clipboard unavailable. Select and copy the 32-character code.";
      }
    }
  } else if (op === "leave") {
    if (
      confirm(
        "Forget this tab’s access? You may not be able to rejoin. This will not delete the shared room or its history.",
      )
    )
      leave(
        "Access removed on this tab only. The room remains until deletion or expiry.",
      );
  } else {
    if (
      op === "end" &&
      !confirm(
        "End this pickup and delete the shared timeline for both people? This cannot be undone.",
      )
    )
      return;
    send(op, { door: button.dataset.door });
  }
};
window.onoffline = () => {
  offline = true;
  render();
};
window.ononline = () => session && send("poll");
function check() {
  if (!session || document.hidden) return;
  if (offline && deadline && Date.now() >= deadline && !busy) {
    leave(
      "Local access expired. The server enforces the pickup deadline independently.",
    );
    return;
  }
  if (
    Date.now() - last >= 5000 ||
    (state &&
      (Date.now() - last >= state.remaining ||
        (["parked", "ack"].includes(state.stage) &&
          Date.now() - last >= state.fresh)))
  )
    offline = true;
  render();
  send("poll");
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) check();
  else if (session) {
    // Do not renew presence for an unattended, hidden tab.
    offline = true;
    render();
  }
});
window.addEventListener("pageshow", (event) => {
  if (event.persisted && session) {
    offline = true;
    check();
  }
});
setInterval(check, 1000);
if (session) check();
else {
  home();
  if (resume) {
    starting = resume;
    send(resume.action, { id: resume.id, pass: resume.pass });
  }
}

if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/offline.js").catch(() => {
    // Live sync still works over an ordinary HTTP demo connection.
  });
