import http from "node:http";
import https from "node:https";
import {
  readFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
} from "node:fs";
import { readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compile, validate, pinout } from "./public/engine.js";
const root = path.dirname(fileURLToPath(import.meta.url));
export function createApp({
  dataDir = path.join(root, "var"),
  origin = process.env.APP_ORIGIN || "http://127.0.0.1:4180",
  cli = process.env.ARDUINO_CLI ||
    path.join(process.env.HOME, ".local/bin/arduino-cli"),
} = {}) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dataDir, "projects.sqlite"));
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,name TEXT NOT NULL,data TEXT NOT NULL,version INTEGER NOT NULL,updated TEXT NOT NULL); CREATE TABLE IF NOT EXISTS revisions(project_id TEXT NOT NULL,version INTEGER NOT NULL,data TEXT NOT NULL,updated TEXT NOT NULL,PRIMARY KEY(project_id,version),FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE);",
  );
  let busy = false;
  const fail = (status, message) =>
    Object.assign(new Error(message), { status });
  const validId = (id) => /^[a-zA-Z0-9_-]{1,80}$/.test(id);
  const run = (args, timeout = 90000) =>
    new Promise((resolve, reject) => {
      const child = spawn(cli, args, {
        env: { ...process.env, ARDUINO_UPDATER_ENABLE_NOTIFICATION: "false" },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let log = "",
        settled = false;
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        if (!settled) {
          settled = true;
          reject(fail(504, "The operation timed out."));
        }
      }, timeout);
      child.stdout.on("data", (d) => {
        log = (log + d).slice(-64000);
      });
      child.stderr.on("data", (d) => {
        log = (log + d).slice(-64000);
      });
      child.on("error", (e) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(
            fail(
              503,
              e.code === "ENOENT"
                ? "Arduino CLI is not installed."
                : e.message,
            ),
          );
        }
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          resolve({ code, log });
        }
      });
    });
  const ports = () => {
    try {
      return readdirSync("/dev")
        .filter((n) => /^tty(ACM|USB)\d+$/.test(n))
        .filter((n) => statSync("/dev/" + n).isCharacterDevice())
        .map((n) => "/dev/" + n);
    } catch {
      return [];
    }
  };
  async function body(req) {
    if (!req.headers["content-type"]?.startsWith("application/json"))
      throw fail(415, "JSON required.");
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      size += c.length;
      if (size > 256000) throw fail(413, "Project is too large.");
      chunks.push(c);
    }
    try {
      return JSON.parse(Buffer.concat(chunks));
    } catch {
      throw fail(400, "Invalid JSON.");
    }
  }
  const handler = async (req, res) => {
    const json = (data, status = 200) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    try {
      const url = new URL(req.url, origin),
        route = url.pathname;
      if (route.startsWith("/api/")) {
        if (
          !["GET", "HEAD"].includes(req.method) &&
          req.headers.origin !== origin
        )
          throw fail(403, "Origin not allowed.");
        if (route === "/api/health" && req.method === "GET")
          return json({ ok: true, compiler: existsSync(cli), busy });
        if (route === "/api/boards" && req.method === "GET")
          return json({
            ports: ports(),
            board: "Arduino Uno",
            fqbn: "arduino:avr:uno",
          });
        if (route === "/api/projects" && req.method === "GET")
          return json({
            projects: db
              .prepare(
                "SELECT id,name,version,updated FROM projects ORDER BY updated DESC",
              )
              .all(),
          });
        const match = route.match(
          /^\/api\/projects\/([a-zA-Z0-9_-]{1,80})(?:\/revisions(?:\/(\d+))?)?$/,
        );
        if (match) {
          const id = match[1],
            revisions = route.includes("/revisions");
          const current = db
            .prepare("SELECT * FROM projects WHERE id=?")
            .get(id);
          if (req.method === "GET") {
            if (!current) throw fail(404, "Project not found.");
            if (revisions && match[2]) {
              const r = db
                .prepare(
                  "SELECT * FROM revisions WHERE project_id=? AND version=?",
                )
                .get(id, Number(match[2]));
              if (!r) throw fail(404, "Version not found.");
              return json({ project: JSON.parse(r.data), version: r.version });
            }
            if (revisions)
              return json({
                revisions: db
                  .prepare(
                    "SELECT version,updated FROM revisions WHERE project_id=? ORDER BY version DESC LIMIT 30",
                  )
                  .all(id),
              });
            return json({
              project: JSON.parse(current.data),
              version: current.version,
            });
          }
          if (req.method === "PUT" && !revisions) {
            const input = await body(req),
              p = input.project;
            if (!p || p.id !== id || !validId(p.id))
              throw fail(422, "Invalid id.");
            const checked = validate(p);
            if (checked.errors.length)
              throw fail(422, checked.errors.join("\n"));
            if ((current?.version || 0) !== input.version)
              throw fail(
                409,
                "The project changed on another device. Save a copy to keep your changes.",
              );
            if (
              !current &&
              db.prepare("SELECT count(*) AS n FROM projects").get().n >= 500
            )
              throw fail(
                422,
                "Limit is 500 projects. Export and delete the ones you do not use.",
              );
            const version = (current?.version || 0) + 1,
              updated = new Date().toISOString(),
              data = JSON.stringify(p);
            db.exec("BEGIN IMMEDIATE");
            try {
              db.prepare(
                "INSERT INTO projects(id,name,data,version,updated) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,data=excluded.data,version=excluded.version,updated=excluded.updated",
              ).run(id, p.name, data, version, updated);
              db.prepare(
                "INSERT INTO revisions(project_id,version,data,updated) VALUES(?,?,?,?)",
              ).run(id, version, data, updated);
              db.prepare(
                "DELETE FROM revisions WHERE project_id=? AND version<=?",
              ).run(id, version - 30);
              db.exec("COMMIT");
            } catch (e) {
              db.exec("ROLLBACK");
              throw e;
            }
            return json({ version, updated }, current ? 200 : 201);
          }
          if (req.method === "DELETE" && !revisions) {
            if (!current) throw fail(404, "Project not found.");
            const input = await body(req);
            if (input.version !== current.version)
              throw fail(409, "The project changed. Reload before deleting.");
            db.prepare("DELETE FROM projects WHERE id=?").run(id);
            return json({ ok: true });
          }
        }
        if (route === "/api/compile" && req.method === "POST") {
          if (busy)
            throw fail(
              429,
              "The compiler is busy. Try again in a few seconds.",
            );
          const { project: p } = await body(req);
          let code;
          try {
            code = compile(p);
          } catch (e) {
            throw fail(422, e.message);
          }
          busy = true;
          try {
            const buildId = randomUUID(),
              dir = path.join(dataDir, "builds", buildId),
              sketch = path.join(dir, "sketch"),
              out = path.join(dir, "out");
            await mkdir(sketch, { recursive: true });
            await writeFile(path.join(sketch, "sketch.ino"), code);
            await writeFile(path.join(dir, "project.json"), JSON.stringify(p));
            const result = await run(
              [
                "compile",
                "--fqbn",
                "arduino:avr:uno",
                "--warnings",
                "default",
                "--output-dir",
                out,
                sketch,
              ],
              120000,
            );
            if (result.code !== 0)
              return json(
                { error: "Compile failed.", log: result.log },
                422,
              );
            // Keep at most 30 recent builds; never delete the build being returned.
            const builds = path.join(dataDir, "builds");
            const older = readdirSync(builds)
              .filter((n) => n !== buildId)
              .map((n) => ({ n, t: statSync(path.join(builds, n)).mtimeMs }))
              .sort((a, b) => b.t - a.t)
              .slice(29);
            for (const item of older)
              await rm(path.join(builds, item.n), {
                recursive: true,
                force: true,
              });
            return json({
              buildId,
              log: result.log,
              hex: "/api/builds/" + buildId + "/hex",
              code,
              pinout: pinout(p),
            });
          } finally {
            busy = false;
          }
        }
        const build = route.match(/^\/api\/builds\/([a-f0-9-]{36})\/hex$/);
        if (build && req.method === "GET") {
          const file = path.join(
            dataDir,
            "builds",
            build[1],
            "out",
            "sketch.ino.hex",
          );
          res.setHeader(
            "Content-Disposition",
            'attachment; filename="arduino-lab-uno.hex"',
          );
          res.setHeader("Content-Type", "application/octet-stream");
          return res.end(await readFile(file));
        }
        if (route === "/api/upload" && req.method === "POST") {
          if (busy) throw fail(429, "Another operation is running.");
          const input = await body(req);
          if (
            input.confirm !== true ||
            !ports().includes(input.port) ||
            !/^[a-f0-9-]{36}$/.test(input.buildId)
          )
            throw fail(422, "Pick a USB board and confirm the upload.");
          const dir = path.join(dataDir, "builds", input.buildId);
          if (!existsSync(path.join(dir, "out", "sketch.ino.hex")))
            throw fail(404, "Compile the project again.");
          busy = true;
          try {
            const result = await run(
              [
                "upload",
                "--fqbn",
                "arduino:avr:uno",
                "--port",
                input.port,
                "--input-dir",
                path.join(dir, "out"),
              ],
              60000,
            );
            return json(
              result.code === 0
                ? { ok: true, log: result.log }
                : {
                    error:
                      "Upload failed. Check the board, the USB cable and the port permissions.",
                    log: result.log,
                  },
              result.code === 0 ? 200 : 422,
            );
          } finally {
            busy = false;
          }
        }
        throw fail(404, "Route not found.");
      }
      if (!["GET", "HEAD"].includes(req.method))
        throw fail(405, "Method not allowed.");
      const publicDir = path.join(root, "public"),
        file = path.resolve(
          publicDir,
          "." + decodeURIComponent(route === "/" ? "/index.html" : route),
        );
      if (!file.startsWith(publicDir + path.sep))
        throw fail(404, "Not found.");
      const types = {
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".json": "application/json",
        ".webmanifest": "application/manifest+json",
        ".svg": "image/svg+xml",
        ".png": "image/png",
      };
      const data = await readFile(file);
      res.setHeader(
        "Content-Type",
        types[path.extname(file)] || "application/octet-stream",
      );
      res.setHeader("Cache-Control", "no-cache");
      res.end(req.method === "HEAD" ? undefined : data);
    } catch (e) {
      const status = e.status || (e.code === "ENOENT" ? 404 : 500);
      if (status === 500) console.error(e);
      json(
        {
          error:
            status === 500
              ? "Internal error. Check the service log."
              : e.message,
        },
        status,
      );
    }
  };
  return { handler, db };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const app = createApp();
  const server = process.env.TLS_KEY
    ? https.createServer(
        {
          key: readFileSync(process.env.TLS_KEY),
          cert: readFileSync(process.env.TLS_CERT),
        },
        app.handler,
      )
    : http.createServer(app.handler);
  server.listen(
    Number(process.env.PORT || 4180),
    process.env.HOST || "127.0.0.1",
    () =>
      console.log(
        "Arduino Lab: " + (process.env.APP_ORIGIN || "http://127.0.0.1:4180"),
      ),
  );
  process.on("SIGTERM", () =>
    server.close(() => {
      app.db.close();
      process.exit(0);
    }),
  );
}
