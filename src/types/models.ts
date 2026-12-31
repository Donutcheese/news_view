export interface SourceSeed {
  id: string;
  title: string;
  url: string;
  domain: string;
  language: string;
  category: string;
  format?: 'xml' | 'json';
}

export interface FeedSource extends SourceSeed {
  createdAt: string;
}

export interface Article {
  id: number;
  sourceId: string;
  guid: string;
  title: string;
  link: string;
  summary: string;
  imageUrl?: string;
  category: string;
  publishedAt: string | null;
  fetchedAt: string;
}

export interface ArticleFeedback {
  articleId: number;
  liked: boolean;
  disliked: boolean;
  updatedAt: string;
}

export interface Note {
  id: number;
  articleId: number;
  bodyMarkdown: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserPreference {
  key: string;
  value: string;
  updatedAt: string;
}

export interface RankedArticle {
  article: Article;
  score: number;
  sourceTitle: string;
  sourceLanguage: string;
  feedback?: ArticleFeedback;
}

export interface NoteWithArticle {
  note: Note;
  articleTitle: string;
  articleExists: boolean;
}

export interface RssRefreshResult {
  sourcesTried: number;
  sourcesOk: number;
  articlesInserted: number;
  errors: string[];
}

export type LanguageFilter = 'all' | 'zh' | 'en';
