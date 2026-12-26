import type { Page } from "playwright-core";
import { withPage } from "./browser.js";
import { currentUsage, type Usage } from "./budget.js";
import { updateState } from "./state.js";

export interface Counted<T> {
  value: T;
  /** Browser seconds of the session. Not set for a local browser. */
  seconds?: number;
  /** The month's count after this session. */
  usage?: Usage;
}

/** Runs fn in a browser session and adds the session's browser time to the month's count. */
export async function countedSession<T>(fn: (page: Page) => Promise<T>): Promise<Counted<T>> {
  let seconds: number | undefined;
  const count = async () => {
    if (seconds === undefined) return undefined;
    const billed = seconds;
    const state = await updateState((s) => {
      const usage = (s.usage = currentUsage(s.usage));
      usage.seconds += billed;
      usage.sessions += 1;
    });
    return state.usage;
  };

  let value: T;
  try {
    value = await withPage(fn, (s) => {
      seconds = s;
    });
  } catch (err) {
    // Counted on failure too, because a failed session also uses browser time.
    await count();
    throw err;
  }
  return { value, seconds, usage: await count() };
}
