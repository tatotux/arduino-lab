import { DatabaseSync, backup } from "node:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
const destination = process.argv[2];
if (!destination)
  throw new Error("Usage: npm run backup -- /path/to/new/arduino-lab.sqlite");
if (existsSync(destination))
  throw new Error("Destination already exists; it will not be overwritten.");
mkdirSync(path.dirname(path.resolve(destination)), {
  recursive: true,
  mode: 0o700,
});
const db = new DatabaseSync("var/projects.sqlite", { readOnly: true });
try {
  await backup(db, destination);
  console.log("Consistent backup: " + path.resolve(destination));
} finally {
  db.close();
}
