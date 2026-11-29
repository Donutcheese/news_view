import 'package:drift/drift.dart';
import 'package:news_view/data/database/database.dart';
import 'package:news_view/data/services/ranking.dart';
import 'package:news_view/core/news_category.dart';

class RankedArticle {
  RankedArticle({
    required this.article,
    required this.score,
    required this.sourceTitle,
    this.feedback,
  });

  final Article article;
  final double score;
  final String sourceTitle;
  final ArticleFeedbackData? feedback;
}

class NewsRepository {
  NewsRepository(this._db);

  final AppDatabase _db;

  Future<List<RankedArticle>> rankedArticles({
    String? category,
    required RankingContext ctx,
  }) async {
    final hidden = await _db.hiddenSourceIds();
    var query = _db.select(_db.articles);
    if (category != null) {
      query = query..where((a) => a.category.equals(category));
    }
  final articles = await query.get();
    final visible =
        articles.where((a) => !hidden.contains(a.sourceId)).toList();

    final feedbackRows = await _db.select(_db.articleFeedback).get();
    final feedbackById = {
      for (final f in feedbackRows) f.articleId: f,
    };

    final sources = await _db.select(_db.feedSources).get();
    final sourceTitle = {for (final s in sources) s.id: s.title};

    final ranked = visible.map((a) {
      final fb = feedbackById[a.id];
      final input = RankingArticleInput(
        category: a.category,
        sourceId: a.sourceId,
        publishedAt: a.publishedAt,
        fetchedAt: a.fetchedAt,
      );
      final feedback = FeedbackInput(
        liked: fb?.liked ?? false,
        disliked: fb?.disliked ?? false,
      );
      return RankedArticle(
        article: a,
        score: scoreArticleInput(article: input, feedback: feedback, ctx: ctx),
        sourceTitle: sourceTitle[a.sourceId] ?? a.sourceId,
        feedback: fb,
      );
    }).toList();

    ranked.sort((a, b) {
      final byScore = b.score.compareTo(a.score);
      if (byScore != 0) return byScore;
      final pa = a.article.publishedAt ?? a.article.fetchedAt;
      final pb = b.article.publishedAt ?? b.article.fetchedAt;
      return pb.compareTo(pa);
    });

    return ranked;
  }

  Future<RankingContext> defaultRankingContext() async {
    final prefs = await _db.select(_db.userPreferences).get();
    final map = {for (final p in prefs) p.key: p.value};

    double weight(NewsCategory c) {
      final v = map['domain_weight:${c.name}'];
      return v != null ? double.tryParse(v) ?? 1.0 : 1.0;
    }

    return RankingContext(
      domainWeights: {
        NewsCategory.aiAgent: weight(NewsCategory.aiAgent),
        NewsCategory.powerProtection: weight(NewsCategory.powerProtection),
        NewsCategory.worldPolitics: weight(NewsCategory.worldPolitics),
      },
      sourceTrust: {},
      now: DateTime.now(),
    );
  }

  Future<void> setLike(int articleId, bool liked) async {
    await _db.into(_db.articleFeedback).insertOnConflictUpdate(
          ArticleFeedbackCompanion(
            articleId: Value(articleId),
            liked: Value(liked),
            disliked: const Value(false),
            updatedAt: Value(DateTime.now()),
          ),
        );
  }

  Future<void> setDislike(int articleId, bool disliked) async {
    await _db.into(_db.articleFeedback).insertOnConflictUpdate(
          ArticleFeedbackCompanion(
            articleId: Value(articleId),
            liked: const Value(false),
            disliked: Value(disliked),
            updatedAt: Value(DateTime.now()),
          ),
        );
  }

  Future<void> hideSource(String sourceId) async {
    await _db.into(_db.userPreferences).insertOnConflictUpdate(
          UserPreferencesCompanion.insert(
            key: 'hidden:$sourceId',
            value: 'true',
          ),
        );
  }

  Future<void> unhideSource(String sourceId) async {
    await _db.into(_db.userPreferences).insertOnConflictUpdate(
          UserPreferencesCompanion.insert(
            key: 'hidden:$sourceId',
            value: 'false',
          ),
        );
  }

  Future<List<FeedSource>> hiddenSources() async {
    final ids = await _db.hiddenSourceIds();
    if (ids.isEmpty) return [];
    return (_db.select(_db.feedSources)..where((s) => s.id.isIn(ids))).get();
  }
}