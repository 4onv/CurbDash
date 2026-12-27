const $ = (selector) => document.querySelector(selector);
const main = $("main");
const error = $("#error");
$("#help").onclick = () => $("dialog").showModal();
const names = { A: "Main lobby", B: "East atrium", C: "Garden wing" };
let incoming = location.hash.slice(1).toUpperCase();
const valid = (id) => /^[A-F0-9]{10}$/.test(id);
let session = incoming ? null : JSON.parse(sessionStorage.getItem("pickup"));
let pending = null;
let state,
  busy = false,
  last = 0,
  previous = "",
  offline = true;
function home(message = "") {
  main.innerHTML = `<section class="hero">
  <div class="intro"><small>WINTER PICKUP</small>
  <h1>Wait inside.<br><em>Meet at the curb.</em></h1>
  <p>After a cancer centre visit, agree on a door and get a signal when your driver has parked.</p></div>
  <img src="winter.svg" alt=""></section>
  <section class="start">
  <article><small>01 &nbsp; RIDER</small><h2>Getting picked up?</h2>
  <button class="primary" data-op="create">Start a pickup <span>→</span></button></article>
  <article><small>02 &nbsp; DRIVER</small><h2>Have a code?</h2>
  <form id="join"><input aria-label="Pickup code" autocomplete="off" placeholder="Pickup code" maxlength="11" required value="${valid(incoming) ? incoming : ""}"><button>Join</button></form></article>
  </section>`;
  error.textContent = message;
  $("#join").onsubmit = (e) => {
    e.preventDefault();
    const id = $("input").value.replace(/\s/g, "").toUpperCase();
    if (!valid(id))
      error.textContent = "Enter all 10 characters of the pickup code.";
    else send("join", { id });
  };
  if (incoming) $("input").focus();
}

function render() {
  if (!session) return;
  const { role, id } = session;
  const driver = role === "driver";
  const s = state || {};
  const doors = s.doors || {};
  const a = doors.rider,
    b = doors.driver;
  const mismatch = a && b && a !== b;
  const matched = a && a === b;
  const stale = offline || !state;
  const done = s.stage === "done";
  const blocked = stale || !s.online;
  let title,
    detail,
    op = "",
    label = "";
  if (stale) {
    title = state ? "Connection lost" : "Connecting…";
    detail = "Pickup status unavailable. Check with each other directly.";
  } else if (done) {
    title = "Pickup complete";
    detail = "You met at " + names[a] + ". You can close this room now.";
  } else if (!s.paired) {
    title = "Invite your driver";
    detail = "Share this one-use code and choose your entrance below.";
  } else if (!s.online) {
    title = driver ? "Rider disconnected" : "Driver disconnected";
    detail =
      "Arrival unconfirmed. Wait for both screens to reconnect or call each other.";
  } else if (mismatch) {
    title = "Different entrances";
    detail =
      "Rider at " +
      a +
      " · Driver at " +
      b +
      ". Agree on the same door before confirming arrival.";
  } else if (!matched) {
    title = doors[role] ? "Waiting for the other door" : "Choose your entrance";
    detail = "Both people need to pick the same door.";
  } else if (s.stage === "parked") {
    title = driver ? "Arrival sent" : "Driver parked at " + a;
    detail = driver
      ? "Waiting for the rider to acknowledge."
      : "Your driver confirmed " + names[a] + ". Respond when ready.";
    if (!driver) {
      op = "ack";
      label = "I’m heading to door " + a;
    }
  } else if (s.stage === "ack") {
    title = driver ? "Rider on the way" : "Driver notified";
    detail =
      "Meet at " +
      names[a] +
      ". " +
      (driver ? "Stay parked." : "Confirm once you’re together.");
    if (!driver) {
      op = "finish";
      label = "We’re together";
    }
  } else {
    title = driver ? "Same door confirmed" : "Wait inside";
    detail = driver
      ? "Confirm only when parked at " + names[a] + "."
      : "You both chose " +
        names[a] +
        ". Your driver hasn’t confirmed parking.";
    if (driver) {
      op = "park";
      label = "I’m parked at door " + a;
    }
  }
  const key = [stale, s.version, s.online, role].join(":");
  if (key !== previous) {
    previous = key;
    const focus = document.activeElement.id;
    main.innerHTML = `<section class="room">
    <div class="bar"><small>${driver ? "DRIVER" : "RIDER"} · ${stale ? "OFFLINE" : s.online ? "BOTH LIVE" : s.paired ? "PEER OFFLINE" : "UNPAIRED"}</small><span id="time"></span></div>
    <article class="signal ${stale || (!done && (mismatch || (s.paired && !s.online))) ? "warn" : done || s.stage !== "waiting" ? "good" : ""}">
    <div class="message"><h1>${title}</h1><p>${detail}</p></div>
    ${!stale && !s.paired ? `<b id="code">${id}</b><div class="pair"><button data-op="copy">Copy link</button><a href="#${id}" target="_blank" rel="noopener">Open driver tab ↗</a></div>` : ""}
    ${op ? `<button class="primary" data-op="${op}">${label}</button>` : ""}
    ${!blocked && !done && s.stage !== "waiting" ? '<button data-op="reset">Cancel arrival</button><p id="fresh"></p>' : ""}
    </article>
    ${
      done || stale
        ? ""
        : `<article class="choices"><small>PINEVIEW CANCER CENTRE</small><h2>Your entrance</h2>
    ${Object.entries(names)
      .map(
        ([letter, name]) =>
          `<button id="door${letter}" data-op="door" data-door="${letter}" aria-pressed="${doors[role] === letter}"><strong>${letter}</strong>${name}<span>${doors[driver ? "rider" : "driver"] === letter ? (driver ? "Rider" : "Driver") : ""}${doors[role] === letter ? " ✓" : ""}</span></button>`,
      )
      .join("")}
    <p>${driver ? "Use only while parked. " : ""}Changing doors clears arrival.</p></article>`
    }
    <button data-op="end">${done ? "Close room" : "End for both"}</button>
    ${stale ? '<button data-op="leave">Leave this tab</button>' : ""}
    </section>`;
    $("#announce").textContent = title + ". " + detail;
    if (focus) document.getElementById(focus)?.focus();
  }
  const elapsed = Date.now() - last;
  $("#time").textContent = stale
    ? "Retrying…"
    : Math.max(1, Math.ceil((s.remaining - elapsed) / 60000)) + " min left";
  if ($("#fresh"))
    $("#fresh").textContent =
      "Reconfirm after " +
      Math.max(0, Math.ceil((s.fresh - elapsed) / 1000)) +
      "s";
}

function leave(message) {
  sessionStorage.removeItem("pickup");
  history.replaceState(null, "", "/");
  incoming = "";
  session = state = null;
  previous = "";
  home(message);
}
async function send(action, extra = {}) {
  if (busy) {
    if (action !== "poll" && session && !pending)
      pending = { action, extra, version: state?.version, key: session.key };
    return;
  }
  busy = true;
  if (action !== "poll") error.textContent = "";
  const start = Date.now();
  try {
    const response = await fetch("/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        ...session,
        version: state?.version,
        ...extra,
      }),
      signal: AbortSignal.timeout(3500),
    });
    if (response.status === 410 || response.status === 403) {
      if (session) leave("This room has ended or expired.");
      else error.textContent = "Room not found or expired. Check the code.";
      return;
    }
    if (response.status === 409) {
      error.textContent = session
        ? "Pickup changed. Check the latest status."
        : "This driver code has already been used.";
      if (session) offline = true;
      return;
    }
    if (!response.ok) throw Error();
    const data = await response.json();
    if (action === "end") return leave("Room closed for both people.");
    if (action === "create" || action === "join") {
      session = data;
      sessionStorage.setItem("pickup", JSON.stringify(data));
      history.replaceState(null, "", "/");
      setTimeout(() => send("poll"), 0);
    } else {
      if (offline) error.textContent = "";
      state = data;
      last = start;
      offline = !navigator.onLine;
    }
  } catch {
    offline = true;
    if (!session)
      error.textContent =
        "Could not connect. Check your network and try again.";
    else if (action !== "poll")
      error.textContent =
        "Update unconfirmed. Check status after reconnecting.";
  } finally {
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
main.onclick = async (e) => {
  const button = e.target.closest("[data-op]");
  if (!button) return;
  const op = button.dataset.op;
  if (op === "copy") {
    try {
      await navigator.clipboard.writeText(location.origin + "/#" + session.id);
      button.textContent = "Copied ✓";
    } catch {
      error.textContent = "Copy the room code above instead.";
    }
  } else if (op === "leave")
    leave("Left this tab. Room expires automatically.");
  else if (
    op === "end" &&
    state?.stage !== "done" &&
    !confirm("End this pickup for both people?")
  )
    return;
  else if (op !== "door" || button.getAttribute("aria-pressed") !== "true")
    send(op, { door: button.dataset.door });
};
window.onoffline = () => {
  offline = true;
  render();
};
window.ononline = () => session && send("poll");
function check() {
  if (!session) return;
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
});
setInterval(check, 1000);
if (session) check();
else home();
