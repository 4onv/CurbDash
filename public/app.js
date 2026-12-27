const $ = (selector) => document.querySelector(selector);
const main = $("main");
const error = $("#error");
$("#help").onclick = () => $("dialog").showModal();
const names = { A: "Main lobby", B: "East atrium", C: "Garden wing" };
let incoming = location.hash.slice(1).toLowerCase();
const valid = (id) => /^[a-f0-9]{32}$/.test(id);
let session = null;
try {
  const saved = JSON.parse(sessionStorage.getItem("pickup-v2"));
  if (
    !incoming &&
    valid(saved?.id) &&
    /^[a-f0-9]{64}$/.test(saved?.key) &&
    ["rider", "driver"].includes(saved.role)
  )
    session = saved;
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
if (incoming) history.replaceState(null, "", "/");
window.addEventListener("hashchange", () => {
  if (location.hash && !session) location.reload();
});

let state,
  busy = false,
  last = 0,
  previous = "",
  offline = true;
function home(message = "") {
  main.innerHTML = `<section class="hero">
  <div class="intro"><small class="line">PINEVIEW &nbsp; / &nbsp; WINTER PICKUP</small>
  <h1>Wait inside.<br><em>Meet at the curb.</em></h1>
  <p>After a cancer centre visit, agree on a door and get a signal when your driver has parked.</p></div>
  <img src="winter.svg" alt=""></section>
  <div class="way"><span>Pair up</span><span>Match doors</span><span>Confirm arrival</span></div>
  <section class="start">
  <article><small>RIDER &nbsp; / &nbsp; WAITING INSIDE</small><h2>Getting picked up?</h2>
  <button class="primary" data-op="create">Start a pickup <span>→</span></button></article>
  <article><small>DRIVER &nbsp; / &nbsp; PARKED ONLY</small><h2>Have a code?</h2>
  <form id="join"><input aria-label="Pickup code" autocomplete="off" placeholder="Pickup code" maxlength="64" required value="${valid(incoming) ? incoming : ""}"><button>Join</button></form></article>
  </section>`;
  error.textContent = message;
  if (message) $("#announce").textContent = message;
  $("#join").onsubmit = (e) => {
    e.preventDefault();
    const id = $("input").value.replace(/\s/g, "").toLowerCase();
    if (!valid(id))
      error.textContent = "Enter all 32 characters of the pickup code.";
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
    $("input").focus();
    $("input").select();
    if (!valid(incoming))
      error.textContent =
        "This invitation is incomplete. Ask for another link.";
  }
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
    detail =
      "The rider confirmed pickup at " +
      names[a] +
      ". Close the room to erase its timeline.";
  } else if (!s.paired) {
    title = "Invite your driver";
    detail =
      "Send a private link to one driver. Choose your door while you wait.";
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
    title = doors[role]
      ? "Waiting for " + (driver ? "rider" : "driver")
      : "Choose your entrance";
    detail = "Both people need to pick the same door.";
  } else if (s.stage === "parked") {
    title = driver
      ? s.delivered
        ? "On rider’s screen"
        : "Arrival sent"
      : "Driver parked at " + a;
    detail = driver
      ? s.delivered
        ? "Device confirmed delivery. Waiting for the rider to respond."
        : "Waiting for the rider’s device to confirm delivery."
      : "Your driver confirmed " + names[a] + ". Respond when ready.";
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
  const key = [stale, s.version, s.online, s.delivered, role].join(":");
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
    const connected = stale
      ? "Sync paused"
      : done
        ? "Finished"
        : s.online
          ? "Both connected"
          : s.paired
            ? "Peer offline"
            : "Pairing";
    main.innerHTML = `<section class="trip">
    <div class="bar"><div><small>PINEVIEW CANCER CENTRE</small><h2>${driver ? "Driver" : "Rider"} pickup</h2></div><div class="connection"><b>${connected}</b><span id="time"></span></div></div>
    ${!stale ? progress(s, matched) : ""}
    <div class="spread">
    <div class="controls">
    <article class="signal ${stale || (!done && (mismatch || (s.paired && !s.online))) ? "warn" : done || s.stage !== "waiting" ? "good" : ""}">
    <div class="message"><h1 tabindex="-1" id="status">${title}</h1><p>${detail}</p></div>
    ${!stale && reason && s.online ? `<p class="reason">${reason}. Confirm parking again.</p>` : ""}
    ${
      !stale && !s.paired
        ? `<div class="pair"><button id="copy" data-op="copy">Copy link</button><a href="#${id}" target="_blank" rel="noopener">Open driver tab ↗</a></div>
    <details><summary id="showCode">Use a code instead</summary><b id="code">${id}</b></details>`
        : ""
    }
    ${!stale && s.online && mismatch ? `<button class="primary" id="match" data-op="door" data-door="${peer}">Switch to ${peer} · ${names[peer]}</button>` : ""}
    ${op ? `<button class="primary" id="action" data-op="${op}">${label}</button>` : ""}
    ${!blocked && !done && s.stage !== "waiting" ? '<div class="count"><p id="fresh"></p><button id="reset" data-op="reset">Cancel arrival</button></div>' : ""}
    ${stale ? '<button data-op="poll" id="retry">Check connection</button>' : ""}
    </article>
    ${
      done || stale
        ? ""
        : `<div class="choices"><h2>Your entrance</h2>
    ${Object.entries(names)
      .map(
        ([letter, name]) =>
          `<button id="door${letter}" data-op="door" data-door="${letter}" aria-pressed="${doors[role] === letter}"><strong>${letter}</strong><div>${name}<small>${stops[letter][2]}</small></div><span>${peer === letter ? (driver ? "Rider" : "Driver") : ""}${doors[role] === letter ? " ✓" : ""}</span></button>`,
      )
      .join("")}
    <p>${driver ? "Use only while parked. " : ""}Changing doors clears arrival.</p></div>`
    }
    </div>
    <aside>${
      stale
        ? ""
        : `<figure>${atlas(doors)}<figcaption>Entrance choices · Fictional map · No tracking</figcaption></figure>
    <details id="history" ${expanded ? "open" : ""}><summary id="log">Pickup timeline</summary><ol>${trail(s.events)}</ol></details>`
    }</aside>
    </div>
    ${stale ? '<button data-op="leave">Leave this tab</button>' : '<button id="end" data-op="end">' + (done ? "Close room" : "End for both") + "</button>"}
    </section>`;
    $("#announce").textContent = title + ". " + detail;
    if (focused) {
      const target = document.getElementById(focus);
      if (target) target.focus({ preventScroll: true });
      else $("#status").focus();
    }
  }
  const elapsed = Date.now() - last;
  $("#time").textContent = stale
    ? "Retrying…"
    : Math.max(1, Math.ceil((s.remaining - elapsed) / 60000)) + " min left";
  if ($("#fresh"))
    $("#fresh").textContent =
      "Expires in " + Math.max(0, Math.ceil((s.fresh - elapsed) / 1000)) + "s";
}

function leave(message) {
  try {
    sessionStorage.removeItem("pickup-v2");
  } catch {}
  history.replaceState(null, "", "/");
  incoming = "";
  starting = session = state = null;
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
  const opening = action === "create" || action === "join";
  if (
    opening &&
    (!starting || starting.action !== action || starting.id !== extra.id)
  ) {
    starting = { action, id: extra.id, key: randomHex(32) };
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
    if (response.status === 429) {
      offline = true;
      error.textContent =
        "Too many requests. Pause for one minute and try again.";
      return;
    }
    if (response.status === 410 || response.status === 403) {
      if (session) leave("This room has ended or expired.");
      else
        error.textContent =
          "Room not found, already paired or expired. Ask for a fresh link.";
      return;
    }
    if (response.status === 409) {
      error.textContent = session
        ? "Pickup changed. Check the latest status."
        : "This driver code has already been used.";
      if (session) {
        offline = true;
        setTimeout(check, 0);
      }
      return;
    }
    if (!response.ok) throw Error();
    const data = await response.json();
    if (session !== original) return;
    if (action === "end") return leave("Room closed for both people.");
    if (action === "create" || action === "join") {
      session = { key: payload.key, role: data.role, id: data.id };
      starting = null;
      state = data;
      last = start;
      offline = !navigator.onLine;
      incoming = "";
      try {
        sessionStorage.setItem("pickup-v2", JSON.stringify(session));
      } catch {
        error.textContent =
          "Storage unavailable. Refreshing will lose this room.";
      }
      history.replaceState(null, "", "/");
      setTimeout(() => send("poll"), 0);
    } else {
      if (offline && !error.textContent.startsWith("Pickup changed"))
        error.textContent = "";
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
  if (
    op === "door" &&
    button.id === "match" &&
    !confirm("Change your pickup to " + names[button.dataset.door] + "?")
  )
    return;
  if (op === "cancelInvite") {
    incoming = "";
    home();
    return;
  }
  if (op === "copy") {
    try {
      await navigator.clipboard.writeText(location.origin + "/#" + session.id);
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
