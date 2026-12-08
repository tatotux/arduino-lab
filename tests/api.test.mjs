import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "../server.mjs";
import { EXAMPLES } from "../public/examples.js";
test("persistent projects, revisions, conflicts, unsafe requests and private files", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "arduino-test-")),
    origin = "http://lab.test";
  const app = createApp({ dataDir: dir, origin, cli: "/no/compiler" }),
    server = http.createServer(app.handler);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  const request = (url, method = "GET", body, withOrigin = true) =>
    fetch(base + url, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(withOrigin ? { Origin: origin } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  try {
    const p = EXAMPLES[0].create(),
      route = "/api/projects/" + p.id;
    assert.equal(
      (await request(route, "PUT", { project: p, version: 0 }, false)).status,
      403,
    );
    let res = await request(route, "PUT", { project: p, version: 0 });
    assert.equal(res.status, 201);
    assert.equal((await res.json()).version, 1);
    res = await request(route);
    assert.deepEqual((await res.json()).project, p);
    assert.equal(
      (await request(route, "PUT", { project: p, version: 0 })).status,
      409,
    );
    p.name = "Renombrado";
    assert.equal(
      (await request(route, "PUT", { project: p, version: 1 })).status,
      200,
    );
    res = await request(route + "/revisions");
    assert.equal((await res.json()).revisions.length, 2);
    res = await request(route + "/revisions/1");
    assert.equal((await res.json()).project.name, "Your first circuit");
    res = await request("/api/projects");
    assert.equal((await res.json()).projects[0].name, "Renombrado");
    assert.equal((await request("/server.mjs")).status, 404);
    assert.equal((await request("/var/projects.sqlite")).status, 404);
    assert.equal(
      (await request("/api/compile", "POST", { project: {} })).status,
      422,
    ); // invalid diagrams never reach the compiler
    assert.equal(
      (
        await request("/api/upload", "POST", {
          buildId: "bad",
          port: "/etc/passwd",
          confirm: true,
        })
      ).status,
      422,
    );
    assert.equal((await request(route, "DELETE", { version: 1 })).status, 409);
    assert.equal((await request(route, "DELETE", { version: 2 })).status, 200);
    assert.equal((await request(route)).status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    app.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
