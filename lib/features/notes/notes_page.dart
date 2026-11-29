import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:news_view/data/repositories/note_repository.dart';
import 'package:news_view/providers/app_providers.dart';

class NotesTabHost extends ConsumerStatefulWidget {
  const NotesTabHost({super.key});

  @override
  ConsumerState<NotesTabHost> createState() => _NotesTabHostState();
}

class _NotesTabHostState extends ConsumerState<NotesTabHost> {
  final _search = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final notes = ref.watch(notesSearchProvider(_query));

    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.all(12),
          child: TextField(
            controller: _search,
            decoration: InputDecoration(
              prefixIcon: const Icon(Icons.search),
              hintText: '全文检索笔记（SQLite LIKE）',
              suffixIcon: IconButton(
                icon: const Icon(Icons.clear),
                onPressed: () {
                  _search.clear();
                  setState(() => _query = '');
                },
              ),
              border: const OutlineInputBorder(),
            ),
            onSubmitted: (v) => setState(() => _query = v),
          ),
        ),
        Expanded(
          child: notes.when(
            data: (rows) {
              if (rows.isEmpty) {
                return const Center(child: Text('暂无笔记，可在文章详情中添加 Markdown 批注。'));
              }
              return ListView.separated(
                itemCount: rows.length,
                separatorBuilder: (_, __) => const Divider(height: 1),
                itemBuilder: (context, index) {
                  final row = rows[index];
                  return ListTile(
                    title: Text(row.articleTitle),
                    subtitle: MarkdownBody(
                      data: row.note.bodyMarkdown,
                      shrinkWrap: true,
                    ),
                    isThreeLine: true,
                  );
                },
              );
            },
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text('检索失败: $e')),
          ),
        ),
      ],
    );
  }
}

final notesSearchProvider =
    FutureProvider.family<List<NoteWithArticle>, String>((ref, query) async {
  await ref.watch(bootstrapProvider.future);
  final repo = ref.watch(noteRepositoryProvider);
  return repo.searchNotes(query);
});