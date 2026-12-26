import {
  budgetSpent,
  currentUsage,
  describeUsage,
  pollDelaySeconds,
  secondsToMonthEnd,
} from "./budget.js";
import { startBot } from "./bot.js";
import { add, help, list, remove } from "./commands.js";
import { FAILURES_BEFORE_WARNING, POLL_INTERVAL_SECONDS } from "./config.js";
import { discordConfigured, notify } from "./discord.js";
import { loadState, saveState, updateState } from "./state.js";
import { countedSession } from "./usage.js";
import { loadWatchlist } from "./watchlist.js";
import { checkItems } from "./zara.js";

/** setTimeout cannot wait for a full month, so long waits are done in parts. */
const MAX_SLEEP_MS = 6 * 3600 * 1000;

const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Checks each item on the list one time and sends the alerts. */
async function poll(): Promise<void> {
  // Saved before the session starts, so a crash loop cannot poll in a burst.
  await updateState((s) => {
    s.lastPollAt = Date.now();
  });

  const items = await loadWatchlist();
  if (!items.length) {
    log("The list is empty. Add an item with: npm run add-item");
    return;
  }

  const { value: results, seconds, usage } = await countedSession((page) =>
    checkItems(page, items),
  );
  const cost =
    seconds === undefined || !usage
      ? "local browser"
      : `session ${seconds.toFixed(1)}s, ${describeUsage(usage)}`;

  const state = await loadState();
  const lines: string[] = [];
  try {
    for (const r of results) {
      const before = state.seen[r.key];
      const label = `${r.name ?? before?.name ?? r.url} ${r.size}`;

      if (r.error) {
        // A failed check says nothing about stock, so the stock flag stays as it was.
        const errors = (before?.errors ?? 0) + 1;
        state.seen[r.key] = { ...before, size: before?.size ?? r.size, error: r.error, errors, at: Date.now() };
        lines.push(`${label}: check failed (${r.error})`);
        if (errors === FAILURES_BEFORE_WARNING) {
          await notify(`⚠️ ProductWatch cannot check ${label}: ${r.error}\n${r.url}`).catch((e) =>
            log(`Could not send warning: ${e}`),
          );
        }
        continue;
      }

      lines.push(`${label}: ${r.availability}`);
      // Alert only on the change to available, so one restock is one message.
      if (r.available && !state.stock[r.key]) {
        const low = r.availability === "low_on_stock" ? " (low stock)" : "";
        await notify(`🟢 **IN STOCK${low}** ${r.name}, size ${r.size}\n${r.url}`);
      }
      state.stock[r.key] = r.available;
      state.seen[r.key] = {
        name: r.name,
        size: r.size,
        availability: r.availability,
        errors: 0,
        at: Date.now(),
      };
    }

    // Forget items that left the list. An item that is added again alerts again.
    const onList = new Set(results.map((r) => r.key));
    for (const key of Object.keys(state.stock)) if (!onList.has(key)) delete state.stock[key];
    for (const key of Object.keys(state.seen)) if (!onList.has(key)) delete state.seen[key];
  } finally {
    // Saved if an alert fails too, so the alerts that were sent are not sent again.
    await saveState(state);
  }
  log(`${lines.join(" | ")} | ${cost}`);
}

/** Polls until the process stops. */
async function watch(): Promise<void> {
  const atStart = currentUsage((await loadState()).usage);
  const count = (await loadWatchlist()).length;
  log(
    `Watching ${count} items. Shortest interval ${POLL_INTERVAL_SECONDS}s, ` +
      `interval now ${Math.round(pollDelaySeconds(atStart))}s. ${describeUsage(atStart)}.`,
  );
  if (!discordConfigured()) log("Discord is not configured. Alerts go to this log only.");
  // The slash commands run beside the polls. A Discord problem does not stop the polls.
  void startBot(log);

  let failures = 0;
  for (;;) {
    // Read the file each time, so the sessions of other commands are counted too.
    const state = await loadState();
    const usage = currentUsage(state.usage);

    if (budgetSpent(usage)) {
      if (state.budgetWarned !== usage.month) {
        const msg = `Polls stop until the month ends. ${describeUsage(usage)}.`;
        log(msg);
        await notify(`⚠️ ProductWatch: ${msg}`).catch((e) => log(`Could not send warning: ${e}`));
        await updateState((s) => {
          s.budgetWarned = usage.month;
        });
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
      await poll();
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

async function main(): Promise<void> {
  const [command = "watch", ...args] = process.argv.slice(2);
  switch (command) {
    case "watch":
      return watch();
    case "once": {
      const usage = currentUsage((await loadState()).usage);
      if (budgetSpent(usage)) throw new Error(`The budget is spent: ${describeUsage(usage)}`);
      return poll();
    }
    case "list":
      return list();
    case "add":
      return add(args);
    case "remove":
      return remove(args);
    case "test-discord":
      if (!discordConfigured()) throw new Error("Set DISCORD_BOT_TOKEN and DISCORD_USER_ID in .env");
      await notify("ProductWatch test message. Discord alerts work.");
      log("Test message sent.");
      return;
    case "help":
    case "--help":
    case "-h":
      return help();
    default:
      console.error(`Unknown command: ${command}\n`);
      help();
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
