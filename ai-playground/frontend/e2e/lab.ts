import { expect, test as base } from "@playwright/test"

/** Keep diagnostics even if a navigation or locator times out before assertions run. */
export const test = base.extend({
  page: async ({ page }, use, testInfo) => {
    const events: string[] = []
    const errors: string[] = []
    page.on("pageerror", (error) => errors.push(error.stack ?? error.message))
    page.on("console", (message) => {
      if (message.type() === "error") events.push(message.text())
    })
    page.on("requestfailed", (request) =>
      events.push(`${request.method()} ${request.url()} ${request.failure()?.errorText}`),
    )
    page.on("response", (response) => {
      if (response.status() >= 400) events.push(`${response.status()} ${response.url()}`)
    })
    try {
      await use(page)
    } finally {
      if (errors.length || events.length)
        await testInfo.attach("Browser diagnostics", {
          body: [...errors, ...events].join("\n"),
          contentType: "text/plain",
        })
      if (testInfo.status === "passed") expect(errors, "Uncaught page errors").toEqual([])
    }
  },
})

export { expect, type Page, type Request } from "@playwright/test"
