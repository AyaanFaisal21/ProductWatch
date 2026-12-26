export interface WatchItem {
  url: string;
  /** Size label as Zara shows it. "31" also matches "31 (US 31)". */
  size: string;
}

export const ITEMS: WatchItem[] = [
  { url: "https://www.zara.com/us/en/pnt-st-p06780315.html?v1=597467144", size: "31" },
  { url: "https://www.zara.com/us/en/fttd-blzr-st-p06785315.html?v1=597956767", size: "M" },
  {
    url: "https://www.zara.com/us/en/cropped-leather-jacket-with-ribbed-trim-p04720803.html?v1=592953053",
    size: "M",
  },
];

const num = (name: string, fallback: number) => {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

/** Shortest time between polls. Each poll counts as one browser minute. */
export const POLL_INTERVAL_SECONDS = num("POLL_INTERVAL_SECONDS", 600);
/**
 * Browser hours that the tool can use in one calendar month.
 * The default fits the Browserbase Free plan, which gives 1 hour.
 */
export const BROWSERBASE_MONTHLY_HOURS = num("BROWSERBASE_MONTHLY_HOURS", 0.8);
/** Browserbase ends a session after this time. 60 is the minimum that it accepts. */
export const SESSION_TIMEOUT_SECONDS = 60;
/** Send one Discord warning after this many failed polls in a row. */
export const FAILURES_BEFORE_WARNING = num("FAILURES_BEFORE_WARNING", 5);
/** Availability values that count as buyable. */
export const AVAILABLE = new Set(["in_stock", "low_on_stock"]);
