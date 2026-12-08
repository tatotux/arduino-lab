import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../server.mjs";
const dir = mkdtempSync(path.join(os.tmpdir(), "arduino-e2e-"));
const app = createApp({ dataDir: dir, origin: "http://127.0.0.1:4181" });
const server = http.createServer(app.handler);
server.listen(4181, "127.0.0.1");
function stop() {
  server.close(() => {
    app.db.close();
    rmSync(dir, { recursive: true, force: true });
    process.exit(0);
  });
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
