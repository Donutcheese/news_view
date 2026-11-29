import 'dart:math' as math;

import 'package:news_view/core/news_category.dart';

/// 排序输入，便于单测不拉起 SQLite。
class RankingArticleInput {
  const RankingArticleInput({
    required this.category,
    required this.sourceId,
    required this.publishedAt,
    required this.fetchedAt,
  });

  final String category;
  final String sourceId;
  final DateTime? publishedAt;
  final DateTime fetchedAt;
}

/// 可解释加权排序：领域权重 + 时效衰减 + 💗/不喜欢 + 来源信任。
class RankingContext {
  RankingContext({
    required this.domainWeights,
    required this.sourceTrust,
    required this.now,
    this.halfLifeHours = 36,
  });

  final Map<NewsCategory, double> domainWeights;
  final Map<String, double> sourceTrust;
  final DateTime now;
  final double halfLifeHours;
}

class FeedbackInput {
  const FeedbackInput({this.liked = false, this.disliked = false});

  final bool liked;
  final bool disliked;
}

double scoreArticleInput({
  required RankingArticleInput article,
  FeedbackInput feedback = const FeedbackInput(),
  required RankingContext ctx,
}) {
  var score = 0.0;

  final category = NewsCategory.fromKey(article.category);
  score += category != null ? (ctx.domainWeights[category] ?? 1.0) : 1.0;
  score += ctx.sourceTrust[article.sourceId] ?? 0.5;

  final published = article.publishedAt;
  if (published != null) {
    final ageHours = ctx.now.difference(published).inMinutes / 60.0;
    if (ageHours >= 0) {
      score += 2.0 * math.pow(0.5, ageHours / ctx.halfLifeHours);
    }
  }

  if (feedback.liked) score += 2.5;
  if (feedback.disliked) score -= 4.0;

  return score;
}
