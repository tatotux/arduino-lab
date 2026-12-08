import { chromium, webkit, devices } from "@playwright/test";
import { EXAMPLES } from "../public/examples.js";
import { mkdir, writeFile } from "node:fs/promises";
const origin = process.env.LAB_URL || "http://127.0.0.1:4180";
let rows = (await (await fetch(origin + "/api/projects")).json()).projects;
if (!rows.length) {
  const p = EXAMPLES[0].create();
  p.name = "My first circuit";
  const res = await fetch(origin + "/api/projects/" + p.id, {
    method: "PUT",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ project: p, version: 0 }),
  });
  if (!res.ok) throw new Error(await res.text());
  rows = (await (await fetch(origin + "/api/projects")).json()).projects;
}
await mkdir("var/qa", { recursive: true });
for (const [name, type, settings] of [
  ["desktop", chromium, { viewport: { width: 1440, height: 1000 } }],
  ["iphone", webkit, { ...devices["iPhone 13"] }],
]) {
  const browser = await type.launch();
  const context = await browser.newContext({
    ...settings,
    ignoreHTTPSErrors: true,
  });
  const page = await context.newPage(),
    errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin);
  await page.getByRole("heading", { name: "Your workbench." }).waitFor();
  await page.screenshot({
    path: "var/qa/" + name + "-home.png",
    fullPage: true,
  });
  await page
    .getByRole("button", { name: new RegExp(rows[0].name) })
    .first()
    .click();
  await page.getByLabel("Project name").waitFor();
  await page.screenshot({
    path: "var/qa/" + name + "-logic.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "▶ Simulate", exact: true }).click();
  await page.getByRole("button", { name: "Press", exact: true }).click();
  await page.getByRole("tab", { name: "Circuit", exact: true }).click();
  await page.locator(".led-bulb.on").waitFor();
  await page.screenshot({
    path: "var/qa/" + name + "-circuit.png",
    fullPage: true,
  });
  if (name === "iphone") {
    await page.getByRole("tab", { name: "Code", exact: true }).click();
    await page
      .getByRole("button", { name: "✓ Compile for Uno", exact: true })
      .click();
    await page
      .getByText("✓ Compile finished", { exact: true })
      .waitFor({ timeout: 120000 });
    await page.screenshot({ path: "var/qa/iphone-code.png", fullPage: true });
  }
  await writeFile(
    "var/qa/" + name + "-accessibility.txt",
    await page.locator("body").ariaSnapshot(),
  );
  await browser.close();
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(name + ": live HTTPS smoke and screenshots PASS");
}
