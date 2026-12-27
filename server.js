import { createServer } from "node:http";
import { openRooms } from "./rooms.js";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const files = new Map(
  Object.entries({
    "index.html": "text/html",
    "app.js": "text/javascript",
    "atlas.js": "text/javascript",
    "offline.js": "text/javascript",
    "style.css": "text/css",
    "winter.svg": "image/svg+xml",
    "CurbDash.png": "image/png",
  }).map(([name, type]) => [
    name === "index.html" ? "/" : "/" + name,
    [type, readFileSync(new URL("./public/" + name, import.meta.url))],
  ]),
);

export function makeServer(now = Date.now, file = ":memory:", limit = 3000) {
  const rooms = openRooms(file, now);
  const timer = setInterval(() => {
    try {
      rooms.sweep();
    } catch {
      console.error("CurbDash retention sweep failed. Check database access.");
    }
    for (const [ip, bucket] of rates)
      if (bucket.minute !== Math.floor(now() / 60000)) rates.delete(ip);
  }, 5000);
  timer.unref();
  const rates = new Map();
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
    const ip = req.socket.remoteAddress;
    const minute = Math.floor(now() / 60000);
    const bucket = rates.get(ip) ?? { minute, n: 0, starts: 0 };
    if (bucket.minute !== minute)
      Object.assign(bucket, { minute, n: 0, starts: 0 });
    if (rates.size >= 2048 && !rates.has(ip)) {
      for (const [address, b] of rates)
        if (b.minute !== minute) rates.delete(address);
      if (rates.size >= 2048) return reply(429, {});
    }
    rates.set(ip, bucket);
    if (++bucket.n > limit) return reply(429, {});
    let body = "";
    try {
      req.setEncoding("utf8");
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 1024) return reply(413, {});
      }
      const input = JSON.parse(body);
      if (!input || typeof input.action !== "string") return reply(400, {});
      if (["join", "create"].includes(input.action) && ++bucket.starts > 120)
        return reply(429, {});
      const result = rooms.request(input);
      reply(result.status, result.data);
    } catch (err) {
      reply(err instanceof SyntaxError ? 400 : 503, {});
    }
  });
  server.requestTimeout = 10000;
  server.on("close", () => {
    clearInterval(timer);
    rooms.close();
  });
  return server;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.umask(0o077);
  const host = process.env.HOST || "127.0.0.1";
  const port = Number(process.env.PORT || 3217);
  makeServer(Date.now, process.env.CURBDASH_DB || "curbdash.sqlite").listen(
    port,
    host,
    () => console.log("CurbDash at http://" + host + ":" + port),
  );
}
