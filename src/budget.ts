import {
  BROWSERBASE_MONTHLY_HOURS,
  POLL_INTERVAL_SECONDS,
  SESSION_TIMEOUT_SECONDS,
} from "./config.js";

/** Browser time used in one UTC month. Browserbase bills this time. */
export interface Usage {
  /** For example "2026-12". */
  month: string;
  seconds: number;
  sessions: number;
}

const BUDGET_SECONDS = BROWSERBASE_MONTHLY_HOURS * 3600;
/** Sets the pace until the first session gives a real figure. */
const FIRST_GUESS_SECONDS = 10;

export const secondsToMonthEnd = (now = new Date()) =>
  (Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - now.getTime()) / 1000;

/** Returns the usage for this month. The count starts again when the month changes. */
export function currentUsage(saved: Usage | undefined, now = new Date()): Usage {
  const month = now.toISOString().slice(0, 7);
  return saved?.month === month ? saved : { month, seconds: 0, sessions: 0 };
}

/**
 * True when the budget cannot pay for one more session. A session can run
 * until SESSION_TIMEOUT_SECONDS, so that much must be left before a poll starts.
 */
export const budgetSpent = (usage: Usage) =>
  BUDGET_SECONDS - usage.seconds < SESSION_TIMEOUT_SECONDS;

/**
 * Seconds between polls. This is POLL_INTERVAL_SECONDS, or longer when the
 * budget that is left cannot pay for that rate until the month ends.
 */
export function pollDelaySeconds(usage: Usage, now = new Date()): number {
  const left = BUDGET_SECONDS - usage.seconds;
  const perPoll = usage.sessions ? usage.seconds / usage.sessions : FIRST_GUESS_SECONDS;
  const pollsLeft = Math.max(1, Math.floor(left / perPoll));
  return Math.max(POLL_INTERVAL_SECONDS, secondsToMonthEnd(now) / pollsLeft);
}

export const describeUsage = (usage: Usage) =>
  `${(usage.seconds / 3600).toFixed(2)} of ${BROWSERBASE_MONTHLY_HOURS} browser hours used in ${usage.month}`;
