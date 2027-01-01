import { expect, test, type Page } from "./lab"

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true })
const select = async (page: Page, name: string, value: string) => {
  await page.getByRole("combobox", { name }).click()
  await page.getByRole("option", { name: value, exact: true }).click()
}

function bundle(id: string) {
  const fields = ["Primary", "Alternate", "Backup"].map((label, i) => ({
    id: "area" + i,
    label,
    control: "select",
    options: ["Software", "Art"],
    fact: "topic",
    required: true,
    ...(i === 0 && { quirk: "resets_on_next" }),
  }))
  return {
    applicants: [
      {
        id,
        name: "Test Person",
        summary: "Student",
        profile: [{ id: "topic", label: "Focus", value: "Software engineering" }],
        resume: [],
        bank: [],
        unknowns: [],
      },
    ],
    applications: [
      {
        id,
        applicantId: id,
        company: id,
        role: "Intern",
        layout: "Two steps",
        difficulty: "Medium",
        posting: ["Writing tools for engineers."],
        steps: [
          { id: "fields", title: "Choices", fields, buttons: [{ id: "next", label: "Next" }] },
          { id: "review", title: "Review", fields: [], buttons: [] },
        ],
      },
    ],
    keys: {
      [id]: Object.fromEntries(
        fields.map((f) => [f.id, { action: "fill", value: "Software", why: "Grading note only" }]),
      ),
    },
  }
}

async function open(page: Page, id: string) {
  const response = await page.request.post("/auto-apply/tests", { data: bundle(id) })
  expect(response.ok()).toBeTruthy()
  await page.goto("/#auto-apply?case=" + id)
  await expect(page.getByRole("heading", { name: "Intern at " + id })).toBeVisible()
}

test("model copies keep distinct names and the submitted settings match the controls", async ({ page }) => {
  await open(page, "configs")
  await button(page, "First").click()
  await button(page, "Duplicate").click()
  await button(page, "Duplicate").click()
  await expect(button(page, "Duplicate")).toBeDisabled()
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("Label", { exact: true })).toHaveCount(0)
  const remove = page.getByRole("button", { name: /^Remove / })
  await expect(remove).toHaveCount(4)
  const labels = await remove.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label")))
  expect(new Set(labels).size).toBe(4)
  await remove.last().click()
  await remove.last().click()
  await button(page, "Second").click()
  await page.getByLabel("Label", { exact: true }).fill("Custom")
  await select(page, "Model", "First")
  await select(page, "Output limit", "4,096 tokens")
  await select(page, "Timeout per call", "10s")
  await select(page, "Retries per call", "1")
  await page.getByRole("slider", { name: "Temperature" }).press("Home")
  await page.getByRole("slider", { name: "Temperature" }).press("ArrowRight")
  await page.keyboard.press("Escape")
  await expect(button(page, "Custom")).toBeFocused()
  const posted = page.waitForRequest((r) => r.url().endsWith("/auto-apply/runs") && r.method() === "POST")
  await page.keyboard.press("Control+Enter")
  const { configs } = (await posted).postDataJSON()
  expect(configs[1]).toMatchObject({
    model: "scout-1",
    label: "Custom",
    maxTokens: 4096,
    timeout: 10,
    retries: 1,
    temperature: 0.1,
  })
  await button(page, "Cancel all").click()
  await expect(button(page, "Cancel all")).toHaveCount(0)
  await button(page, "Remove First").click()
  await expect(button(page, "Run again")).toBeDisabled()
  await button(page, "Remove Custom").click()
  await page.getByRole("switch", { name: "Rules only column" }).click()
  await button(page, "Run again").click()
  await expect(page.getByText("No model", { exact: true })).toBeVisible()
  await expect(button(page, "Run again")).toBeEnabled({ timeout: 15000 })
  await button(page, "Add").click()
  await page.getByRole("menuitem", { name: /First/ }).click()
  await expect(button(page, "Remove First")).toBeVisible()
})

test("pause, step and resume, trace prompts and navigate the form without leaking the key", async ({
  page,
}) => {
  await open(page, "controls")
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await button(page, "Expand navigation").click()
  await button(page, "Collapse navigation").click()
  await button(page, "Keyboard shortcuts").click()
  await expect(page.getByRole("dialog")).toContainText("next column")
  await page.keyboard.press("Escape")
  await button(page, "Show the job").click()
  await expect(page.getByText("Writing tools for engineers.")).toBeVisible()
  await page.getByRole("tab", { name: "Applicant" }).click()
  await expect(page.getByText("Software engineering")).toBeVisible()
  await button(page, "Hide the application pane").click()
  await button(page, "Show application").click()
  await button(page, "Show the form").click()
  await button(page, "2. Review").click()
  await button(page, "1. Choices").click()
  await button(page, "Compare 2").click()
  await button(page, "Pause").click()
  await expect(page.getByText("Paused", { exact: true })).toBeVisible()
  const step = page.waitForResponse((r) => r.url().endsWith("/step"))
  await button(page, "Step").click()
  expect((await step).ok()).toBeTruthy()
  await button(page, "Resume").click()
  await expect(button(page, "Retry First")).toBeVisible({ timeout: 15000 })
  await expect(button(page, "Retry Second")).toBeVisible({ timeout: 15000 })
  // A single safe Next isn't a graded decision. It advances only the saved preview.
  await button(page, "Next").click()
  await expect(button(page, "2. Review")).toHaveAttribute("aria-current", "step")
  await button(page, "1. Choices").click()
  await button(page, "Hide scores").click()
  await button(page, "Show scores").click()
  await button(page, "Next question").click()
  const inspector = page.getByRole("complementary", { name: "Inspector" })
  await expect(inspector.getByRole("heading", { level: 2 })).toHaveText("Primary")
  await page.keyboard.press("j")
  await expect(inspector.getByRole("heading", { level: 2 })).toHaveText("Alternate")
  await page.keyboard.press("l")
  await expect(inspector.getByRole("radio", { name: /Second/ })).toBeChecked()
  await page.keyboard.press("h")
  await expect(inspector.getByRole("radio", { name: /First/ })).toBeChecked()
  await button(page, "Previous question").click()
  await expect(inspector.getByRole("heading", { level: 2 })).toHaveText("Primary")
  await select(page, "Column shown in the form", "Second")
  await page.getByRole("radio", { name: "Before Next" }).click()
  await expect(page.locator('[data-field="area0"]')).toContainText("Art")
  await page.getByRole("radio", { name: "After Next" }).click()
  await expect(page.locator('[data-field="area0"]')).not.toContainText("Art")
  await inspector.getByRole("radio", { name: /First/ }).click()
  await page.getByRole("tab", { name: "Prompt and reply" }).click()
  for (const name of ["Copy message", "Copy system prompt", "Copy raw reply"]) {
    await button(page, name).click()
    const copied = await page.evaluate(() => navigator.clipboard.readText())
    expect(copied).toBeTruthy()
    expect(copied).not.toContain("Grading note only")
  }
  await page.getByRole("tab", { name: "Diagnosis" }).click()
  await button(page, "Close inspector").click()
  await button(page, "Show inspector").click()
  for (const [i, name] of ["All", "Differences", "Critical", "Needs you"].entries()) {
    await page.keyboard.press(String(i + 1))
    await expect(page.getByRole("radio", { name: new RegExp("^" + name + " ") })).toBeChecked()
  }
  await page.keyboard.press("f")
  await page.keyboard.press("i")
  await expect(button(page, "Show application")).toBeVisible()
  await expect(button(page, "Show inspector")).toBeVisible()
  await button(page, "History").click()
  await button(page, "Delete controls").click()
  await expect(button(page, "controls")).toHaveCount(0)
})

test("file import validates before saving, confirms the selected dataset and runs no models", async ({
  page,
}) => {
  await open(page, "imports")
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  const launches: string[] = []
  page.on("request", (r) => {
    if (r.url().endsWith("/auto-apply/runs")) launches.push(r.url())
  })
  await button(page, "Datasets").click()
  await button(page, "Import tests").click()
  const malformed = bundle("invalid")
  Object.assign(malformed.applications[0], { navigationRows: {} })
  await page.getByLabel("Test JSON").fill(JSON.stringify(malformed))
  await expect(page.getByRole("listitem").filter({ hasText: /navigationRows/ })).toBeVisible()
  await expect(button(page, "Add to datasets")).toBeDisabled()
  await button(page, "Example with errors").click()
  await expect(button(page, "Add to datasets")).toBeDisabled()
  await button(page, "Valid example").click()
  await expect(button(page, "Add to datasets")).toBeEnabled()
  await button(page, "Copy example for your agent").click()
  const contents = await page.getByLabel("Test JSON").inputValue()
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toEqual(contents)
  await button(page, "Cancel").click()
  await expect(page.getByRole("dialog", { includeHidden: true })).toHaveCount(0)
  await button(page, "Import tests").click()
  const chooser = page.waitForEvent("filechooser")
  await button(page, "Choose a file").click()
  await (
    await chooser
  ).setFiles({
    name: "upload.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(bundle("uploaded"))),
  })
  await expect(page.getByLabel("Test JSON")).toHaveValue(/uploaded/)
  await button(page, "Add to datasets").click()
  await expect(page.getByRole("heading", { name: "uploaded" })).toBeVisible()
  const include = page.getByRole("checkbox", { name: "Include uploaded" })
  await expect(include).toBeChecked()
  await include.click()
  await expect(include).not.toBeChecked()
  await button(page, "Open in Playground").click()
  await expect(page.getByRole("heading", { name: "Intern at uploaded" })).toBeVisible()
  await button(page, "uploaded Test Person").click()
  await page.getByRole("menuitem", { name: /imports/ }).click()
  await expect(page.getByRole("heading", { name: "Intern at imports" })).toBeVisible()
  expect(launches).toEqual([])
})
