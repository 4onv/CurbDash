const $ = (selector) => document.querySelector(selector);
const main = $("main");
const error = $("#error");
$("#help").onclick = () => $("dialog").showModal();
const names = { A: "Main lobby", B: "East atrium", C: "Garden wing" };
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
    !incoming &&
    saved?.opening &&
    ["join", "create"].includes(saved.opening.action) &&
    /^[a-f0-9]{64}$/.test(saved.opening.key) &&
    (saved.opening.action === "create" || valid(saved.opening.id))
  )
    resume = saved.opening;
  else if (
    !incoming &&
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
  <div class="intro"><small class="line"><b>01</b>PINEVIEW &nbsp; / &nbsp; WINTER PICKUP</small>
  <h1>Wait inside.<br><em>Meet at the curb.</em></h1>
  <p>Meet at the same door after a cancer centre visit. Wait indoors until your driver confirms they’ve parked.</p></div>
  <img src="winter.svg" alt="A car at the clock tower entrance on a snowy day"></section>
  <div class="way"><span>Pair privately</span><span>Match doors</span><span>Confirm arrival</span></div>
  <section class="start">
  <article><small>01 &nbsp; / &nbsp; RIDER</small><h2>I’m waiting inside</h2>
  <button class="primary" data-op="create">Start a pickup <span>→</span></button></article>
  <article><small>02 &nbsp; / &nbsp; DRIVER · PARKED ONLY</small><h2>I’m picking up</h2>
  <form id="join"><input aria-label="Pickup code" autocomplete="off" placeholder="Link or code" maxlength="512" required value="${valid(incoming) ? incoming : ""}"><button>Join</button></form></article>
  </section>
  <div class="ownership"><b>Two people. Twenty minutes.</b> Either person can erase a verified pickup. No sign-in or tracking.</div>`;
  error.textContent = message;
  if (message) $("#announce").textContent = message;
  $("#join").onsubmit = (e) => {
    e.preventDefault();
    const id = $("input")
      .value.split("#")
      .at(-1)
      .replace(/\s/g, "")
      .toLowerCase();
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
  const restricted = !!s.challenge;
  const expiredLink = !s.invite && !s.pending && !s.paired && !restricted;
  const waitForPin = !stale && s.pending && !driver;
  const blocked = stale || !s.online;
  let title,
    detail,
    op = "",
    label = "";
  if (stale) {
    title = state || failed ? "Connection lost" : "Connecting…";
    detail = "Pickup status unavailable. Check with each other directly.";
  } else if (done) {
    title = "Pickup complete";
    detail =
      "The rider confirmed pickup at " +
      names[a] +
      ". Close the room to erase its timeline.";
  } else if (restricted) {
    title = "Your pairing number";
    detail =
      "Read this to the rider on a trusted call. Only share it with the person you’re collecting.";
  } else if (waitForPin) {
    title = "Check your driver";
    detail =
      "Call your driver on a number you know. Enter the six digits on their screen. Ignore unsolicited numbers.";
  } else if (expiredLink) {
    title = "Invitation expired";
    detail = "Your room is still open. Issue a new invitation to continue.";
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
  const key = [
    stale,
    failed,
    s.version,
    s.online,
    s.delivered,
    role,
    restricted,
    expiredLink,
  ].join(":");
  if (key !== previous) {
    previous = key;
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
    main.innerHTML = `<section class="trip">
    <div class="bar"><div><small>PINEVIEW CANCER CENTRE</small><h2>${driver ? "Driver" : "Rider"} pickup</h2></div><div class="connection"><b>${connected}</b><span id="time"></span></div></div>
    ${!stale && !restricted ? progress(s, matched) : ""}
    <div class="spread ${restricted || stale ? "compact" : ""}">
    <div class="controls">
    <article class="signal ${stale || (!done && (mismatch || (s.paired && !s.online))) ? "warn" : done || s.stage !== "waiting" ? "good" : ""}">
    <div class="message"><h1 tabindex="-1" id="status">${title}</h1><p>${detail}</p></div>
    ${!stale && reason && s.online ? `<p class="reason">${reason}. Confirm parking again.</p>` : ""}
    ${
      !stale && s.invite
        ? `<div class="pair"><button id="copy" data-op="copy">Copy link</button><a href="#${s.invite}" target="_blank" rel="noopener">Open driver tab ↗</a></div>
    <details><summary id="showCode">Use a code instead</summary><b id="code">${s.invite}</b></details>`
        : ""
    }
    ${waitForPin ? `<form id="verify"><input aria-label="Driver pairing number" id="digits" inputmode="numeric" pattern="[0-9]{6}" autocomplete="off" required maxlength="6" placeholder="6 digits"><button class="primary">Verify driver</button></form><p role="alert" id="pinError"></p>` : ""}
    ${restricted && !stale ? `<b id="pin">${s.challenge}</b>` : ""}
    ${!stale && !s.paired && !restricted ? `<div class="renew"><span id="linkClock"></span><button data-op="rotate" id="rotate">${waitForPin ? "Reject & replace" : expiredLink ? "New invitation" : "Replace link"}</button></div>` : ""}
    ${!stale && s.online && mismatch ? `<button class="primary" id="match" data-op="door" data-door="${peer}">Switch to ${peer} · ${names[peer]}</button>` : ""}
    ${op ? `<button class="primary" id="action" data-op="${op}">${label}</button>` : ""}
    ${!blocked && !done && s.stage !== "waiting" ? '<div class="count"><p id="fresh"></p><button id="reset" data-op="reset">Cancel arrival</button></div>' : ""}
    ${stale ? '<button data-op="poll" id="retry">Check connection</button>' : ""}
    </article>
    ${
      done || stale || restricted || waitForPin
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
      stale || restricted
        ? ""
        : `<figure><div class="atlasHead"><b>Pickup loop</b><small>PINEVIEW / 01</small></div>${atlas(doors, role, !done && !waitForPin)}<figcaption>${done || waitForPin ? "Fictional map" : "Select A, B or C on the map"} · No live tracking</figcaption></figure>
    <details id="history" ${expanded ? "open" : ""}><summary id="log">Pickup timeline</summary><ol>${trail(s.events)}</ol></details>
    <details id="privacy" ${privacy ? "open" : ""}><summary id="policy">Access & deletion</summary><p>The rider controls invitations. Both verified participants can end the room and erase the shared timeline. The server stores doors, roles and times until expiry. Your browser stores the access key for this tab. Closing the tab can lose access.</p>
    ${!driver && s.paired && !done ? '<button data-op="rotate" id="replace">Remove driver & replace link</button>' : ""}</details>`
    }</aside>
    </div>
    ${stale || restricted ? '<button data-op="leave">Leave this tab</button>' : '<button id="end" data-op="end">' + (done ? "Close room" : "End for both") + "</button>"}
    </section>`;
    if ($("#verify"))
      $("#verify").onsubmit = (e) => {
        e.preventDefault();
        send("approve", { pin: $("#digits").value });
      };
    $("#announce").textContent = title + ". " + detail;
    if (focus === "action" && !$("#action")) $("#status").focus();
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
  $("#time").textContent = stale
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
  if (busy) {
    if (action !== "poll" && session && !pending)
      pending = { action, extra, version: state?.version, key: session.key };
    return;
  }
  busy = true;
  if (action !== "poll") error.textContent = "";
  const start = Date.now();
  if (!navigator.onLine) {
    busy = false;
    failed = true;
    offline = true;
    if (!session) error.textContent = "Offline. Reconnect and try again.";
    render();
    return;
  }
  const opening = action === "create" || action === "join";
  if (
    opening &&
    (!starting || starting.action !== action || starting.id !== extra.id)
  ) {
    starting = { action, id: extra.id, key: randomHex(32) };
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
      if (!session) forget();
      if (session)
        leave(
          "This room has ended, expired or access was revoked. Ask the rider for a new link.",
        );
      else
        error.textContent =
          "Room not found, already paired or expired. Ask for a fresh link.";
      return;
    }
    if (response.status === 422) {
      if ($("#pinError")) {
        $("#pinError").textContent =
          "Numbers don’t match. Check with your driver or replace the link.";
        $("#digits").select();
      }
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
    failed = false;
    if (session !== original) return;
    if (action === "end") return leave("Room closed for both people.");
    if (action === "create" || action === "join") {
      session = { key: payload.key, role: data.role, id: data.id };
      starting = null;
      state = data;
      last = start;
      offline = !navigator.onLine;
      incoming = "";
      deadline = start + data.remaining;
      keep({ ...session, until: deadline });
      history.replaceState(null, "", "/");
      setTimeout(() => send("poll"), 0);
    } else {
      if (offline && !error.textContent.startsWith("Pickup changed"))
        error.textContent = "";
      if (
        !!data.challenge !== !!state?.challenge ||
        !deadline ||
        start + data.remaining < deadline - 1000 ||
        !state
      ) {
        deadline = start + data.remaining;
        keep({ ...session, until: deadline });
      }
      state = data;
      last = start;
      offline = !navigator.onLine;
    }
  } catch {
    if (original !== session) return;
    failed = true;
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
  if (
    op === "door" &&
    button.id === "match" &&
    !confirm("Change your pickup to " + names[button.dataset.door] + "?")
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
});
setInterval(check, 1000);
if (session) check();
else {
  home();
  if (resume) {
    starting = resume;
    send(resume.action, { id: resume.id });
  }
}

if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/offline.js").catch(() => {
    // Live sync still works over an ordinary HTTP demo connection.
  });
