import Browserbase from "@browserbasehq/sdk";
import { chromium, type Browser, type Page } from "playwright-core";
import { SESSION_TIMEOUT_SECONDS } from "./config.js";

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

  const bb = new Browserbase({ apiKey });
  const session = await bb.sessions.create(
    {
      region: "us-east-1",
      api_timeout: SESSION_TIMEOUT_SECONDS,
      // A challenge page makes the poll fail. The tool does not try to solve it.
      browserSettings: { solveCaptchas: false },
    },
    // No retry: a second request could start a second session.
    { maxRetries: 0 },
  );

  let browser: Browser | undefined;
  try {
    browser = await chromium.connectOverCDP(session.connectUrl);
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page = context.pages()[0] ?? (await context.newPage());
    return await fn(page);
  } finally {
    // Release first, so billing stops now and not at the session timeout.
    await bb.sessions.update(session.id, { status: "REQUEST_RELEASE" }).catch(() => {});
    await browser?.close().catch(() => {});
  }
}
