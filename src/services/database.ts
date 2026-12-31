import sourcesSeed from '../data/sources.json';
import {
  ALL_NEWS_CATEGORIES,
  NewsCategory,
} from '../core/newsCategory';
import {
  Article,
  ArticleFeedback,
  FeedSource,
  LanguageFilter,
  Note,
  NoteWithArticle,
  RankedArticle,
  SourceSeed,
  UserPreference,
} from '../types/models';
import {
  RankingContext,
  scoreArticleInput,
} from './ranking';

const STORAGE_KEY = 'news_view_db_v1';

interface DatabaseSnapshot {
  nextArticleId: number;
  nextNoteId: number;
  feedSources: FeedSource[];
  articles: Article[];
  articleFeedback: Record<number, ArticleFeedback>;
  notes: Note[];
  userPreferences: Record<string, UserPreference>;
}

function emptySnapshot(): DatabaseSnapshot {
  return {
    nextArticleId: 1,
    nextNoteId: 1,
    feedSources: [],
    articles: [],
    articleFeedback: {},
    notes: [],
    userPreferences: {},
  };
}

class LocalDatabase {
  private data: DatabaseSnapshot;

  constructor() {
    this.data = this.load();
    this.migrateSourcesFromSeed();
  }

  private load(): DatabaseSnapshot {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptySnapshot();
      const parsed = JSON.parse(raw) as Partial<DatabaseSnapshot>;
      return {
        nextArticleId: typeof parsed.nextArticleId === 'number' ? parsed.nextArticleId : 1,
        nextNoteId: typeof parsed.nextNoteId === 'number' ? parsed.nextNoteId : 1,
        feedSources: Array.isArray(parsed.feedSources) ? parsed.feedSources : [],
        articles: Array.isArray(parsed.articles) ? parsed.articles : [],
        articleFeedback:
          parsed.articleFeedback && typeof parsed.articleFeedback === 'object'
            ? parsed.articleFeedback
            : {},
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        userPreferences:
          parsed.userPreferences && typeof parsed.userPreferences === 'object'
            ? parsed.userPreferences
            : {},
      };
    } catch {
      return emptySnapshot();
    }
  }

  private save(): void {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage quota exceeded or disabled; state remains in memory for session.
    }
  }

  /**
   * Sync seed catalog from sources.json while preserving user articles, feedback, and notes.
   * Removes deprecated dead sources only when no stored articles depend on them.
   */
  migrateSourcesFromSeed(): void {
    const seeds = sourcesSeed as SourceSeed[];
    const seedIds = new Set(seeds.map((s) => s.id));
    const existingById = new Map(this.data.feedSources.map((s) => [s.id, s]));
    const now = new Date().toISOString();
    let changed = false;

    for (const seed of seeds) {
      const existing = existingById.get(seed.id);
      if (!existing) {
        this.data.feedSources.push({
          id: seed.id,
          title: seed.title,
          url: seed.url,
          domain: seed.domain,
          language: seed.language || 'en',
          category: seed.category,
          format: seed.format ?? 'xml',
          createdAt: now,
        });
        changed = true;
      } else if (
        existing.title !== seed.title ||
        existing.url !== seed.url ||
        existing.language !== seed.language ||
        existing.format !== (seed.format ?? 'xml')
      ) {
        existing.title = seed.title;
        existing.url = seed.url;
        existing.domain = seed.domain;
        existing.language = seed.language || 'en';
        existing.category = seed.category;
        existing.format = seed.format ?? 'xml';
        changed = true;
      }
    }

    // Prune articles from deprecated sources unless the user saved notes or feedback on them
    const protectedArticleIds = new Set<number>();
    for (const note of this.data.notes) {
      protectedArticleIds.add(note.articleId);
    }
    for (const fb of Object.values(this.data.articleFeedback)) {
      if (fb.liked || fb.disliked) protectedArticleIds.add(fb.articleId);
    }
    const beforeArticlesLen = this.data.articles.length;
    this.data.articles = this.data.articles.filter(
      (a) => seedIds.has(a.sourceId) || protectedArticleIds.has(a.id)
    );
    if (this.data.articles.length !== beforeArticlesLen) changed = true;

    const usedSourceIds = new Set(this.data.articles.map((a) => a.sourceId));
    const beforeLen = this.data.feedSources.length;
    this.data.feedSources = this.data.feedSources.filter(
      (s) => seedIds.has(s.id) || usedSourceIds.has(s.id)
    );
    if (this.data.feedSources.length !== beforeLen) changed = true;

    if (changed) this.save();
  }

  getFeedSources(): FeedSource[] {
    return [...this.data.feedSources];
  }

  getArticleCount(): number {
    return this.data.articles.length;
  }

  hiddenSourceIds(): string[] {
    return Object.values(this.data.userPreferences)
      .filter((p) => p.key.startsWith('hidden:') && p.value === 'true')
      .map((p) => p.key.slice('hidden:'.length));
  }

  hiddenSources(): FeedSource[] {
    const ids = new Set(this.hiddenSourceIds());
    if (ids.size === 0) return [];
    return this.data.feedSources.filter((s) => ids.has(s.id));
  }

  hideSource(sourceId: string): void {
    this.setPreference(`hidden:${sourceId}`, 'true');
  }

  unhideSource(sourceId: string): void {
    this.setPreference(`hidden:${sourceId}`, 'false');
  }

  isSourceHidden(sourceId: string): boolean {
    return this.getPreference(`hidden:${sourceId}`) === 'true';
  }

  getPreference(key: string): string | null {
    return this.data.userPreferences[key]?.value ?? null;
  }

  setPreference(key: string, value: string): void {
    this.data.userPreferences[key] = {
      key,
      value,
      updatedAt: new Date().toISOString(),
    };
    this.save();
  }

  getDomainWeight(category: NewsCategory): number {
    const raw = this.getPreference(`domain_weight:${category}`);
    if (raw === null) return 1.0;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? parsed : 1.0;
  }

  setDomainWeight(category: NewsCategory, weight: number): void {
    const clamped = Math.min(3.0, Math.max(0.5, weight));
    this.setPreference(`domain_weight:${category}`, clamped.toFixed(1));
  }

  defaultRankingContext(): RankingContext {
    const weights: Partial<Record<NewsCategory, number>> = {};
    for (const c of ALL_NEWS_CATEGORIES) {
      weights[c] = this.getDomainWeight(c);
    }
    return {
      domainWeights: weights,
      sourceTrust: {},
      now: new Date(),
    };
  }

  hasArticleDuplicate(guid: string, link: string): boolean {
    return this.data.articles.some(
      (a) => a.guid === guid || (link.length > 0 && a.link === link)
    );
  }

  insertArticle(input: Omit<Article, 'id' | 'fetchedAt'>): Article {
    const article: Article = {
      ...input,
      id: this.data.nextArticleId++,
      fetchedAt: new Date().toISOString(),
    };
    this.data.articles.push(article);
    this.save();
    return article;
  }

  insertArticlesBatch(inputs: Omit<Article, 'id' | 'fetchedAt'>[]): number {
    if (inputs.length === 0) return 0;
    const now = new Date().toISOString();
    let count = 0;
    let updated = false;
    for (const input of inputs) {
      const existing = this.data.articles.find(
        (a) => a.guid === input.guid || (input.link.length > 0 && a.link === input.link)
      );
      if (existing) {
        if (!existing.imageUrl && input.imageUrl) {
          existing.imageUrl = input.imageUrl;
          updated = true;
        }
        continue;
      }
      this.data.articles.push({
        ...input,
        id: this.data.nextArticleId++,
        fetchedAt: now,
      });
      count++;
    }
    if (count > 0 || updated) this.save();
    return count;
  }

  getArticleById(id: number): Article | null {
    return this.data.articles.find((a) => a.id === id) ?? null;
  }

  updateArticleImage(articleId: number, imageUrl: string): boolean {
    const trimmed = imageUrl.trim();
    if (!trimmed) return false;
    const article = this.data.articles.find((a) => a.id === articleId);
    if (!article || article.imageUrl === trimmed) return false;
    if (article.imageUrl) return false;
    article.imageUrl = trimmed;
    this.save();
    return true;
  }

  getSourceTitle(sourceId: string): string {
    return this.data.feedSources.find((s) => s.id === sourceId)?.title ?? sourceId;
  }

  getSourceLanguage(sourceId: string): string {
    return this.data.feedSources.find((s) => s.id === sourceId)?.language ?? 'en';
  }

  getFeedback(articleId: number): ArticleFeedback | null {
    return this.data.articleFeedback[articleId] ?? null;
  }

  setLike(articleId: number, liked: boolean): void {
    this.data.articleFeedback[articleId] = {
      articleId,
      liked,
      disliked: false,
      updatedAt: new Date().toISOString(),
    };
    this.save();
  }

  setDislike(articleId: number, disliked: boolean): void {
    this.data.articleFeedback[articleId] = {
      articleId,
      liked: false,
      disliked,
      updatedAt: new Date().toISOString(),
    };
    this.save();
  }

  rankedArticles(
    category: string | null,
    language: LanguageFilter = 'all',
    ctx?: RankingContext
  ): RankedArticle[] {
    const rankingCtx = ctx ?? this.defaultRankingContext();
    const hidden = new Set(this.hiddenSourceIds());
    const sourceMap = new Map(this.data.feedSources.map((s) => [s.id, s]));

    const visible = this.data.articles.filter((a) => {
      if (hidden.has(a.sourceId)) return false;
      if (category !== null && a.category !== category) return false;
      if (language !== 'all') {
        const lang = sourceMap.get(a.sourceId)?.language ?? 'en';
        if (lang !== language) return false;
      }
      return true;
    });

    const ranked: RankedArticle[] = visible.map((article) => {
      const fb = this.data.articleFeedback[article.id];
      const source = sourceMap.get(article.sourceId);
      const score = scoreArticleInput(
        {
          category: article.category,
          sourceId: article.sourceId,
          publishedAt: article.publishedAt ? new Date(article.publishedAt) : null,
          fetchedAt: new Date(article.fetchedAt),
        },
        rankingCtx,
        {
          liked: fb?.liked ?? false,
          disliked: fb?.disliked ?? false,
        }
      );
      return {
        article,
        score,
        sourceTitle: source?.title ?? article.sourceId,
        sourceLanguage: source?.language ?? 'en',
        feedback: fb,
      };
    });

    ranked.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const pa = new Date(a.article.publishedAt ?? a.article.fetchedAt).getTime();
      const pb = new Date(b.article.publishedAt ?? b.article.fetchedAt).getTime();
      return pb - pa;
    });

    return ranked;
  }

  notesForArticle(articleId: number): Note[] {
    return this.data.notes
      .filter((n) => n.articleId === articleId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  searchNotes(query: string): NoteWithArticle[] {
    const keyword = query.trim().toLowerCase();
    const filtered = keyword.length === 0
      ? [...this.data.notes]
      : this.data.notes.filter((n) =>
          n.bodyMarkdown.toLowerCase().includes(keyword)
        );

    filtered.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

    const articleMap = new Map(this.data.articles.map((a) => [a.id, a.title]));

    return filtered.map((note) => {
      const title = articleMap.get(note.articleId);
      return {
        note,
        articleTitle: title ?? '（文章已删除）',
        articleExists: title !== undefined,
      };
    });
  }

  upsertNote(articleId: number, body: string, noteId?: number): number {
    const now = new Date().toISOString();
    if (noteId !== undefined) {
      const existing = this.data.notes.find((n) => n.id === noteId);
      if (existing) {
        existing.bodyMarkdown = body;
        existing.updatedAt = now;
        this.save();
        return existing.id;
      }
    }
    const id = this.data.nextNoteId++;
    this.data.notes.push({
      id,
      articleId,
      bodyMarkdown: body,
      createdAt: now,
      updatedAt: now,
    });
    this.save();
    return id;
  }

  deleteNote(noteId: number): void {
    this.data.notes = this.data.notes.filter((n) => n.id !== noteId);
    this.save();
  }
}

export const db = new LocalDatabase();
