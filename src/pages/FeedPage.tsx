import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Heart, LayoutGrid, List, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  formatEditionDate,
  formatIssueNumber,
  formatRelativeTime,
} from '../core/formatTime';
import {
  categoryAccent,
  categoryFromKey,
  categoryLabelZh,
  feedTitleForCategory,
} from '../core/newsCategory';
import { getSourceAvatar, isContainAvatar } from '../core/sourceAvatars';
import { prefetchArticle } from '../services/articleReaderService';
import { LanguageFilter, RankedArticle } from '../types/models';
import { ResilientImage } from '../components/RichMarkdown';

interface FeedPageProps {
  category: string | null;
}

type ViewMode = 'tiles' | 'list';

const VIEW_MODE_KEY = 'feed_view_mode';

const LANG_OPTIONS: { value: LanguageFilter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'zh', label: '中文' },
  { value: 'en', label: 'EN' },
];

const INITIAL_PAGE_SIZE = 48;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return reduced;
}

/**
 * Windows Phone Start Screen multi-corner directional press tilt.
 */
function useWpTilt() {
  const [tilt, setTilt] = useState('');

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const dx = ((e.clientX - rect.left) / rect.width - 0.5) * 2; // -1..1
    const dy = ((e.clientY - rect.top) / rect.height - 0.5) * 2; // -1..1
    const rx = (-dy * 7.5).toFixed(2);
    const ry = (dx * 7.5).toFixed(2);
    setTilt(`perspective(620px) rotateX(${rx}deg) rotateY(${ry}deg) scale(0.962)`);
  }, []);

  const resetTilt = useCallback(() => setTilt(''), []);

  return {
    tiltStyle: tilt ? { transform: tilt } : undefined,
    tiltHandlers: {
      onPointerDown,
      onPointerUp: resetTilt,
      onPointerLeave: resetTilt,
      onPointerCancel: resetTilt,
    },
  };
}

/* Spotify "Good Morning" × WP Mini Live Tile (compact 56–60px horizontal strip) */
const QuickPickTile: React.FC<{
  row: RankedArticle;
  index: number;
}> = memo(({ row, index }) => {
  const a = row.article;
  const accent = categoryAccent(a.category);
  const avatarSrc = getSourceAvatar(a.sourceId, a.category);
  const isWordmark = isContainAvatar(a.sourceId, a.category);
  const { tiltStyle, tiltHandlers } = useWpTilt();
  const sheenDelay = `${((index * 1.15) % 6.5).toFixed(2)}s`;

  return (
    <Link
      to={`/article/${a.id}`}
      onMouseEnter={() => prefetchArticle(a.link)}
      onFocus={() => prefetchArticle(a.link)}
      style={tiltStyle}
      {...tiltHandlers}
      className="group glass-card rounded-[8px] overflow-hidden h-[56px] sm:h-[60px] flex items-center gap-2.5 pr-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954]"
    >
      <div className="w-[56px] h-[56px] sm:w-[60px] sm:h-[60px] shrink-0 overflow-hidden bg-[#16181c] relative">
        <ResilientImage
          src={a.imageUrl}
          fallbackSrc={avatarSrc}
          fallbackClassName={
            isWordmark ? 'w-full h-full object-contain bg-white p-1' : undefined
          }
          alt=""
          eager
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.06]"
        />
        <span
          aria-hidden="true"
          className={`absolute left-0 right-0 bottom-0 h-[2px] ${accent.barClass} opacity-90`}
        />
      </div>
      <div className="min-w-0 flex-1 flex items-center justify-between gap-1.5">
        <span className="text-[12px] sm:text-[12.5px] font-semibold text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-[#1ed760] leading-[1.26] line-clamp-2 transition-colors">
          {a.title}
        </span>
      </div>
      <span
        aria-hidden="true"
        className="wp-live-sheen-sweep"
        style={{ animationDelay: sheenDelay }}
      />
    </Link>
  );
});

QuickPickTile.displayName = 'QuickPickTile';

/* Compact Spotify Album × True Windows Phone Live Tile (3D Flip + Slide-Up Peek + Pointer Tilt) */
const CompactLiveTile: React.FC<{
  row: RankedArticle;
  showCategory: boolean;
  index: number;
}> = memo(({ row, showCategory, index }) => {
  const a = row.article;
  const timeStr = formatRelativeTime(a.publishedAt ?? a.fetchedAt);
  const liked = row.feedback?.liked === true;
  const catObj = categoryFromKey(a.category);
  const accent = categoryAccent(a.category);
  const avatarSrc = getSourceAvatar(a.sourceId, a.category);
  const isWordmark = isContainAvatar(a.sourceId, a.category);
  const tileRef = useRef<HTMLAnchorElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [inView, setInView] = useState(true);
  const [cycled, setCycled] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const { tiltStyle, tiltHandlers } = useWpTilt();

  // Alternate between classic WP 3D Flip and WP Slide-Up Peek drawer across the grid
  const liveMode: 'flip' | 'peek' = index % 2 === 0 ? 'flip' : 'peek';
  const snippet = (a.summary || '').trim().slice(0, 96);
  const sheenDelay = `${((index * 0.9) % 7).toFixed(2)}s`;

  useEffect(() => {
    const el = tileRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting),
      { threshold: 0.15 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (reducedMotion || !inView || hovered) return;
    const hash = Math.abs(a.id * 31 + index * 17);
    const firstDelay = 1500 + (index % 6) * 580 + (hash % 450);
    const holdActiveMs = 2800 + (hash % 900);
    const holdIdleMs = 3600 + (hash % 2200);

    let timer: number;
    let showing = false;
    const tick = (delay: number) => {
      timer = window.setTimeout(() => {
        showing = !showing;
        setCycled(showing);
        tick(showing ? holdActiveMs : holdIdleMs);
      }, delay);
    };
    tick(firstDelay);
    return () => window.clearTimeout(timer);
  }, [a.id, index, inView, hovered, reducedMotion]);

  const frontArt = (
    <>
      <ResilientImage
        src={a.imageUrl}
        fallbackSrc={avatarSrc}
        fallbackClassName={
          isWordmark
            ? 'w-full h-full object-contain bg-white p-1.5'
            : undefined
        }
        alt={a.title}
        className={`w-full h-full object-cover ${
          !reducedMotion ? 'wp-tile-drift' : ''
        }`}
        eager={index < 8}
      />
      <span
        aria-hidden="true"
        className={`absolute top-0 left-0 right-0 h-[2.5px] ${accent.barClass} opacity-90 z-10`}
      />
      <span
        aria-hidden="true"
        className="wp-glass-sheen opacity-60 group-hover:opacity-100 transition-opacity duration-250"
      />
      {!reducedMotion && (
        <span
          aria-hidden="true"
          className="wp-live-sheen-sweep"
          style={{ animationDelay: sheenDelay }}
        />
      )}
      {liked && (
        <span
          aria-label="已喜欢"
          className="absolute bottom-1.5 right-1.5 z-10 w-6 h-6 rounded-full bg-black/55 backdrop-blur-sm text-rose-400 inline-flex items-center justify-center"
        >
          <Heart className="w-3 h-3 fill-current" />
        </span>
      )}
    </>
  );

  const backPane = (
    <div className="w-full h-full p-2.5 flex flex-col justify-between bg-slate-900/92 dark:bg-[#141920]/94 text-white backdrop-blur-xl border border-white/10">
      <div className="flex items-center justify-between gap-1.5">
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <img
            src={avatarSrc}
            alt=""
            className={`w-4 h-4 rounded-[3px] shrink-0 ${
              isWordmark ? 'object-contain bg-white p-[1px]' : 'object-cover'
            }`}
          />
          <span className="text-[10px] font-semibold text-white/90 truncate">
            {row.sourceTitle}
          </span>
        </span>
        {timeStr && (
          <span className="text-[9.5px] text-white/60 tabular-nums shrink-0">
            {timeStr}
          </span>
        )}
      </div>

      <p className="text-[11px] sm:text-[11.5px] font-medium text-white/95 leading-[1.38] line-clamp-4 my-auto py-1">
        {snippet || a.title}
      </p>

      <div className="flex items-center justify-between gap-1 text-[9.5px] text-white/65">
        <span className="truncate">
          {catObj ? categoryLabelZh(catObj) : '阅读'}
        </span>
        <span className="inline-flex items-center gap-0.5 text-[#1ed760] font-medium shrink-0">
          阅读
          <ArrowUpRight className="w-2.5 h-2.5" />
        </span>
      </div>
      <span
        aria-hidden="true"
        className={`absolute top-0 left-0 right-0 h-[2.5px] ${accent.barClass}`}
      />
    </div>
  );

  return (
    <Link
      ref={tileRef}
      to={`/article/${a.id}`}
      onMouseEnter={() => {
        setHovered(true);
        prefetchArticle(a.link);
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => {
        setHovered(true);
        prefetchArticle(a.link);
      }}
      onBlur={() => setHovered(false)}
      style={tiltStyle}
      {...tiltHandlers}
      className="feed-row-virtual group glass-card rounded-[10px] overflow-hidden p-2 sm:p-2.5 flex flex-col gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954]"
    >
      <div
        className={`relative aspect-square w-full rounded-[6px] overflow-hidden bg-[#14161a] ${
          liveMode === 'flip' ? 'wp-tile-stage' : ''
        }`}
      >
        {liveMode === 'flip' ? (
          <div className={`wp-tile-flipper ${cycled ? 'is-flipped' : ''}`}>
            <div className="wp-tile-face bg-[#14161a]">{frontArt}</div>
            <div className="wp-tile-face wp-tile-back">{backPane}</div>
          </div>
        ) : (
          <>
            {frontArt}
            <div
              className={`wp-tile-peek-drawer z-20 ${cycled ? 'is-peeking' : ''}`}
              aria-hidden={!cycled}
            >
              {backPane}
            </div>
          </>
        )}
      </div>

      <div className="min-w-0 flex-1 flex flex-col justify-between gap-1 px-0.5 pb-0.5">
        <h2 className="text-[12.5px] sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-[#1ed760] leading-[1.32] line-clamp-2 transition-colors">
          {a.title}
        </h2>

        <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums min-w-0">
          <span className={`font-medium truncate ${accent.textClass}`}>
            {row.sourceTitle}
          </span>
          {timeStr && (
            <>
              <span aria-hidden="true" className="shrink-0 opacity-60">·</span>
              <span className="shrink-0">{timeStr}</span>
            </>
          )}
          {showCategory && catObj && (
            <span className="hidden xl:inline shrink-0 opacity-75">
              · {categoryLabelZh(catObj).slice(0, 2)}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
});

CompactLiveTile.displayName = 'CompactLiveTile';

/* Ultra-dense Spotify Tracklist Row */
const CompactListRow: React.FC<{
  row: RankedArticle;
  showCategory: boolean;
}> = memo(({ row, showCategory }) => {
  const a = row.article;
  const timeStr = formatRelativeTime(a.publishedAt ?? a.fetchedAt);
  const liked = row.feedback?.liked === true;
  const catObj = categoryFromKey(a.category);
  const accent = categoryAccent(a.category);
  const avatarSrc = getSourceAvatar(a.sourceId, a.category);
  const isWordmark = isContainAvatar(a.sourceId, a.category);

  return (
    <Link
      to={`/article/${a.id}`}
      onMouseEnter={() => prefetchArticle(a.link)}
      onFocus={() => prefetchArticle(a.link)}
      className="feed-row-virtual group flex items-center gap-3 px-2.5 sm:px-3 py-2 rounded-[8px] hover:bg-slate-900/[0.045] dark:hover:bg-white/[0.06] active:scale-[0.99] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954]"
    >
      <div className="w-11 h-11 rounded-[6px] overflow-hidden shrink-0 bg-[#14161a] relative">
        <ResilientImage
          src={a.imageUrl}
          fallbackSrc={avatarSrc}
          fallbackClassName={
            isWordmark ? 'w-full h-full object-contain bg-white p-1' : undefined
          }
          alt=""
          className="w-full h-full object-cover"
        />
        <span
          aria-hidden="true"
          className={`absolute left-0 right-0 bottom-0 h-[1.5px] ${accent.barClass}`}
        />
      </div>

      <div className="min-w-0 flex-1">
        <h2 className="text-[13.5px] font-medium text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-[#1ed760] leading-snug line-clamp-1 transition-colors">
          {a.title}
        </h2>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums min-w-0">
          <span className={`font-medium truncate max-w-[180px] ${accent.textClass}`}>
            {row.sourceTitle}
          </span>
          {showCategory && catObj && (
            <>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">{categoryLabelZh(catObj)}</span>
            </>
          )}
          {timeStr && (
            <>
              <span aria-hidden="true">·</span>
              <span className="shrink-0">{timeStr}</span>
            </>
          )}
        </div>
      </div>

      <div className="shrink-0 flex items-center gap-2 text-slate-400 dark:text-slate-500">
        {liked && (
          <Heart className="w-3.5 h-3.5 text-rose-500 fill-current" aria-label="已喜欢" />
        )}
        <ArrowUpRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 group-hover:text-emerald-600 dark:group-hover:text-[#1ed760] transition-opacity" />
      </div>
    </Link>
  );
});

CompactListRow.displayName = 'CompactListRow';

export const FeedPage: React.FC<FeedPageProps> = ({ category }) => {
  const {
    version,
    refreshing,
    triggerRefresh,
    getRankedFeed,
    lastRefreshResult,
    languageFilter,
    setLanguageFilter,
  } = useApp();
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [showNotice, setShowNotice] = useState(false);
  const [visibleCount, setVisibleCount] = useState(INITIAL_PAGE_SIZE);
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      return window.localStorage.getItem(VIEW_MODE_KEY) === 'list' ? 'list' : 'tiles';
    } catch {
      return 'tiles';
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_MODE_KEY, viewMode);
    } catch {
      // Ignore storage error
    }
  }, [viewMode]);

  useEffect(() => {
    setVisibleCount(INITIAL_PAGE_SIZE);
  }, [category, languageFilter]);

  const items = useMemo(
    () => getRankedFeed(category, languageFilter),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [category, languageFilter, version]
  );

  const title = feedTitleForCategory(category);
  const headerAccent = categoryAccent(category);

  // Top 6 compact Spotify Quick-Pick tiles + remaining items in dense WP tile grid
  const { quickPicks, restItems } = useMemo(() => {
    if (viewMode === 'list' || items.length <= 6) {
      return { quickPicks: [] as RankedArticle[], restItems: items };
    }
    return {
      quickPicks: items.slice(0, 6),
      restItems: items.slice(6),
    };
  }, [items, viewMode]);

  const visibleRestItems = restItems.slice(0, visibleCount);
  const hasMore = restItems.length > visibleCount;

  const handleRefresh = async () => {
    setRefreshError(null);
    setShowNotice(false);
    try {
      await triggerRefresh(true);
      setShowNotice(true);
    } catch (err) {
      setRefreshError(err instanceof Error ? err.message : '刷新失败');
    }
  };

  return (
    <section key={category ?? 'all'} className="animate-glass-enter flex flex-col gap-4">
      {/* Compact Spotify-style Masthead & Controls */}
      <div className="flex flex-col gap-2.5 px-0.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono tracking-[0.06em] uppercase text-slate-500 dark:text-slate-400 tabular-nums">
          <span>{formatEditionDate()}</span>
          <span>{formatIssueNumber()}</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-[24px] sm:text-[28px] font-bold tracking-[-0.025em] text-slate-900 dark:text-white leading-tight">
              {title}
            </h1>
            <p className="mt-0.5 text-[12px] text-slate-500 dark:text-slate-400 tabular-nums">
              {refreshing && items.length === 0
                ? '正在并发拉取论文与技术源…'
                : refreshing
                  ? `${items.length} 篇文献与资讯 · 同步中`
                  : `${items.length} 篇文献与资讯`}
              {showNotice && !refreshing && lastRefreshResult && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>
                    新增 {lastRefreshResult.articlesInserted} 篇（
                    {lastRefreshResult.sourcesOk}/{lastRefreshResult.sourcesTried} 源）
                  </span>
                </>
              )}
            </p>
          </div>

          <div className="flex items-center gap-1.5 self-start sm:self-auto flex-wrap">
            {/* Language Filter */}
            <div
              role="group"
              aria-label="语言筛选"
              className="glass-nav rounded-lg p-0.5 inline-flex items-center h-8"
            >
              {LANG_OPTIONS.map((opt) => {
                const active = languageFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setLanguageFilter(opt.value)}
                    className={`h-7 px-2.5 rounded-[6px] text-[11.5px] font-medium whitespace-nowrap transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954] ${
                      active
                        ? 'glass-lens text-emerald-700 dark:text-[#1ed760]'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Compact Tile / List Toggle */}
            <div
              role="group"
              aria-label="视图切换"
              className="glass-nav rounded-lg p-0.5 inline-flex items-center h-8"
            >
              <button
                type="button"
                onClick={() => setViewMode('tiles')}
                aria-pressed={viewMode === 'tiles'}
                title="动态磁贴视图"
                aria-label="动态磁贴视图"
                className={`h-7 w-7 rounded-[6px] inline-flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954] ${
                  viewMode === 'tiles'
                    ? 'glass-lens text-emerald-700 dark:text-[#1ed760]'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-pressed={viewMode === 'list'}
                title="紧凑列表视图"
                aria-label="紧凑列表视图"
                className={`h-7 w-7 rounded-[6px] inline-flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954] ${
                  viewMode === 'list'
                    ? 'glass-lens text-emerald-700 dark:text-[#1ed760]'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              title="刷新订阅"
              className="glass-control h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[11.5px] font-medium text-slate-700 dark:text-slate-200 disabled:opacity-60 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1db954]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? '同步中' : '刷新'}</span>
            </button>
          </div>
        </div>

        <div className={`h-[1.5px] w-full ${headerAccent.barClass} opacity-75`} aria-hidden="true" />
      </div>

      {refreshError && (
        <p className="px-1 text-sm text-rose-700 dark:text-rose-400" role="alert">
          刷新失败：{refreshError}
        </p>
      )}

      {/* Compact Skeleton Loading */}
      {refreshing && items.length === 0 ? (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="glass-card rounded-[8px] h-[56px] overflow-hidden flex items-center gap-2.5">
                <div className="w-[56px] h-[56px] shrink-0 glass-shimmer" />
                <div className="flex-1 pr-2 space-y-1.5">
                  <div className="h-2.5 w-4/5 rounded glass-shimmer" />
                  <div className="h-2.5 w-2/5 rounded glass-shimmer" />
                </div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div key={n} className="glass-card rounded-[10px] p-2 space-y-2">
                <div className="aspect-square w-full rounded-[6px] glass-shimmer" />
                <div className="h-3 w-11/12 rounded glass-shimmer" />
                <div className="h-2.5 w-1/2 rounded glass-shimmer" />
              </div>
            ))}
          </div>
        </div>
      ) : items.length === 0 ? (
        <div className="glass-card rounded-xl py-16 px-6 text-center flex flex-col items-center gap-4">
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md leading-relaxed">
            {languageFilter !== 'all'
              ? '当前语言筛选下暂无条目，可切换为「全部」或点击刷新拉取最新论文与技术文章。'
              : '已切换为论文与技术评测源，点击「立即刷新」即可同步 Hugging Face、arXiv、科学空间等精选源。'}
          </p>
          <div className="flex items-center gap-2.5">
            {languageFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setLanguageFilter('all')}
                className="glass-control px-4 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 rounded-full whitespace-nowrap"
              >
                查看全部
              </button>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="px-5 py-1.5 text-xs font-semibold text-black bg-[#1ed760] hover:bg-[#1db954] disabled:opacity-60 rounded-full transition-colors whitespace-nowrap"
            >
              {refreshing ? '正在拉取…' : '立即刷新'}
            </button>
          </div>
        </div>
      ) : viewMode === 'list' ? (
        <div className="flex flex-col gap-3">
          <div className="glass-surface rounded-xl p-1.5 divide-y divide-slate-900/[0.05] dark:divide-white/[0.06]">
            {visibleRestItems.map((row) => (
              <CompactListRow
                key={row.article.id}
                row={row}
                showCategory={!category}
              />
            ))}
          </div>
          {hasMore && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 48)}
                className="glass-control px-5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 rounded-full tabular-nums"
              >
                加载更多（剩余 {restItems.length - visibleCount} 篇）
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {/* Quick-Pick Mini Horizontal Live Tiles (Spotify "Good Morning" shelf) */}
          {quickPicks.length > 0 && (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
              {quickPicks.map((row, idx) => (
                <QuickPickTile key={row.article.id} row={row} index={idx} />
              ))}
            </div>
          )}

          {/* Compact Square-Art Live Tile Grid */}
          {visibleRestItems.length > 0 && (
            <div className="flex flex-col gap-2">
              {quickPicks.length > 0 && (
                <h2 className="text-[13px] font-semibold tracking-tight text-slate-700 dark:text-slate-200 px-0.5">
                  精选更新
                </h2>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
                {visibleRestItems.map((row, idx) => (
                  <CompactLiveTile
                    key={row.article.id}
                    row={row}
                    showCategory={!category}
                    index={idx}
                  />
                ))}
              </div>
            </div>
          )}

          {hasMore && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 48)}
                className="glass-control px-5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 rounded-full tabular-nums"
              >
                加载更多磁贴（剩余 {restItems.length - visibleCount} 篇）
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
