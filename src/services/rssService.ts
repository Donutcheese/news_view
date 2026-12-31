import { safeExternalUrl, stripHtmlToSummary } from '../core/htmlSummary';
import { FeedSource, RssRefreshResult } from '../types/models';
import { db } from './database';

interface ParsedFeedItem {
  guid: string;
  title: string;
  link: string;
  description: string;
  imageUrl?: string;
  publishedAt: string | null;
}

const MAX_ITEMS_PER_SOURCE = 20;

function getChildText(parent: Element, localNames: string[]): string {
  for (const name of localNames) {
    for (let i = 0; i < parent.children.length; i++) {
      const el = parent.children[i];
      if (el.tagName === name || el.localName === name) {
        const text = (el.textContent ?? '').trim();
        if (text.length > 0) return text;
      }
    }
  }
  return '';
}

function getFirstLinkHref(parent: Element): string {
  for (let i = 0; i < parent.children.length; i++) {
    const el = parent.children[i];
    if (el.localName === 'link') {
      const href = el.getAttribute('href')?.trim();
      if (href) return href;
      const text = el.textContent?.trim();
      if (text) return text;
    }
  }
  return '';
}

function resolveImageUrl(raw: string | null | undefined, baseUrl: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
  if (!cleaned || cleaned.startsWith('data:')) return undefined;
  const lower = cleaned.toLowerCase();
  if (lower.includes('feedburner') || lower.includes('1x1') || lower.includes('pixel.')) {
    return undefined;
  }
  const direct = safeExternalUrl(cleaned);
  if (direct) return direct;
  if (baseUrl) {
    try {
      const resolved = new URL(cleaned, baseUrl).toString();
      return safeExternalUrl(resolved) ?? undefined;
    } catch {
      return undefined;
    }
  }
  return undefined;
}

function extractFirstImageFromHtml(html: string, baseUrl: string): string | undefined {
  if (!html) return undefined;
  const unescaped = html.includes('&lt;img')
    ? html
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;|&#34;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&amp;/g, '&')
    : html;
  if (!unescaped.toLowerCase().includes('<img')) return undefined;
  const regex = /<img[^>]+(?:data-original|data-src|src)=["']([^"']+)["']/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(unescaped)) !== null) {
    const resolved = resolveImageUrl(match[1], baseUrl);
    if (resolved) return resolved;
  }
  return undefined;
}

function extractImageFromElement(
  parent: Element,
  descriptionHtml: string,
  baseUrl: string
): string | undefined {
  // Check media:content, media:thumbnail (including inside media:group), and enclosure tags
  const mediaNodes = parent.getElementsByTagName('*');
  for (let i = 0; i < mediaNodes.length; i++) {
    const el = mediaNodes[i];
    const tag = el.tagName.toLowerCase();
    if (tag === 'media:content' || tag === 'media:thumbnail' || tag === 'thumbnail') {
      const url = resolveImageUrl(el.getAttribute('url'), baseUrl);
      if (url) return url;
    }
    if (tag === 'enclosure') {
      const type = (el.getAttribute('type') ?? '').toLowerCase();
      if (type.startsWith('image/')) {
        const url = resolveImageUrl(el.getAttribute('url'), baseUrl);
        if (url) return url;
      }
    }
  }
  // Fallback to first real <img> in summary/description/content HTML
  return extractFirstImageFromHtml(descriptionHtml, baseUrl);
}

function parseDateIso(raw: string): string | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

function parseXmlFeedItems(xmlBody: string): ParsedFeedItem[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlBody, 'text/xml');
  if (doc.querySelector('parsererror')) {
    throw new Error('XML 解析失败');
  }

  const items: ParsedFeedItem[] = [];
  const channel = doc.getElementsByTagName('channel')[0];

  if (channel) {
    const rssItems = channel.getElementsByTagName('item');
    const limit = Math.min(rssItems.length, MAX_ITEMS_PER_SOURCE);
    for (let i = 0; i < limit; i++) {
      const item = rssItems[i];
      const link = getFirstLinkHref(item);
      const rawGuid = getChildText(item, ['guid']);
      const guid = rawGuid || link;
      const description =
        getChildText(item, ['description']) ||
        getChildText(item, ['content:encoded', 'encoded']);
      items.push({
        guid,
        title: stripHtmlToSummary(getChildText(item, ['title']), 200),
        link,
        description,
        imageUrl: extractImageFromElement(item, description, link),
        publishedAt: parseDateIso(getChildText(item, ['pubDate'])),
      });
    }
    return items;
  }

  const entries = doc.getElementsByTagName('entry');
  const limit = Math.min(entries.length, MAX_ITEMS_PER_SOURCE);
  for (let i = 0; i < limit; i++) {
    const entry = entries[i];
    const link = getFirstLinkHref(entry);
    const rawId = getChildText(entry, ['id']);
    const guid = rawId || link;
    const published = getChildText(entry, ['published']);
    const updated = getChildText(entry, ['updated']);
    const description = getChildText(entry, ['summary', 'content']);
    items.push({
      guid,
      title: stripHtmlToSummary(getChildText(entry, ['title']), 200),
      link,
      description,
      imageUrl: extractImageFromElement(entry, description, link),
      publishedAt: parseDateIso(published || updated),
    });
  }

  return items;
}

interface EnergyJsonArticle {
  id?: string;
  title?: string;
  url?: string;
  summary?: string;
  image?: string;
  imageUrl?: string;
  publishedAt?: string;
}

interface HfDailyPaperEntry {
  paper?: {
    id?: string;
    title?: string;
    summary?: string;
    publishedAt?: string;
    upvotes?: number;
    authors?: { name?: string }[];
  };
  title?: string;
  summary?: string;
  thumbnail?: string;
  publishedAt?: string;
}

function parseJsonFeedItems(jsonBody: string): ParsedFeedItem[] {
  const parsed = JSON.parse(jsonBody) as unknown;

  // Hugging Face Daily Papers returns a top-level array with real paper thumbnails
  if (Array.isArray(parsed)) {
    return (parsed as HfDailyPaperEntry[])
      .slice(0, MAX_ITEMS_PER_SOURCE)
      .map((entry) => {
        const paperId = (entry.paper?.id ?? '').trim();
        const title = (entry.title ?? entry.paper?.title ?? '').trim();
        const summary = (entry.summary ?? entry.paper?.summary ?? '').trim();
        const authorNames = Array.isArray(entry.paper?.authors)
          ? entry.paper!.authors
              .slice(0, 3)
              .map((a) => a.name?.trim())
              .filter(Boolean)
              .join(', ')
          : '';
        const upvotes =
          typeof entry.paper?.upvotes === 'number' && entry.paper.upvotes > 0
            ? ` · ▲ ${entry.paper.upvotes}`
            : '';
        const prefix = authorNames ? `${authorNames}${upvotes} — ` : '';
        return {
          guid: paperId ? `hf-paper:${paperId}` : title,
          title,
          link: paperId ? `https://huggingface.co/papers/${paperId}` : '',
          description: `${prefix}${summary}`.trim(),
          imageUrl: safeExternalUrl(entry.thumbnail) ?? undefined,
          publishedAt: parseDateIso(entry.publishedAt ?? entry.paper?.publishedAt ?? ''),
        };
      });
  }

  const obj = parsed as {
    articles?: EnergyJsonArticle[];
    items?: EnergyJsonArticle[];
  };
  const list = Array.isArray(obj.articles)
    ? obj.articles
    : Array.isArray(obj.items)
      ? obj.items
      : [];

  return list.slice(0, MAX_ITEMS_PER_SOURCE).map((item) => {
    const link = (item.url ?? '').trim();
    const guid = (item.id ?? link).trim();
    return {
      guid,
      title: (item.title ?? '').trim(),
      link,
      description: (item.summary ?? '').trim(),
      imageUrl: safeExternalUrl(item.imageUrl ?? item.image) ?? undefined,
      publishedAt: item.publishedAt ? parseDateIso(item.publishedAt) : null,
    };
  });
}

async function fetchOneSource(
  source: FeedSource,
  timeoutMs: number,
  fresh: boolean
): Promise<{ inserted: number; error?: string }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const freshParam = fresh ? '&fresh=1' : '';
    const response = await fetch(
      `/api/rss?url=${encodeURIComponent(source.url)}${freshParam}`,
      { signal: controller.signal }
    );
    if (!response.ok) {
      return { inserted: 0, error: `${source.title}: HTTP ${response.status}` };
    }
    const body = await response.text();
    const trimmedBody = body.trim();
    const isJson =
      source.format === 'json' ||
      trimmedBody.startsWith('{') ||
      trimmedBody.startsWith('[');
    const items = isJson ? parseJsonFeedItems(body) : parseXmlFeedItems(body);

    const prepared = items
      .filter((item) => item.guid.length > 0 && item.title.length > 0)
      .map((item) => ({
        sourceId: source.id,
        guid: item.guid,
        title: item.title,
        link: item.link,
        summary: stripHtmlToSummary(item.description),
        imageUrl: item.imageUrl,
        category: source.category,
        publishedAt: item.publishedAt,
      }));

    const inserted = db.insertArticlesBatch(prepared);
    return { inserted };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { inserted: 0, error: `${source.title}: ${message}` };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Fetches all active feeds simultaneously and calls onProgress immediately
 * as each source resolves so articles appear progressively with minimal latency.
 */
export async function refreshAllFeeds(options?: {
  timeoutMs?: number;
  fresh?: boolean;
  onProgress?: () => void;
}): Promise<RssRefreshResult> {
  const timeoutMs = options?.timeoutMs ?? 10000;
  const fresh = options?.fresh ?? false;
  const hidden = new Set(db.hiddenSourceIds());
  const active = db.getFeedSources().filter((s) => !hidden.has(s.id));

  let ok = 0;
  let inserted = 0;
  const errors: string[] = [];

  await Promise.allSettled(
    active.map(async (source) => {
      const r = await fetchOneSource(source, timeoutMs, fresh);
      if (r.error) {
        errors.push(r.error);
      } else {
        ok++;
        inserted += r.inserted;
        if (r.inserted > 0 && options?.onProgress) {
          options.onProgress();
        }
      }
    })
  );

  db.setPreference('last_refresh_at', new Date().toISOString());

  return {
    sourcesTried: active.length,
    sourcesOk: ok,
    articlesInserted: inserted,
    errors,
  };
}
