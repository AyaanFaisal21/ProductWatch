import { readFile, rename, writeFile } from "node:fs/promises";

export interface WatchItem {
  /** Zara product link with its v1 product id. */
  url: string;
  /** Size label as Zara shows it. "31" also matches "31 (US 31)". */
  size: string;
}

const FILE = new URL("../watchlist.json", import.meta.url);

/** Reads the list. The poller reads it before each poll, so a change needs no restart. */
export async function loadWatchlist(): Promise<WatchItem[]> {
  let text: string;
  try {
    text = await readFile(FILE, "utf8");
  } catch (err: any) {
    if (err?.code === "ENOENT") return [];
    throw err;
  }
  const list = JSON.parse(text);
  if (!Array.isArray(list)) throw new Error("watchlist.json must hold a list");
  return list.filter((i) => typeof i?.url === "string" && typeof i?.size === "string");
}

export async function saveWatchlist(items: WatchItem[]): Promise<void> {
  // Write a new file and swap it in, so a reader never gets half a file.
  const tmp = new URL("../watchlist.json.tmp", import.meta.url);
  await writeFile(tmp, JSON.stringify(items, null, 2) + "\n");
  await rename(tmp, FILE);
}

/** The v1 product id of a link, or its path if the link has none. */
export const productOf = (url: string) => {
  const u = new URL(url);
  return u.searchParams.get("v1") ?? u.pathname;
};

/** Name of an item in state.json. */
export const keyOf = (item: WatchItem) => `${productOf(item.url)}:${item.size}`;

export const sizeMatches = (label: string, wanted: string) => {
  const a = label.trim().toUpperCase();
  const b = wanted.trim().toUpperCase();
  return a === b || a.startsWith(b + " ");
};

/** For example "/us/en". One poll can check only one Zara store. */
export const storeOf = (url: string) => new URL(url).pathname.split("/").slice(0, 3).join("/");

/** Checks that the text is a Zara product link, and removes tracking parameters. */
export function cleanLink(text: string): string {
  const t = text.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  } catch {
    throw new Error("That is not a link.");
  }
  if (!/(^|\.)zara\.com$/i.test(url.hostname)) {
    throw new Error("The link must be a zara.com product page.");
  }
  if (!/-p\d+\.html$/.test(url.pathname)) {
    throw new Error("The link must be a Zara product page. Its path ends in -p, a number, and .html.");
  }
  const v1 = url.searchParams.get("v1");
  return `https://www.zara.com${url.pathname}${v1 ? `?v1=${v1}` : ""}`;
}
