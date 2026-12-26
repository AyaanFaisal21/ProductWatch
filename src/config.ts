const num = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

/** Shortest time between polls. */
export const POLL_INTERVAL_SECONDS = num("POLL_INTERVAL_SECONDS", 300);
/**
 * Browser hours that the tool can use in one calendar month.
 * The default fits the Browserbase Free plan, which gives 1 hour.
 */
export const BROWSERBASE_MONTHLY_HOURS = num("BROWSERBASE_MONTHLY_HOURS", 0.8);
/** Browserbase ends a session after this time. 60 is the minimum that it accepts. */
export const SESSION_TIMEOUT_SECONDS = 60;
/** Send one Discord warning after this many failed checks in a row. */
export const FAILURES_BEFORE_WARNING = num("FAILURES_BEFORE_WARNING", 5);
/** Availability values that count as buyable. */
export const AVAILABLE = new Set(["in_stock", "low_on_stock"]);
