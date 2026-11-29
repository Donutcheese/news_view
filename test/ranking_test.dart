import 'package:flutter_test/flutter_test.dart';
import 'package:news_view/core/news_category.dart';
import 'package:news_view/data/services/ranking.dart';

void main() {
  test('点赞提升分数，不喜欢降低分数', () {
    final now = DateTime.utc(2025, 1, 10);
    final ctx = RankingContext(
      domainWeights: {NewsCategory.aiAgent: 1.0},
      sourceTrust: const {'src': 0.5},
      now: now,
    );
    final article = RankingArticleInput(
      category: 'aiAgent',
      sourceId: 'src',
      publishedAt: now.subtract(const Duration(hours: 2)),
      fetchedAt: now,
    );

    final base = scoreArticleInput(article: article, ctx: ctx);
    final liked = scoreArticleInput(
      article: article,
      feedback: const FeedbackInput(liked: true),
      ctx: ctx,
    );
    final disliked = scoreArticleInput(
      article: article,
      feedback: const FeedbackInput(disliked: true),
      ctx: ctx,
    );

    expect(liked, greaterThan(base));
    expect(disliked, lessThan(base));
  });
}