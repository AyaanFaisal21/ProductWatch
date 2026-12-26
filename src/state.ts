import { readFile, rename, writeFile } from "node:fs/promises";
import type { Usage } from "./budget.js";

/** Result of the last check of one item. */
export interface Seen {
  name?: string;
  size: string;
  availability?: string;
  error?: string;
  /** Failed checks in a row. */
  errors: number;
  /** Time of the check, in ms. */
  at: number;
}

export interface State {
  /** True when the size was available at the last good check. One DM goes out when it changes to true. */
  stock: Record<string, boolean>;
  /** Last check of each item, for the list command. */
  seen: Record<string, Seen>;
  usage?: Usage;
  /** Start time of the last poll, in ms. */
  lastPollAt?: number;
  /** Month for which the budget warning was sent. */
  budgetWarned?: string;
}

const FILE = new URL("../state.json", import.meta.url);

export async function loadState(): Promise<State> {
  try {
    const s = JSON.parse(await readFile(FILE, "utf8"));
    return {
      stock: s.stock ?? {},
      seen: s.seen ?? {},
      usage: s.usage,
      lastPollAt: s.lastPollAt,
      budgetWarned: s.budgetWarned,
    };
  } catch {
    return { stock: {}, seen: {} };
  }
}

export async function saveState(state: State): Promise<void> {
  // Write a new file and swap it in, so a reader never gets half a file.
  const tmp = new URL("../state.json.tmp", import.meta.url);
  await writeFile(tmp, JSON.stringify(state, null, 2));
  await rename(tmp, FILE);
}

/** Reads the file, applies the change, and writes it back. */
export async function updateState(change: (state: State) => void): Promise<State> {
  const state = await loadState();
  change(state);
  await saveState(state);
  return state;
}
