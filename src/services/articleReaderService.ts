export interface ExtractedArticle {
  title: string;
  byline: string;
  siteName: string;
  excerpt: string;
  heroImage?: string;
  coverImage?: string;
  contentMarkdown: string;
  textLength: number;
  finalUrl: string;
  cachedAt: string;
}

const CACHE_KEY = 'news_view_reader_cache_v2';
const MAX_CACHED = 25;

interface CacheEntry {
  url: string;
  data: ExtractedArticle;
}

// Instant in-memory L1 cache + in-flight deduplication
const memoryCache = new Map<string, ExtractedArticle>();
const inFlight = new Map<string, Promise<ExtractedArticle>>();

function readDiskCache(): CacheEntry[] {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CacheEntry[]) : [];
  } catch {
    return [];
  }
}

function writeDiskCache(entries: CacheEntry[]): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(entries.slice(0, MAX_CACHED)));
  } catch {
    // Quota exceeded; keep in-memory only
  }
}

export function getCachedArticle(url: string): ExtractedArticle | null {
  const mem = memoryCache.get(url);
  if (mem) return mem;

  const entry = readDiskCache().find((e) => e.url === url);
  if (entry) {
    memoryCache.set(url, entry.data);
    return entry.data;
  }
  return null;
}

export async function fetchExtractedArticle(
  url: string,
  options?: { force?: boolean; signal?: AbortSignal }
): Promise<ExtractedArticle> {
  if (!options?.force) {
    const cached = getCachedArticle(url);
    if (cached) return cached;

    const existingPromise = inFlight.get(url);
    if (existingPromise) return existingPromise;
  }

  const query = options?.force
    ? `/api/article?url=${encodeURIComponent(url)}&fresh=1`
    : `/api/article?url=${encodeURIComponent(url)}`;

  const promise = (async () => {
    const response = await fetch(query, { signal: options?.signal });

    if (!response.ok) {
      let errorMsg = `抓取原文失败 (HTTP ${response.status})`;
      try {
        const data = (await response.json()) as { error?: string };
        if (data.error) errorMsg = data.error;
      } catch {
        // Keep fallback message
      }
      throw new Error(errorMsg);
    }

    const payload = (await response.json()) as Omit<ExtractedArticle, 'cachedAt'>;
    const extracted: ExtractedArticle = {
      ...payload,
      cachedAt: new Date().toISOString(),
    };

    memoryCache.set(url, extracted);
    const existing = readDiskCache().filter((e) => e.url !== url);
    writeDiskCache([{ url, data: extracted }, ...existing]);

    return extracted;
  })().finally(() => {
    inFlight.delete(url);
  });

  if (!options?.force) {
    inFlight.set(url, promise);
  }

  return promise;
}

const prefetchedUrls = new Set<string>();

/**
 * Quietly prefetch article content on hover/focus so opening feels instantaneous.
 */
export function prefetchArticle(url: string | null | undefined): void {
  if (!url) return;
  if (prefetchedUrls.has(url) || getCachedArticle(url) || inFlight.has(url)) return;
  prefetchedUrls.add(url);
  void fetchExtractedArticle(url).catch(() => {
    prefetchedUrls.delete(url);
  });
}
