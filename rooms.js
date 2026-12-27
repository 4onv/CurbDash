import { schema, digestPass, admission } from "./venue.js";
import { entrances } from "./public/landmarks.js";
import { DatabaseSync } from "node:sqlite";
import { randomBytes, randomInt, createHash } from "node:crypto";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const hex = (value, length) =>
  typeof value === "string" &&
  value.length === length &&
  /^[a-f0-9]+$/.test(value);
export const INVITE = 180000,
  VERIFY = 120000;
function issue(r, t) {
  r.invite = randomBytes(16).toString("hex");
  r.inviteUntil = Math.min(r.until, t + INVITE);
  r.pending = null;
  r.driver = null;
  r.doors.driver = null;
  r.protocol = 3;
}
const active = (r) => r.stage === "parked" || r.stage === "ack";
export const TTL = 1200000,
  HEARTBEAT = 8000,
  SIGNAL = 90000;
const failure = (status, error) => ({ status, data: { error } });
const gone = failure(410, "gone"),
  conflict = failure(409, "changed");

function record(r, t, who, event, door = null) {
  r.events.push({ who, event, door, t });
  if (r.events.length > 40) r.events.shift();
}
function change(r, t, who, event, stage = "waiting", door = null) {
  r.v++;
  r.stage = stage;
  r.at = t;
  r.delivered = false;
  record(r, t, who, event, door);
}
function invalidate(r, t, reason) {
  if (active(r)) change(r, t, "system", reason);
}

// One writer. Presence is deliberately ephemeral. Every decision that changes
// the pickup, its command ledger or its event trail commits in one transaction.
export function openRooms(file, now = Date.now, { requirePass = false } = {}) {
  const db = new DatabaseSync(file);
  try {
    schema(db);
    admission(db, requirePass);
  } catch (err) {
    db.close();
    throw err;
  }
  db.exec(`PRAGMA secure_delete=ON;
 PRAGMA journal_mode=DELETE;
 PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS rooms(
 id TEXT PRIMARY KEY, owner TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS deadlines ON rooms(expires)`);
  const query = (sql) => db.prepare(sql);
  const get = query("SELECT state FROM rooms WHERE id=?");
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS invites ON rooms(json_extract(state,'$.invite'))",
  );
  const invitation = query(
    "SELECT id FROM rooms WHERE json_extract(state,'$.invite')=?",
  );
  const lookup = query("SELECT id FROM rooms WHERE owner=?");
  const prune = query("DELETE FROM rooms WHERE expires<=?");
  const remove = query("DELETE FROM rooms WHERE id=?");
  const save = query("UPDATE rooms SET state=? WHERE id=?");
  const insert = query("INSERT INTO rooms VALUES(?,?,?,?)");
  const count = query("SELECT count(*) AS n FROM rooms");
  const closures = query("SELECT door FROM closures ORDER BY door");
  const retire = query("DELETE FROM passes WHERE expires<=?");
  const redeem = query("DELETE FROM passes WHERE digest=? AND expires>?");
  const presence = new Map();
  let afterCommit;
  function atomic(fn) {
    afterCommit = null;
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      db.exec("COMMIT");
      return value;
    } catch (e) {
      db.exec("ROLLBACK");
      afterCommit = null;
      throw e;
    } finally {
      afterCommit?.();
      afterCommit = null;
    }
  }
  // A consumed challenge has a shorter lifetime than the enclosing room.
  // Cleanup happens even when both participants have closed their browsers.
  const pendingExpiry = query(`SELECT id,state FROM rooms
   WHERE json_extract(state,'$.pending.until')<=?
      OR (json_extract(state,'$.pending') IS NULL
          AND json_extract(state,'$.invite') IS NOT NULL
          AND json_extract(state,'$.inviteUntil')<=?)`);
  function sweep() {
    const t = now();
    prune.run(t);
    retire.run(t);
    for (const { id, state } of pendingExpiry.all(t, t)) {
      const room = JSON.parse(state);
      if (room.pending) {
        issue(room, t);
        change(room, t, "system", "timedOut");
      } else room.invite = null;
      save.run(JSON.stringify(room), id);
    }
    for (const [id, p] of presence) if (p.until <= t) presence.delete(id);
  }
  atomic(() => {
    sweep();
    for (const { id, state } of query("SELECT id,state FROM rooms").all()) {
      const r = JSON.parse(state);
      if (!r.protocol && r.stage !== "done") {
        issue(r, now());
        r.events = [];
        change(r, now(), "rider", "rotated");
        save.run(JSON.stringify(r), id);
      } else if (active(r)) {
        invalidate(r, now(), "restart");
        save.run(JSON.stringify(r), id);
      }
    }
  });
  function handle(input) {
    const { action, key, door, version, nonce, received } = input;
    if (!hex(key, 64)) return failure(400, "invalid");
    const digest = hash(key);
    const t = now();
    let id = input.id;
    if (action === "create") {
      prune.run(t);
      id = lookup.get(digest)?.id;
      if (!id) {
        if (count.get().n >= 500) return failure(503, "capacity");
        if (
          requirePass &&
          (!hex(input.pass, 32) ||
            !redeem.run(digestPass(input.pass), t).changes)
        )
          return failure(401, "pass");
        id = randomBytes(16).toString("hex");
        const room = {
          rider: digest,
          driver: null,
          until: t + TTL,
          doors: { rider: null, driver: null },
          stage: "waiting",
          v: 0,
          at: t,
          events: [],
          commands: [],
          delivered: false,
        };
        issue(room, t);
        record(room, t, "rider", "created");
        insert.run(id, digest, room.until, JSON.stringify(room));
      }
    }
    if (!hex(id, 32)) return gone;
    if (action === "join") {
      id = invitation.get(id)?.id;
      if (!id) return gone;
    }
    const row = get.get(id);
    if (!row) return gone;
    const r = JSON.parse(row.state);
    if (t >= r.until) {
      remove.run(id);
      afterCommit = () => presence.delete(id);
      return gone;
    }
    // A claimed link is only a request. Until verification it grants no
    // access to doors, events, active signals, or room management.
    if (r.pending && t >= r.pending.until) {
      issue(r, t);
      change(r, t, "system", "timedOut");
      save.run(JSON.stringify(r), id);
    }
    if (action === "join") {
      if (input.id !== r.invite || r.driver || r.rider === digest) return gone;
      if (!r.pending) {
        if (t >= r.inviteUntil) return gone;
        r.pending = {
          digest,
          pin: String(randomInt(100000, 1000000)),
          until: Math.min(t + VERIFY, r.until),
        };
        change(r, t, "driver", "requested");
        save.run(JSON.stringify(r), id);
      }
      if (r.pending.digest !== digest) return gone;
    }
    if (r.pending?.digest === digest) {
      if (!["join", "poll"].includes(action)) return gone;
      return {
        status: 200,
        data: {
          role: "driver",
          id,
          challenge: r.pending.pin,
          remaining: r.pending.until - t,
          // Approval may happen while this tab is offline. Keep the key
          // recoverable through the room deadline, never the PIN itself.
          recoveryFor: r.until - t,
          version: 0,
        },
      };
    }
    const role =
      digest === r.rider ? "rider" : digest === r.driver ? "driver" : null;
    if (!role) return gone;
    const closed = closures.all().map((row) => row.door);
    const peer = role === "rider" ? "driver" : "rider";
    const p = { ...presence.get(id), until: r.until };
    const alive = (side) =>
      p[side] != null && t >= p[side] && t - p[side] < HEARTBEAT;
    if (!alive("rider") || !alive("driver")) invalidate(r, t, "lost");
    if (t - r.at >= SIGNAL || t < r.at) invalidate(r, t, "expired");
    let online = alive(peer);
    const match = r.doors.rider && r.doors.rider === r.doors.driver;
    function store() {
      const state = JSON.stringify(r);
      if (state !== row.state) save.run(state, id);
    }
    // Persist timeout even when the incoming command has an obsolete revision.
    store();
    let duplicate = false;
    if (action === "poll") {
      const recipient = r.stage === "parked" ? "rider" : "driver";
      if (active(r) && role === recipient && received === r.v && !r.delivered) {
        r.delivered = true;
        record(r, t, role, "received", r.doors.rider);
      }
    } else if (action !== "create" && action !== "join") {
      if (!hex(nonce, 32) || !Number.isSafeInteger(version))
        return failure(400, "invalid");
      const fingerprint = hash(
        JSON.stringify([role, action, door, version, input.pin]),
      );
      const old = r.commands.find((c) => c.nonce === nonce);
      if (old) {
        if (old.fingerprint !== fingerprint) return conflict;
        duplicate = true;
      } else {
        if (version !== r.v) return conflict;
        if (action === "end") {
          remove.run(id);
          afterCommit = () => presence.delete(id);
          return { status: 200, data: { closed: true } };
        }
        if (r.stage === "done") return conflict;
        if (action === "approve" && role === "rider" && r.pending) {
          if (input.pin !== r.pending.pin) return failure(422, "wrong");
          r.driver = r.pending.digest;
          r.pending = null;
          r.invite = null;
          change(r, t, "rider", "joined");
        } else if (action === "rotate" && role === "rider") {
          issue(r, t);
          delete p.driver;
          online = false;
          r.events = [];
          r.commands = [];
          change(r, t, "rider", "rotated");
        } else if (
          action === "door" &&
          typeof door === "string" &&
          Object.hasOwn(entrances, door) &&
          !closed.includes(door) &&
          door !== r.doors[role]
        ) {
          r.doors[role] = door;
          change(r, t, role, "door", "waiting", door);
        } else if (action === "reset" && active(r))
          change(r, t, role, "cancelled");
        else if (!online || !alive(role) || !match) return conflict;
        else if (
          action === "park" &&
          role === "driver" &&
          r.stage === "waiting"
        )
          change(r, t, role, "park", "parked", r.doors.rider);
        else if (action === "ack" && role === "rider" && r.stage === "parked")
          change(r, t, role, "ack", "ack", r.doors.rider);
        else if (action === "finish" && role === "rider" && r.stage === "ack") {
          change(r, t, role, "finish", "done", r.doors.rider);
          r.until = Math.min(t + 120000, r.until);
          db.prepare("UPDATE rooms SET expires=? WHERE id=?").run(r.until, id);
        } else return conflict;
        r.commands.push({ nonce, fingerprint });
        if (r.commands.length > 64) r.commands.shift();
      }
    }
    store();
    // Only explicit polls and successful new operations renew presence.
    if (
      !duplicate &&
      (action === "poll" ||
        !["create", "join"].includes(action) ||
        p[role] == null)
    )
      p[role] = t;
    p.until = r.until;
    afterCommit = () => presence.set(id, p);
    return {
      status: 200,
      data: {
        id,
        role,
        doors: r.doors,
        unavailable: r.stage === "done" ? [] : closed,
        stage: r.stage,
        version: r.v,
        paired: !!r.driver,
        pending: !!r.pending,
        invite:
          role === "rider" && !r.driver && !r.pending && t < r.inviteUntil
            ? r.invite
            : undefined,
        linkRemaining: Math.max(
          0,
          (r.pending?.until ?? r.inviteUntil ?? 0) - t,
        ),
        online,
        remaining: r.until - t,
        fresh: Math.min(SIGNAL - (t - r.at), r.until - t),
        delivered: r.delivered,
        events: r.events,
        duplicate,
      },
    };
  }
  return {
    request: (input) => atomic(() => handle(input)),
    sweep: () => atomic(sweep),
    close: () => db.close(),
  };
}
