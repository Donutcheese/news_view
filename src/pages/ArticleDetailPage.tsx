import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Columns2,
  ExternalLink,
  EyeOff,
  Heart,
  Moon,
  RefreshCw,
  Square,
  Sun,
  ThumbsDown,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatEditionDate,
  formatFullDateTime,
  formatIssueNumber,
} from '../core/formatTime';
import { safeExternalUrl } from '../core/htmlSummary';
import {
  categoryAccent,
  categoryFromKey,
  categoryLabelZh,
} from '../core/newsCategory';
import {
  ExtractedArticle,
  fetchExtractedArticle,
  getCachedArticle,
  prefetchArticle,
} from '../services/articleReaderService';
import { DeepSeekPanel } from '../components/DeepSeekPanel';
import { ResilientImage, RichMarkdown } from '../components/RichMarkdown';
import { getSourceAvatar, isContainAvatar } from '../core/sourceAvatars';

type ReaderMode = 'full' | 'summary';
type LayoutMode = 'single' | 'broadsheet';

const LAYOUT_PREF_KEY = 'reader_layout_mode';
const FONT_SIZE_PREF_KEY = 'reader_font_size';

const FONT_SIZE_STEPS = [14, 15, 16, 17, 18, 19, 20] as const;
type ReaderFontSize = (typeof FONT_SIZE_STEPS)[number];

const FONT_SIZE_CLASS: Record<ReaderFontSize, string> = {
  14: 'text-[14px]',
  15: 'text-[15px]',
  16: 'text-[16px]',
  17: 'text-[17px]',
  18: 'text-[18px]',
  19: 'text-[19px]',
  20: 'text-[20px]',
};

function readInitialLayout(): LayoutMode {
  try {
    const saved = window.localStorage.getItem(LAYOUT_PREF_KEY);
    return saved === 'broadsheet' ? 'broadsheet' : 'single';
  } catch {
    return 'single';
  }
}

function readInitialFontSize(): ReaderFontSize {
  try {
    const saved = Number.parseInt(window.localStorage.getItem(FONT_SIZE_PREF_KEY) ?? '', 10);
    if ((FONT_SIZE_STEPS as readonly number[]).includes(saved)) {
      return saved as ReaderFontSize;
    }
  } catch {
    // Ignore storage error
  }
  return 16;
}

export const ArticleDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const articleId = Number.parseInt(id ?? '', 10);
  const {
    version,
    theme,
    toggleTheme,
    languageFilter,
    getRankedFeed,
    getArticle,
    getSourceTitle,
    getFeedback,
    setLike,
    setDislike,
    setArticleImage,
    hideSource,
    getNotesForArticle,
    saveNote,
    deleteNote,
  } = useApp();

  const [readerMode, setReaderMode] = useState<ReaderMode>('full');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(readInitialLayout);
  const [fontSize, setFontSize] = useState<ReaderFontSize>(readInitialFontSize);
  const [extracted, setExtracted] = useState<ExtractedArticle | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);

  const [noteInput, setNoteInput] = useState('');
  const [noteTab, setNoteTab] = useState<'write' | 'preview'>('write');
  const [confirmHideOpen, setConfirmHideOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null);

  const [readProgress, setReadProgress] = useState(0);
  const [scrolledPastMasthead, setScrolledPastMasthead] = useState(false);
  const articleSheetRef = useRef<HTMLElement | null>(null);

  // Always start reading every opened article from the very top
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    setReaderMode('full');
    setNoteTab('write');
    setConfirmHideOpen(false);
    setLightboxImage(null);
    setReadProgress(0);
    setScrolledPastMasthead(false);
  }, [articleId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(LAYOUT_PREF_KEY, layoutMode);
    } catch {
      // Ignore storage error
    }
  }, [layoutMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(FONT_SIZE_PREF_KEY, String(fontSize));
    } catch {
      // Ignore storage error
    }
  }, [fontSize]);

  // Smooth compositor-friendly reading progress tracking across the broadsheet article
  useEffect(() => {
    let rafId = 0;
    const updateProgress = () => {
      const sheet = articleSheetRef.current;
      const scrollY = window.scrollY;
      setScrolledPastMasthead(scrollY > 210);

      if (!sheet) {
        setReadProgress(0);
        return;
      }
      const rect = sheet.getBoundingClientRect();
      const docTop = rect.top + scrollY;
      const totalScrollable = Math.max(1, sheet.offsetHeight - window.innerHeight * 0.65);
      const raw = (scrollY - docTop + 80) / totalScrollable;
      setReadProgress(Math.min(1, Math.max(0, raw)));
    };

    const onScroll = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateProgress);
    };

    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [articleId, extracted, readerMode, layoutMode, fontSize]);

  // Close lightbox with Escape key
  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const article = useMemo(
    () => (Number.isFinite(articleId) ? getArticle(articleId) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [articleId, version]
  );

  // Compute adjacent previous/next articles for newspaper turn-page reading
  const { prevArticle, nextArticle } = useMemo(() => {
    if (!article) return { prevArticle: null, nextArticle: null };
    const list = getRankedFeed(null, languageFilter);
    const idx = list.findIndex((item) => item.article.id === article.id);
    if (idx === -1) return { prevArticle: null, nextArticle: null };
    return {
      prevArticle: idx > 0 ? list[idx - 1].article : null,
      nextArticle: idx < list.length - 1 ? list[idx + 1].article : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article?.id, languageFilter, version]);

  const feedback = useMemo(
    () => (Number.isFinite(articleId) ? getFeedback(articleId) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [articleId, version]
  );

  const notes = useMemo(
    () => (Number.isFinite(articleId) ? getNotesForArticle(articleId) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [articleId, version]
  );

  const liked = feedback?.liked ?? false;
  const disliked = feedback?.disliked ?? false;
  const safeHref = safeExternalUrl(article?.link);
  const catObj = categoryFromKey(article?.category);
  const accent = categoryAccent(article?.category);
  const sourceTitle = article ? getSourceTitle(article.sourceId) : '';

  const loadFullArticle = async (url: string, force = false, signal?: AbortSignal) => {
    setExtracting(true);
    setExtractError(null);
    try {
      const data = await fetchExtractedArticle(url, { force, signal });
      if (!signal?.aborted) setExtracted(data);
    } catch (err) {
      if (!signal?.aborted) {
        setExtractError(err instanceof Error ? err.message : '无法加载原文正文');
      }
    } finally {
      if (!signal?.aborted) setExtracting(false);
    }
  };

  useEffect(() => {
    if (!safeHref) {
      setExtracted(null);
      setExtractError(null);
      return;
    }

    const cached = getCachedArticle(safeHref);
    if (cached) {
      setExtracted(cached);
      setExtractError(null);
      return;
    }

    const controller = new AbortController();
    void loadFullArticle(safeHref, false, controller.signal);
    return () => controller.abort();
  }, [safeHref]);

  const firstBodyImage = useMemo(() => {
    const md = extracted?.contentMarkdown;
    if (!md) return '';
    const match = /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/.exec(md);
    return match?.[1] ?? '';
  }, [extracted?.contentMarkdown]);

  // Backfill real native thumbnail discovered during extraction so FeedPage tiles switch automatically
  useEffect(() => {
    if (!article || article.imageUrl || !extracted) return;
    const discovered = extracted.coverImage || extracted.heroImage || firstBodyImage;
    if (discovered) {
      setArticleImage(article.id, discovered);
    }
  }, [article, extracted, firstBodyImage, setArticleImage]);

  const heroCandidate = useMemo(() => {
    if (!article) return '';
    if (extracted?.heroImage) return extracted.heroImage;
    const fallback = article.imageUrl || '';
    if (!fallback) return '';
    // Avoid duplicating an image already displayed inside the article body
    const md = extracted?.contentMarkdown ?? '';
    if (md) {
      try {
        const parsed = new URL(fallback);
        if (md.includes(parsed.origin + parsed.pathname)) return '';
      } catch {
        if (md.includes(fallback)) return '';
      }
    }
    return fallback;
  }, [article, extracted?.heroImage, extracted?.contentMarkdown]);

  const handleOpenLightbox = useCallback((info: { src: string; alt: string }) => {
    setLightboxImage(info);
  }, []);

  const handleSaveNote = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = noteInput.trim();
    if (!trimmed || !article) return;
    saveNote(article.id, trimmed);
    setNoteInput('');
    setNoteTab('write');
  };

  const handleConfirmHide = () => {
    if (!article) return;
    hideSource(article.sourceId);
    setConfirmHideOpen(false);
    navigate(-1);
  };

  const adjustFontSize = (delta: number) => {
    setFontSize((prev) => {
      const idx = FONT_SIZE_STEPS.indexOf(prev);
      const nextIdx = Math.min(FONT_SIZE_STEPS.length - 1, Math.max(0, idx + delta));
      return FONT_SIZE_STEPS[nextIdx];
    });
  };

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const estimatedMinutes = extracted
    ? Math.max(1, Math.round(extracted.textLength / 450))
    : null;

  const isSpread = layoutMode === 'broadsheet' && readerMode === 'full' && Boolean(extracted);
  const containerWidthClass = isSpread ? 'max-w-5xl' : 'max-w-3xl';
  const showStandfirst =
    Boolean(article?.summary) &&
    article!.summary.trim().length > 18 &&
    article!.summary.trim() !== article!.title.trim() &&
    readerMode === 'full' &&
    Boolean(extracted);

  const progressPercent = Math.round(readProgress * 100);
  const pubIso = article?.publishedAt ?? article?.fetchedAt;

  return (
    <div className="ambient-canvas min-h-screen flex flex-col">
      {/* Floating Glass Header + Reading Progress Hairline */}
      <header className="sticky top-0 z-30 pt-3 px-4 sm:px-6 pointer-events-none">
        <div
          className={`${containerWidthClass} mx-auto transition-[max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]`}
        >
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="pointer-events-auto glass-nav h-11 px-4 rounded-full inline-flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0 transition-transform duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>返回</span>
            </button>

            {/* Scrolled Headline Cue (fades in gently past masthead) */}
            {article && (
              <div
                aria-hidden={!scrolledPastMasthead}
                className={`hidden md:flex items-center gap-2.5 min-w-0 max-w-sm px-3.5 h-9 rounded-full glass-nav text-xs text-slate-700 dark:text-slate-200 transition-opacity duration-200 ${
                  scrolledPastMasthead ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                }`}
              >
                <span className="truncate font-medium">{article.title}</span>
                <span className="shrink-0 text-slate-400 dark:text-slate-500 tabular-nums">
                  {progressPercent}%
                </span>
              </div>
            )}

            <div className="pointer-events-auto flex items-center gap-2 shrink-0">
              {/* Desktop Broadsheet Spread Toggle */}
              {safeHref && readerMode === 'full' && (
                <div
                  role="group"
                  aria-label="版式切换"
                  className="hidden lg:inline-flex glass-nav rounded-full p-0.5 items-center h-10"
                >
                  <button
                    type="button"
                    onClick={() => setLayoutMode('single')}
                    title="单栏通读"
                    aria-pressed={layoutMode === 'single'}
                    className={`h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                      layoutMode === 'single'
                        ? 'glass-lens text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>单栏</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode('broadsheet')}
                    title="报刊双栏"
                    aria-pressed={layoutMode === 'broadsheet'}
                    className={`h-9 px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap transition-all ${
                      layoutMode === 'broadsheet'
                        ? 'glass-lens text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Columns2 className="w-3.5 h-3.5" />
                    <span>分栏</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? '切换为浅色模式' : '切换为深色模式'}
                className="glass-nav w-11 h-11 rounded-full inline-flex items-center justify-center text-slate-700 dark:text-slate-200 transition-transform duration-150 active:scale-[0.95] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              >
                {theme === 'dark' ? (
                  <Sun className="w-[17px] h-[17px]" />
                ) : (
                  <Moon className="w-[17px] h-[17px]" />
                )}
              </button>
            </div>
          </div>

          {/* Ultra-fine reading progress hairline */}
          {article && (
            <div
              aria-hidden="true"
              className="mt-2 mx-3 h-[2.5px] rounded-full bg-slate-900/[0.06] dark:bg-white/[0.08] overflow-hidden"
            >
              <div
                className={`h-full origin-left ${accent.barClass} transition-transform duration-150 ease-out`}
                style={{ transform: `scaleX(${readProgress})` }}
              />
            </div>
          )}
        </div>
      </header>

      <main
        className={`flex-1 w-full ${containerWidthClass} mx-auto px-4 sm:px-6 pt-5 pb-dock-safe animate-glass-enter flex flex-col gap-5 transition-[max-width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]`}
      >
        {!article ? (
          <div className="glass-surface rounded-3xl py-20 px-6 text-center">
            <p className="text-base text-slate-600 dark:text-slate-300">文章不存在</p>
          </div>
        ) : (
          <>
            {/* Liquid Glass Digital Broadsheet Sheet */}
            <article
              ref={articleSheetRef}
              className="glass-surface broadsheet-sheet rounded-3xl overflow-hidden"
            >
              <div className={`h-[3px] w-full ${accent.barClass}`} aria-hidden="true" />
              <div className="px-6 py-7 sm:px-11 sm:py-10 lg:px-12 lg:py-11">
              {/* 1. Newspaper Folio / Masthead Line */}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="font-serif-editorial font-semibold tracking-tight text-slate-800 dark:text-slate-100">
                    News view
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatIssueNumber(pubIso)}</span>
                </div>
                <div className="flex items-center gap-2">
                  {catObj && (
                    <>
                      <span className={`font-semibold ${accent.textClass}`}>
                        {categoryLabelZh(catObj)}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>{formatEditionDate(pubIso)}</span>
                </div>
              </div>

              <div className="broadsheet-double-rule mt-3" aria-hidden="true" />

              {/* 2. Broadsheet Lead Headline */}
              <h1 className="mt-6 font-serif-editorial text-[26px] sm:text-[34px] lg:text-[38px] font-semibold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.28] text-balance">
                {article.title}
              </h1>

              {/* 3. Standfirst / Editorial Deck */}
              {showStandfirst && (
                <p className="mt-4 text-[16px] sm:text-[17px] text-slate-600 dark:text-slate-300 leading-[1.7] max-w-[68ch] line-clamp-3">
                  {article.summary}
                </p>
              )}

              {/* 4. Byline, Dateline & Reading Spec Strip */}
              <div className="mt-6 py-3 border-t border-b border-slate-900/[0.1] dark:border-white/[0.11] flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {extracted?.byline ? (
                    <>
                      <span className="text-slate-700 dark:text-slate-200 font-medium">
                        文 / {extracted.byline}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  ) : null}
                  <span className={`font-semibold ${accent.textClass}`}>
                    {sourceTitle}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{formatFullDateTime(pubIso)}</span>
                </div>

                <div className="flex items-center gap-3">
                  {extracted && readerMode === 'full' && (
                    <span className="hidden sm:inline">
                      约 {extracted.textLength.toLocaleString()} 字
                      {estimatedMinutes ? ` · ${estimatedMinutes} 分钟` : ''}
                    </span>
                  )}

                  {/* Compact Reading Font Size Stepper */}
                  <div
                    role="group"
                    aria-label="阅读字号"
                    className="inline-flex items-center gap-1 border border-slate-900/[0.08] dark:border-white/[0.1] rounded-full px-1 h-7 bg-white/40 dark:bg-white/[0.04]"
                  >
                    <button
                      type="button"
                      onClick={() => adjustFontSize(-1)}
                      disabled={fontSize <= FONT_SIZE_STEPS[0]}
                      aria-label="减小字号"
                      className="w-6 h-5 rounded-full text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10 disabled:opacity-35 transition-colors"
                    >
                      A-
                    </button>
                    <span className="text-[11px] min-w-[1.5rem] text-center text-slate-500 dark:text-slate-400">
                      {fontSize}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustFontSize(1)}
                      disabled={fontSize >= FONT_SIZE_STEPS[FONT_SIZE_STEPS.length - 1]}
                      aria-label="增大字号"
                      className="w-6 h-5 rounded-full text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10 disabled:opacity-35 transition-colors"
                    >
                      A+
                    </button>
                  </div>
                </div>
              </div>

              {/* 5. Full Broadsheet Article Body vs RSS Summary */}
              <div className="mt-7">
                {readerMode === 'full' && safeHref ? (
                  extracting ? (
                    <div className="space-y-3.5 py-2" aria-label="正在提取原文正文">
                      <div className="h-4 w-full rounded glass-shimmer" />
                      <div className="h-4 w-11/12 rounded glass-shimmer" />
                      <div className="h-4 w-4/5 rounded glass-shimmer" />
                      <div className="h-52 w-full rounded-xl glass-shimmer mt-5" />
                      <div className="h-4 w-full rounded glass-shimmer mt-5" />
                      <div className="h-4 w-9/12 rounded glass-shimmer" />
                    </div>
                  ) : extracted ? (
                    <>
                      {heroCandidate ? (
                        <figure className="mb-8">
                          <ResilientImage
                            src={heroCandidate}
                            fallbackNode={
                              firstBodyImage ? null : (
                                <div className="flex items-center gap-3.5 rounded-xl border border-slate-900/[0.08] dark:border-white/[0.1] bg-slate-900/[0.03] dark:bg-white/[0.04] p-3">
                                  <img
                                    src={getSourceAvatar(article.sourceId, article.category)}
                                    alt={sourceTitle}
                                    className={`w-12 h-12 rounded-lg shrink-0 ${
                                      isContainAvatar(article.sourceId, article.category)
                                        ? 'object-contain bg-white p-1 border border-slate-900/[0.08]'
                                        : 'object-cover'
                                    }`}
                                  />
                                  <div className="min-w-0">
                                    <p className={`text-xs font-semibold truncate ${accent.textClass}`}>
                                      {sourceTitle}
                                    </p>
                                    <p className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
                                      {formatEditionDate(pubIso)}
                                    </p>
                                  </div>
                                </div>
                              )
                            }
                            alt={article.title}
                            eager
                            plateFrame
                            onImageClick={handleOpenLightbox}
                            className="w-full max-h-[460px] object-cover rounded-xl bg-slate-900"
                          />
                        </figure>
                      ) : !firstBodyImage ? (
                        <div className="mb-8 flex items-center gap-3.5 rounded-xl border border-slate-900/[0.08] dark:border-white/[0.1] bg-slate-900/[0.03] dark:bg-white/[0.04] p-3">
                          <img
                            src={getSourceAvatar(article.sourceId, article.category)}
                            alt={sourceTitle}
                            className={`w-12 h-12 rounded-lg shrink-0 ${
                              isContainAvatar(article.sourceId, article.category)
                                ? 'object-contain bg-white p-1 border border-slate-900/[0.08]'
                                : 'object-cover'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className={`text-xs font-semibold truncate ${accent.textClass}`}>
                              {sourceTitle}
                            </p>
                            <p className="mt-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
                              {formatEditionDate(pubIso)}
                            </p>
                          </div>
                        </div>
                      ) : null}

                      <div
                        className={`broadsheet-prose broadsheet-dropcap ${
                          isSpread ? 'broadsheet-columns' : 'max-w-[70ch] mx-auto'
                        }`}
                      >
                        <RichMarkdown
                          content={extracted.contentMarkdown}
                          plateImages
                          onImageClick={handleOpenLightbox}
                          className={FONT_SIZE_CLASS[fontSize]}
                        />
                      </div>
                    </>
                  ) : (
                    <div className="space-y-4 max-w-[70ch] mx-auto">
                      {article.summary && (
                        <p
                          className={`${FONT_SIZE_CLASS[fontSize]} text-slate-700 dark:text-slate-200 leading-[1.88] text-justify`}
                        >
                          {article.summary}
                        </p>
                      )}
                      {extractError && (
                        <div className="rounded-2xl border border-slate-900/[0.08] dark:border-white/[0.1] bg-white/40 dark:bg-white/[0.03] px-4 py-3 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
                          <span>{extractError}（已回退显示 RSS 摘要）</span>
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => void loadFullArticle(safeHref, true)}
                              className="inline-flex items-center gap-1 text-indigo-600 dark:text-sky-400 hover:underline"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>重试抓取</span>
                            </button>
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-indigo-600 dark:text-sky-400 hover:underline"
                            >
                              外部打开
                            </a>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                ) : (
                  article.summary && (
                    <div className="broadsheet-prose broadsheet-dropcap max-w-[70ch] mx-auto">
                      <RichMarkdown
                        content={article.summary}
                        className={FONT_SIZE_CLASS[fontSize]}
                      />
                    </div>
                  )
                )}
              </div>

              {/* 6. Newspaper End-of-Story Colophon */}
              <div className="mt-10 flex items-center gap-4 text-xs text-slate-400 dark:text-slate-500">
                <div className="flex-1 broadsheet-rule-thin" aria-hidden="true" />
                <span className="font-serif-editorial tracking-wider whitespace-nowrap">
                  全文完 · {sourceTitle}
                </span>
                <div className="flex-1 broadsheet-rule-thin" aria-hidden="true" />
              </div>

              {/* 7. Action Bar */}
              <div className="mt-7 flex flex-wrap items-center gap-2.5">
                {safeHref && (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="glass-control h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>外部打开</span>
                  </a>
                )}

                {safeHref && readerMode === 'full' && extracted && (
                  <button
                    type="button"
                    disabled={extracting}
                    onClick={() => void loadFullArticle(safeHref, true)}
                    className="glass-control h-10 px-3.5 rounded-full inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 disabled:opacity-50 whitespace-nowrap"
                    title="重新抓取原文正文"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${extracting ? 'animate-spin' : ''}`} />
                    <span>重载</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setLike(article.id, !liked)}
                  aria-pressed={liked}
                  className={`h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-sm font-medium transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    liked
                      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border border-rose-500/25'
                      : 'glass-control text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                  <span>喜欢</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDislike(article.id, !disliked)}
                  aria-pressed={disliked}
                  className={`h-10 px-4 rounded-full inline-flex items-center gap-1.5 text-sm font-medium transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                    disliked
                      ? 'bg-slate-800/10 dark:bg-white/20 text-slate-900 dark:text-white border border-slate-500/25'
                      : 'glass-control text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <ThumbsDown className={`w-4 h-4 ${disliked ? 'fill-current' : ''}`} />
                  <span>不喜欢</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmHideOpen(true)}
                  className="h-10 px-3.5 rounded-full inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-900/5 dark:hover:bg-white/5 transition-colors whitespace-nowrap sm:ml-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
                >
                  <EyeOff className="w-4 h-4" />
                  <span>隐藏来源</span>
                </button>
              </div>
              </div>
            </article>

            {/* Standalone Prev / Next Turn-Page Cards */}
            {(prevArticle || nextArticle) && (
              <nav
                aria-label="翻阅上下篇"
                className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
              >
                {prevArticle ? (
                  <Link
                    to={`/article/${prevArticle.id}`}
                    onMouseEnter={() => prefetchArticle(prevArticle.link)}
                    className="group glass-card rounded-[22px] p-4 sm:p-5 flex flex-col items-start gap-1.5"
                  >
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>上一篇</span>
                    </span>
                    <span className="font-serif-editorial text-[15px] font-semibold text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-sky-400 line-clamp-2 leading-snug transition-colors">
                      {prevArticle.title}
                    </span>
                  </Link>
                ) : (
                  <div className="hidden sm:block" />
                )}

                {nextArticle && (
                  <Link
                    to={`/article/${nextArticle.id}`}
                    onMouseEnter={() => prefetchArticle(nextArticle.link)}
                    className="group glass-card rounded-[22px] p-4 sm:p-5 flex flex-col items-end text-right gap-1.5"
                  >
                    <span className="inline-flex items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
                      <span>下一篇</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-serif-editorial text-[15px] font-semibold text-slate-800 dark:text-slate-100 group-hover:text-indigo-600 dark:group-hover:text-sky-400 line-clamp-2 leading-snug transition-colors">
                      {nextArticle.title}
                    </span>
                  </Link>
                )}
              </nav>
            )}

            {/* DeepSeek Translate / Explain / Q&A Panel */}
            <DeepSeekPanel
              article={article}
              sourceTitle={sourceTitle}
              fullArticleMarkdown={extracted?.contentMarkdown ?? null}
            />

            {/* Markdown Notes Panel */}
            <section
              aria-labelledby="notes-heading"
              className="glass-surface rounded-3xl p-6 sm:p-8"
            >
              <div className="flex items-center justify-between gap-4">
                <h2
                  id="notes-heading"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  批注（Markdown · LaTeX · 代码块）
                </h2>

                <div className="glass-nav rounded-full p-0.5 inline-flex items-center h-8">
                  <button
                    type="button"
                    onClick={() => setNoteTab('write')}
                    className={`h-7 px-3 rounded-full text-xs font-medium transition-all ${
                      noteTab === 'write'
                        ? 'glass-lens text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    编辑
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteTab('preview')}
                    className={`h-7 px-3 rounded-full text-xs font-medium transition-all ${
                      noteTab === 'preview'
                        ? 'glass-lens text-slate-900 dark:text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    预览
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveNote} className="mt-4 flex flex-col gap-3">
                {noteTab === 'write' ? (
                  <textarea
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    rows={4}
                    placeholder="支持 Markdown、LaTeX 公式（$E=mc^2$）与代码块（```python）…"
                    className="w-full px-4 py-3 text-sm text-slate-900 dark:text-slate-100 bg-white/60 dark:bg-slate-900/45 border border-slate-900/8 dark:border-white/10 rounded-2xl placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-y leading-relaxed"
                  />
                ) : (
                  <div className="min-h-[116px] px-4 py-3 text-sm bg-white/40 dark:bg-slate-900/35 border border-slate-900/8 dark:border-white/10 rounded-2xl">
                    {noteInput.trim() ? (
                      <RichMarkdown content={noteInput} />
                    ) : (
                      <p className="text-slate-400">暂无内容可预览</p>
                    )}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={noteInput.trim().length === 0}
                    className="px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 rounded-full transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                  >
                    保存笔记
                  </button>
                </div>
              </form>

              <div className="mt-6">
                {notes.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400">尚无笔记</p>
                ) : (
                  <div className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.07] border-t border-slate-900/[0.06] dark:border-white/[0.07]">
                    {notes.map((n) => (
                      <div key={n.id} className="py-4 group">
                        <RichMarkdown content={n.bodyMarkdown} className="text-sm" />
                        <div className="mt-2.5 flex items-center justify-between text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                          <span>{formatFullDateTime(n.updatedAt)}</span>
                          <button
                            type="button"
                            onClick={() => deleteNote(n.id)}
                            aria-label="删除此条笔记"
                            className="inline-flex items-center gap-1 opacity-70 hover:opacity-100 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>删除</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </main>

      {/* Floating Bottom Thumb-Zone Reading Dock (All Viewports) */}
      {article && (
        <nav
          aria-label="阅读操作栏"
          className="fixed bottom-dock-offset left-3 right-3 z-40 flex justify-center pointer-events-none"
        >
          <div className="pointer-events-auto glass-nav rounded-full p-1.5 shadow-xl inline-flex items-center gap-1.5">
            {safeHref && (
              <div
                role="group"
                aria-label="阅读模式"
                className="inline-flex items-center h-10 bg-slate-900/[0.04] dark:bg-white/[0.06] rounded-full p-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setReaderMode('full');
                    scrollToTop();
                  }}
                  className={`h-9 px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                    readerMode === 'full'
                      ? 'glass-lens text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  原文
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReaderMode('summary');
                    scrollToTop();
                  }}
                  className={`h-9 px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-all ${
                    readerMode === 'summary'
                      ? 'glass-lens text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  摘要
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setLike(article.id, !liked)}
              aria-pressed={liked}
              aria-label="喜欢"
              title="喜欢"
              className={`w-10 h-10 rounded-full inline-flex items-center justify-center transition-all ${
                liked
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10'
              }`}
            >
              <Heart className={`w-[18px] h-[18px] ${liked ? 'fill-current' : ''}`} />
            </button>

            {safeHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="外部打开原文"
                title="外部打开原文"
                className="w-10 h-10 rounded-full inline-flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-900/5 dark:hover:bg-white/10 transition-colors"
              >
                <ExternalLink className="w-[17px] h-[17px]" />
              </a>
            )}

            <button
              type="button"
              onClick={scrollToTop}
              aria-label="回到顶部"
              title="回到顶部"
              className={`w-10 h-10 rounded-full inline-flex items-center justify-center transition-all ${
                scrolledPastMasthead
                  ? 'text-indigo-600 dark:text-sky-400 hover:bg-indigo-600/10'
                  : 'text-slate-400 dark:text-slate-500 hover:bg-slate-900/5 dark:hover:bg-white/10'
              }`}
            >
              <ArrowUp className="w-[18px] h-[18px]" />
            </button>
          </div>
        </nav>
      )}

      {/* Frosted Glass Plate Lightbox */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="查看大图"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-8 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            aria-label="关闭大图"
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white inline-flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="w-5 h-5" />
          </button>

          <img
            src={lightboxImage.src}
            alt={lightboxImage.alt}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[82vh] object-contain rounded-xl shadow-2xl cursor-default"
          />

          {lightboxImage.alt && (
            <p className="mt-4 max-w-2xl text-center text-sm text-white/85 leading-relaxed">
              {lightboxImage.alt}
            </p>
          )}
        </div>
      )}

      {/* Liquid Glass Confirmation Dialog */}
      {confirmHideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-sm px-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="hide-source-title"
        >
          <div className="w-full max-w-sm glass-surface rounded-3xl p-6 shadow-2xl">
            <h3
              id="hide-source-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-50"
            >
              隐藏来源
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              隐藏后该源不再参与刷新与推荐列表，随时可在设置中恢复。
            </p>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmHideOpen(false)}
                className="glass-control px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 rounded-full whitespace-nowrap"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmHide}
                className="px-5 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-500 rounded-full transition-colors whitespace-nowrap"
              >
                确认隐藏
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
