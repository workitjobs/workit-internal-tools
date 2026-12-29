import { expect, test, type Page, type Request } from "@playwright/test"
import type { Experiment } from "../src/types/lab"
import type { CompareResponse } from "../src/types/wire"

const resume = "01_latex_jakes"
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const firstColumn = (page: Page) =>
  page.getByRole("columnheader").filter({ has: button(page, "First actions") })
const history = (page: Page): Promise<Experiment[]> =>
  page.evaluate(() => JSON.parse(localStorage.getItem("workit.reader.history.v1") ?? "[]"))

async function compareTwo(page: Page) {
  await page.goto("/")
  await page.getByText(resume, { exact: true }).click()
  await button(page, "Add models").click()
  for (const name of ["First", "Second"]) await page.getByText(name, { exact: true }).last().click()
  await page.keyboard.press("Escape")
  await button(page, "Compare 2 models").click()
  await expect(page.getByText("Completed", { exact: true })).toHaveCount(2)
}

async function rerunFirst(page: Page) {
  await button(page, "First actions").click()
  await page.getByRole("menuitem", { name: "Rerun this model" }).click()
}

for (const action of ["cancel one", "fail request", "cancel all"]) {
  test(`${action} keeps the previous reading across reload without crediting the new attempt`, async ({
    page,
  }) => {
    await compareTwo(page)
    const [original] = await history(page)
    const all = action === "cancel all"
    const fail = action === "fail request"
    const status = fail ? "Failed" : "Canceled"
    // Hold the requests until the UI cancels them, independent of model speed.
    await page.route("**/resume/compare", (route) => {
      if (fail) return route.abort("failed")
    })
    if (all) await button(page, "Rerun 2 models").click()
    else await rerunFirst(page)
    if (!fail) {
      await expect(page.getByText("Running", { exact: true })).toHaveCount(all ? 2 : 1)
      expect((await history(page))[0]).toEqual(original)
      if (all) await button(page, "Cancel").first().click()
      else await firstColumn(page).getByRole("button", { name: "Cancel" }).click()
    }
    const check = async () => {
      await expect(firstColumn(page)).toContainText(status)
      await expect(page.getByText("Showing the previous result", { exact: true })).toHaveCount(all ? 2 : 1)
      await expect(
        page
          .getByRole("row")
          .filter({ has: button(page, "GPA") })
          .getByRole("cell")
          .nth(1),
      ).toContainText("3.92")
      const [saved] = await history(page)
      for (const id of original.modelIds) {
        if (!all && id === "scout-2") expect(saved.models[id]).toEqual(original.models[id])
        else {
          expect(saved.models[id].status).toBe(status.toLowerCase())
          expect(saved.models[id].result).toBeNull()
          expect(saved.models[id].previous).toEqual(original.models[id].result)
        }
      }
    }
    await check()
    await page.unroute("**/resume/compare")
    await page.reload()
    await button(page, "Reopen " + resume).click()
    await check()
    await expect(page.getByText(/^Was /)).toHaveCount(0)
    await page.getByRole("tab", { name: "Metrics" }).click()
    const duration = page.getByRole("row", { name: /^Duration/ }).getByRole("cell")
    await expect(duration.nth(all ? 0 : 1)).toHaveText("—")
    if (all) await expect(duration.last()).toHaveText("—")
    else
      await expect(
        page
          .getByRole("row", { name: /^AI accuracy\s*Answer-key/ })
          .getByRole("cell")
          .nth(1),
      ).toHaveText("—")
    await button(page, "History").click()
    const latest = page
      .getByRole("row")
      .filter({ has: button(page, "Open") })
      .first()
    await expect(latest).toContainText(status)
    await expect(latest.getByText(/\d+\.\d+%/)).toHaveCount(all ? 0 : 1)
    if (all) await expect(latest.getByRole("cell").nth(6)).toHaveText("—")
    // The all-model rerun has a separate, legitimately scored earlier experiment.
    if (all)
      await page
        .getByRole("button", { name: "Delete " + resume })
        .last()
        .click()
    await button(page, "Datasets").click()
    const best = page
      .getByRole("row")
      .filter({ has: button(page, resume + ".pdf") })
      .getByRole("cell")
      .nth(5)
    const second = original.models["scout-2"].result!.run.ai!.score!
    await expect(best).toHaveText(all ? "—" : ((100 * second.right) / second.total).toFixed(1) + "%")
    await button(page, "Playground").click()
    await page.getByRole("tab", { name: "Fields" }).click()
    await firstColumn(page).getByRole("button", { name: "Retry" }).click()
    await expect(firstColumn(page)).toContainText("Completed")
    await expect(firstColumn(page)).not.toContainText("Showing the previous result")
    expect((await history(page))[0].models["scout-1"].previous).toBeNull()
  })
}

test("Compare with excludes a retained reading on either side of a comparison", async ({ page }) => {
  await compareTwo(page)
  // Give First a different scored reading on its second pass. The offline
  // server's Second reading omits the GPA, so both deltas should be visible.
  const [original] = await history(page)
  await page.route("**/resume/compare", async (route) => {
    const response = await route.fetch()
    const json: CompareResponse = await response.json()
    if (json.runs[0].preset === "scout-1") json.runs[0].ai = original.models["scout-2"].result!.run.ai
    await route.fulfill({ response, json })
  })
  await button(page, "Rerun 2 models").click()
  const delta = firstColumn(page).getByText(/^[+−]\d+\.\d$/)
  await expect(delta).toBeVisible()
  await expect(page.getByText("Was 3.92")).toBeVisible()
  await expect(page.getByText("Completed", { exact: true })).toHaveCount(2)
  await page.unroute("**/resume/compare")
  await page.route("**/resume/compare", (route) => route.abort("failed"), { times: 1 })
  await rerunFirst(page)
  await expect(firstColumn(page)).toContainText("Failed")
  await expect(firstColumn(page)).toContainText("Showing the previous result")
  await expect(delta).toHaveCount(0)
  await expect(page.getByText(/^Was /)).toHaveCount(0)
  await button(page, "Rerun 2 models").click()
  await expect(page.getByText("Completed", { exact: true })).toHaveCount(2)
  await expect(delta).toHaveCount(0)
  await expect(page.getByText(/^Was /)).toHaveCount(0)
})

async function sentPrompt(request: Request) {
  const body = await new Response(request.postData(), {
    headers: { "content-type": request.headers()["content-type"] },
  }).formData()
  return JSON.parse(String(body.get("config"))).system_prompt
}

test("the main button, keyboard and column rerun send the open prompt edit", async ({ page }) => {
  await compareTwo(page)
  await button(page, "Show inspector").click()
  await page.getByRole("tab", { name: "Prompt" }).click()
  await button(page, "Edit").click()
  const editor = page.getByRole("textbox", { name: "System prompt" })
  const calls: Request[] = []
  page.on("request", (request) => {
    if (request.url().endsWith("/resume/compare")) calls.push(request)
  })
  await editor.fill("Preserve dates, including expected dates.")
  await button(page, "Rerun 2 models").click()
  await expect.poll(() => calls.length).toBe(2)
  expect(await Promise.all(calls.map(sentPrompt))).toEqual(
    Array(2).fill("Preserve dates, including expected dates."),
  )
  await expect(page.getByText("Completed", { exact: true })).toHaveCount(2)
  await editor.fill("Read all experience.")
  await editor.press("Control+Enter")
  await expect.poll(() => calls.length).toBe(4)
  expect(await Promise.all(calls.slice(2).map(sentPrompt))).toEqual(Array(2).fill("Read all experience."))
  await expect(page.getByText("Completed", { exact: true })).toHaveCount(2)
  await editor.fill("Include all project names.")
  await rerunFirst(page)
  await expect.poll(() => calls.length).toBe(5)
  expect(await sentPrompt(calls[4])).toBe("Include all project names.")
  await expect(firstColumn(page)).toContainText("Completed")
  await editor.fill("Keep job titles.")
  await editor.press("Meta+Enter")
  await expect.poll(() => calls.length).toBe(7)
  expect(await Promise.all(calls.slice(5).map(sentPrompt))).toEqual(Array(2).fill("Keep job titles."))
})

test("prompt preview debounces edits, rejects blanks and discards back to either prior value", async ({
  page,
}) => {
  await compareTwo(page)
  await button(page, "Show inspector").click()
  await page.getByRole("tab", { name: "Prompt" }).click()
  await button(page, "Edit").click()
  const editor = page.getByRole("textbox", { name: "System prompt" })
  const requests: Request[] = []
  await page.clock.install()
  page.on("request", (request) => {
    if (/\/resume\/(prompt|compare)$/.test(request.url())) requests.push(request)
  })
  await editor.fill("   ")
  await expect(button(page, "Rerun 2 models")).toBeDisabled()
  await expect(button(page, "Rerun with this prompt")).toBeDisabled()
  await editor.press("Meta+Enter")
  await page.clock.fastForward(1000)
  expect(requests).toHaveLength(0)
  await button(page, "Datasets").click()
  await page.getByRole("checkbox", { name: "First", exact: true }).click()
  await expect(button(page, "Run evaluation")).toBeDisabled()
  await button(page, "Playground").click()
  await button(page, "Discard edit").click()
  await button(page, "Edit").click()
  expect(await Promise.all(requests.map(sentPrompt))).toEqual([null])
  requests.length = 0
  const preview = page.waitForResponse("**/resume/prompt")
  await editor.fill("Keep")
  await editor.pressSequentially(" all dates.")
  await preview
  await expect(editor).toBeFocused()
  expect(await Promise.all(requests.map(sentPrompt))).toEqual(["Keep all dates."])
  await button(page, "Done").click()
  await button(page, "Edit").click()
  await editor.fill("An unwanted edit.")
  await page.getByRole("tab", { name: "Field", exact: true }).click()
  await page.getByRole("tab", { name: "Prompt" }).click()
  await button(page, "Discard edit").click()
  const compare = page.waitForRequest("**/resume/compare")
  await button(page, "Rerun 2 models").click()
  expect(await sentPrompt(await compare)).toBe("Keep all dates.")
})

test("one edited attempt keeps its prompt and mixed comparison warning after reload", async ({ page }) => {
  await compareTwo(page)
  await button(page, "Show inspector").click()
  await page.getByRole("tab", { name: "Prompt" }).click()
  await button(page, "Edit").click()
  await page.getByRole("textbox", { name: "System prompt" }).fill("Keep all roles.")
  await rerunFirst(page)
  await expect(firstColumn(page)).toContainText("Completed")
  const [saved] = await history(page)
  expect(saved.models["scout-1"].system_prompt).toBe("Keep all roles.")
  expect(saved.models["scout-2"].system_prompt).toBeNull()
  await page.reload()
  await button(page, "History").click()
  await button(page, "Open").first().click()
  await expect(firstColumn(page)).toContainText("Edited prompt")
  await expect(page.getByText(/not directly comparable/)).toBeVisible()
})
