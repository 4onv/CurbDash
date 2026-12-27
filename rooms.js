import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";

const hash = (value) => createHash("sha256").update(value).digest("hex");
const hex = (value, length) =>
  typeof value === "string" &&
  value.length === length &&
  /^[a-f0-9]+$/.test(value);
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
export function openRooms(file, now = Date.now) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA secure_delete=ON;
 PRAGMA journal_mode=DELETE;
 PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS rooms(
 id TEXT PRIMARY KEY, owner TEXT UNIQUE NOT NULL, expires INTEGER NOT NULL, state TEXT NOT NULL
 );
 CREATE INDEX IF NOT EXISTS deadlines ON rooms(expires)`);
  const query = (sql) => db.prepare(sql);
  const get = query("SELECT state FROM rooms WHERE id=?");
  const lookup = query("SELECT id FROM rooms WHERE owner=?");
  const prune = query("DELETE FROM rooms WHERE expires<=?");
  const remove = query("DELETE FROM rooms WHERE id=?");
  const save = query("UPDATE rooms SET state=? WHERE id=?");
  const insert = query("INSERT INTO rooms VALUES(?,?,?,?)");
  const count = query("SELECT count(*) AS n FROM rooms");
  const presence = new Map();
  function atomic(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      db.exec("COMMIT");
      return value;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function sweep() {
    const t = now();
    prune.run(t);
    for (const [id, p] of presence) if (p.until <= t) presence.delete(id);
  }
  atomic(() => {
    sweep();
    for (const { id, state } of query("SELECT id,state FROM rooms").all()) {
      const r = JSON.parse(state);
      if (active(r)) {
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
      sweep();
      id = lookup.get(digest)?.id;
      if (!id) {
        if (count.get().n >= 500) return failure(503, "capacity");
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
        record(room, t, "rider", "created");
        insert.run(id, digest, room.until, JSON.stringify(room));
      }
    }
    if (!hex(id, 32)) return gone;
    const row = get.get(id);
    if (!row) return gone;
    const r = JSON.parse(row.state);
    if (t >= r.until) {
      remove.run(id);
      presence.delete(id);
      return gone;
    }
    if (action === "join") {
      if (r.rider === digest || (r.driver && r.driver !== digest)) return gone;
      if (!r.driver) {
        r.driver = digest;
        change(r, t, "driver", "joined");
      }
    }
    const role =
      digest === r.rider ? "rider" : digest === r.driver ? "driver" : null;
    if (!role) return gone;
    const peer = role === "rider" ? "driver" : "rider";
    const p = presence.get(id) || { until: r.until };
    const alive = (side) =>
      p[side] != null && t >= p[side] && t - p[side] < HEARTBEAT;
    if (!alive("rider") || !alive("driver")) invalidate(r, t, "lost");
    if (t - r.at >= SIGNAL || t < r.at) invalidate(r, t, "expired");
    const online = alive(peer);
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
      const fingerprint = hash(JSON.stringify([role, action, door, version]));
      const old = r.commands.find((c) => c.nonce === nonce);
      if (old) {
        if (old.fingerprint !== fingerprint) return conflict;
        duplicate = true;
      } else {
        if (version !== r.v) return conflict;
        if (action === "end") {
          remove.run(id);
          presence.delete(id);
          return { status: 200, data: { closed: true } };
        }
        if (r.stage === "done") return conflict;
        if (
          action === "door" &&
          ["A", "B", "C"].includes(door) &&
          door !== r.doors[role]
        ) {
          r.doors[role] = door;
          change(r, t, role, "door", "waiting", door);
        } else if (action === "reset" && active(r))
          change(r, t, role, "cancelled");
        else if (!online || !match) return conflict;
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
    presence.set(id, p);
    return {
      status: 200,
      data: {
        id,
        role,
        doors: r.doors,
        stage: r.stage,
        version: r.v,
        paired: !!r.driver,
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
    sweep,
    close: () => db.close(),
  };
}
