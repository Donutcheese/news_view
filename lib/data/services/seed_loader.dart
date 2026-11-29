import 'dart:convert';

import 'package:drift/drift.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:news_view/data/database/database.dart';
import 'package:news_view/data/models/source_seed.dart';

/// 从 assets 加载 sources.json，仅插入数据库中不存在的新 id。
Future<int> migrateSourcesFromAssets(AppDatabase db) async {
  final raw = await rootBundle.loadString('assets/data/sources.json');
  final list = (jsonDecode(raw) as List<dynamic>)
      .map((e) => SourceSeed.fromJson(e as Map<String, dynamic>))
      .toList();

  var inserted = 0;
  for (final seed in list) {
    final exists = await (db.select(db.feedSources)
          ..where((s) => s.id.equals(seed.id)))
        .getSingleOrNull();
    if (exists != null) continue;

    await db.into(db.feedSources).insert(
          FeedSourcesCompanion.insert(
            id: seed.id,
            title: seed.title,
            url: seed.url,
            domain: seed.domain,
            language: Value(seed.language),
            category: seed.category,
          ),
        );
    inserted++;
  }
  return inserted;
}