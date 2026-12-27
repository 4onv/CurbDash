import { DatabaseSync } from "node:sqlite";
import { isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { openRooms } from "./rooms.js";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const files = new Map(
  Object.entries({
    "index.html": "text/html",
    "app.js": "text/javascript",
    "landmarks.js": "text/javascript",
    "atlas.js": "text/javascript",
    "offline.js": "text/javascript",
    "style.css": "text/css",
    "winter.svg": "image/svg+xml",
    "header.png": "image/png",
  }).map(([name, type]) => [
    name === "index.html" ? "/" : "/" + name,
    [type, readFileSync(new URL("./public/" + name, import.meta.url))],
  ]),
);

const actions = new Set([
  "create",
  "join",
  "poll",
  "approve",
  "rotate",
  "door",
  "park",
  "ack",
  "finish",
  "reset",
  "end",
]);
const allowedKeys = new Set([
  "action",
  "id",
  "key",
  "role",
  "nonce",
  "version",
  "door",
  "pin",
  "pass",
  "received",
]);
function validRequest(body) {
  if (
    !body ||
    !actions.has(body.action) ||
    Object.keys(body).some((k) => !allowedKeys.has(k))
  )
    return false;
  if (body.pass !== undefined && body.action !== "create") return false;
  if (body.door !== undefined && body.action !== "door") return false;
  if (
    body.pin !== undefined &&
    (body.action !== "approve" ||
      typeof body.pin !== "string" ||
      !/^\d{6}$/.test(body.pin))
  )
    return false;
  for (const [field, length] of [
    ["id", 32],
    ["key", 64],
    ["nonce", 32],
  ]) {
    const v = body[field];
    if (
      v !== undefined &&
      (typeof v !== "string" || v.length !== length || !/^[a-f0-9]+$/.test(v))
    )
      return false;
  }
  if (!body.key || (body.action !== "create" && !body.id)) return false;
  if (body.action === "door" && typeof body.door !== "string") return false;
  if (body.role !== undefined && !["rider", "driver"].includes(body.role))
    return false;
  return ["received", "version"].every(
    (k) => body[k] == null || (Number.isSafeInteger(body[k]) && body[k] >= 0),
  );
}

export function configuration(env) {
  const host = env.HOST || "127.0.0.1",
    port = Number(env.PORT || 3217);
  const file = env.CURBDASH_DB || "curbdash.sqlite";
  const mode = env.CURBDASH_ACCESS || "local",
    origin = env.CURBDASH_ORIGIN || "";
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw Error("Invalid PORT");
  if (!["local", "passes"].includes(mode))
    throw Error("Expected local or passes access");
  const requirePass = mode === "passes";
  if (requirePass && !isAbsolute(file))
    throw Error("Restricted access requires an absolute CURBDASH_DB");
  if (!["127.0.0.1", "::1"].includes(host) && !origin)
    throw Error("Use loopback or set a dedicated HTTPS origin");
  if (
    origin &&
    (!requirePass ||
      !origin.startsWith("https://") ||
      new URL(origin).origin !== origin)
  )
    throw Error("A public origin requires passes and an exact HTTPS origin");
  return { host, port, file, origin, requirePass };
}

export function makeServer(
  now = Date.now,
  file = ":memory:",
  limit = 3000,
  options = {},
) {
  const { origin = "", requirePass = false } = options;
  // A second Node process would have its own, inaccurate heartbeat map.
  // A separate empty SQLite database holds a process-lifetime OS lock.
  let lease, rooms;
  try {
    if (file !== ":memory:") {
      lease = new DatabaseSync(file + ".lock");
      lease.exec("BEGIN EXCLUSIVE");
    }
    rooms = openRooms(file, now, { requirePass });
  } catch (err) {
    lease?.close();
    throw err;
  }
  const index = Buffer.from(
    files
      .get("/")[1]
      .toString()
      .replace(
        "<body>",
        requirePass ? '<body data-restricted="true">' : "<body>",
      ),
  );
  const rates = new Map(),
    sessions = new Map();
  function retire(nowMinute) {
    for (const map of [rates, sessions])
      for (const [id, bucket] of map)
        if (bucket.minute !== nowMinute) map.delete(id);
  }
  const timer = setInterval(() => {
    try {
      rooms.sweep();
    } catch {
      console.error("CurbDash retention sweep failed. Check database access.");
    }
    retire(Math.floor(now() / 60000));
  }, 5000);
  timer.unref();
  const server = createServer(
    {
      headersTimeout: 6000,
      requestTimeout: 10000,
      connectionsCheckingInterval: 1000,
      maxHeaderSize: 8192,
    },
    async (req, res) => {
      res.setHeader(
        "Permissions-Policy",
        "geolocation=(), camera=(), microphone=()",
      );
      res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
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
      const host = req.headers.host;
      const targets = origin
        ? [new URL(origin).host]
        : ["localhost", "127.0.0.1", "[::1]"].map(
            (x) => x + ":" + req.socket.localPort,
          );
      if (!targets.includes(host)) return reply(421, { error: "host" });
      if (
        req.headers.origin !== undefined &&
        req.headers.origin !== (origin || "http://" + host)
      )
        return reply(403, { error: "origin" });
      if (req.method === "GET" && files.has(req.url)) {
        const [type, file] = files.get(req.url);
        res.writeHead(200, { "Content-Type": type });
        return res.end(req.url === "/" ? index : file);
      }
      if (
        req.method !== "POST" ||
        req.url !== "/room" ||
        req.headers["content-type"] !== "application/json" ||
        (req.headers["sec-fetch-site"] &&
          req.headers["sec-fetch-site"] !== "same-origin")
      )
        return reply(404, {});
      if (origin && !req.headers.origin) return reply(403, { error: "origin" });
      const throttle = () => {
        res.setHeader(
          "Retry-After",
          String(60 - (Math.floor(now() / 1000) % 60)),
        );
        reply(429, { error: "throttled" });
      };
      const ip = req.socket.remoteAddress;
      const minute = Math.floor(now() / 60000);
      const bucket = rates.get(ip) ?? { minute, n: 0, starts: 0 };
      if (bucket.minute !== minute)
        Object.assign(bucket, { minute, n: 0, starts: 0 });
      if (rates.size >= 2048 && !rates.has(ip)) {
        for (const [address, b] of rates)
          if (b.minute !== minute) rates.delete(address);
        if (rates.size >= 2048) return throttle();
      }
      rates.set(ip, bucket);
      if (++bucket.n > limit) return throttle();
      const chunks = [];
      let bytes = 0;
      if (Number(req.headers["content-length"]) > 1024)
        return reply(413, { error: "large" });
      try {
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 1024) return reply(413, { error: "large" });
          chunks.push(chunk);
        }
        const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (!validRequest(input)) return reply(400, { error: "invalid" });
        if (["join", "create"].includes(input.action) && ++bucket.starts > 120)
          return throttle();
        const token = createHash("sha256")
          .update("rate:" + input.key)
          .digest("hex");
        const client = sessions.get(token);
        if (client?.minute === minute) {
          if (++client.count > 150) return throttle();
        } else if (sessions.size < 4096 || client)
          sessions.set(token, { minute, count: 1 });
        else return throttle();
        const result = rooms.request(input);
        reply(result.status, result.data);
      } catch (err) {
        reply(err instanceof SyntaxError ? 400 : 503, {});
      }
    },
  );
  server.requestTimeout = 10000;
  server.on("close", () => {
    clearInterval(timer);
    rooms.close();
    lease?.close();
  });
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.umask(0o077);
  const config = configuration(process.env);
  const { host, port, file } = config;
  const server = makeServer(Date.now, file, 3000, config).listen(
    port,
    host,
    () =>
      console.log(
        "CurbDash at " + (config.origin || "http://" + host + ":" + port),
      ),
  );
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => server.close());
}
