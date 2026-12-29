import { expect, test } from "./lab"

test("a failed Auto Apply import offers a reload that restores the page", async ({ page }) => {
  await page.route(/\/assets\/App-[^/]+\.js$/, (route) => route.abort("failed"), { times: 1 })
  await page.goto("/#auto-apply")
  const alert = page.getByRole("alert")
  await expect(alert).toContainText("This page couldn’t load")
  await alert.getByRole("button", { name: "Reload" }).click()
  await expect(page.getByRole("button", { name: "Auto Apply" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Datasets" })).toBeVisible()
  await expect(alert).toHaveCount(0)
})

test("a rejected lazy Resume Reader page leaves navigation available", async ({ page }) => {
  await page.route(/\/assets\/Datasets-[^/]+\.js$/, (route) => route.abort("failed"), { times: 1 })
  await page.goto("/")
  await page.getByRole("button", { name: "Datasets" }).click()
  await expect(page.getByRole("alert").getByRole("button", { name: "Reload" })).toBeVisible()
  await page.getByRole("button", { name: "History" }).click()
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible()
  await expect(page.getByRole("alert")).toHaveCount(0)
})
