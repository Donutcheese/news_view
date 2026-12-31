import { NewsCategory, categoryFromKey } from '../core/newsCategory';

export interface RankingArticleInput {
  category: string;
  sourceId: string;
  publishedAt: Date | null;
  fetchedAt: Date;
}

export interface RankingContext {
  domainWeights: Partial<Record<NewsCategory, number>>;
  sourceTrust: Record<string, number>;
  now: Date;
  halfLifeHours?: number;
}

export interface FeedbackInput {
  liked?: boolean;
  disliked?: boolean;
}

/**
 * Explainable weighted ranking: domain weight + source trust + recency half-life decay + like/dislike feedback.
 * Direct port of lib/data/services/ranking.dart.
 */
export function scoreArticleInput(
  article: RankingArticleInput,
  ctx: RankingContext,
  feedback: FeedbackInput = {}
): number {
  let score = 0.0;
  const halfLifeHours = ctx.halfLifeHours ?? 36;

  const category = categoryFromKey(article.category);
  score += category !== null ? (ctx.domainWeights[category] ?? 1.0) : 1.0;
  score += ctx.sourceTrust[article.sourceId] ?? 0.5;

  if (article.publishedAt !== null) {
    const ageMinutes = Math.floor(
      (ctx.now.getTime() - article.publishedAt.getTime()) / 60000
    );
    const ageHours = ageMinutes / 60.0;
    if (ageHours >= 0) {
      score += 2.0 * Math.pow(0.5, ageHours / halfLifeHours);
    }
  }

  if (feedback.liked) score += 2.5;
  if (feedback.disliked) score -= 4.0;

  return score;
}
