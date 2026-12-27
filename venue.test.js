import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { request } from "node:http";
import { makeServer, configuration } from "./server.js";
import { openRooms, TTL } from "./rooms.js";
import { operate, PASS_TTL } from "./venue.js";

const hex = (n = 32) => randomBytes(n).toString("hex");
function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), "curbdash-life-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, "venue.sqlite");
}
function life(t) {
  const file = workspace(t);
  let clock = 120000,
    db;
  const now = () => clock;
  const start = () => (db = openRooms(file, now, { requirePass: true }));
  const operator = (command, arg) => operate(file, command, arg, now);
  start();
  t.after(() => db.close());
  const call = (user, action, fields = {}, status = 200) => {
    const res = db.request({ ...user, action, nonce: hex(16), ...fields });
    assert.equal(res.status, status, action + " yielded " + res.status);
    if (status !== 200) {
      assert.equal(res.data.doors, undefined);
      assert.equal(res.data.events, undefined);
    }
    return res.data;
  };
  const pair = (door) => {
    const a = { key: hex() },
      b = { key: hex() };
    const [pass] = operator("issue", 1);
    const { id, invite } = call(a, "create", { pass });
    a.id = b.id = id;
    const { challenge } = call(b, "join", { id: invite });
    call(a, "approve", { pin: challenge, version: 1 });
    call(a, "door", { door, version: 2 });
    call(b, "door", { door, version: 3 });
    call(b, "park", { version: 4 });
    return { a, b, invite, pass };
  };
  return {
    pair,
    operator,
    file,
    call,
    advance: (n) => (clock += n),
    sweep: () => db.sweep(),
    restart: () => {
      db.close();
      start();
    },
  };
}

test("pass admission, idempotent recovery, expiry, secure retirement and replay after deletion", (t) => {
  const { operator, call, restart, file, advance, sweep } = life(t);
  const [pass, unused] = operator("issue", 2);
  const user = { key: hex() };
  for (const bad of [undefined, null, [], {}, hex(), hex(16)])
    call(user, "create", { pass: bad }, 401);
  const room = call(user, "create", { pass });
  assert.equal(operator("status").unused, 1);
  assert(!readFileSync(file).includes(pass));
  assert(!readFileSync(file).includes(unused));
  assert(!JSON.stringify(room).includes(pass));
  restart();
  assert.equal(call(user, "create", { pass }).id, room.id);
  call({ key: hex() }, "create", { pass }, 401);
  call({ ...user, id: room.id }, "end", { version: 0 });
  restart();
  call(user, "create", { pass }, 401);
  advance(PASS_TTL);
  sweep();
  call(user, "create", { pass: unused }, 401);
  assert.equal(operator("status").unused, 0);
  assert(!readFileSync(file).includes(room.id));
});

test("a failed room insert does not burn its admission pass", (t) => {
  const { operator, call, file } = life(t);
  const [pass] = operator("issue", 1);
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "CREATE TRIGGER stop BEFORE INSERT ON rooms BEGIN SELECT RAISE(ABORT,'test rollback'); END",
    );
    assert.throws(() => call({ key: hex() }, "create", { pass }), /rollback/);
    db.exec("DROP TRIGGER stop");
    assert.equal(operator("status").unused, 1);
    assert.equal(call({ key: hex() }, "create", { pass }).role, "rider");
  } finally {
    db.close();
  }
});

test("multi-room closure resets only affected non-terminal choices and cannot revive a signal", (t) => {
  const { operator, pair, call, restart } = life(t);
  const west = pair("A"),
    east = pair("B"),
    south = pair("C"),
    done = pair("A");
  call(west.a, "poll", { received: 5 });
  call(done.a, "ack", { version: 5 });
  call(done.a, "finish", { version: 6 });
  call(south.a, "door", { door: "A", version: 5 });
  operator("close", "A");
  operator("close", "A");
  const before = call(west.a, "poll");
  assert.deepEqual(before.doors, { rider: null, driver: null });
  assert.equal(before.delivered, false);
  assert.deepEqual(before.unavailable, ["A"]);
  assert.equal(before.events.filter((x) => x.event === "closed").length, 1);
  assert.equal(before.version, 6);
  call(west.a, "ack", { version: 5 }, 409);
  call(west.a, "door", { door: "A", version: 6 }, 409);
  assert.equal(call(east.b, "poll").stage, "parked");
  assert.deepEqual(call(south.b, "poll").doors, { rider: null, driver: "C" });
  assert.equal(call(done.a, "poll").stage, "done");
  assert.equal(call(done.a, "poll").version, 7);
  restart();
  assert.deepEqual(call(east.a, "poll").unavailable, ["A"]);
  operator("open", "A");
  const restored = call(west.b, "poll");
  assert.equal(restored.stage, "waiting");
  assert.deepEqual(restored.doors, before.doors);
  assert.deepEqual(restored.unavailable, []);
  assert.throws(() => operator("close", "Z"), /Unknown entrance/);
});

test("failure midway through a closure rolls back every affected room and venue flag", (t) => {
  const { operator, pair, call, file } = life(t);
  const x = pair("A"),
    y = pair("A");
  const db = new DatabaseSync(file);
  try {
    db.exec(
      "CREATE TRIGGER halt BEFORE UPDATE ON rooms WHEN NEW.rowid=2 BEGIN SELECT RAISE(ABORT,'closure failed'); END",
    );
    assert.throws(() => operator("close", "A"), /closure failed/);
    db.exec("DROP TRIGGER halt");
    assert.deepEqual(operator("status").closed, []);
    for (const r of [x, y]) assert.equal(call(r.a, "poll").stage, "parked");
  } finally {
    db.close();
  }
});

test("100 repeated pickups, no cross-room credentials, no terminal leakage or accidental role changes", (t) => {
  const { operator, pair, call, advance, sweep, restart, file } = life(t);
  let prior;
  for (let i = 0; i < 100; i++) {
    const current = pair("ABC"[i % 3]);
    const { a, b } = current;
    call({ ...a, role: "driver" }, "park", { version: 5 }, 409);
    call({ ...b, role: "rider" }, "ack", { version: 5 }, 409);
    if (prior) {
      call({ ...a, id: prior.a.id }, "poll", {}, 410);
      call({ ...prior.b, id: b.id }, "poll", {}, 410);
      call({ ...prior.a, id: b.id }, "end", { version: 5 }, 410);
      call({ key: hex() }, "join", { id: prior.invite }, 410);
      call({ key: hex() }, "create", { pass: prior.pass }, 401);
      call(prior.b, "end", { version: 7 });
      call(prior.a, "poll", {}, 410);
    }
    call(a, "ack", { version: 5 });
    call(a, "finish", { version: 6 });
    if (i % 10 === 0) restart();
    prior = current;
  }
  advance(TTL);
  sweep();
  call(prior.b, "poll", {}, 410);
  assert.equal(operator("status").unused, 0);
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    assert.equal(db.prepare("SELECT COUNT(*) n FROM rooms").get().n, 0);
    assert.equal(
      db.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
  } finally {
    db.close();
  }
});

async function net(t, options = {}, limit = 3000) {
  const file = workspace(t);
  let clock = 120000;
  const server = makeServer(() => clock, file, limit, options);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const port = server.address().port;
  const post = (body, headers = {}) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          host: "127.0.0.1",
          port,
          path: "/room",
          method: "POST",
          headers: { "content-type": "application/json", ...headers },
        },
        (res) => {
          let raw = "";
          res.on("data", (chunk) => (raw += chunk));
          res.on("end", () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              data: JSON.parse(raw),
            }),
          );
        },
      );
      req.on("error", reject);
      req.end(typeof body === "string" ? body : JSON.stringify(body));
    });
  return {
    post,
    file,
    server,
    advance: (ms) => (clock += ms),
    issue: () => operate(file, "issue", 1, () => clock)[0],
  };
}

test("managed origin, host, fetch metadata, strict fields, bytes and opaque failures", async (t) => {
  const origin = "https://pickup.example";
  const { post, issue } = await net(t, { origin, requirePass: true });
  const ok = { host: "pickup.example", origin };
  const body = { action: "create", key: hex(), pass: issue() };
  for (const [headers, status] of [
    [{}, 421],
    [{ host: ok.host }, 403],
    [{ ...ok, origin: "null" }, 403],
    [{ ...ok, origin: "https://sibling.example" }, 403],
    [{ ...ok, "Sec-Fetch-Site": "same-site" }, 404],
    [{ ...ok, "Sec-Fetch-Site": "cross-site" }, 404],
    [{ ...ok, "content-type": "application/x-www-form-urlencoded" }, 404],
  ])
    assert.equal((await post(body, headers)).status, status);
  for (const invalid of [
    { ...body, name: "fictional" },
    { ...body, action: "closed" },
    { ...body, nonce: [] },
    { ...body, key: null },
    { action: "approve", key: hex(), id: hex(16), pin: { toString: [] } },
  ]) {
    assert.equal((await post(invalid, ok)).status, 400);
  }
  assert.equal((await post("界".repeat(350), ok)).status, 413);
  const accepted = await post(body, ok);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.headers["access-control-allow-origin"], undefined);
  assert.equal(accepted.headers["cache-control"], "no-store");
  assert.match(accepted.headers["permissions-policy"], /geolocation=\(\)/);
});

test("one pass under 32 concurrent creation attempts yields one owner and survives exact retry", async (t) => {
  const { post, issue } = await net(t, { requirePass: true });
  const pass = issue();
  const jobs = Array.from({ length: 32 }, () => ({
    key: hex(),
    action: "create",
    pass,
  }));
  const results = await Promise.all(jobs.map((x) => post(x)));
  assert.equal(results.filter((x) => x.status === 401).length, 31);
  const winner = results.findIndex((x) => x.status === 200);
  assert(winner >= 0);
  assert.equal((await post(jobs[winner])).data.id, results[winner].data.id);
  for (const result of results)
    if (result.status !== 200) assert.deepEqual(result.data, { error: "pass" });
});

test("rate windows isolate a noisy client and separate admission from updates", async (t) => {
  const { post, advance } = await net(t);
  const a = { action: "create", key: hex() },
    b = { action: "create", key: hex() };
  const aa = (await post(a)).data,
    bb = (await post(b)).data;
  const poll = { action: "poll", id: aa.id, key: a.key };
  for (let i = 0; i < 149; i++) assert.equal((await post(poll)).status, 200);
  const blocked = await post(poll, { "x-forwarded-for": "192.0.2.1" });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.headers["retry-after"], "60");
  const peer = { action: "poll", id: bb.id, key: b.key };
  assert.equal((await post(peer)).status, 200);
  advance(60000);
  assert.equal((await post(poll)).status, 200);
  for (let i = 0; i < 120; i++)
    assert.equal(
      (await post({ action: "join", id: hex(16), key: hex() })).status,
      410,
    );
  assert.equal(
    (await post({ action: "join", id: hex(16), key: hex() })).status,
    429,
  );
  assert.equal((await post(peer)).status, 200);
});

test("configuration fails closed, including second server and unintended database downgrade", async (t) => {
  for (const env of [
    { PORT: "bad" },
    { HOST: "0.0.0.0" },
    { CURBDASH_ORIGIN: "https://pickup.example" },
    { CURBDASH_ACCESS: "open" },
    { CURBDASH_ACCESS: "passes", CURBDASH_DB: "relative.sqlite" },
  ])
    assert.throws(() => configuration(env));
  const good = {
    CURBDASH_ACCESS: "passes",
    CURBDASH_DB: "/tmp/example.sqlite",
    CURBDASH_ORIGIN: "https://pickup.example",
  };
  assert(configuration(good).requirePass);
  for (const v of [
    "http://pickup.example",
    "https://pickup.example/",
    "https://pickup.example/a",
  ])
    assert.throws(() => configuration({ ...good, CURBDASH_ORIGIN: v }));
  const file = workspace(t);
  const s = makeServer(Date.now, file, 3000, { requirePass: true });
  await new Promise((resolve) => s.listen(0, "127.0.0.1", resolve));
  try {
    assert.throws(
      () => makeServer(Date.now, file, 3000, { requirePass: true }),
      /locked/,
    );
  } finally {
    await new Promise((resolve) => s.close(resolve));
  }
  assert.throws(() => makeServer(Date.now, file), /Access mode mismatch/);
});

test("private operator CLI creates an exclusive 0600 file without printing codes", (t) => {
  const file = workspace(t),
    out = file + ".private";
  const run = () =>
    spawnSync(process.execPath, ["venue.js", "issue", "2", out], {
      env: { ...process.env, CURBDASH_DB: file },
      encoding: "utf8",
    });
  const result = run();
  assert.equal(result.status, 0);
  if (process.platform !== "win32")
    assert.equal(statSync(out).mode & 0o777, 0o600);
  const lines = readFileSync(out, "utf8").trim().split("\n");
  assert.equal(lines.length, 2);
  for (const line of lines) {
    assert.match(line, /^[a-f0-9]{32}$/);
    assert(!result.stdout.includes(line));
  }
  assert.notEqual(run().status, 0);
  assert.equal(operate(file, "status").unused, 2);
});

test("full venue preserves unused admission and applies a closure to 500 unfinished rooms", (t) => {
  const { file, operator, call, advance, sweep } = life(t);
  const passes = operator("issue", 500);
  const [reserve] = operator("issue", 1);
  const parties = passes.map((pass) => {
    const rider = { key: hex() };
    rider.id = call(rider, "create", { pass }).id;
    call(rider, "door", { door: "A", version: 0 });
    return rider;
  });
  const waiting = { key: hex() };
  assert.equal(
    call(waiting, "create", { pass: reserve }, 503).error,
    "capacity",
  );
  assert.equal(operator("status").unused, 1);
  assert.equal(
    call(parties[0], "create", { pass: passes[0] }).id,
    parties[0].id,
  );
  const start = performance.now();
  operator("close", "A");
  t.diagnostic(
    "500-room operator transaction including connection setup: " +
      Math.round(performance.now() - start) +
      " ms",
  );
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const q = db.prepare(
      "SELECT COUNT(*) n FROM rooms WHERE json_extract(state,'$.doors.rider') IS NULL AND json_extract(state,'$.v')=2",
    );
    assert.equal(q.get().n, 500);
    for (const user of parties) {
      const r = call(user, "poll");
      assert.equal(r.id, user.id);
      assert.equal(r.events.at(-1).event, "closed");
    }
    call(parties[0], "end", { version: 2 });
    const replacement = call(waiting, "create", { pass: reserve });
    assert.deepEqual(replacement.unavailable, ["A"]);
    assert.equal(operator("status").unused, 0);
    advance(TTL);
    sweep();
    assert.equal(db.prepare("SELECT COUNT(*) n FROM rooms").get().n, 0);
    assert.equal(
      db.prepare("PRAGMA integrity_check").get().integrity_check,
      "ok",
    );
  } finally {
    db.close();
  }
});
