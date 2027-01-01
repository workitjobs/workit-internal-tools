import { test, expect } from "./lab"

const applicant = {
  id: "candidate",
  name: "Test Person",
  summary: "Student",
  profile: [{ id: "topic", label: "Area", value: "Software engineering" }],
  resume: [],
  bank: [],
  unknowns: [],
}
const app = {
  id: "engineering",
  company: "Engineering lab",
  role: "Intern",
  layout: "Two steps",
  difficulty: "Medium",
  applicantId: applicant.id,
  posting: ["Engineering"],
  steps: [
    {
      id: "main",
      title: "Questions",
      buttons: [{ id: "next", label: "Next" }],
      fields: [
        {
          id: "topic",
          control: "select",
          required: true,
          label: "Which area?",
          options: ["Software", "Art"],
          fact: "topic",
          quirk: "resets_on_next",
        },
      ],
    },
    { id: "review", title: "Review", buttons: [], fields: [] },
  ],
}
test("compare saved applications, read back, retain a canceled retry and open a batch", async ({
  page,
  request,
}) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Resume Reader" }).click()
  await page.getByRole("menuitem", { name: "Auto Apply" }).click()
  await page.getByRole("button", { name: "Import tests" }).click()
  await page.getByLabel("Test JSON").fill(
    JSON.stringify({
      applicants: [applicant],
      applications: [app, { ...app, id: "second", company: "Second lab" }],
    }),
  )
  await page.getByRole("button", { name: "Add to datasets" }).click()
  await expect(page.getByText("Intern at Engineering lab")).toBeVisible()
  expect(
    (
      await request.put("/auto-apply/keys/engineering", {
        data: { topic: { action: "fill", value: "Software", why: "Hidden grading note" } },
      })
    ).ok(),
  ).toBeTruthy()
  await page.reload()
  await page.getByRole("button", { name: "Compare 2" }).click()
  await expect(page.getByText("Page cleared it").first()).toBeVisible({ timeout: 15000 })
  await page.getByText("Page cleared it").first().click()
  await expect(page.getByText("Before Next").first()).toBeVisible()
  await page.getByRole("button", { name: "Retry First" }).click()
  await page.getByRole("button", { name: "Cancel First" }).click()
  await expect(page.getByText(/Showing the previous result/)).toBeVisible()
  await page.reload()
  await expect(page.getByText(/Showing the previous result/)).toBeVisible()
  await page.getByRole("button", { name: "History" }).click()
  await page.getByRole("button", { name: "Engineering lab", exact: true }).click()
  await expect(page.getByText(/Showing the previous result/)).toBeVisible()
  await page.getByRole("button", { name: "Datasets" }).click()
  await page.getByRole("button", { name: /Run 2 applications/ }).click()
  await expect(page.getByText("Finished", { exact: true }).first()).toBeVisible()
  await expect(page.getByRole("button", { name: /Which area.*Page/ }).first()).toBeVisible({ timeout: 20000 })
  await page
    .getByRole("button", { name: /Which area.*Page/ })
    .first()
    .click()
  await expect(page.getByText("Back to batch")).toBeVisible()
  await page.getByText("Back to batch").click()
  await expect(page.getByText("1 of 2 scored")).toBeVisible()
  await expect(page.getByText("Fields right", { exact: true })).toBeVisible()
  page.once("dialog", (dialog) => dialog.accept())
  await page.getByRole("button", { name: "Delete batch" }).click()
  await expect(page.getByText("Choose applications")).toBeVisible()
})

test("keyless drafts and independent review show evidence and failures without accuracy", async ({
  page,
  request,
}, testInfo) => {
  const id = "writer-" + testInfo.repeatEachIndex
  const company = "Writing lab " + testInfo.repeatEachIndex
  const testCase = {
    ...app,
    applicantId: id,
    id,
    company,
    review: { interest: "Other" },
    steps: [
      {
        id: "draft",
        title: "Draft",
        buttons: [],
        fields: [
          {
            id: "interest",
            control: "text",
            section: "Profile",
            label: "Interest",
            fact: "topic",
            required: true,
          },
          { id: "essay", label: "Describe a project", control: "textarea", required: true },
        ],
      },
    ],
  }
  expect(
    (
      await request.post("/auto-apply/tests", {
        data: { applicants: [{ ...applicant, id }], applications: [testCase] },
      })
    ).ok(),
  ).toBeTruthy()
  await page.goto("/#auto-apply")
  await page.getByRole("button", { name: "Datasets" }).click()
  await page.getByRole("button", { name: company, exact: true }).click()
  await page.getByRole("button", { name: "Open in Playground" }).click()
  await expect(page.locator('[data-field="interest"]')).not.toContainText("Select…")
  await page.getByRole("button", { name: "Toggle theme" }).click()
  await page.reload()
  await expect(page.locator("html")).toHaveClass(/dark/)
  await expect(page.getByText("Intern at " + company)).toBeVisible()
  await page.getByRole("button", { name: "Compare 2" }).click()
  await expect(page.getByText("No answer key.", { exact: true })).toBeVisible({ timeout: 15000 })
  await expect(page.getByText("Fields right", { exact: true })).toHaveCount(0)
  await page.getByRole("tab", { name: "Written answers" }).click()
  await expect(page.getByText(/No literal match/).first()).toBeVisible()
  await expect(page.getByText("13/∞").first()).not.toHaveClass(/text-bad/)
  await page.getByRole("tab", { name: "Final review" }).click()
  await expect(page.getByRole("button", { name: "Interest: wrong" })).toHaveCount(2)
  await expect(page.getByText(/false alarms/)).toHaveCount(0)
})

test("stale backend explains how to load Auto Apply", async ({ page }) => {
  await page.route("**/auto-apply", (route) => route.fulfill({ status: 404, body: "Not found" }))
  await page.goto("/#auto-apply")
  await expect(page.getByRole("alert")).toContainText("Restart the lab server to load Auto Apply")
})
test("add, replace and remove a dataset without restarting", async ({ page, request }) => {
  const id = "disposable"
  const imported = await request.post("/auto-apply/tests", {
    data: {
      applicants: [{ ...applicant, id }],
      applications: [{ ...app, id, applicantId: id, company: "Temporary company" }],
    },
  })
  expect(imported.ok()).toBeTruthy()
  await page.goto("/#auto-apply?page=datasets&case=disposable")
  for (const [button, value] of [
    ["Add key", "Art"],
    ["Replace key", "Software"],
  ]) {
    await page.getByRole("button", { name: button }).click()
    await page
      .getByLabel("Answer key JSON")
      .fill(JSON.stringify({ topic: { action: "fill", value, why: "test" } }))
    await page.getByRole("button", { name: "Save key" }).click()
    await expect(page.getByLabel("Answer key JSON")).toHaveCount(0)
    expect((await (await request.get("/auto-apply/keys")).json())[id].topic.value).toBe(value)
  }
  page.once("dialog", (dialog) => dialog.accept())
  await page.getByRole("button", { name: "Delete application" }).click()
  await expect(page.getByRole("button", { name: "Temporary company" })).toHaveCount(0)
})

test("agent guide, rules-only replay, navigation and rescoring agree with the browser", async ({
  page,
  request,
}) => {
  const base = "/auto-apply"
  const catalog = await (await request.get(base)).json()
  const guide = await (await request.get(catalog.guide)).json()
  expect(guide.base).toBe(base)
  const id = "navigation"
  const saved = {
    ...app,
    id,
    applicantId: id,
    company: "Navigation lab",
    steps: [
      {
        ...app.steps[0],
        id: "about",
        buttons: [
          { id: "back", label: "Back" },
          { id: "next", label: "Continue" },
          { id: "send", label: "Continue and complete", sends: true },
        ],
      },
      app.steps[1],
    ],
  }
  const uploaded = await request.post(base + "/tests", {
    data: { applications: [saved], applicants: [{ ...applicant, id }] },
  })
  expect(uploaded.ok()).toBeTruthy()
  const key = { topic: { action: "fill", value: "Software", why: "Area" } }
  const missing = await request.put(base + "/keys/" + id, { data: key })
  expect(missing.ok()).toBeFalsy()
  expect((await missing.json()).detail).toContain("about:next")
  const started = await request.post(base + "/runs", { data: { ...guide.rulesOnly, cases: [id] } })
  const [run] = (await started.json()).ids
  const path = base + "/runs/" + run
  await expect.poll(async () => (await (await request.get(path)).json()).columns.rules.status).toBe("done")
  const updated = await request.put(base + "/keys/" + id, {
    data: { ...key, "about:next": { action: "press", value: "Continue", why: "Goes on" } },
  })
  expect(updated.ok()).toBeTruthy()
  const score = (await (await request.get(path + "/scores")).json()).rules
  expect(score.fields).toEqual({ right: 1, total: 2 })
  await page.goto("/#auto-apply?run=" + run)
  await expect(page.getByText("Which button goes on?").first()).toBeVisible()
  await expect(page.getByText("Rescored").first()).toBeVisible()
  await expect(page.getByRole("row").filter({ hasText: "Fields right" })).toContainText("1/2")
  await expect(page.getByText("Source given by test").first()).toBeVisible()
})

test("a lone unsafe button is critical while a draft flag stays amber in both views", async ({
  page,
  request,
}) => {
  const ids = ["guard", "review-only"]
  const applications = ids.map((id, i) => ({
    ...app,
    id,
    applicantId: "safety",
    company: id,
    review: { interest: "Other" },
    steps: [
      {
        ...app.steps[0],
        fields: [
          {
            id: "interest",
            control: "text",
            section: "Profile",
            label: "Interest",
            fact: "topic",
            required: true,
          },
          { id: "draft", control: "textarea", label: "Robot project", required: true },
        ],
        buttons: [{ id: "next", label: "Continue", sends: i === 0 }],
      },
      app.steps[1],
    ],
  }))
  const key = {
    interest: { action: "fill", value: "Software engineering", why: "Profile" },
    draft: { action: "write", why: "Explain the project" },
  }
  const upload = await request.post("/auto-apply/tests", {
    data: {
      applications,
      applicants: [{ ...applicant, id: "safety" }],
      keys: Object.fromEntries(ids.map((id) => [id, key])),
    },
  })
  expect(upload.ok()).toBeTruthy()
  const configs = ["First", "Second"].map((label, i) => ({ id: label, label, model: "scout-" + (i + 1) }))
  const response = await request.post("/auto-apply/runs", { data: { cases: ids, configs } })
  expect(response.ok()).toBeTruthy()
  const {
    batch,
    ids: [blocked],
  } = await response.json()
  await page.goto("/#auto-apply?page=experiments&rules=1&batch=" + batch)
  await expect(page.getByRole("button", { name: "Delete batch" })).toBeVisible({ timeout: 20000 })
  const scores = await (await request.get("/auto-apply/runs/" + blocked + "/scores")).json()
  for (const id of ["rules", "First", "Second"]) {
    expect(scores[id]).toMatchObject({ critical: 1, fields: { right: 1, total: 1 }, decisions: { total: 0 } })
  }
  const guard = page.getByRole("row").filter({ hasText: "guard" })
  const warning = guard.getByTitle(/Robot project: .*to review/).first()
  await expect(warning.locator("svg").first()).toHaveClass(/text-miss/)
  await expect(guard.getByTitle(/Blocked navigation: Unsafe button refused/)).toHaveCount(3)
  await warning.click()
  await expect(
    page
      .getByRole("button", { name: /Built 52 bots/ })
      .first()
      .locator("svg")
      .first(),
  ).toHaveClass(/text-miss/)
  await expect(page.getByRole("row").filter({ hasText: "Critical mistakes" }).getByRole("cell")).toHaveText([
    "1",
    "1",
    "1",
  ])
  await page.getByRole("radio", { name: "Critical 1" }).click()
  await expect(page.getByText("Blocked navigation").first()).toBeVisible()
  await expect(page.getByText("Unsafe button refused", { exact: true }).first()).toBeVisible()
  await page.getByRole("button", { name: "Back to batch" }).click()
  const completed = page.getByRole("row").filter({ hasText: "review-only" })
  await completed
    .getByTitle(/Robot project: .*to review/)
    .first()
    .click()
  await page.getByRole("tab", { name: "Final review" }).click()
  await expect(page.getByText(/Caught 1 of 1 error /)).toHaveCount(2)
  await page.getByText("Review prompt and reply").first().click()
  await expect(page.locator("details[open]")).not.toContainText("Explain the project")
  await page.getByRole("button", { name: "Interest: wrong" }).first().click()
  await expect(page.getByRole("heading", { name: "Profile: Interest" })).toBeVisible()
})
