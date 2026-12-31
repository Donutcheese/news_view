import express from 'express';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type TurndownService from 'turndown';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function parseServerOptions(): { port: number; host: string } {
  const args = process.argv.slice(2);
  let port = Number.parseInt(process.env.PORT ?? '', 10);
  if (!Number.isFinite(port) || port <= 0) port = 3000;
  let host = process.env.HOST?.trim() || '0.0.0.0';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--port' && args[i + 1]) {
      const parsed = Number.parseInt(args[i + 1], 10);
      if (Number.isFinite(parsed) && parsed > 0) port = parsed;
      i++;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number.parseInt(arg.slice('--port='.length), 10);
      if (Number.isFinite(parsed) && parsed > 0) port = parsed;
    } else if (arg === '--host' && args[i + 1]) {
      host = args[i + 1].trim() || host;
      i++;
    } else if (arg.startsWith('--host=')) {
      host = arg.slice('--host='.length).trim() || host;
    }
  }
  return { port, host };
}

const { port: PORT, host: HOST } = parseServerOptions();
const MAX_FEED_BYTES = 5 * 1024 * 1024;
const MAX_ARTICLE_BYTES = 4 * 1024 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10000;
const ARTICLE_TIMEOUT_MS = 10000;
const IMAGE_TIMEOUT_MS = 10000;
const MAX_REDIRECTS = 4;

const RSS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 min
const ARTICLE_CACHE_TTL_MS = 30 * 60 * 1000; // 30 min
const MAX_ARTICLE_CACHE = 100;

const DEEPSEEK_CHAT_URL = 'https://api.deepseek.com/chat/completions';
const DEEPSEEK_BALANCE_URL = 'https://api.deepseek.com/user/balance';
const ALLOWED_DEEPSEEK_MODELS = new Set(['deepseek-chat', 'deepseek-reasoner']);
const ALLOWED_ROLES = new Set(['system', 'user', 'assistant']);

interface SourceEntry {
  id: string;
  url: string;
}

function loadAllowedFeedUrls(): Set<string> {
  const candidates = [
    path.join(__dirname, 'src', 'data', 'sources.json'),
    path.join(__dirname, 'assets', 'data', 'sources.json'),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as SourceEntry[];
      return new Set(parsed.map((s) => s.url));
    }
  }
  return new Set();
}

const allowedFeedUrls = loadAllowedFeedUrls();

// In-memory TTL caches + in-flight deduplication for maximum speed
interface CachedRss {
  body: string;
  contentType: string;
  expiresAt: number;
}
const rssCache = new Map<string, CachedRss>();
const rssInFlight = new Map<string, Promise<CachedRss>>();

interface ExtractedPayload {
  title: string;
  byline: string;
  siteName: string;
  excerpt: string;
  heroImage: string;
  coverImage: string;
  contentMarkdown: string;
  textLength: number;
  finalUrl: string;
}
interface CachedArticle {
  data: ExtractedPayload;
  expiresAt: number;
}
const articleCache = new Map<string, CachedArticle>();
const articleInFlight = new Map<string, Promise<ExtractedPayload>>();

function setArticleCache(url: string, data: ExtractedPayload): void {
  if (articleCache.size >= MAX_ARTICLE_CACHE) {
    const oldestKey = articleCache.keys().next().value;
    if (oldestKey) articleCache.delete(oldestKey);
  }
  articleCache.set(url, { data, expiresAt: Date.now() + ARTICLE_CACHE_TTL_MS });
}

/**
 * Returns true if the given IP address is private, loopback, link-local, or reserved.
 */
function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.includes('%') ? rawIp.split('%')[0] : rawIp;
  const family = net.isIP(ip);
  if (family === 4) {
    const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('::ffff:')) {
      return isBlockedIp(lower.slice('::ffff:'.length));
    }
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (
      lower.startsWith('fe8') ||
      lower.startsWith('fe9') ||
      lower.startsWith('fea') ||
      lower.startsWith('feb')
    ) {
      return true;
    }
    if (lower.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    throw new Error('无效的链接');
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    throw new Error('仅支持 HTTP/HTTPS 链接');
  }

  const hostname = target.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('不允许访问内部地址');
  }

  if (net.isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw new Error('不允许访问私有或保留 IP 地址');
    }
    return target;
  }

  const records = await dns.lookup(hostname, { all: true });
  if (records.length === 0) {
    throw new Error('域名无法解析');
  }
  for (const rec of records) {
    if (isBlockedIp(rec.address)) {
      throw new Error('不允许访问私有或保留 IP 地址');
    }
  }
  return target;
}

async function fetchPublicWithRedirects(
  initialUrl: string,
  signal: AbortSignal,
  headers: Record<string, string>
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeUrl = await assertSafePublicUrl(currentUrl);
    const response = await fetch(safeUrl.toString(), {
      signal,
      redirect: 'manual',
      headers,
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) throw new Error('重定向缺少目标地址');
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    return { response, finalUrl: safeUrl.toString() };
  }

  throw new Error('重定向次数过多');
}

function createTurndown(TurndownCtor: typeof TurndownService): TurndownService {
  const td = new TurndownCtor({
    headingStyle: 'atx',
    codeBlockStyle: 'fenced',
    bulletListMarker: '-',
    emDelimiter: '*',
  });

  // Preserve language class on fenced code blocks
  td.addRule('fencedCodeWithLang', {
    filter: (node) =>
      node.nodeName === 'PRE' &&
      Boolean(node.firstChild && node.firstChild.nodeName === 'CODE'),
    replacement: (_content, node) => {
      const codeEl = node.firstChild as Element;
      const cls = codeEl.getAttribute('class') ?? '';
      const langMatch = /(?:language-|lang-)([\w+-]+)/i.exec(cls);
      const lang = langMatch ? langMatch[1].toLowerCase() : '';
      const raw = codeEl.textContent ?? '';
      const fence = raw.includes('```') ? '~~~~' : '```';
      return `\n\n${fence}${lang}\n${raw.replace(/\n$/, '')}\n${fence}\n\n`;
    },
  });

  // Keep clean Markdown images with unescaped URLs and readable alt text
  td.addRule('cleanImages', {
    filter: 'img',
    replacement: (_content, node) => {
      const el = node as Element;
      const src = (el.getAttribute('src') ?? '').trim();
      if (!src || (!src.startsWith('http://') && !src.startsWith('https://'))) {
        return '';
      }
      const alt = (el.getAttribute('alt') ?? '').replace(/[\r\n]+/g, ' ').replace(/[[\]]/g, '').trim();
      return `\n\n![${alt}](${src})\n\n`;
    },
  });

  // Clean figure captions cleanly under images
  td.addRule('figcaption', {
    filter: 'figcaption',
    replacement: (content) => {
      const trimmed = content.trim();
      return trimmed ? `\n*${trimmed}*\n\n` : '';
    },
  });

  return td;
}

interface ArticleParserDeps {
  Readability: typeof import('@mozilla/readability').Readability;
  JSDOM: typeof import('jsdom').JSDOM;
  turndown: TurndownService;
}

let parserDepsPromise: Promise<ArticleParserDeps> | null = null;

async function getArticleParserDeps(): Promise<ArticleParserDeps> {
  if (!parserDepsPromise) {
    parserDepsPromise = (async () => {
      const [{ Readability }, { JSDOM }, turndownMod] = await Promise.all([
        import('@mozilla/readability'),
        import('jsdom'),
        import('turndown'),
      ]);
      const TurndownCtor =
        (turndownMod as unknown as { default: typeof TurndownService }).default ??
        (turndownMod as unknown as typeof TurndownService);
      return {
        Readability,
        JSDOM,
        turndown: createTurndown(TurndownCtor),
      };
    })().catch((err) => {
      parserDepsPromise = null;
      throw err;
    });
  }
  return parserDepsPromise;
}

function resolveSafeAssetUrl(raw: string | null | undefined, baseUrl: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('vbscript:')
  ) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function pickBestSrcFromSrcset(srcset: string | null, baseUrl: string): string | null {
  if (!srcset) return null;
  const candidates = srcset
    .split(',')
    .map((entry) => entry.trim().split(/\s+/))
    .map(([url, descriptor]) => {
      const num = descriptor ? Number.parseFloat(descriptor) : 1;
      return { url, weight: Number.isFinite(num) ? num : 1 };
    })
    .filter((c) => Boolean(c.url));
  candidates.sort((a, b) => b.weight - a.weight);
  for (const c of candidates) {
    const resolved = resolveSafeAssetUrl(c.url, baseUrl);
    if (resolved) return resolved;
  }
  return null;
}

function extractHeroImage(doc: Document, baseUrl: string): string {
  const selectors = [
    'meta[property="og:image"]',
    'meta[property="og:image:url"]',
    'meta[property="og:image:secure_url"]',
    'meta[name="twitter:image"]',
    'meta[name="twitter:image:src"]',
    'meta[itemprop="image"]',
    'link[rel="image_src"]',
  ];
  for (const sel of selectors) {
    const el = doc.querySelector(sel);
    const val = el?.getAttribute('content') ?? el?.getAttribute('href');
    const resolved = resolveSafeAssetUrl(val, baseUrl);
    if (resolved) return resolved;
  }
  return '';
}

function imageBaseKey(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.origin + parsed.pathname;
  } catch {
    return url;
  }
}

async function extractArticleFromUrl(rawUrl: string): Promise<ExtractedPayload> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ARTICLE_TIMEOUT_MS);

  try {
    const { response, finalUrl } = await fetchPublicWithRedirects(
      rawUrl,
      controller.signal,
      {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      }
    );

    if (!response.ok) {
      throw new Error(`原文站点返回 HTTP ${response.status}`);
    }

    const contentLength = Number(response.headers.get('content-length') ?? '0');
    if (contentLength > MAX_ARTICLE_BYTES) {
      throw new Error('原文页面过大，请直接外部打开');
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (
      contentType &&
      !contentType.includes('html') &&
      !contentType.includes('xml') &&
      !contentType.includes('text/plain')
    ) {
      throw new Error('该链接不是可解析的网页文章。');
    }

    const buffer = await response.arrayBuffer();
    if (buffer.byteLength > MAX_ARTICLE_BYTES) {
      throw new Error('原文页面过大，请直接外部打开');
    }

    const html = new TextDecoder('utf-8').decode(buffer);
    const { JSDOM, Readability, turndown } = await getArticleParserDeps();
    const dom = new JSDOM(html, { url: finalUrl });
    const doc = dom.window.document;

    // Grab lead hero image BEFORE stripping headers/meta
    const heroImage = extractHeroImage(doc, finalUrl);

    // Remove noisy non-content elements
    doc
      .querySelectorAll('script, style, iframe, noscript, form, button, nav, footer, aside')
      .forEach((el) => el.remove());

    // Unwrap <picture> into its best <img> candidate
    doc.querySelectorAll('picture').forEach((pic) => {
      const img = pic.querySelector('img');
      if (!img) {
        pic.remove();
        return;
      }
      if (!resolveSafeAssetUrl(img.getAttribute('src'), finalUrl)) {
        const sources = Array.from(pic.querySelectorAll('source'));
        for (const source of sources) {
          const picked = pickBestSrcFromSrcset(
            source.getAttribute('srcset') || source.getAttribute('data-srcset'),
            finalUrl
          );
          if (picked) {
            img.setAttribute('src', picked);
            break;
          }
        }
      }
      pic.replaceWith(img);
    });

    // Normalize lazy-loaded images, preserve original high-res URLs, drop tiny avatars/trackers
    doc.querySelectorAll('img').forEach((img) => {
      const widthAttr = Number.parseInt(img.getAttribute('width') ?? '', 10);
      const heightAttr = Number.parseInt(img.getAttribute('height') ?? '', 10);
      if (
        (Number.isFinite(widthAttr) && widthAttr > 0 && widthAttr <= 48) ||
        (Number.isFinite(heightAttr) && heightAttr > 0 && heightAttr <= 48)
      ) {
        img.remove();
        return;
      }

      const rawCandidates = [
        img.getAttribute('data-original'),
        img.getAttribute('data-src'),
        img.getAttribute('data-actualsrc'),
        img.getAttribute('data-lazy-src'),
        img.getAttribute('data-url'),
        pickBestSrcFromSrcset(img.getAttribute('srcset') || img.getAttribute('data-srcset'), finalUrl),
        img.getAttribute('src'),
      ];

      let resolved: string | null = null;
      for (const candidate of rawCandidates) {
        resolved = resolveSafeAssetUrl(candidate, finalUrl);
        if (resolved) break;
      }

      if (!resolved) {
        img.remove();
        return;
      }

      img.setAttribute('src', resolved);
      img.removeAttribute('srcset');
      img.removeAttribute('data-srcset');
    });

    doc.querySelectorAll('a').forEach((anchor) => {
      const resolved = resolveSafeAssetUrl(anchor.getAttribute('href'), finalUrl);
      if (resolved) {
        anchor.setAttribute('href', resolved);
      } else {
        anchor.removeAttribute('href');
      }
    });

    const reader = new Readability(doc, { charThreshold: 100 });
    const parsed = reader.parse();

    if (!parsed || !parsed.content) {
      throw new Error('无法提取该页面正文，请尝试外部打开阅读。');
    }

    const contentMarkdown = turndown.turndown(parsed.content).trim();
    if (contentMarkdown.length < 60) {
      throw new Error('提取到的正文内容过短，可能存在付费墙或动态渲染限制。');
    }

    // Preserve true cover thumbnail even when hero plate is suppressed as duplicate of body image
    const firstMdImgMatch = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/.exec(contentMarkdown);
    const coverImage = heroImage || firstMdImgMatch?.[1] || '';

    // Deduplicate hero image if the same base image already appears inside body Markdown
    let finalHero = heroImage;
    if (heroImage) {
      const heroBase = imageBaseKey(heroImage);
      if (contentMarkdown.includes(heroBase)) {
        finalHero = '';
      }
    }

    return {
      title: parsed.title?.trim() ?? '',
      byline: parsed.byline?.trim() ?? '',
      siteName: parsed.siteName?.trim() ?? '',
      excerpt: parsed.excerpt?.trim() ?? '',
      heroImage: finalHero,
      coverImage,
      contentMarkdown,
      textLength: parsed.length ?? contentMarkdown.length,
      finalUrl,
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('抓取原文超时，请稍后重试或外部打开。');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchRssCached(rawUrl: string): Promise<CachedRss> {
  const now = Date.now();
  const cached = rssCache.get(rawUrl);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const inflight = rssInFlight.get(rawUrl);
  if (inflight) return inflight;

  const promise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const upstream = await fetch(rawUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'NewsView/1.0 (RSS Reader)',
          Accept:
            'application/rss+xml, application/atom+xml, application/xml, text/xml, application/json;q=0.9, */*;q=0.8',
        },
        redirect: 'follow',
      });

      if (!upstream.ok) {
        throw Object.assign(new Error(`Upstream HTTP ${upstream.status}`), {
          statusCode: upstream.status,
        });
      }

      const contentLength = Number(upstream.headers.get('content-length') ?? '0');
      if (contentLength > MAX_FEED_BYTES) {
        throw new Error('Feed response exceeds size limit');
      }

      const body = await upstream.text();
      if (Buffer.byteLength(body, 'utf-8') > MAX_FEED_BYTES) {
        throw new Error('Feed response exceeds size limit');
      }

      const upstreamType = upstream.headers.get('content-type') ?? '';
      const isJson =
        upstreamType.includes('application/json') || new URL(rawUrl).pathname.endsWith('.json');
      const entry: CachedRss = {
        body,
        contentType: isJson
          ? 'application/json; charset=utf-8'
          : 'application/xml; charset=utf-8',
        expiresAt: Date.now() + RSS_CACHE_TTL_MS,
      };
      rssCache.set(rawUrl, entry);
      return entry;
    } finally {
      clearTimeout(timer);
      rssInFlight.delete(rawUrl);
    }
  })();

  rssInFlight.set(rawUrl, promise);
  return promise;
}

async function startServer() {
  const app = express();

  app.get('/api/rss', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const bypassCache = req.query.fresh === '1';
    if (!rawUrl || !allowedFeedUrls.has(rawUrl)) {
      res.status(400).send('Disallowed or missing RSS URL');
      return;
    }

    if (bypassCache) {
      rssCache.delete(rawUrl);
    }

    try {
      const entry = await fetchRssCached(rawUrl);
      res
        .status(200)
        .setHeader('Cache-Control', 'public, max-age=120')
        .type(entry.contentType)
        .send(entry.body);
    } catch (err) {
      const status =
        typeof (err as { statusCode?: number }).statusCode === 'number'
          ? (err as { statusCode: number }).statusCode
          : 502;
      const msg = err instanceof Error ? err.message : 'Fetch error';
      res.status(status).send(msg);
    }
  });

  // SSRF-safe image proxy fallback for hotlink-protected original article images
  app.get('/api/image', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawUrl) {
      res.status(400).send('Missing image URL');
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS);

    try {
      const parsedOrigin = new URL(rawUrl).origin;
      const { response } = await fetchPublicWithRedirects(
        rawUrl,
        controller.signal,
        {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          Referer: `${parsedOrigin}/`,
        }
      );

      if (!response.ok) {
        res.status(response.status).send('Image fetch failed');
        return;
      }

      const contentType = response.headers.get('content-type') ?? '';
      if (!contentType.startsWith('image/')) {
        res.status(415).send('Not an image');
        return;
      }

      const contentLength = Number(response.headers.get('content-length') ?? '0');
      if (contentLength > MAX_IMAGE_BYTES) {
        res.status(502).send('Image too large');
        return;
      }

      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.byteLength > MAX_IMAGE_BYTES) {
        res.status(502).send('Image too large');
        return;
      }

      res
        .status(200)
        .setHeader('Cache-Control', 'public, max-age=86400, immutable')
        .setHeader('X-Content-Type-Options', 'nosniff')
        .type(contentType)
        .send(buffer);
    } catch {
      res.status(502).send('Image proxy failed');
    } finally {
      clearTimeout(timer);
    }
  });

  // In-app full article reader extraction with LRU cache + in-flight deduplication
  app.get('/api/article', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const forceFresh = req.query.fresh === '1';
    if (!rawUrl) {
      res.status(400).json({ error: '缺少原文链接参数。' });
      return;
    }

    if (!forceFresh) {
      const cached = articleCache.get(rawUrl);
      if (cached && cached.expiresAt > Date.now()) {
        res
          .setHeader('Cache-Control', 'public, max-age=600')
          .json(cached.data);
        return;
      }
    }

    try {
      let inflight = articleInFlight.get(rawUrl);
      if (!inflight || forceFresh) {
        inflight = extractArticleFromUrl(rawUrl)
          .then((data) => {
            setArticleCache(rawUrl, data);
            return data;
          })
          .finally(() => {
            articleInFlight.delete(rawUrl);
          });
        articleInFlight.set(rawUrl, inflight);
      }

      const data = await inflight;
      res
        .setHeader('Cache-Control', 'public, max-age=600')
        .json(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '解析原文失败。';
      res.status(502).json({ error: msg });
    }
  });

  // Expose only whether a fallback server key exists (never returns any secret value)
  app.get('/api/deepseek/status', (_req, res) => {
    const configured = Boolean(process.env.DEEPSEEK_API_KEY?.trim());
    res.json({ serverKeyConfigured: configured });
  });

  // Query official DeepSeek account balance (never logs or persists user API key)
  app.get('/api/deepseek/balance', async (req, res) => {
    const clientKey = (req.header('x-deepseek-api-key') ?? '').trim();
    const apiKey = clientKey || (process.env.DEEPSEEK_API_KEY ?? '').trim();

    if (!apiKey) {
      res.status(401).json({
        error: '未配置 DeepSeek API Key。',
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);

    try {
      const upstream = await fetch(DEEPSEEK_BALANCE_URL, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        let detail = `查询余额失败 (HTTP ${upstream.status})`;
        try {
          const parsed = JSON.parse(errText) as { error?: { message?: string } };
          if (parsed.error?.message) detail = parsed.error.message;
        } catch {
          // Keep fallback message
        }
        res.status(upstream.status).json({ error: detail });
        return;
      }

      const data = await upstream.json();
      res.json(data);
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? '查询余额超时。'
          : '连接 DeepSeek 余额接口失败。';
      res.status(502).json({ error: msg });
    } finally {
      clearTimeout(timer);
    }
  });

  // Streaming proxy to DeepSeek API with usage reporting enabled
  app.post('/api/deepseek', express.json({ limit: '512kb' }), async (req, res) => {
    const clientKey = (req.header('x-deepseek-api-key') ?? '').trim();
    const apiKey = clientKey || (process.env.DEEPSEEK_API_KEY ?? '').trim();

    if (!apiKey) {
      res.status(401).json({
        error: '未配置 DeepSeek API Key，请先在设置或上方输入框中填入你的 Key。',
      });
      return;
    }

    const body = req.body as {
      model?: unknown;
      messages?: unknown;
    };

    const requestedModel =
      typeof body.model === 'string' && ALLOWED_DEEPSEEK_MODELS.has(body.model)
        ? body.model
        : 'deepseek-chat';

    if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 40) {
      res.status(400).json({ error: '请求消息格式无效。' });
      return;
    }

    const cleanMessages: { role: string; content: string }[] = [];
    for (const msg of body.messages) {
      if (
        typeof msg !== 'object' ||
        msg === null ||
        typeof (msg as { role?: unknown }).role !== 'string' ||
        typeof (msg as { content?: unknown }).content !== 'string'
      ) {
        res.status(400).json({ error: '消息字段格式无效。' });
        return;
      }
      const role = (msg as { role: string }).role;
      const content = (msg as { content: string }).content;
      if (!ALLOWED_ROLES.has(role) || content.length > 60000) {
        res.status(400).json({ error: '消息角色或长度不符合要求。' });
        return;
      }
      cleanMessages.push({ role, content });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const upstream = await fetch(DEEPSEEK_CHAT_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: requestedModel,
          messages: cleanMessages,
          stream: true,
          stream_options: { include_usage: true },
        }),
      });

      if (!upstream.ok) {
        const errText = await upstream.text().catch(() => '');
        let detail = `DeepSeek HTTP ${upstream.status}`;
        try {
          const parsed = JSON.parse(errText) as { error?: { message?: string } };
          if (parsed.error?.message) detail = parsed.error.message;
        } catch {
          // Keep generic HTTP error
        }
        res.status(upstream.status).json({ error: detail });
        return;
      }

      if (!upstream.body) {
        res.status(502).json({ error: '上游未返回响应流。' });
        return;
      }

      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        res.write(chunk);
      }

      res.end();
    } catch (err) {
      if (res.headersSent) {
        res.end();
        return;
      }
      const msg =
        err instanceof Error && err.name === 'AbortError'
          ? '请求超时或已取消。'
          : '连接 DeepSeek 服务失败，请检查网络或 API Key。';
      res.status(502).json({ error: msg });
    } finally {
      clearTimeout(timer);
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  let viteServer: import('vite').ViteDevServer | null = null;
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: false,
      },
      appType: 'spa',
    });
    // HMR is disabled; close Vite's fallback WS server so port 24678 is never held across restarts
    await viteServer.ws.close().catch(() => {});
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, HOST, () => {
    console.log(`News view server listening on http://${HOST}:${PORT}`);
  });
  server.on('error', (err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });

  const shutdown = () => {
    server.close(() => {
      if (viteServer) {
        void viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
