import { fetchClient } from "../../utils/httpClient";
import type { Platform, PlatformSearchResult, SearchResultItem } from "../../types";

const DATA_URL = "https://www.sayafx.vip/search.xml";
const BASE_URL = "https://www.sayafx.vip";
const CACHE_TTL = 10 * 60 * 1000;
let catalog: { expires: number; items: SearchResultItem[] } | undefined;

// 目录与关键词无关。只缓存解析完成的标题和链接，不共享请求流或搜索词。
async function loadItems(): Promise<SearchResultItem[]> {
  if (catalog && Date.now() < catalog.expires) return catalog.items;

  const response = await fetchClient(DATA_URL, {}, 8 * 1024 * 1024);
  if (!response.ok) throw new Error(`Failed to fetch data from ${DATA_URL}`);
  const xml = await response.text();
  const items: SearchResultItem[] = [];
  // 正文远大于元数据。按条目边界跳过正文，避免一个缺字段的条目匹配到下一个条目。
  let offset = 0;
  while (true) {
    const start = xml.indexOf("<entry>", offset);
    if (start < 0) break;
    const end = xml.indexOf("</entry>", start + 7);
    if (end < 0) throw new Error("月谣目录不完整");
    const entry = xml.slice(start + 7, end);
    offset = end + 8;
    const title = entry.match(/<title>(.*?)<\/title>/s)?.[1]?.trim();
    const path = entry.match(/<url>(.*?)<\/url>/s)?.[1];
    if (title && path) items.push({ name: title, url: BASE_URL + path });
  }
  if (!items.length) throw new Error("月谣目录缺少有效作品");
  catalog = { expires: Date.now() + CACHE_TTL, items };
  return items;
}

async function searchYueYao(game: string): Promise<PlatformSearchResult> {
  try {
    const items = (await loadItems()).filter(item => item.name.includes(game));
    return { count: items.length, items };
  } catch (error) {
    return { count: -1, items: [], error: error instanceof Error ? error.message : String(error) };
  }
}

const YueYao: Platform = {
  name: "月谣",
  color: "lime",
  tags: ["NoReq", "SuDrive"],
  magic: false,
  search: searchYueYao,
};

export default YueYao;
