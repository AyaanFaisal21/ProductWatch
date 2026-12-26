import type { Page } from "playwright-core";
import { AVAILABLE } from "./config.js";
import { keyOf, sizeMatches, type WatchItem } from "./watchlist.js";

export interface ItemResult {
  key: string;
  url: string;
  /** Product name with its color. Not set if the check failed before Zara gave it. */
  name?: string;
  /** Size label as Zara shows it. If the check failed, the size from the list. */
  size: string;
  /** Status from Zara, for example "out_of_stock". Not set if the check failed. */
  availability?: string;
  available: boolean;
  error?: string;
}

interface ProductInfo {
  productId: string;
  name: string;
  sizes: { label: string; sku: number }[];
}

class PageRefused extends Error {
  constructor(readonly status: number | undefined) {
    super(`Zara refused the page load (HTTP ${status ?? "none"})`);
  }
}

/** The name and SKUs of a product do not change, so keep them for the life of the process. */
const productCache = new Map<string, ProductInfo>();

const sizesOf = (info: ProductInfo) => info.sizes.map((s) => s.label).join(", ");

/** Runs a same-origin GET inside the Zara page, so it carries the page's cookies. */
async function getJson(page: Page, url: string): Promise<any> {
  const res = await page.evaluate(async (u) => {
    const r = await fetch(u, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
    return { status: r.status, text: await r.text() };
  }, url);
  if (res.status !== 200) throw new Error(`HTTP ${res.status} from ${url}`);
  try {
    return JSON.parse(res.text);
  } catch {
    throw new Error(`Not JSON from ${url} (blocked?): ${res.text.slice(0, 120)}`);
  }
}

/** Loads a Zara page, so that later requests come from inside it. Returns the store id. */
async function openPage(page: Page, url: string): Promise<number> {
  const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
  if (!res || res.status() >= 400) throw new PageRefused(res?.status());
  return page.evaluate(() => {
    const z = (window as any).zara;
    return z?.viewPayload?.storeId ?? z?.appConfig?.storeId ?? 11719;
  });
}

/** Gets the name and sizes of the color that the link points to. */
async function productInfo(page: Page, url: string): Promise<ProductInfo> {
  const cached = productCache.get(url);
  if (cached) return cached;

  const wanted = new URL(url).searchParams.get("v1");
  const data = await getJson(page, `${url}${url.includes("?") ? "&" : "?"}ajax=true`);
  const colors: any[] = data?.product?.detail?.colors ?? [];
  // A link with no v1 id points to the first color.
  const color = wanted ? colors.find((c) => String(c.productId) === wanted) : colors[0];
  if (!color?.sizes?.length) throw new Error("Zara has no sizes for this link");

  const info: ProductInfo = {
    productId: String(color.productId),
    name: `${data?.product?.name ?? "Item"}${color.name ? ` (${color.name})` : ""}`,
    sizes: color.sizes.map((s: any) => ({ label: String(s.name), sku: Number(s.sku) })),
  };
  productCache.set(url, info);
  return info;
}

/** Gets the status of each SKU of one product. The answer covers all sizes. */
async function stockOf(page: Page, storeId: number, productId: string): Promise<Map<number, string>> {
  const data = await getJson(
    page,
    `https://www.zara.com/itxrest/1/catalog/store/${storeId}/product/id/${productId}/availability`,
  );
  const skus = new Map<number, string>();
  for (const s of data?.skusAvailability ?? []) skus.set(Number(s.sku), String(s.availability));
  return skus;
}

/**
 * Checks each item in one page. An item that fails gets an error and does not
 * stop the others. If no item can be checked, the function throws.
 */
export async function checkItems(page: Page, items: WatchItem[]): Promise<ItemResult[]> {
  // The page of any item can be the base page. If that product page is gone, try the next.
  let storeId: number | undefined;
  let loadError: unknown = new Error("The list is empty");
  for (const url of [...new Set(items.map((i) => i.url))].slice(0, 3)) {
    try {
      storeId = await openPage(page, url);
      break;
    } catch (err) {
      loadError = err;
      const gone = err instanceof PageRefused && (err.status === 404 || err.status === 410);
      if (!gone) break;
    }
  }
  if (storeId === undefined) throw loadError;

  // One availability request for each product. Two sizes of one product share it.
  const stock = new Map<string, Map<number, string>>();
  const out: ItemResult[] = [];
  for (const item of items) {
    const key = keyOf(item);
    try {
      const info = await productInfo(page, item.url);
      const size = info.sizes.find((s) => sizeMatches(s.label, item.size));
      if (!size) throw new Error(`Size ${item.size} is not on the page. Sizes: ${sizesOf(info)}`);

      let skus = stock.get(info.productId);
      if (!skus) {
        skus = await stockOf(page, storeId, info.productId);
        stock.set(info.productId, skus);
      }
      const availability = skus.get(size.sku);
      if (!availability) {
        productCache.delete(item.url);
        throw new Error(`Zara gave no status for size ${size.label}`);
      }
      out.push({
        key,
        url: item.url,
        name: info.name,
        size: size.label,
        availability,
        available: AVAILABLE.has(availability),
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      out.push({ key, url: item.url, size: item.size, available: false, error });
    }
  }

  if (out.every((r) => r.error)) throw new Error(`No item could be checked. ${out[0].error}`);
  return out;
}

/** Checks one link and size on Zara before the item goes on the list. */
export async function lookUp(page: Page, url: string, size: string) {
  const storeId = await openPage(page, url);
  const info = await productInfo(page, url);
  const match = info.sizes.find((s) => sizeMatches(s.label, size));
  if (!match) throw new Error(`Size ${size} is not on the page. Sizes: ${sizesOf(info)}`);
  const availability = (await stockOf(page, storeId, info.productId)).get(match.sku);
  const link = new URL(url);
  link.search = `?v1=${info.productId}`;
  return { url: link.toString(), name: info.name, size: match.label, availability };
}
