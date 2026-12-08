import { EXAMPLES } from "../public/examples.js";
import { mkdir, writeFile } from "node:fs/promises";
const origin = process.env.LAB_URL || "http://127.0.0.1:4180";
const results = [];
for (const example of EXAMPLES) {
  const res = await fetch(origin + "/api/compile", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ project: example.create() }),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(example.name + ": " + JSON.stringify(result));
  const hex = await fetch(origin + result.hex);
  if (!hex.ok || !(await hex.text()).startsWith(":"))
    throw new Error("Invalid Intel HEX for " + example.name);
  results.push({
    example: example.name,
    buildId: result.buildId,
    log: result.log,
  });
  console.log("PASS " + example.name + "\n" + result.log);
}
await mkdir("var/qa", { recursive: true });
await writeFile(
  "var/qa/compiler-results.json",
  JSON.stringify(results, null, 2),
);
console.log(results.length + " examples compiled to Intel HEX.");
