import 'package:drift/drift.dart';
import 'package:news_view/data/database/database.dart';

class NoteWithArticle {
  NoteWithArticle({required this.note, required this.articleTitle});

  final Note note;
  final String articleTitle;
}

class NoteRepository {
  NoteRepository(this._db);

  final AppDatabase _db;

  Future<List<Note>> notesForArticle(int articleId) {
    return (_db.select(_db.notes)
          ..where((n) => n.articleId.equals(articleId))
          ..orderBy([(n) => OrderingTerm.desc(n.updatedAt)]))
        .get();
  }

  Future<List<NoteWithArticle>> searchNotes(String query) async {
    final keyword = query.trim();
    if (keyword.isEmpty) {
      final notes = await (_db.select(_db.notes)
            ..orderBy([(n) => OrderingTerm.desc(n.updatedAt)]))
          .get();
      return _attachTitles(notes);
    }
    final notes = await _db.searchNotes(keyword);
    return _attachTitles(notes);
  }

  Future<List<NoteWithArticle>> _attachTitles(List<Note> notes) async {
    final result = <NoteWithArticle>[];
    for (final n in notes) {
      final article = await (_db.select(_db.articles)
            ..where((a) => a.id.equals(n.articleId)))
          .getSingleOrNull();
      result.add(
        NoteWithArticle(
          note: n,
          articleTitle: article?.title ?? '（文章已删除）',
        ),
      );
    }
    return result;
  }

  Future<int> upsertNote({
    int? noteId,
    required int articleId,
    required String body,
  }) async {
    if (noteId != null) {
      await (_db.update(_db.notes)..where((n) => n.id.equals(noteId))).write(
            NotesCompanion(
              bodyMarkdown: Value(body),
              updatedAt: Value(DateTime.now()),
            ),
          );
      return noteId;
    }
    return _db.into(_db.notes).insert(
          NotesCompanion.insert(
            articleId: articleId,
            bodyMarkdown: body,
          ),
        );
  }

  Future<void> deleteNote(int noteId) async {
    await (_db.delete(_db.notes)..where((n) => n.id.equals(noteId))).go();
  }
}