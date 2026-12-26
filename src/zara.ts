import type { Page } from "playwright-core";
import { AVAILABLE, type WatchItem } from "./config.js";

export interface ItemStatus {
  key: string;
  url: string;
  name: string;
  size: string;
  availability: string;
  available: boolean;
}

interface SkuInfo {
  name: string;
  sizeLabel: string;
  sku: number;
}

/** size label -> sku does not change, so keep it for the life of the process. */
const skuCache = new Map<string, SkuInfo>();

const productIdOf = (url: string) => {
  const id = new URL(url).searchParams.get("v1");
  if (!id) throw new Error(`No v1 product id in ${url}`);
  return id;
};

export const keyOf = (item: WatchItem) => `${productIdOf(item.url)}:${item.size}`;

const sizeMatches = (label: string, wanted: string) => {
  const a = label.trim().toUpperCase();
  const b = wanted.trim().toUpperCase();
  return a === b || a.startsWith(b + " ");
};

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

async function resolveSku(page: Page, item: WatchItem): Promise<SkuInfo> {
  const key = keyOf(item);
  const cached = skuCache.get(key);
  if (cached) return cached;

  const productId = productIdOf(item.url);
  const data = await getJson(page, `${item.url}&ajax=true`);
  const colors: any[] = data?.product?.detail?.colors ?? [];
  const color = colors.find((c) => String(c.productId) === productId) ?? colors[0];
  const size = (color?.sizes ?? []).find((s: any) => sizeMatches(String(s.name), item.size));
  if (!size) {
    const seen = (color?.sizes ?? []).map((s: any) => s.name).join(", ");
    throw new Error(`Size ${item.size} not found for ${item.url}. Sizes seen: ${seen || "none"}`);
  }
  const info: SkuInfo = {
    name: `${data.product.name}${color?.name ? ` (${color.name})` : ""}`,
    sizeLabel: String(size.name),
    sku: Number(size.sku),
  };
  skuCache.set(key, info);
  return info;
}

export async function checkItems(page: Page, items: WatchItem[]): Promise<ItemStatus[]> {
  const res = await page.goto(items[0].url, { waitUntil: "domcontentloaded", timeout: 30_000 });
  if (!res || res.status() >= 400) {
    throw new Error(`Zara refused the page load (HTTP ${res?.status() ?? "none"})`);
  }
  const storeId: number = await page.evaluate(() => {
    const z = (window as any).zara;
    return z?.viewPayload?.storeId ?? z?.appConfig?.storeId ?? 11719;
  });

  const out: ItemStatus[] = [];
  for (const item of items) {
    const info = await resolveSku(page, item);
    const productId = productIdOf(item.url);
    const data = await getJson(
      page,
      `https://www.zara.com/itxrest/1/catalog/store/${storeId}/product/id/${productId}/availability`,
    );
    const row = (data?.skusAvailability ?? []).find((s: any) => Number(s.sku) === info.sku);
    if (!row) {
      skuCache.delete(keyOf(item));
      throw new Error(`SKU ${info.sku} missing from availability for ${item.url}`);
    }
    out.push({
      key: keyOf(item),
      url: item.url,
      name: info.name,
      size: info.sizeLabel,
      availability: row.availability,
      available: AVAILABLE.has(row.availability),
    });
  }
  return out;
}
