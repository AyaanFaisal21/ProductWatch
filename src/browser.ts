import Browserbase from "@browserbasehq/sdk";
import { chromium, type Browser, type Page } from "playwright-core";

/**
 * Opens a page, runs fn, and always closes the browser.
 * Uses Browserbase unless BROWSER=local, which uses the Chrome on this machine.
 */
export async function withPage<T>(fn: (page: Page) => Promise<T>): Promise<T> {
  if (process.env.BROWSER === "local") {
    const browser = await chromium.launch({
      channel: "chrome",
      headless: process.env.HEADLESS !== "false",
    });
    try {
      return await fn(await browser.newPage());
    } finally {
      await browser.close().catch(() => {});
    }
  }

  const apiKey = process.env.BROWSERBASE_API_KEY;
  if (!apiKey) throw new Error("BROWSERBASE_API_KEY is not set in .env");
  const projectId = process.env.BROWSERBASE_PROJECT_ID || undefined;

  const bb = new Browserbase({ apiKey });
  const session = await bb.sessions.create({ projectId, region: "us-east-1", api_timeout: 120 });
  let browser: Browser | undefined;
  try {
    browser = await chromium.connectOverCDP(session.connectUrl);
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page = context.pages()[0] ?? (await context.newPage());
    return await fn(page);
  } finally {
    await browser?.close().catch(() => {});
    // Release now so the session does not bill until its timeout.
    await bb.sessions
      .update(session.id, { projectId, status: "REQUEST_RELEASE" })
      .catch(() => {});
  }
}
