export enum NewsCategory {
  aiAgent = 'aiAgent',
  powerProtection = 'powerProtection',
  worldPolitics = 'worldPolitics',
}

export const ALL_NEWS_CATEGORIES: NewsCategory[] = [
  NewsCategory.aiAgent,
  NewsCategory.powerProtection,
  NewsCategory.worldPolitics,
];

export function categoryLabelZh(category: NewsCategory): string {
  switch (category) {
    case NewsCategory.aiAgent:
      return 'AI 论文与评测';
    case NewsCategory.powerProtection:
      return '电气 · 继保论文';
    case NewsCategory.worldPolitics:
      return '国际政治';
  }
}

export function categoryFromKey(key: string | null | undefined): NewsCategory | null {
  if (!key) return null;
  for (const c of ALL_NEWS_CATEGORIES) {
    if (c === key) return c;
  }
  return null;
}

export function feedTitleForCategory(category: string | null): string {
  if (!category) return '前沿推荐';
  const c = categoryFromKey(category);
  return c ? categoryLabelZh(c) : '技术文献';
}

export interface CategoryAccent {
  textClass: string;
  barClass: string;
  softBgClass: string;
  borderTopClass: string;
}

export function categoryAccent(key: string | null | undefined): CategoryAccent {
  if (key === NewsCategory.powerProtection) {
    return {
      textClass: 'text-teal-700 dark:text-teal-300',
      barClass: 'bg-gradient-to-r from-teal-500 via-cyan-400 to-emerald-400',
      softBgClass: 'bg-teal-500/[0.08] dark:bg-teal-400/[0.12]',
      borderTopClass: 'border-t-teal-500/45 dark:border-t-teal-400/50',
    };
  }
  if (key === NewsCategory.worldPolitics) {
    return {
      textClass: 'text-amber-700 dark:text-amber-300',
      barClass: 'bg-gradient-to-r from-amber-500 via-orange-400 to-amber-300',
      softBgClass: 'bg-amber-500/[0.08] dark:bg-amber-400/[0.12]',
      borderTopClass: 'border-t-amber-500/45 dark:border-t-amber-400/50',
    };
  }
  return {
    textClass: 'text-indigo-700 dark:text-indigo-300',
    barClass: 'bg-gradient-to-r from-indigo-500 via-blue-500 to-cyan-400',
    softBgClass: 'bg-indigo-500/[0.08] dark:bg-indigo-400/[0.12]',
    borderTopClass: 'border-t-indigo-500/45 dark:border-t-indigo-400/50',
  };
}
