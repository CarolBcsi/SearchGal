import { load } from "cheerio/slim";
import type { Platform, PlatformSearchResult, SearchResultItem } from "../../types";
import { fetchClient } from "../../utils/httpClient";
import { assertSearchPage } from "../../utils/search";

const BASE_URL = "https://gal.saop.cc";
const CACHE_TTL = 10 * 60 * 1000;
interface IndexedWork {
  title: string;
  item: SearchResultItem;
}
let cachedItems: IndexedWork[] | null = null;
let cacheTime = 0;

async function loadItems(): Promise<IndexedWork[]> {
  if (cachedItems && Date.now() - cacheTime < CACHE_TTL) return cachedItems;

  const response = await fetchClient(`${BASE_URL}/`, {}, 2 * 1024 * 1024);
  if (!response.ok) throw new Error(`资源平台 SearchAPI 响应异常状态码 ${response.status}`);
  const html = await response.text();
  assertSearchPage(html);
  // 首页同时包含推荐池和完整索引，只有 full-pool 覆盖所有作品。
  const $ = load(html);
  const json = $("script[data-home-full-pool]").text();
  if (!json) throw new Error("VNS 首页缺少作品索引");
  const data: unknown = JSON.parse(json);
  if (!Array.isArray(data)) throw new Error("VNS 作品索引格式错误");

  const items = new Map<string, SearchResultItem>();
  for (const item of data) {
    if (typeof item?.t !== "string" || typeof item.u !== "string" || !/^\/p\/\d+\/?$/.test(item.u)) continue;
    const name = item.t.trim();
    if (name) items.set(item.u, { name, url: BASE_URL + item.u });
  }
  // 每份目录只做一次 Unicode 归一化，索引字段不随结果下发。
  const results = Array.from(items.values(), item => ({ title: normalizeTitle(item.name), item }));
  if (!results.length) throw new Error("VNS 作品索引为空");
  cachedItems = results;
  cacheTime = Date.now();
  return results;
}

// 允许省略标题中的分隔符，例如「千恋万花」匹配「千恋＊万花」。
function normalizeTitle(title: string): string {
  return title.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
}

async function searchVNS(game: string): Promise<PlatformSearchResult> {
  const query = normalizeTitle(game);
  if (!query) return { count: 0, items: [] };

  try {
    const allItems = await loadItems();
    const items: SearchResultItem[] = [];
    for (const entry of allItems) {
      if (entry.title.includes(query)) items.push(entry.item);
    }
    return { count: items.length, items };
  } catch (error) {
    return { count: -1, items: [], error: error instanceof Error ? error.message : String(error) };
  }
}

const VNS: Platform = {
  name: "VNS",
  color: "lime",
  tags: ["NoReq", "Fast"],
  magic: false,
  search: searchVNS,
};

export default VNS;
