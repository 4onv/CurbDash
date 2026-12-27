import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const files = new Map(
  Object.entries({
    "index.html": "text/html",
    "app.js": "text/javascript",
    "style.css": "text/css",
    "winter.svg": "image/svg+xml",
    "CurbDash.png": "image/png",
  }).map(([name, type]) => [
    name === "index.html" ? "/" : "/" + name,
    [type, readFileSync(new URL("./public/" + name, import.meta.url))],
  ]),
);

export function makeServer(now = Date.now) {
  const rooms = new Map();
  const token = () => randomBytes(24).toString("hex");
  function sweep() {
    for (const [id, r] of rooms) if (now() >= r.until) rooms.delete(id);
  }
  const timer = setInterval(sweep, 5000);
  timer.unref();
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    function reply(status, data) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    }
    if (req.method === "GET" && files.has(req.url)) {
      const [type, file] = files.get(req.url);
      res.writeHead(200, { "Content-Type": type });
      return res.end(file);
    }
    if (
      req.method !== "POST" ||
      req.url !== "/room" ||
      req.headers["content-type"] !== "application/json" ||
      req.headers["sec-fetch-site"] === "cross-site"
    )
      return reply(404, {});
    let body = "";
    try {
      for await (const part of req) {
        body += part;
        if (body.length > 1024) return reply(413, {});
      }
      const { action, id, key, version, door } = JSON.parse(body);
      sweep();
      const t = now();
      if (action === "create") {
        if (rooms.size >= 500) return reply(503, {});
        let code;
        do {
          code = randomBytes(5).toString("hex").toUpperCase();
        } while (rooms.has(code));
        const rider = token();
        rooms.set(code, {
          rider,
          driver: null,
          until: t + 1200000,
          seen: { rider: t, driver: 0 },
          doors: { rider: null, driver: null },
          stage: "waiting",
          v: 0,
          at: t,
        });
        return reply(200, { id: code, key: rider, role: "rider" });
      }
      const r = rooms.get(id);
      if (!r) return reply(410, {});
      if (action === "join") {
        if (r.driver) return reply(409, {});
        r.driver = token();
        r.seen.driver = t;
        r.v++;
        return reply(200, { id, key: r.driver, role: "driver" });
      }
      const role =
        key === r.rider ? "rider" : key && key === r.driver ? "driver" : null;
      if (!role) return reply(403, {});
      if (action === "end") {
        rooms.delete(id);
        return reply(200, {});
      }
      function set(stage) {
        r.stage = stage;
        r.at = t;
        r.v++;
      }
      // Invalidate before renewing either heartbeat, even if both tabs slept.
      const late = () => Object.values(r.seen).some((time) => t - time >= 8000);
      if (
        r.stage !== "waiting" &&
        r.stage !== "done" &&
        (late() || t - r.at >= 90000)
      )
        set("waiting");
      r.seen[role] = t;
      const online = !!r.driver && !late();
      const match = r.doors.rider && r.doors.rider === r.doors.driver;
      if (action !== "poll") {
        if (version !== r.v || r.stage === "done") return reply(409, {});
        if (action === "door" && ["A", "B", "C"].includes(door)) {
          r.doors[role] = door;
          set("waiting");
        } else if (action === "reset") set("waiting");
        else if (!match || !online) return reply(409, {});
        else if (
          role === "driver" &&
          action === "park" &&
          r.stage === "waiting"
        )
          set("parked");
        else if (role === "rider" && action === "ack" && r.stage === "parked")
          set("ack");
        else if (role === "rider" && action === "finish" && r.stage === "ack")
          set("done");
        else return reply(409, {});
      }
      return reply(200, {
        doors: r.doors,
        stage: r.stage,
        version: r.v,
        paired: !!r.driver,
        online,
        remaining: r.until - t,
        fresh: 90000 - (t - r.at),
      });
    } catch {
      return reply(400, {});
    }
  });
  server.on("close", () => clearInterval(timer));
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const host = process.env.HOST || "127.0.0.1";
  const port = Number(process.env.PORT || 3217);
  makeServer().listen(port, host, () =>
    console.log("CurbDash at http://" + host + ":" + port),
  );
}
