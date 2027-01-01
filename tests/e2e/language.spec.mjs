import { test, expect } from "@playwright/test";

test.use({ locale: "es-CR" });
test("Spanish UI and language changes keep the current project", async ({page}) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.locator("h1")).toContainText("Tu banco de trabajo");
  await page.getByRole("button", {name:/Construir mi primer circuito/}).click();
  await expect(page.getByLabel("Nombre del proyecto")).toHaveValue("Tu primer circuito");
  await page.getByRole("button", {name:"English"}).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Project name")).toHaveValue("Tu primer circuito");
  await page.reload();
  await expect(page.getByRole("button", {name:"Español"})).toBeVisible();
  await expect(page.getByText("Tu primer circuito",{exact:true}).first()).toBeVisible();
});
