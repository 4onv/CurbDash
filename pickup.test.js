import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer } from "./server.js";
import { openRooms, SIGNAL, HEARTBEAT, TTL } from "./rooms.js";
const key = (n = 32) => randomBytes(n).toString("hex");
function fixture(t, disk = false) {
  const dir = mkdtempSync(join(tmpdir(), "curbdash-test-"));
  const file = disk ? join(dir, "test.sqlite") : ":memory:";
  let clock = 100000,
    store = openRooms(file, () => clock);
  t.after(() => {
    store.close();
    rmSync(dir, { recursive: true });
  });
  const rider = { key: key() },
    driver = { key: key() };
  const call = (client, action, extra = {}, status = 200) => {
    const result = store.request({
      ...client,
      action,
      nonce: key(16),
      ...extra,
    });
    assert.equal(
      result.status,
      status,
      action + JSON.stringify(result.data.error),
    );
    return result.data;
  };
  const created = call(rider, "create");
  rider.id = driver.id = created.id;
  const invite = created.invite;
  function pair() {
    const { challenge } = call(driver, "join", { id: invite });
    call(rider, "approve", { pin: challenge, version: 1 });
    call(rider, "door", { version: 2, door: "A" });
    call(driver, "door", { version: 3, door: "A" });
  }
  return {
    rider,
    driver,
    pair,
    invite,
    call,
    file,
    advance: (ms) => (clock += ms),
    restart() {
      store.close();
      store = openRooms(file, () => clock);
    },
    sweep: () => store.sweep(),
  };
}
test("one-use invite, credential separation, idempotent bootstrap and no raw role keys on disk", (t) => {
  const { rider, driver, call, file, invite } = fixture(t, true);
  assert.equal(call(rider, "create").id, rider.id);
  call(rider, "join", { id: invite }, 410);
  const paired = call(driver, "join", { id: invite });
  assert.equal(call(driver, "join", { id: invite }).version, paired.version);
  call({ ...driver, key: key() }, "join", { id: invite }, 410);
  call({ ...driver, key: key() }, "poll", {}, 410);
  call({ ...driver, key: key() }, "end", { version: 2 }, 410);
  assert.equal(call({ ...driver, role: "rider" }, "poll").role, "driver");
  for (const token of [rider.key, driver.key]) {
    assert.ok(!readFileSync(file).includes(token));
    assert.ok(!JSON.stringify(paired).includes(token));
  }
});
test("mismatch, stale revisions, wrong roles, duplicate and conflicting commands", (t) => {
  const { rider, driver, call, pair } = fixture(t);
  pair();
  call(rider, "park", { version: 4 }, 409);
  call(driver, "park", { version: 3 }, 409);
  const command = { version: 4, nonce: key(16) };
  call(driver, "park", command);
  const replay = call(driver, "park", command);
  assert.ok(replay.duplicate);
  assert.equal(replay.events.filter((e) => e.event === "park").length, 1);
  call(driver, "reset", { ...command, version: 5 }, 409);
  call(driver, "ack", { version: 5 }, 409);
  call(rider, "door", { version: 5, door: "B" });
  call(driver, "park", { version: 6 }, 409);
  call(rider, "ack", { version: 5 }, 409);
  assert.equal(call(driver, "park", command).stage, "waiting");
  call(driver, "door", { version: 6, door: "<svg>" }, 409);
});
test("only recipient can confirm delivery. human ack, reset and completion have independent guards", (t) => {
  const { rider, driver, call, pair, advance } = fixture(t);
  pair();
  call(driver, "park", { version: 4 });
  assert.equal(call(driver, "poll", { received: 5 }).delivered, false);
  assert.equal(call(rider, "poll", { received: 4 }).delivered, false);
  for (let i = 0; i < 3; i++)
    assert.equal(
      call(rider, "poll", { received: 5 }).events.filter(
        (e) => e.event === "received",
      ).length,
      1,
    );
  assert.equal(call(rider, "ack", { version: 5 }).delivered, false);
  call(driver, "reset", { version: 6 });
  call(rider, "finish", { version: 6 }, 409);
  call(driver, "park", { version: 7 });
  call(rider, "ack", { version: 8 });
  call(driver, "finish", { version: 9 }, 409);
  assert.equal(call(rider, "finish", { version: 9 }).remaining, 120000);
  call(driver, "door", { version: 10, door: "B" }, 409);
  advance(120000);
  call(driver, "poll", {}, 410);
});
test("restart preserves decisions and timeline but never live arrival", (t) => {
  const { rider, driver, call, pair, restart } = fixture(t, true);
  pair();
  call(driver, "park", { version: 4 });
  restart();
  const s = call(rider, "poll");
  assert.equal(s.online, false);
  assert.equal(s.stage, "waiting");
  assert.equal(s.events.at(-1).event, "restart");
  assert.equal(s.doors.driver, "A");
  call(rider, "ack", { version: 5 }, 409);
  call(driver, "poll");
  call(driver, "park", { version: 6 });
  call(rider, "end", { version: 7 });
  restart();
  call(driver, "poll", {}, 410);
});
test("heartbeat, signal, room cutoff and sweep boundaries", (t) => {
  const { rider, driver, call, pair, advance, sweep, file } = fixture(t, true);
  pair();
  call(driver, "park", { version: 4 });
  advance(HEARTBEAT);
  assert.equal(call(rider, "poll").events.at(-1).event, "lost");
  call(driver, "poll");
  call(driver, "park", { version: 6 });
  for (let i = 0; i < SIGNAL / 5000; i++) {
    advance(5000);
    call(driver, "poll");
    call(rider, "poll");
  }
  assert.equal(call(rider, "poll").events.at(-1).event, "expired");
  advance(TTL - SIGNAL - HEARTBEAT);
  sweep();
  assert.ok(!readFileSync(file).includes(rider.id));
  call(driver, "poll", {}, 410);
});
test("bounded timeline and expired dedup cache cannot resurrect old decisions", (t) => {
  const { rider, call } = fixture(t);
  const first = { door: "A", version: 0, nonce: key(16) };
  call(rider, "door", first);
  for (let i = 1; i <= 80; i++)
    call(rider, "door", { door: i % 2 ? "B" : "A", version: i });
  call(rider, "door", first, 409);
  assert.equal(call(rider, "poll").events.length, 40);
});
test("HTTP boundary, malformed and cross-site requests and rate ceiling", async (t) => {
  const server = makeServer(Date.now, ":memory:", 2);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const post = (body, headers = {}) =>
    fetch(base + "/room", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body,
    });
  assert.equal((await fetch(base + "/curbdash.sqlite")).status, 404);
  assert.equal(
    (await post("{}", { "Content-Type": "text/plain" })).status,
    404,
  );
  assert.equal(
    (await post("{}", { "Sec-Fetch-Site": "cross-site" })).status,
    404,
  );
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("x".repeat(1200))).status, 413);
  assert.equal((await post("{}")).status, 429);
});

test("failure between completion deadline update and snapshot rolls back both", async (t) => {
  const { DatabaseSync } = await import("node:sqlite");
  const { rider, driver, pair, call, file } = fixture(t, true);
  pair();
  call(driver, "park", { version: 4 });
  call(rider, "ack", { version: 5 });
  const db = new DatabaseSync(file);
  const read = () => db.prepare("SELECT expires,state FROM rooms").get();
  const before = read();
  try {
    db.exec(
      "CREATE TRIGGER fault BEFORE UPDATE OF state ON rooms BEGIN SELECT RAISE(ABORT,'simulated failure'); END",
    );
    assert.throws(
      () => call(rider, "finish", { version: 6 }),
      /simulated failure/,
    );
    assert.deepEqual(read(), before);
    db.exec("DROP TRIGGER fault");
    assert.equal(call(rider, "finish", { version: 6 }).stage, "done");
  } finally {
    db.close();
  }
});

test("malformed credential types and unknown commands do not disclose the room", (t) => {
  const { rider, call } = fixture(t);
  for (const bad of [null, 0, {}, [rider.key], "0".repeat(63)])
    call({ id: rider.id, key: bad }, "poll", {}, 400);
  call(rider, "unknown", { version: 0 }, 409);
  assert.equal(call(rider, "poll").version, 0);
});

test("a stolen invitation cannot see data, alter doors or delete a room; owner can replace it", (t) => {
  const { rider, driver, invite, call } = fixture(t);
  const stranger = { id: rider.id, key: key() };
  call(rider, "door", { version: 0, door: "B" });
  const claim = call(stranger, "join", { id: invite });
  assert.deepEqual(Object.keys(claim).sort(), [
    "challenge",
    "id",
    "recoveryFor",
    "remaining",
    "role",
    "version",
  ]);
  for (const action of ["approve", "door", "end", "park", "rotate"])
    call(
      stranger,
      action,
      { version: 2, pin: claim.challenge, door: "A" },
      410,
    );
  call(driver, "join", { id: invite }, 410);
  call(rider, "approve", { version: 2, pin: "000000" }, 422);
  const next = call(rider, "rotate", { version: 2 });
  assert.notEqual(next.invite, invite);
  assert.equal(next.doors.rider, "B");
  call(stranger, "poll", {}, 410);
  call(stranger, "join", { id: invite }, 410);
  const { challenge } = call(driver, "join", { id: next.invite });
  const approved = call(rider, "approve", { version: 4, pin: challenge });
  assert.ok(approved.paired);
  assert.equal(approved.invite, undefined);
  assert.ok(!JSON.stringify(approved.events).includes(challenge));
  assert.equal(call(driver, "poll").doors.rider, "B");
  call(driver, "rotate", { version: 5 }, 409);
  call(rider, "rotate", { version: 5 });
  call(driver, "poll", {}, 410);
});
test("links and pending requests expire independently, approval can't race a new request", (t) => {
  const { rider, driver, invite, call, advance } = fixture(t);
  advance(180000);
  call(driver, "join", { id: invite }, 410);
  const fresh = call(rider, "rotate", { version: 0 });
  const { challenge } = call(driver, "join", { id: fresh.invite });
  advance(120000);
  call(rider, "approve", { version: 2, pin: challenge }, 409);
  call(driver, "poll", {}, 410);
  const current = call(rider, "poll");
  assert.equal(current.paired, false);
  assert.notEqual(current.invite, fresh.invite);
});
test("a delayed park intent from a device that stopped polling is rejected", (t) => {
  const { pair, rider, driver, call, advance } = fixture(t);
  pair();
  advance(8001);
  call(rider, "poll");
  call(driver, "park", { version: 4 }, 409);
  assert.equal(call(rider, "poll").stage, "waiting");
});

test("the HTTP entry point logs no keys, invites, verification numbers or request content", async (t) => {
  const lines = [];
  const original = console.error;
  console.error = (...values) => lines.push(values);
  const server = makeServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.close();
    console.error = original;
  });
  const base = "http://127.0.0.1:" + server.address().port;
  const post = async (data) => {
    const response = await fetch(base + "/room", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    });
    assert.equal(response.headers.get("cache-control"), "no-store");
    return response.json();
  };
  const rider = key(),
    driver = key();
  const room = await post({ action: "create", key: rider });
  const claim = await post({ action: "join", key: driver, id: room.invite });
  const verified = await post({
    action: "approve",
    key: rider,
    id: room.id,
    version: 1,
    nonce: key(16),
    pin: claim.challenge,
  });
  assert.equal(verified.paired, true);
  const log = JSON.stringify(verified.events);
  for (const secret of [rider, driver, room.invite, room.id])
    assert.ok(!log.includes(secret));
  for (const event of verified.events)
    assert.deepEqual(Object.keys(event).sort(), ["door", "event", "t", "who"]);
  assert.deepEqual(lines, []);
});

test("idle cleanup removes an expired challenge without a client poll", async (t) => {
  const { DatabaseSync } = await import("node:sqlite");
  const { driver, invite, call, file, sweep, advance } = fixture(t, true);
  call(driver, "join", { id: invite });
  advance(120000);
  sweep();
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const room = JSON.parse(db.prepare("SELECT state FROM rooms").get().state);
    assert.equal(room.pending, null);
    assert.notEqual(room.invite, invite);
    assert.equal(room.events.at(-1).event, "timedOut");
  } finally {
    db.close();
  }
  call(driver, "poll", {}, 410);
});

test("simultaneous driver claims have one winner and no door data before approval", async (t) => {
  const server = makeServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  async function post(body) {
    const response = await fetch(base + "/room", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
  }
  const rider = key();
  const { data: room } = await post({ action: "create", key: rider });
  const results = await Promise.all(
    Array.from({ length: 12 }, () =>
      post({ action: "join", key: key(), id: room.invite }),
    ),
  );
  assert.equal(results.filter((r) => r.status === 200).length, 1);
  assert.equal(results.filter((r) => r.status === 410).length, 11);
  assert.ok(results.every((r) => !r.data.events && !r.data.doors));
  const { data: pending } = await post({
    action: "poll",
    id: room.id,
    key: rider,
  });
  assert.equal(pending.pending, true);
  assert.equal(pending.challenge, undefined);
});

test("approval during a driver outage survives the shorter challenge deadline", (t) => {
  const { call, rider, driver, invite, advance } = fixture(t);
  const claim = call(driver, "join", { id: invite });
  assert.ok(claim.recoveryFor > claim.remaining);
  call(rider, "approve", { pin: claim.challenge, version: 1 });
  advance(claim.remaining + 10);
  assert.equal(call(driver, "poll").paired, true);
  call(rider, "end", { version: 2 });
  call(driver, "poll", {}, 410);
});
