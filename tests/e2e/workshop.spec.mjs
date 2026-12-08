import { test, expect } from "@playwright/test";
async function firstCircuit(page) {
  await page.goto("/");
  await page
    .getByRole("button", { name: /Build my first circuit/ })
    .click();
  await expect(page.getByLabel("Project name")).toHaveValue(
    "Your first circuit",
  );
  await expect(page.getByText(/Saved on server/)).toBeVisible();
}
test("iPhone responsive home, example, simulation, physical LED and server persistence", async ({
  page,
}, info) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await firstCircuit(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const name = "Saved circuit " + info.project.name;
  await page.getByLabel("Project name").fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Saved on server/)).toBeVisible();
  await page.getByRole("button", { name: "▶ Simulate", exact: true }).click();
  await page.getByRole("button", { name: "Press", exact: true }).click();
  await expect(page.locator(".node-value")).toHaveText("1");
  await page.getByRole("tab", { name: "Circuit", exact: true }).click();
  await expect(page.locator(".led-bulb")).toHaveClass(/on/);
  await page.getByRole("button", { name: "Release", exact: true }).click();
  await expect(page.locator(".led-bulb")).not.toHaveClass(/on/);
  await page.screenshot({
    path: info.outputPath("circuit.png"),
    fullPage: true,
  });
  await page.reload();
  await page.getByRole("button", { name: new RegExp(name) }).click();
  await expect(page.getByLabel("Project name")).toHaveValue(name);
  expect(errors).toEqual([]);
});
test("create blank project, add blocks, connect touch ports, disconnect and undo", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "＋ New project", exact: true })
    .click();
  await page.getByRole("button", { name: /Blank project/ }).click();
  await page
    .getByRole("button", { name: "＋ Add block", exact: true })
    .click();
  await page.getByRole("button", { name: "↧ Push button", exact: true }).click();
  await page
    .getByRole("button", { name: "＋ Add block", exact: true })
    .click();
  await page.getByRole("button", { name: "◉ LED", exact: true }).click();
  await page
    .getByRole("button", { name: "Push button output", exact: true })
    .click();
  await page
    .getByRole("button", { name: "LED input IN", exact: true })
    .click();
  await expect(page.getByText(/2 blocks · 1 wires/)).toBeVisible();
  await page.getByRole("button", { name: "▶ Simulate", exact: true }).click();
  await page.getByRole("button", { name: "Press", exact: true }).click();
  await expect(page.locator(".node-value")).toHaveText("1");
  await page
    .locator("[data-node]")
    .filter({ hasText: "LED" })
    .getByText("LED", { exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Input IN", exact: true })
    .selectOption("");
  await expect(page.getByText(/2 blocks · 0 wires/)).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByText(/2 blocks · 1 wires/)).toBeVisible();
});
test("code and physical wiring export, revisions, copy and safe deletion", async ({
  page,
}) => {
  await firstCircuit(page);
  await page.getByRole("tab", { name: "Code", exact: true }).click();
  await expect(page.locator("pre")).toContainText("INPUT_PULLUP");
  await expect(page.getByRole("table")).toContainText("330 Ω");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "↓ Sketch .ino" }).click();
  expect((await download).suggestedFilename()).toBe("sketch.ino");
  await page.getByRole("button", { name: "Project options" }).click();
  await page.getByRole("button", { name: "Version history" }).click();
  await expect(
    page.getByRole("heading", { name: "Version history" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Project options" }).click();
  await page
    .getByRole("button", { name: "Save copy", exact: true })
    .click();
  await expect(page.getByLabel("Project name")).toHaveValue(
    "Your first circuit · copy",
  );
  await page.getByRole("button", { name: "Project options" }).click();
  await page
    .getByRole("button", { name: "Delete project", exact: true })
    .click();
  await page.getByRole("button", { name: "Delete for good" }).click();
  await expect(
    page.getByRole("heading", { name: "Your workbench." }),
  ).toBeVisible();
});
test("detects cross-device save conflicts and preserves local branch as copy", async ({
  page,
  request,
}) => {
  await firstCircuit(page);
  const project = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("arduino-lab-draft")),
  );
  const remote = { ...project.project, name: "Changed on another device" };
  const response = await request.put("/api/projects/" + remote.id, {
    headers: { Origin: "http://127.0.0.1:4181" },
    data: { project: remote, version: project.version },
  });
  expect(response.ok()).toBe(true);
  await page.getByLabel("Project name").fill("My local branch");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/Conflict · use Save copy/)).toBeVisible();
  await page.getByRole("button", { name: "Project options" }).click();
  await page
    .getByRole("button", { name: "Save copy", exact: true })
    .click();
  await expect(page.getByLabel("Project name")).toHaveValue(
    "My local branch · copy",
  );
  await expect(page.getByText(/Saved on server/)).toBeVisible();
});
