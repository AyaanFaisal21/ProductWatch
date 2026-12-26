import { readFile, writeFile } from "node:fs/promises";
import { withPage } from "./browser.js";
import {
  billedSeconds,
  budgetSpent,
  currentUsage,
  describeUsage,
  pollDelaySeconds,
  secondsToMonthEnd,
  type Usage,
} from "./budget.js";
import { FAILURES_BEFORE_WARNING, ITEMS, POLL_INTERVAL_SECONDS } from "./config.js";
import { discordConfigured, notify } from "./discord.js";
import { checkItems } from "./zara.js";

const STATE_FILE = new URL("../state.json", import.meta.url);
/** setTimeout cannot wait for a full month, so long waits are done in parts. */
const MAX_SLEEP_MS = 6 * 3600 * 1000;

interface State {
  /** True when the size was available at the last poll. */
  stock: Record<string, boolean>;
  usage?: Usage;
  /** Start time of the last poll, in ms. */
  lastPollAt?: number;
  /** Month for which the budget warning was sent. */
  budgetWarned?: string;
}

const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const loadState = async (): Promise<State> => {
  try {
    const s = JSON.parse(await readFile(STATE_FILE, "utf8"));
    return {
      stock: s.stock ?? {},
      usage: s.usage,
      lastPollAt: s.lastPollAt,
      budgetWarned: s.budgetWarned,
    };
  } catch {
    return { stock: {} };
  }
};

const saveState = (state: State) => writeFile(STATE_FILE, JSON.stringify(state, null, 2));

async function poll(state: State): Promise<void> {
  const usage = (state.usage = currentUsage(state.usage));
  // Saved before the session starts, so a crash loop cannot poll in a burst.
  state.lastPollAt = Date.now();
  await saveState(state);

  let cost = "local browser";
  try {
    const results = await withPage(
      (page) => checkItems(page, ITEMS),
      (seconds) => {
        usage.seconds += billedSeconds(seconds);
        usage.sessions += 1;
        cost = `session ${seconds.toFixed(1)}s, ${describeUsage(usage)}`;
      },
    );
    log(`${results.map((r) => `${r.name} ${r.size}: ${r.availability}`).join(" | ")} | ${cost}`);
    for (const r of results) {
      // Alert only on the change to available, so one restock is one message.
      if (r.available && !state.stock[r.key]) {
        const low = r.availability === "low_on_stock" ? " (low stock)" : "";
        await notify(`🟢 **IN STOCK${low}** ${r.name}, size ${r.size}\n${r.url}`);
      }
      state.stock[r.key] = r.available;
    }
  } finally {
    // Saved on failure too, because a failed session also uses browser time.
    await saveState(state);
  }
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--test-discord")) {
    if (!discordConfigured()) throw new Error("Set DISCORD_BOT_TOKEN and DISCORD_USER_ID in .env");
    await notify("ProductWatch test message. Discord alerts work.");
    log("Test message sent.");
    return;
  }

  if (args.includes("--once")) {
    const state = await loadState();
    const usage = currentUsage(state.usage);
    if (budgetSpent(usage)) throw new Error(`The budget is spent: ${describeUsage(usage)}`);
    await poll(state);
    return;
  }

  const atStart = currentUsage((await loadState()).usage);
  log(
    `Watching ${ITEMS.length} items. Shortest interval ${POLL_INTERVAL_SECONDS}s, ` +
      `interval now ${Math.round(pollDelaySeconds(atStart))}s. ${describeUsage(atStart)}.`,
  );
  if (!discordConfigured()) log("Discord is not configured. Alerts go to this log only.");

  let failures = 0;
  for (;;) {
    // Read the file each time, so a manual "npm run once" is counted too.
    const state = await loadState();
    const usage = (state.usage = currentUsage(state.usage));

    if (budgetSpent(usage)) {
      if (state.budgetWarned !== usage.month) {
        const msg = `Polls stop until the month ends. ${describeUsage(usage)}.`;
        log(msg);
        await notify(`⚠️ ProductWatch: ${msg}`).catch((e) => log(`Could not send warning: ${e}`));
        state.budgetWarned = usage.month;
        await saveState(state);
      }
      await sleep(Math.min(secondsToMonthEnd() * 1000, MAX_SLEEP_MS));
      continue;
    }

    const wait = (state.lastPollAt ?? 0) + pollDelaySeconds(usage) * 1000 - Date.now();
    if (wait > 0) {
      await sleep(Math.min(wait, MAX_SLEEP_MS));
      continue;
    }

    try {
      await poll(state);
      if (failures >= FAILURES_BEFORE_WARNING) await notify("✅ ProductWatch polls work again.");
      failures = 0;
    } catch (err) {
      failures++;
      const msg = err instanceof Error ? err.message : String(err);
      log(`Poll failed (${failures} in a row): ${msg}`);
      if (failures === FAILURES_BEFORE_WARNING) {
        await notify(
          `⚠️ ProductWatch: ${failures} polls failed in a row. Last error: ${msg.slice(0, 300)}`,
        ).catch((e) => log(`Could not send warning: ${e}`));
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
