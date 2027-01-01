import test from "node:test";
import assert from "node:assert/strict";
import { browserProjects } from "../public/browser-projects.js";
test("local project versions, stale writes, restore and delete", () => {
  const store = Object.create({
    getItem(k) {
      return this[k];
    },
    setItem(k, v) {
      this[k] = v;
    },
    removeItem(k) {
      delete this[k];
    },
  });
  const call = (path, method, version) =>
    browserProjects(
      "/api/projects" + path,
      {
        method,
        body: JSON.stringify({ project: { name: "Uno", id: "a" }, version }),
      },
      store
    );
  for (let i = 0; i < 32; i++)
    assert.equal(call("/a", "PUT", i).version, i + 1);
  assert.equal(call("").projects[0].name, "Uno");
  assert.equal(call("/a/revisions").revisions.length, 30);
  assert.equal(call("/a/revisions/3").version, 3);
  assert.throws(() => call("/a", "PUT", 2), { status: 409 });
  call("/a", "DELETE", 32);
  assert.deepEqual(call("").projects, []);
  assert.throws(() => browserProjects("/api/upload", {}, store));
});
