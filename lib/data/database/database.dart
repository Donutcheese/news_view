import 'package:drift/drift.dart';
import 'package:drift_flutter/drift_flutter.dart';

import 'tables.dart';

part 'database.g.dart';

@DriftDatabase(tables: [
  FeedSources,
  Articles,
  ArticleFeedback,
  Notes,
  UserPreferences,
])
class AppDatabase extends _$AppDatabase {
  AppDatabase([QueryExecutor? executor])
      : super(executor ?? driftDatabase(name: 'news_view'));

  @override
  int get schemaVersion => 1;

  Future<List<Note>> searchNotes(String keyword) {
    final pattern = '%$keyword%';
    return (select(notes)
          ..where((n) => n.bodyMarkdown.like(pattern))
          ..orderBy([(n) => OrderingTerm.desc(n.updatedAt)]))
        .get();
  }

  Future<bool> isSourceHidden(String sourceId) async {
    final row = await (select(userPreferences)
          ..where((p) => p.key.equals('hidden:$sourceId')))
        .getSingleOrNull();
    return row?.value == 'true';
  }

  Future<List<String>> hiddenSourceIds() async {
    final rows = await (select(userPreferences)
          ..where((p) => p.key.like('hidden:%')))
        .get();
    return rows
        .where((r) => r.value == 'true')
        .map((r) => r.key.substring('hidden:'.length))
        .toList();
  }
}