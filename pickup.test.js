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
  rider.id = driver.id = call(rider, "create").id;
  function pair() {
    call(driver, "join");
    call(rider, "door", { version: 1, door: "A" });
    call(driver, "door", { version: 2, door: "A" });
  }
  return {
    rider,
    driver,
    pair,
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
  const { rider, driver, call, file } = fixture(t, true);
  assert.equal(call(rider, "create").id, rider.id);
  call(rider, "join", {}, 410);
  const paired = call(driver, "join");
  assert.equal(call(driver, "join").version, paired.version);
  call({ ...driver, key: key() }, "join", {}, 410);
  call({ ...driver, key: key() }, "poll", {}, 410);
  call({ ...driver, key: key() }, "end", { version: 1 }, 410);
  assert.equal(call({ ...driver, role: "rider" }, "poll").role, "driver");
  for (const token of [rider.key, driver.key]) {
    assert.ok(!readFileSync(file).includes(token));
    assert.ok(!JSON.stringify(paired).includes(token));
  }
});
test("mismatch, stale revisions, wrong roles, duplicate and conflicting commands", (t) => {
  const { rider, driver, call, pair } = fixture(t);
  pair();
  call(rider, "park", { version: 3 }, 409);
  call(driver, "park", { version: 2 }, 409);
  const command = { version: 3, nonce: key(16) };
  call(driver, "park", command);
  const replay = call(driver, "park", command);
  assert.ok(replay.duplicate);
  assert.equal(replay.events.filter((e) => e.event === "park").length, 1);
  call(driver, "reset", { ...command, version: 4 }, 409);
  call(driver, "ack", { version: 4 }, 409);
  call(rider, "door", { version: 4, door: "B" });
  call(driver, "park", { version: 5 }, 409);
  call(rider, "ack", { version: 4 }, 409);
  assert.equal(call(driver, "park", command).stage, "waiting");
  call(driver, "door", { version: 5, door: "<svg>" }, 409);
});
test("only recipient can confirm delivery. human ack, reset and completion have independent guards", (t) => {
  const { rider, driver, call, pair, advance } = fixture(t);
  pair();
  call(driver, "park", { version: 3 });
  assert.equal(call(driver, "poll", { received: 4 }).delivered, false);
  assert.equal(call(rider, "poll", { received: 3 }).delivered, false);
  for (let i = 0; i < 3; i++)
    assert.equal(
      call(rider, "poll", { received: 4 }).events.filter(
        (e) => e.event === "received",
      ).length,
      1,
    );
  assert.equal(call(rider, "ack", { version: 4 }).delivered, false);
  call(driver, "reset", { version: 5 });
  call(rider, "finish", { version: 5 }, 409);
  call(driver, "park", { version: 6 });
  call(rider, "ack", { version: 7 });
  call(driver, "finish", { version: 8 }, 409);
  assert.equal(call(rider, "finish", { version: 8 }).remaining, 120000);
  call(driver, "door", { version: 9, door: "B" }, 409);
  advance(120000);
  call(driver, "poll", {}, 410);
});
test("restart preserves decisions and timeline but never live arrival", (t) => {
  const { rider, driver, call, pair, restart } = fixture(t, true);
  pair();
  call(driver, "park", { version: 3 });
  restart();
  const s = call(rider, "poll");
  assert.equal(s.online, false);
  assert.equal(s.stage, "waiting");
  assert.equal(s.events.at(-1).event, "restart");
  assert.equal(s.doors.driver, "A");
  call(rider, "ack", { version: 4 }, 409);
  call(driver, "park", { version: 5 });
  call(rider, "end", { version: 6 });
  restart();
  call(driver, "poll", {}, 410);
});
test("heartbeat, signal, room cutoff and sweep boundaries", (t) => {
  const { rider, driver, call, pair, advance, sweep, file } = fixture(t, true);
  pair();
  call(driver, "park", { version: 3 });
  advance(HEARTBEAT);
  assert.equal(call(rider, "poll").events.at(-1).event, "lost");
  call(driver, "park", { version: 5 });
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
  call(driver, "park", { version: 3 });
  call(rider, "ack", { version: 4 });
  const db = new DatabaseSync(file);
  const read = () => db.prepare("SELECT expires,state FROM rooms").get();
  const before = read();
  try {
    db.exec(
      "CREATE TRIGGER fault BEFORE UPDATE OF state ON rooms BEGIN SELECT RAISE(ABORT,'simulated failure'); END",
    );
    assert.throws(
      () => call(rider, "finish", { version: 5 }),
      /simulated failure/,
    );
    assert.deepEqual(read(), before);
    db.exec("DROP TRIGGER fault");
    assert.equal(call(rider, "finish", { version: 5 }).stage, "done");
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
