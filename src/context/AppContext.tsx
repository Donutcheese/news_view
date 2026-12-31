import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  EnFontId,
  ZhFontId,
  getCodeFontFamily,
  getEnFont,
  getZhFont,
} from '../core/fonts';
import { NewsCategory } from '../core/newsCategory';
import { db } from '../services/database';
import {
  DeepSeekBalanceResponse,
  DeepSeekMessage,
  DeepSeekModel,
  checkServerDeepSeekStatus,
  fetchDeepSeekBalance,
} from '../services/deepseekService';
import { refreshAllFeeds } from '../services/rssService';
import {
  Article,
  ArticleFeedback,
  FeedSource,
  LanguageFilter,
  Note,
  NoteWithArticle,
  RankedArticle,
  RssRefreshResult,
} from '../types/models';

export type ThemeMode = 'light' | 'dark';

const DS_KEY_PREF = 'deepseek_api_key';
const DS_MODEL_PREF = 'deepseek_model';
const ZH_FONT_PREF = 'font_zh';
const EN_FONT_PREF = 'font_en';
const DS_HISTORY_PREFIX = 'deepseek_history_';
const CATALOG_REFRESH_KEY = 'catalog_refresh_version';
const CATALOG_REFRESH_VERSION = '2026-12-30-native-thumbs-v3';

interface AppContextValue {
  version: number;
  refreshing: boolean;
  lastRefreshAt: string | null;
  lastRefreshResult: RssRefreshResult | null;
  theme: ThemeMode;
  toggleTheme: () => void;
  zhFont: ZhFontId;
  setZhFont: (id: ZhFontId) => void;
  enFont: EnFontId;
  setEnFont: (id: EnFontId) => void;
  deepseekApiKey: string;
  setDeepseekApiKey: (key: string) => void;
  serverDeepseekReady: boolean;
  deepseekModel: DeepSeekModel;
  setDeepseekModel: (model: DeepSeekModel) => void;
  deepseekBalance: DeepSeekBalanceResponse | null;
  balanceLoading: boolean;
  balanceError: string | null;
  refreshDeepSeekBalance: () => Promise<void>;
  getDeepSeekHistory: (articleId: number) => DeepSeekMessage[];
  setDeepSeekHistory: (articleId: number, messages: DeepSeekMessage[]) => void;
  languageFilter: LanguageFilter;
  setLanguageFilter: (lang: LanguageFilter) => void;
  triggerRefresh: (fresh?: boolean) => Promise<RssRefreshResult>;
  getRankedFeed: (category: string | null, language?: LanguageFilter) => RankedArticle[];
  getArticle: (id: number) => Article | null;
  getSourceTitle: (sourceId: string) => string;
  getSourceLanguage: (sourceId: string) => string;
  getAllSources: () => FeedSource[];
  isSourceHidden: (sourceId: string) => boolean;
  getFeedback: (articleId: number) => ArticleFeedback | null;
  setLike: (articleId: number, liked: boolean) => void;
  setDislike: (articleId: number, disliked: boolean) => void;
  setArticleImage: (articleId: number, imageUrl: string) => void;
  hideSource: (sourceId: string) => void;
  unhideSource: (sourceId: string) => void;
  getHiddenSources: () => FeedSource[];
  getDomainWeight: (category: NewsCategory) => number;
  setDomainWeight: (category: NewsCategory, weight: number) => void;
  getNotesForArticle: (articleId: number) => Note[];
  searchNotes: (query: string) => NoteWithArticle[];
  saveNote: (articleId: number, body: string, noteId?: number) => void;
  deleteNote: (noteId: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  const saved = db.getPreference('theme_mode');
  if (saved === 'dark' || saved === 'light') return saved;
  if (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

function readInitialZhFont(): ZhFontId {
  const saved = db.getPreference(ZH_FONT_PREF);
  if (
    saved === 'lxgw-wenkai' ||
    saved === 'noto-sans' ||
    saved === 'noto-serif' ||
    saved === 'system'
  ) {
    return saved;
  }
  return 'noto-sans';
}

function readInitialEnFont(): EnFontId {
  const saved = db.getPreference(EN_FONT_PREF);
  if (
    saved === 'dm-sans' ||
    saved === 'jetbrains-mono' ||
    saved === 'fira-code' ||
    saved === 'ibm-plex-mono' ||
    saved === 'source-code-pro'
  ) {
    return saved;
  }
  return 'dm-sans';
}

function readDeepSeekKey(): string {
  try {
    return window.localStorage.getItem(DS_KEY_PREF) ?? '';
  } catch {
    return '';
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [version, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshResult, setLastRefreshResult] =
    useState<RssRefreshResult | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [zhFont, setZhFontState] = useState<ZhFontId>(readInitialZhFont);
  const [enFont, setEnFontState] = useState<EnFontId>(readInitialEnFont);
  const [deepseekApiKey, setDeepseekApiKeyState] = useState<string>(readDeepSeekKey);
  const [serverDeepseekReady, setServerDeepseekReady] = useState(false);
  const [deepseekBalance, setDeepseekBalance] =
    useState<DeepSeekBalanceResponse | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [deepseekModel, setDeepseekModelState] = useState<DeepSeekModel>(() => {
    const saved = db.getPreference(DS_MODEL_PREF);
    return saved === 'deepseek-reasoner' ? 'deepseek-reasoner' : 'deepseek-chat';
  });
  const [languageFilter, setLanguageFilterState] = useState<LanguageFilter>(() => {
    const saved = db.getPreference('language_filter');
    return saved === 'zh' || saved === 'en' ? saved : 'all';
  });
  const autoRefreshedRef = useRef(false);

  const bump = useCallback(() => setVersion((v) => v + 1), []);

  // Theme application
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    db.setPreference('theme_mode', theme);
  }, [theme]);

  // Dynamic font CSS variables application
  useEffect(() => {
    const root = document.documentElement;
    const zh = getZhFont(zhFont);
    const en = getEnFont(enFont);
    const codeFamily = getCodeFontFamily(enFont);

    const enPrimary = en.cssFamily.split(',')[0].trim();
    const combinedSans = `${enPrimary}, ${zh.cssFamily}`;
    const combinedDisplay =
      zhFont === 'lxgw-wenkai' || zhFont === 'noto-serif'
        ? `${enPrimary}, ${zh.cssFamily}`
        : `${enPrimary}, "Noto Serif SC", "Songti SC", Georgia, serif`;

    root.style.setProperty('--font-active-sans', combinedSans);
    root.style.setProperty('--font-active-display', combinedDisplay);
    root.style.setProperty('--font-active-code', codeFamily);

    db.setPreference(ZH_FONT_PREF, zhFont);
    db.setPreference(EN_FONT_PREF, enFont);
  }, [zhFont, enFont]);

  // Check if server has optional fallback key
  useEffect(() => {
    void checkServerDeepSeekStatus().then(setServerDeepseekReady);
  }, []);

  const refreshDeepSeekBalance = useCallback(async () => {
    const hasKey = deepseekApiKey.trim().length > 0 || serverDeepseekReady;
    if (!hasKey) {
      setDeepseekBalance(null);
      setBalanceError(null);
      return;
    }
    setBalanceLoading(true);
    setBalanceError(null);
    try {
      const data = await fetchDeepSeekBalance(deepseekApiKey);
      setDeepseekBalance(data);
    } catch (err) {
      setBalanceError(err instanceof Error ? err.message : '查询余额失败');
    } finally {
      setBalanceLoading(false);
    }
  }, [deepseekApiKey, serverDeepseekReady]);

  // Automatically fetch balance whenever API key becomes available or changes
  useEffect(() => {
    if (deepseekApiKey.trim().length > 0 || serverDeepseekReady) {
      void refreshDeepSeekBalance();
    } else {
      setDeepseekBalance(null);
      setBalanceError(null);
    }
  }, [deepseekApiKey, serverDeepseekReady, refreshDeepSeekBalance]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setZhFont = useCallback((id: ZhFontId) => setZhFontState(id), []);
  const setEnFont = useCallback((id: EnFontId) => setEnFontState(id), []);

  const setDeepseekApiKey = useCallback((key: string) => {
    const cleaned = key.trim();
    setDeepseekApiKeyState(cleaned);
    try {
      if (cleaned) {
        window.localStorage.setItem(DS_KEY_PREF, cleaned);
      } else {
        window.localStorage.removeItem(DS_KEY_PREF);
      }
    } catch {
      // Storage unavailable
    }
  }, []);

  const setDeepseekModel = useCallback((model: DeepSeekModel) => {
    setDeepseekModelState(model);
    db.setPreference(DS_MODEL_PREF, model);
  }, []);

  const getDeepSeekHistory = useCallback((articleId: number): DeepSeekMessage[] => {
    try {
      const raw = window.localStorage.getItem(`${DS_HISTORY_PREFIX}${articleId}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as DeepSeekMessage[]) : [];
    } catch {
      return [];
    }
  }, []);

  const setDeepSeekHistory = useCallback(
    (articleId: number, messages: DeepSeekMessage[]) => {
      try {
        if (messages.length === 0) {
          window.localStorage.removeItem(`${DS_HISTORY_PREFIX}${articleId}`);
        } else {
          window.localStorage.setItem(
            `${DS_HISTORY_PREFIX}${articleId}`,
            JSON.stringify(messages)
          );
        }
      } catch {
        // Storage unavailable
      }
      bump();
    },
    [bump]
  );

  const setLanguageFilter = useCallback((lang: LanguageFilter) => {
    setLanguageFilterState(lang);
    db.setPreference('language_filter', lang);
  }, []);

  const triggerRefresh = useCallback(async (fresh = false) => {
    setRefreshing(true);
    setLastRefreshResult(null);
    try {
      const result = await refreshAllFeeds({
        fresh,
        onProgress: bump,
      });
      setLastRefreshResult(result);
      bump();
      return result;
    } finally {
      setRefreshing(false);
    }
  }, [bump]);

  // Automatically fetch feeds on first empty visit OR once after a source catalog upgrade
  useEffect(() => {
    if (autoRefreshedRef.current) return;
    autoRefreshedRef.current = true;
    const needsCatalogSync =
      db.getPreference(CATALOG_REFRESH_KEY) !== CATALOG_REFRESH_VERSION;
    if (db.getArticleCount() === 0 || needsCatalogSync) {
      void triggerRefresh(needsCatalogSync).then((res) => {
        if (res.sourcesOk > 0) {
          db.setPreference(CATALOG_REFRESH_KEY, CATALOG_REFRESH_VERSION);
        }
      });
    }
  }, [triggerRefresh]);

  const setLike = useCallback(
    (articleId: number, liked: boolean) => {
      db.setLike(articleId, liked);
      bump();
    },
    [bump]
  );

  const setDislike = useCallback(
    (articleId: number, disliked: boolean) => {
      db.setDislike(articleId, disliked);
      bump();
    },
    [bump]
  );

  const setArticleImage = useCallback(
    (articleId: number, imageUrl: string) => {
      if (db.updateArticleImage(articleId, imageUrl)) {
        bump();
      }
    },
    [bump]
  );

  const hideSource = useCallback(
    (sourceId: string) => {
      db.hideSource(sourceId);
      bump();
    },
    [bump]
  );

  const unhideSource = useCallback(
    (sourceId: string) => {
      db.unhideSource(sourceId);
      bump();
    },
    [bump]
  );

  const setDomainWeight = useCallback(
    (category: NewsCategory, weight: number) => {
      db.setDomainWeight(category, weight);
      bump();
    },
    [bump]
  );

  const saveNote = useCallback(
    (articleId: number, body: string, noteId?: number) => {
      db.upsertNote(articleId, body, noteId);
      bump();
    },
    [bump]
  );

  const deleteNote = useCallback(
    (noteId: number) => {
      db.deleteNote(noteId);
      bump();
    },
    [bump]
  );

  const lastRefreshAt = db.getPreference('last_refresh_at');

  const value: AppContextValue = {
    version,
    refreshing,
    lastRefreshAt,
    lastRefreshResult,
    theme,
    toggleTheme,
    zhFont,
    setZhFont,
    enFont,
    setEnFont,
    deepseekApiKey,
    setDeepseekApiKey,
    serverDeepseekReady,
    deepseekModel,
    setDeepseekModel,
    deepseekBalance,
    balanceLoading,
    balanceError,
    refreshDeepSeekBalance,
    getDeepSeekHistory,
    setDeepSeekHistory,
    languageFilter,
    setLanguageFilter,
    triggerRefresh,
    getRankedFeed: (category, language) =>
      db.rankedArticles(category, language ?? languageFilter),
    getArticle: (id) => db.getArticleById(id),
    getSourceTitle: (sourceId) => db.getSourceTitle(sourceId),
    getSourceLanguage: (sourceId) => db.getSourceLanguage(sourceId),
    getAllSources: () => db.getFeedSources(),
    isSourceHidden: (sourceId) => db.isSourceHidden(sourceId),
    getFeedback: (articleId) => db.getFeedback(articleId),
    setLike,
    setDislike,
    setArticleImage,
    hideSource,
    unhideSource,
    getHiddenSources: () => db.hiddenSources(),
    getDomainWeight: (category) => db.getDomainWeight(category),
    setDomainWeight,
    getNotesForArticle: (articleId) => db.notesForArticle(articleId),
    searchNotes: (query) => db.searchNotes(query),
    saveNote,
    deleteNote,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
