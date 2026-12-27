// Bounded local soak against an isolated Node process. Nothing leaves loopback.
import { fork } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import assert from "node:assert/strict";
import { makeServer } from "./server.js";
import { operate } from "./venue.js";

if (process.argv[2] === "--worker" && process.send) {
  const http = makeServer(Date.now, process.argv[3], 3000, {
    requirePass: true,
  });
  http.listen(0, "127.0.0.1", () => process.send(http.address().port));
  process.once("disconnect", () => http.close());
} else {
  const rounds = Number(process.argv[2] || 1);
  assert(
    Number.isInteger(rounds) && rounds > 0 && rounds <= 60,
    "Supply 1–60 rounds of three minutes each",
  );
  const workspace = mkdtempSync(join(tmpdir(), "curbdash-soak-"));
  const file = join(workspace, "test.sqlite");
  const hex = (n) => randomBytes(n).toString("hex");
  const counts = {
    requests: 0,
    pickups: 0,
    completed: 0,
    crashes: 0,
    isolated: 0,
    expiredSignals: 0,
    heartbeatsLost: 0,
    roomExpiries: 0,
  };
  const allIds = new Set(),
    histogram = new Map();
  let service,
    url,
    max = 0;
  async function boot() {
    service = fork(new URL(import.meta.url), ["--worker", file], {
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    });
    const [port] = await once(service, "message", {
      signal: AbortSignal.timeout(10000),
    });
    url = "http://127.0.0.1:" + port + "/room";
  }
  async function kill() {
    const exit = once(service, "exit");
    service.kill("SIGKILL");
    await exit;
  }
  function stats() {
    const times = [...histogram].sort((a, b) => a[0] - b[0]);
    function pct(f) {
      let n = 0;
      for (const [ms, total] of times) {
        n += total;
        if (n >= counts.requests * f) return ms;
      }
    }
    return {
      ...counts,
      p50Ms: pct(0.5),
      p95Ms: pct(0.95),
      p99Ms: pct(0.99),
      maxMs: max,
      elapsedSec: Math.round((performance.now() - start) / 1000),
    };
  }
  async function post(c, action, extra = {}, expected = 200) {
    const t = performance.now();
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: new URL(url).origin,
      },
      body: JSON.stringify({ ...c, action, nonce: hex(16), ...extra }),
      signal: AbortSignal.timeout(5000),
    });
    const data = await res.json();
    const ms = Math.ceil(performance.now() - t);
    histogram.set(ms, (histogram.get(ms) || 0) + 1);
    max = Math.max(ms, max);
    counts.requests++;
    assert.equal(
      res.status,
      expected,
      action + " returned " + res.status + " at request " + counts.requests,
    );
    if (expected !== 200) {
      assert.equal(data.events, undefined);
      assert.equal(data.doors, undefined);
      return;
    }
    if (c.id && action !== "join" && action !== "end")
      assert.equal(data.id, c.id);
    return data;
  }
  async function create(pass, i) {
    const a = { key: hex(32) },
      b = { key: hex(32) },
      door = "ABC"[i % 3];
    const { id, invite } = await post(a, "create", { pass });
    assert(!allIds.has(id));
    allIds.add(id);
    a.id = b.id = id;
    const { challenge } = await post(b, "join", { id: invite });
    await post(a, "approve", { pin: challenge, version: 1 });
    await post(a, "door", { door, version: 2 });
    await post(b, "door", { door, version: 3 });
    counts.pickups++;
    return { a, b, door, v: 4 };
  }
  const start = performance.now();
  let expiry;
  try {
    await boot();
    for (let round = 0; round < rounds; round++) {
      const base = performance.now();
      const passes = operate(file, "issue", 13);
      if (!expiry) {
        const key = hex(32);
        const { id } = await post({ key }, "create", { pass: passes.pop() });
        expiry = { id, key, t: performance.now() };
      }
      const pairs = await Promise.all(passes.slice(0, 12).map(create));
      await Promise.all(
        pairs.map(async ({ a }, i) => {
          await post(
            { ...a, id: pairs[(i + 1) % pairs.length].a.id },
            "poll",
            {},
            410,
          );
          counts.isolated++;
        }),
      );
      for (let tick = 0; tick < 180; tick++) {
        await delay(Math.max(0, base + tick * 1000 - performance.now()));
        if (tick === 121) {
          await kill();
          counts.crashes++;
          await boot();
        }
        if (expiry && performance.now() - expiry.t > 1207000) {
          const db = new DatabaseSync(file, { readOnly: true });
          try {
            assert.equal(
              db.prepare("SELECT 1 FROM rooms WHERE id=?").get(expiry.id),
              undefined,
            );
          } finally {
            db.close();
          }
          await post({ key: expiry.key, id: expiry.id }, "poll", {}, 410);
          counts.roomExpiries++;
          expiry = null;
        }
        await Promise.all(
          pairs.map(async (p, i) => {
            const { a, b, door } = p;
            const [r, d] = await Promise.all([
              post(a, "poll"),
              i === 0 && tick >= 10 && tick < 24 ? null : post(b, "poll"),
            ]);
            assert.equal(r.role, "rider");
            assert.equal(r.doors.driver, door);
            assert.equal(r.doors.rider, door);
            if (d) {
              assert.equal(d.role, "driver");
              assert.equal(d.doors.rider, door);
            }
            p.v = r.version;
            if (tick === 3 || tick === 111 || tick === 150) {
              const report = await post(b, "park", { version: p.v });
              assert.equal(report.stage, "parked");
              await post(a, "poll", { received: report.version });
              assert.equal((await post(b, "poll")).delivered, true);
            }
            if (tick === 22 && i === 0) {
              assert.equal(r.stage, "waiting");
              assert.equal(r.events.at(-1).event, "lost");
              counts.heartbeatsLost++;
            }
            if (tick === 103 && i > 0) {
              assert.equal(r.stage, "waiting");
              assert.equal(r.events.at(-1).event, "expired");
              counts.expiredSignals++;
            }
            if (tick === 121) {
              assert.equal(r.stage, "waiting");
              assert.equal(r.events.at(-1).event, "restart");
            }
            if (tick === 157) {
              assert.equal(
                (await post(a, "ack", { version: p.v })).stage,
                "ack",
              );
            }
            if (tick === 167) {
              assert.equal(
                (await post(a, "finish", { version: p.v })).stage,
                "done",
              );
            }
            if (tick === 179) {
              assert.equal(r.stage, "done");
              assert.deepEqual(r.events, d.events);
              await post(a, "end", { version: p.v });
              await post(b, "poll", {}, 410);
              counts.completed++;
            }
          }),
        );
      }
      console.log(JSON.stringify({ round: round + 1, ...stats() }));
    }
    if (expiry)
      await post({ id: expiry.id, key: expiry.key }, "end", { version: 0 });
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      assert.equal(db.prepare("SELECT count(*) n FROM rooms").get().n, 0);
      assert.equal(
        db.prepare("PRAGMA integrity_check").get().integrity_check,
        "ok",
      );
    } finally {
      db.close();
    }
    console.log(
      JSON.stringify({ integrity: "ok", remainingRooms: 0, ...stats() }),
    );
  } finally {
    if (service && service.exitCode === null && service.signalCode === null)
      await kill();
    rmSync(workspace, { recursive: true });
  }
}
