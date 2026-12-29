import { readFileSync } from "node:fs"
import { execFileSync } from "node:child_process"
import { expect, test, type Page } from "@playwright/test"
import path from "node:path"

const dataset = path.resolve(process.env.WORKIT_BACKEND ?? "../../../workit/backend", "data/reading_set")
const resume = "01_latex_jakes"
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true })
const field = (page: Page, label: string) => page.getByRole("row").filter({ has: button(page, label) })

async function select(page: Page, ...names: string[]) {
  await button(page, "Add models").click()
  await expect(page.getByText("Missing key").first()).toBeVisible()
  for (const name of names) await page.getByText(name, { exact: true }).last().click()
  await page.keyboard.press("Escape")
}

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (err) => {
    throw err
  })
  await page.goto("/")
  await expect(page.getByText(resume, { exact: true })).toBeVisible()
})

for (const theme of ["light", "dark"]) {
  test(`${theme} · fallback, timeouts, schema failure, retry and history`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 })
    if (theme === "dark") await button(page, "Toggle theme").click()
    await page.getByText(resume, { exact: true }).click()
    await select(page, "First", "Invalid", "Timeout", "Unsupported")
    const timedOut = page.waitForResponse(async (res) => {
      if (!res.url().endsWith("/resume/compare") || !res.ok()) return false
      return (await res.json()).runs[0]?.model === "Timeout"
    })
    await button(page, "Compare 4 models").click()
    await expect(page.getByText("Completed", { exact: true })).toHaveCount(1)
    await expect(page.getByText("Failed", { exact: true })).toBeVisible()
    await expect(page.getByText("Parser fallback", { exact: true })).toBeVisible()
    await expect(page.getByText("Timed out", { exact: true })).toBeVisible()
    const timeout = (await (await timedOut).json()).runs[0]
    expect(timeout).toMatchObject({
      reason: "model_unavailable",
      fallback: true,
      ai: null,
      seconds: { AI: 0 },
      attempts: [{ error: "interrupted" }],
    })
    expect(timeout.trace).toContainEqual(
      expect.objectContaining({ id: "model", status: "error", ms: expect.any(Number) }),
    )
    await expect(page.getByText("No AI reading")).toHaveCount(3)
    await button(page, "Scorer notes for First").click()
    await expect(page.getByRole("heading", { name: "Scorer notes · First" })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(button(page, "Scorer notes for First")).toBeFocused()
    const activeRow = page.locator('tr[aria-current="true"]')
    await page.keyboard.press("j")
    await expect(activeRow).toHaveCount(1)
    const first = await activeRow.getAttribute("data-row")
    await page.keyboard.press("j")
    await expect(activeRow).not.toHaveAttribute("data-row", first!)
    await page.keyboard.press("k")
    await expect(activeRow).toHaveAttribute("data-row", first!)
    await expect
      .poll(() =>
        activeRow.evaluate((el) => {
          const table = el.closest("table")!
          return (
            el.getBoundingClientRect().top >= table.querySelector("th")!.getBoundingClientRect().bottom - 1 &&
            el.getBoundingClientRect().top < table.parentElement!.getBoundingClientRect().bottom
          )
        }),
      )
      .toBe(true)
    await page.getByRole("radio", { name: "Combined" }).click()
    await expect(page.getByText("Showing parser fallback")).toHaveCount(3)
    await button(page, "Retry").first().click()
    await expect(button(page, "Retry")).toHaveCount(3)
    for (const name of ["Structured", "JSON", "Model response", "Metrics"]) {
      await tab(page, name).click()
      await expect(tab(page, name)).toHaveAttribute("aria-selected", "true")
    }
    await expect(page.getByText("AI accuracy", { exact: true })).toBeVisible()
    await page.reload()
    await button(page, "History").click()
    await button(page, "Open").click()
    await expect(page.getByText("No AI reading")).toHaveCount(3)
  })

  test(`${theme} · upload, parallel requests, cancel, inspect and compare`, async ({ page }) => {
    if (theme === "dark") await button(page, "Toggle theme").click()
    await page
      .locator("input[type=file]")
      .first()
      .setInputFiles(path.join(dataset, resume + ".pdf"))
    await expect(page.locator("canvas")).toBeVisible()
    await select(page, "First", "Second")
    await button(page, "Compare 2 models").click()
    await expect(page.getByText("Completed", { exact: true })).toHaveCount(1)
    await page.getByRole("columnheader").filter({ hasText: "Second" }).getByText("Cancel").click()
    await expect(page.getByText("Canceled", { exact: true })).toBeVisible()
    await button(page, "Retry").click()
    await expect(page.getByText("Completed", { exact: true })).toHaveCount(2)
    await expect(page.getByText(/\d+\.\d+%/)).toHaveCount(0)
    await page.keyboard.press("j")
    await expect(page.getByRole("row").filter({ hasText: "GPA" }).first()).toBeVisible()
    await field(page, "GPA").getByRole("button").filter({ hasText: "3.92" }).click()
    await expect(page.getByText("Each model, stage by stage")).toBeVisible()
    await expect(page.locator("[data-hit]").first()).toBeVisible()
    await button(page, "Close inspector").click()
    await page.getByRole("switch", { name: "Differences only" }).click()
    await expect(field(page, "Degree")).toHaveCount(0)
    await tab(page, "Metrics").click()
    await expect(page.getByText("AI accuracy", { exact: true })).toHaveCount(0)
    await expect(page.getByText("Coverage")).toBeVisible()
  })
}

test("an agent registers a keyed test through the Python client and the UI can open it", async ({
  page,
  request,
  baseURL,
}) => {
  const id = execFileSync(".venv/bin/python", ["-B", "tests/client_smoke.py", new URL(baseURL!).port], {
    env: { ...process.env, WORKIT_BACKEND: path.resolve(dataset, "../.."), PYTHONPATH: "src" },
    cwd: path.resolve("../backend"),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim()
  expect(id).toMatch(/^session-[0-9a-f]{32}$/)
  try {
    await button(page, "Refresh").click()
    await expect(page.getByText("Session tests with supplied keys")).toBeVisible()
    await page.getByText(resume + ".pdf", { exact: true }).click()
    await expect(page.locator("canvas")).toBeVisible()
    await expect(page.getByText("Has answer key")).toBeVisible()
    await button(page, "Run parser only").click()
    await expect(page.getByText("Expected", { exact: true })).toBeVisible()
    await expect(field(page, "GPA").getByText("3.91", { exact: true })).toBeVisible()
    await field(page, "GPA").getByRole("button").last().click()
    await expect(page.getByRole("complementary")).toContainText("3.91")
    await button(page, "Close inspector").click()
    await tab(page, "JSON").click()
    await page.getByRole("textbox", { name: "Search JSON" }).fill("3.91")
    await expect(page.getByText("1 found", { exact: true })).toBeVisible()
    const pending = page.waitForEvent("download")
    await button(page, "Download Expected JSON").click()
    const download = await pending
    expect(download.suggestedFilename()).toMatch(/^workit-lab-.*-expected.json$/)
    expect(JSON.parse(readFileSync(await download.path(), "utf8")).entries[0].gpa).toBe(3.91)
    await download.delete()
    await tab(page, "Metrics").click()
    await expect(page.getByText("Quality", { exact: true })).toBeVisible()
  } finally {
    expect((await request.delete("/resume/tests/" + id)).status()).toBe(204)
  }
  await page.reload()
  await button(page, "History").click()
  await button(page, "Open").click()
  await expect(page.getByText(/Showing saved results/)).toBeVisible()
  await expect(field(page, "GPA").getByText("3.91", { exact: true })).toBeVisible()
  await expect(button(page, "Run parser only")).toBeDisabled()
})

test("DOCX, extracted text, parser-only history and removal", async ({ page }) => {
  await page.locator("input[type=file]").first().setInputFiles(path.join(dataset, "09_docx_table.docx"))
  const doc = page.getByRole("region", { name: "Resume", exact: true })
  await expect(doc.getByText(/Text and structure only/)).toBeVisible()
  await expect(doc.locator("table")).not.toHaveCount(0)
  await page.getByRole("radio", { name: "Extracted text" }).click()
  await expect(doc).not.toContainText(/Text and structure only/)
  await page.keyboard.press("Control+Enter")
  await expect(page.getByText("No model call, no cost")).toBeVisible()
  await expect(page.getByText("Expected", { exact: true })).toHaveCount(0)
  await tab(page, "Metrics").click()
  await expect(page.getByText("Coverage")).toBeVisible()
  const history = await page.evaluate(() => JSON.parse(localStorage.getItem("workit.reader.history.v1")!))
  expect(Object.keys(history[0].source).sort()).toEqual(["file", "id", "type"])
  expect(history[0].answer).toBeNull()
  await page.reload()
  await button(page, "History").click()
  await button(page, "Open").click()
  await expect(page.getByText(/document unavailable/)).toBeVisible()
  await expect(button(page, "Run parser only")).toBeDisabled()
  await button(page, "Settings").click()
  page.once("dialog", async (d) => d.accept())
  await button(page, "Clear history").click()
  await button(page, "History").click()
  await expect(page.getByText(/No runs yet/)).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem("workit.reader.history.v1"))).toBeNull()
})

test("parameter controls, temporary prompts, measured trace, costs and opt-in cache", async ({ page }) => {
  await page.getByText(resume, { exact: true }).click()
  await expect(page.locator("canvas")).toBeVisible()
  await select(page, "First")
  await button(page, "Parameters").click()
  await page.getByRole("combobox", { name: "Maximum output tokens" }).click()
  await page.getByRole("option", { name: "512", exact: true }).click()
  await page.getByRole("radio", { name: "Reuse cache" }).click()
  await page.keyboard.press("Escape")
  await button(page, "Show inspector").click()
  await tab(page, "Prompt").click()
  await button(page, "Edit").click()
  await page
    .getByRole("textbox", { name: "System prompt" })
    .fill("Read each institution accurately. Contact student@example.com.")
  await button(page, "Rerun with this prompt").click()
  await expect(page.getByText("Completed", { exact: true })).toBeVisible()
  await page.getByRole("radio", { name: "Last sent" }).click()
  const inspector = page.getByRole("complementary")
  await expect(inspector).toContainText("Read each institution accurately")
  await expect(inspector).not.toContainText("student@example.com")
  await button(page, "Model parameters").click()
  await expect(inspector).toContainText('"max_tokens": 512')
  await tab(page, "Trace").click()
  await expect(inspector).toContainText("Model call and schema check")
  await inspector.getByRole("button", { name: /Extract document text/ }).click()
  await expect(inspector).toContainText("characters")
  await button(page, "Close inspector").click()
  await tab(page, "Metrics").click()
  await expect(page.getByText("$0.00088", { exact: true })).toBeVisible()
  await tab(page, "Fields").click()
  await button(page, "Rerun").click()
  await expect(page.getByText("Cached reply", { exact: true })).toBeVisible()
  await expect(page.getByText("Completed", { exact: true })).toBeVisible()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("workit.reader.history.v1")!))
  expect(saved[0].models["scout-1"].result.run.prompt).toBeUndefined()
  expect(saved[0].models["scout-1"].result.run.cached).toBeTruthy()
  await button(page, "First actions").click()
  await page.getByRole("menuitem", { name: "Execution trace" }).click()
  await expect(inspector).toContainText("Reuse cached reply")
  await tab(page, "Prompt").click()
  await button(page, "Restore WorkIt's").click()
  await expect(inspector).not.toContainText("Read each institution accurately")
})

test("evaluate a subset, cancel, finish, reopen after reload and inspect without another comparison", async ({
  page,
}) => {
  await button(page, "Datasets").click()
  await page.getByRole("checkbox", { name: "Select all shown" }).click()
  await page.getByRole("checkbox", { name: "Include 01_latex_jakes.pdf" }).click()
  for (const name of ["First", "Second"]) await page.getByRole("checkbox", { name, exact: true }).click()
  await button(page, "Run evaluation").click()
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuemax", "2")
  await button(page, "Cancel").click()
  await expect(page.getByText(/Canceled ·/)).toBeVisible()
  await page.getByRole("button", { name: /Finish .* remaining/ }).click()
  await expect(page.getByText(/Finished · 2 of 2 requests/)).toBeVisible({ timeout: 12000 })
  await page.reload()
  await button(page, "Experiments").click()
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2")
  const paths: string[] = []
  page.on("request", (req) => paths.push(new URL(req.url()).pathname))
  await button(page, "01_latex_jakes.pdf").click()
  await expect(page.getByText("Completed", { exact: true })).toHaveCount(2)
  await expect(field(page, "GPA").getByText("Missing")).toBeVisible()
  await expect(page.locator("canvas")).toBeVisible()
  expect(paths).not.toContain("/resume/compare")
  await button(page, "Experiments").click()
  page.once("dialog", async (dialog) => dialog.accept())
  await button(page, "Delete").click()
  await expect(page.getByText(/No dataset evaluations yet/)).toBeVisible()
})

test("the same file reconnects saved runs after reload, even if renamed", async ({ page }) => {
  const source = path.join(dataset, resume + ".pdf")
  const input = page.locator("input[type=file]").first()
  await input.setInputFiles(source)
  await expect(page.locator("canvas")).toBeVisible()
  await button(page, "Run parser only").click()
  await expect(page.getByText("No model call, no cost")).toBeVisible()
  await page.getByRole("textbox", { name: "Experiment name" }).fill("Earlier parser")
  await page.keyboard.press("Enter")
  await page.reload()
  await input.setInputFiles({
    name: "renamed.pdf",
    mimeType: "application/pdf",
    buffer: readFileSync(source),
  })
  await expect(page.getByText("Earlier runs on this resume")).toBeVisible()
  await button(page, "Run parser only").click()
  await expect(page.getByText("No model call, no cost")).toBeVisible()
  await button(page, "History").click()
  for (const name of ["renamed", "Earlier parser"])
    await page.getByRole("checkbox", { name: "Select " + name, exact: true }).click()
  await button(page, "Compare runs").click()
  await expect(page.getByRole("combobox", { name: "Earlier run to compare with" })).toContainText(
    "Earlier parser",
  )
  await expect(page.locator("canvas")).toBeVisible()
  await expect(page.getByText(/^Was /)).toHaveCount(0)
})

test("PDF and inspector highlight the same written dates on click and J/K", async ({ page }) => {
  await page.getByText(resume, { exact: true }).click()
  const doc = page.getByRole("region", { name: "Resume", exact: true })
  const inspector = page.getByRole("complementary", { name: "Inspector" })
  await expect(doc.locator("canvas")).toBeVisible()
  await select(page, "First")
  await button(page, "Run").click()
  const start = field(page, "Start date").filter({ hasText: "Jun 2026" })
  await start.getByText("Missing", { exact: true }).click()
  await expect(inspector.locator("mark")).toHaveText("June 2026")
  await expect(doc.locator("[data-hit]").first()).toBeVisible()
  await page.getByRole("radio", { name: "Extracted text" }).click()
  await expect(doc.locator("mark")).toHaveText("June 2026")
  await page.keyboard.press("j")
  await expect(inspector.locator("mark")).toHaveText("Aug. 2026")
  await expect(doc.locator("mark")).toHaveText("Aug. 2026")
  await page.getByRole("radio", { name: "Original" }).click()
  await expect(doc.locator("[data-hit]").first()).toBeVisible()
  await page.keyboard.press("k")
  await expect(inspector.locator("mark")).toHaveText("June 2026")
  await expect(doc.locator("[data-hit]").first()).toBeVisible()
})

test("DOCX highlights numeric dates without selecting part of a date range", async ({ page }) => {
  await page.getByText("09_docx_table", { exact: true }).click()
  const doc = page.getByRole("region", { name: "Resume", exact: true })
  const inspector = page.getByRole("complementary", { name: "Inspector" })
  await expect(doc.locator("table").first()).toBeVisible()
  await button(page, "Run parser only").click()
  for (const [label, display, source] of [
    ["Start date", "Jun 2026", "06/2026"],
    ["End date", "Aug 2026", "08/2026"],
    ["End date", "Expected May 2027", "Expected 05/2027"],
    ["End date", "Present", "Current"],
  ]) {
    await field(page, label).filter({ hasText: display }).getByText(display, { exact: true }).first().click()
    await expect(doc.locator("mark")).toHaveText(source)
    await expect(inspector.locator("mark")).toHaveText(source)
  }
})

test("a wrapped date skips the neighboring column in extracted text", async ({ page }) => {
  await page.getByText("08_html_dates_left", { exact: true }).click()
  const doc = page.getByRole("region", { name: "Resume", exact: true })
  const inspector = page.getByRole("complementary", { name: "Inspector" })
  await button(page, "Run parser only").click()
  await field(page, "End date").getByText("Expected May 2028", { exact: true }).first().click()
  await expect(doc.locator("[data-hit]")).toHaveCount(2)
  await expect(inspector.locator("mark")).toHaveText(["Expected May", "2028"])
  await page.getByRole("radio", { name: "Extracted text" }).click()
  await expect(doc.locator("mark")).toHaveText(["Expected May", "2028"])
})

test("a date clipped at the PDF edge links directly to the extracted text", async ({ page }) => {
  await page.getByText("03_latex_twocol", { exact: true }).click()
  const doc = page.getByRole("region", { name: "Resume", exact: true })
  await button(page, "Run parser only").click()
  await field(page, "End date").getByText("Aug 2025", { exact: true }).first().click()
  await button(page, "Show date in extracted text").click()
  await expect(doc.locator("mark")).toHaveText("Aug. 2025")
})
