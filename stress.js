// Loopback only. No live server, credentials or patient information needed.
import { makeServer } from "./server.js";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "curbdash-load-"));
const server = makeServer(Date.now, join(dir, "load.sqlite"));
const hex = (n) => randomBytes(n).toString("hex");
const latencies = [];
let conflicts = 0,
  duplicates = 0;
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
async function request(client, action, version, extra = {}) {
  const start = performance.now();
  const response = await fetch(
    "http://127.0.0.1:" + server.address().port + "/room",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...client,
        action,
        version,
        nonce: hex(16),
        ...extra,
      }),
    },
  );
  const data = await response.json();
  latencies.push(performance.now() - start);
  if (response.status === 409) {
    conflicts++;
    return null;
  }
  assert.equal(response.status, 200);
  if (data.duplicate) duplicates++;
  if (action === "end") assert.deepEqual(data, { closed: true });
  else if (client.id) assert.equal(data.id, client.id);
  return data;
}
async function pickup(i) {
  const rider = { key: hex(32) },
    driver = { key: hex(32) };
  const door = "ABC"[i % 3];
  const { id, invite } = await request(rider, "create");
  rider.id = driver.id = id;
  const { challenge } = await request({ key: driver.key }, "join", null, {
    id: invite,
  });
  await request(rider, "approve", 1, { pin: challenge });
  const choices = await Promise.all(
    [rider, driver].map((c) => request(c, "door", 2, { door })),
  );
  assert.equal(choices.filter(Boolean).length, 1);
  await request(choices[0] ? driver : rider, "door", 3, { door });
  const nonce = hex(16);
  const attempts = await Promise.all(
    Array.from({ length: 3 }, () => request(driver, "park", 4, { nonce })),
  );
  assert.equal(attempts.filter((s) => !s.duplicate).length, 1);
  const signal = await request(rider, "poll");
  assert.equal(signal.stage, "parked");
  assert.equal(signal.doors.rider, door);
  assert.equal(signal.events.filter((e) => e.event === "park").length, 1);
  await request(rider, "poll", null, { received: 5 });
  assert.ok((await request(driver, "poll")).delivered);
  // An acknowledgment racing cancellation must have exactly one winner.
  const race = await Promise.all([
    request(rider, "ack", 5),
    request(driver, "reset", 5),
  ]);
  assert.equal(race.filter(Boolean).length, 1);
  const pair = await Promise.all(
    [rider, driver].map((c) => request(c, "poll")),
  );
  assert.deepEqual(pair[0].events, pair[1].events);
  assert.equal(pair[0].stage, race[0] ? "ack" : "waiting");
  await request(rider, "end", 6);
  return id;
}
try {
  const start = performance.now();
  const ids = await Promise.all(
    Array.from({ length: 40 }, (_, i) => pickup(i)),
  );
  assert.equal(new Set(ids).size, 40);
  assert.equal(duplicates, 80);
  assert.equal(conflicts, 80);
  latencies.sort((a, b) => a - b);
  console.log({
    rooms: ids.length,
    clients: ids.length * 2,
    requests: latencies.length,
    conflicts,
    duplicates,
    elapsedMs: Math.round(performance.now() - start),
    p95Ms: Math.round(latencies[Math.ceil(latencies.length * 0.95) - 1]),
  });
} finally {
  await new Promise((resolve) => server.close(resolve));
  rmSync(dir, { recursive: true });
}
