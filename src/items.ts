import { budgetSpent, currentUsage, pollDelaySeconds } from "./budget.js";
import { loadState, updateState, type State } from "./state.js";
import { countedSession } from "./usage.js";
import {
  cleanLink,
  keyOf,
  loadWatchlist,
  productOf,
  saveWatchlist,
  sizeMatches,
  storeOf,
  type WatchItem,
} from "./watchlist.js";
import { lookUp } from "./zara.js";

/** One item on the list, ready to show in the terminal or in Discord. */
export interface Row {
  /** Place in the list, from 1. */
  n: number;
  key: string;
  name: string;
  size: string;
  status: string;
  url: string;
}

const words = (status: string | undefined) =>
  status ? status.replaceAll("_", " ") : "not checked yet";

function span(seconds: number): string {
  if (seconds < 90) return `${Math.round(seconds)} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  return `${(seconds / 3600).toFixed(1)} hours`;
}

/** For example "pnt st". Used until a check gives the real name. */
const nameFromLink = (url: string) =>
  (new URL(url).pathname.split("/").pop() ?? "").replace(/-p\d+\.html$/, "").replaceAll("-", " ") ||
  url;

function pollerLine(state: State): string {
  if (!state.lastPollAt) return "No poll has run yet.";
  const ago = (Date.now() - state.lastPollAt) / 1000;
  const every = pollDelaySeconds(currentUsage(state.usage));
  const stopped = ago > every * 3 ? " The poller does not seem to be running." : "";
  return `Last poll ${span(ago)} ago, one poll every ${span(every)}.${stopped}`;
}

function rowOf(item: WatchItem, n: number, state: State): Row {
  const seen = state.seen[keyOf(item)];
  return {
    n,
    key: keyOf(item),
    name: seen?.name ?? nameFromLink(item.url),
    size: seen?.size ?? item.size,
    status: seen?.error ? `check failed (${seen.error})` : words(seen?.availability),
    url: item.url,
  };
}

/** The items on the list, with the result of the last check of each. */
export async function listRows(): Promise<{ header: string; rows: Row[] }> {
  const [items, state] = await Promise.all([loadWatchlist(), loadState()]);
  const count = `${items.length} ${items.length === 1 ? "item" : "items"}`;
  return {
    header: `Watching ${count}. ${pollerLine(state)}`,
    rows: items.map((item, i) => rowOf(item, i + 1, state)),
  };
}

/**
 * Checks a link and a size on Zara, then adds the item to the list.
 * Returns one line for the user. Throws if the link or the size is not good.
 */
export async function addItem(link: string, wanted: string): Promise<string> {
  const url = cleanLink(link);
  const size = wanted.trim();
  if (!size) throw new Error("Give a size, for example M or 31.");

  const items = await loadWatchlist();
  if (items.length && storeOf(items[0].url) !== storeOf(url)) {
    throw new Error(`All items must be from the same Zara store as the list (${storeOf(items[0].url)}).`);
  }
  if (budgetSpent(currentUsage((await loadState()).usage))) {
    throw new Error("The browser budget for this month is spent, so the link cannot be checked.");
  }

  const { value: found } = await countedSession((page) => lookUp(page, url, size));

  const item: WatchItem = { url: found.url, size: found.size };
  const same = items.find(
    (i) =>
      productOf(i.url) === productOf(item.url) &&
      (sizeMatches(found.size, i.size) || sizeMatches(i.size, found.size)),
  );
  if (same) return `Already on the list: ${found.name}, size ${found.size}.`;

  await saveWatchlist([...items, item]);
  await updateState((s) => {
    s.seen[keyOf(item)] = {
      name: found.name,
      size: found.size,
      availability: found.availability,
      errors: 0,
      at: Date.now(),
    };
  });
  return `Added: ${found.name}, size ${found.size}. Status now: ${words(found.availability)}.`;
}

/**
 * Removes one item. The pick is its number in the list, or its key.
 * Returns one line for the user. Throws if the pick matches no item.
 */
export async function removeItem(pick: string): Promise<string> {
  const items = await loadWatchlist();
  if (!items.length) return "The list is empty.";

  const text = pick.trim();
  let index = items.findIndex((i) => keyOf(i) === text);
  if (index < 0 && /^\d+$/.test(text)) index = Number(text) - 1;
  if (index < 0 || index >= items.length) {
    throw new Error(`Give a number from 1 to ${items.length}.`);
  }

  const row = rowOf(items[index], index + 1, await loadState());
  const [gone] = items.splice(index, 1);
  await saveWatchlist(items);
  await updateState((s) => {
    delete s.stock[keyOf(gone)];
    delete s.seen[keyOf(gone)];
  });
  return `Removed: ${row.name}, size ${row.size}.`;
}
