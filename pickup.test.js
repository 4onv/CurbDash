import test from "node:test";
import assert from "node:assert/strict";
import { makeServer } from "./server.js";

test("room lifecycle, roles, stale writes and timeouts", async (t) => {
  let time = 100000;
  const server = makeServer(() => time);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  let version = 0;
  async function call(session, action, door, status = 200, v = version) {
    const res = await fetch(
      "http://127.0.0.1:" + server.address().port + "/room",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...session, action, door, version: v }),
      },
    );
    assert.equal(res.status, status, action);
    const data = await res.json();
    version = data.version ?? version;
    return data;
  }
  const rider = await call({}, "create");
  const invite = { id: rider.id };
  const driver = await call(invite, "join");
  await call(invite, "join", null, 409);
  await call(invite, "poll", null, 403);
  await call(rider, "poll");
  await call(rider, "door", "A");
  await call(driver, "door", "B");
  await call(driver, "park", null, 409);
  await call(driver, "door", "A");
  await call(rider, "park", null, 409);
  await call(driver, "park", null, 409, version - 1);
  await call(driver, "park");
  await call(driver, "ack", null, 409);
  await call(rider, "door", "C");
  await call(rider, "ack", null, 409);
  await call(driver, "door", "C");
  await call(driver, "park");
  time += 8001;
  assert.equal((await call(rider, "poll")).online, false);
  assert.equal((await call(driver, "poll")).stage, "waiting");
  await call(driver, "park");
  for (let i = 0; i < 15; i++) {
    time += 6000;
    await call(driver, "poll");
    await call(rider, "poll");
  }
  assert.equal((await call(rider, "poll")).stage, "waiting");
  await call(driver, "park");
  await call(rider, "ack");
  await call(driver, "reset");
  await call(rider, "finish", null, 409);
  await call(driver, "park");
  await call(rider, "ack");
  await call(rider, "finish");
  assert.equal((await call(driver, "poll")).stage, "done");
  time += 1200000;
  await call(rider, "poll", null, 410);
  const second = await call({}, "create");
  await call(second, "end");
  await call(second, "poll", null, 410);
});
