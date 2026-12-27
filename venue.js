// Restricted to the operator's local filesystem. No remote management route.
import { DatabaseSync } from "node:sqlite";
import { randomBytes, createHash } from "node:crypto";
import { closeSync, openSync, writeFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { entrances } from "./public/landmarks.js";

export const digestPass = (pass) =>
  createHash("sha256")
    .update("start:" + pass)
    .digest("hex");
export const PASS_TTL = 60 * 60 * 1000;

export function schema(db) {
  db.exec(`PRAGMA busy_timeout=3000;
  PRAGMA secure_delete=ON;
  PRAGMA synchronous=FULL;
  CREATE TABLE IF NOT EXISTS passes(digest TEXT PRIMARY KEY, expires INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS pass_deadlines ON passes(expires);
  CREATE TABLE IF NOT EXISTS admission(singleton INTEGER PRIMARY KEY CHECK(singleton=1), mode TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS closures(door TEXT PRIMARY KEY);`);
}

// A database never silently changes from a private venue to open creation.
export function admission(db, requirePass) {
  const mode = requirePass ? "passes" : "local";
  db.prepare("INSERT OR IGNORE INTO admission VALUES(1,?)").run(mode);
  if (
    db.prepare("SELECT mode FROM admission WHERE singleton=1").get().mode !==
    mode
  )
    throw Error(
      "Access mode mismatch. Use the original mode or a fresh database.",
    );
}

// The operator and server take the same SQLite writer lock. A closure invalidates
// all affected choices in this transaction, even if both clients are asleep.
export function operate(file, command, arg, now = Date.now) {
  const db = new DatabaseSync(file);
  try {
    schema(db);
    db.exec("BEGIN IMMEDIATE");
    const t = now();
    db.prepare("DELETE FROM passes WHERE expires<=?").run(t);
    let result;
    if (command === "issue") {
      admission(db, true);
      const n = Number(arg);
      if (!Number.isInteger(n) || n < 1 || n > 500)
        throw Error("Issue 1 to 500 passes");
      const stmt = db.prepare("INSERT INTO passes VALUES(?,?)");
      result = Array.from({ length: n }, () => {
        const pass = randomBytes(16).toString("hex");
        stmt.run(digestPass(pass), t + PASS_TTL);
        return pass;
      });
    } else if (command === "status") {
      result = {
        closed: db
          .prepare("SELECT door FROM closures ORDER BY door")
          .all()
          .map((x) => x.door),
        unused: db.prepare("SELECT COUNT(*) n FROM passes").get().n,
      };
    } else {
      if (!Object.hasOwn(entrances, arg)) throw Error("Unknown entrance");
      if (command === "open") {
        db.prepare("DELETE FROM closures WHERE door=?").run(arg);
      } else if (command === "close") {
        db.prepare("INSERT OR IGNORE INTO closures VALUES(?)").run(arg);
        if (
          db
            .prepare(
              "SELECT 1 FROM sqlite_schema WHERE name='rooms' AND type='table'",
            )
            .get()
        ) {
          const update = db.prepare("UPDATE rooms SET state=? WHERE id=?");
          for (const row of db
            .prepare(
              `SELECT id,state FROM rooms WHERE expires>?
            AND json_extract(state,'$.stage')!='done'
            AND (json_extract(state,'$.doors.driver')=? OR json_extract(state,'$.doors.rider')=?)`,
            )
            .all(t, arg, arg)) {
            const r = JSON.parse(row.state);
            for (const side of ["driver", "rider"])
              if (r.doors[side] === arg) r.doors[side] = null;
            r.stage = "waiting";
            r.at = t;
            r.v++;
            r.delivered = false;
            r.events.push({ who: "system", event: "closed", door: arg, t });
            r.events = r.events.slice(-40);
            update.run(JSON.stringify(r), row.id);
          }
        }
      } else throw Error("Expected issue, status, open or close");
      result = { command, door: arg };
    }
    db.exec("COMMIT");
    return result;
  } finally {
    db.close();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  process.umask(0o077);
  const [command, arg, output] = process.argv.slice(2);
  const file = process.env.CURBDASH_DB;
  if (!file || resolve(file) !== file)
    throw Error("Set CURBDASH_DB to an absolute path");
  if (command !== "issue" && !existsSync(file)) throw Error("No such database");
  if (command === "issue") {
    if (!output || resolve(output) !== output)
      throw Error("Supply a new absolute file path for private passes");
    const fd = openSync(output, "wx", 0o600);
    try {
      const passes = operate(file, command, arg);
      writeFileSync(fd, passes.join("\n") + "\n");
    } finally {
      closeSync(fd);
    }
    console.log("Passes written to private file. They expire in one hour.");
  } else console.log(operate(file, command, arg));
}
