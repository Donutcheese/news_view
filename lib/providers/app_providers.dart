import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:news_view/data/database/database.dart';
import 'package:news_view/data/repositories/news_repository.dart';
import 'package:news_view/data/repositories/note_repository.dart';
import 'package:news_view/data/services/rss_service.dart';
import 'package:news_view/data/services/seed_loader.dart';

final databaseProvider = Provider<AppDatabase>((ref) {
  final db = AppDatabase();
  ref.onDispose(() => db.close());
  return db;
});

final newsRepositoryProvider = Provider<NewsRepository>((ref) {
  return NewsRepository(ref.watch(databaseProvider));
});

final noteRepositoryProvider = Provider<NoteRepository>((ref) {
  return NoteRepository(ref.watch(databaseProvider));
});

final rssServiceProvider = Provider<RssService>((ref) {
  final svc = RssService(ref.watch(databaseProvider));
  ref.onDispose(svc.dispose);
  return svc;
});

final bootstrapProvider = FutureProvider<void>((ref) async {
  final db = ref.watch(databaseProvider);
  await migrateSourcesFromAssets(db);
});