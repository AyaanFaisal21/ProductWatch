import { readFile, writeFile } from "node:fs/promises";
import { withPage } from "./browser.js";
import { FAILURES_BEFORE_WARNING, ITEMS, POLL_INTERVAL_SECONDS } from "./config.js";
import { discordConfigured, notify } from "./discord.js";
import { checkItems, type ItemStatus } from "./zara.js";

const STATE_FILE = new URL("../state.json", import.meta.url);
type State = Record<string, boolean>;

const log = (msg: string) => console.log(`${new Date().toISOString()} ${msg}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const loadState = async (): Promise<State> => {
  try {
    return JSON.parse(await readFile(STATE_FILE, "utf8"));
  } catch {
    return {};
  }
};

async function poll(state: State): Promise<ItemStatus[]> {
  const results = await withPage((page) => checkItems(page, ITEMS));
  for (const r of results) {
    log(`${r.name} / ${r.size}: ${r.availability}`);
    // Alert only on the change to available, so one restock is one message.
    if (r.available && !state[r.key]) {
      const low = r.availability === "low_on_stock" ? " (low stock)" : "";
      await notify(`🟢 **IN STOCK${low}** ${r.name}, size ${r.size}\n${r.url}`);
    }
    state[r.key] = r.available;
  }
  await writeFile(STATE_FILE, JSON.stringify(state, null, 2));
  return results;
}

async function main() {
  const args = process.argv.slice(2);

  if (args.includes("--test-discord")) {
    if (!discordConfigured()) throw new Error("Set DISCORD_BOT_TOKEN and DISCORD_USER_ID in .env");
    await notify("ProductWatch test message. Discord alerts work.");
    log("Test message sent.");
    return;
  }

  const state = await loadState();
  if (args.includes("--once")) {
    await poll(state);
    return;
  }

  log(`Watching ${ITEMS.length} items every ${POLL_INTERVAL_SECONDS}s.`);
  if (!discordConfigured()) log("Discord is not configured. Alerts go to this log only.");

  let failures = 0;
  for (;;) {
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
    // Small random offset so polls are not on an exact clock.
    await sleep(POLL_INTERVAL_SECONDS * 1000 * (0.9 + Math.random() * 0.2));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
