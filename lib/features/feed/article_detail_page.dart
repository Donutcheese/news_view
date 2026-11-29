import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_markdown/flutter_markdown.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:news_view/data/database/database.dart';
import 'package:news_view/features/feed/feed_page.dart';
import 'package:news_view/features/notes/notes_page.dart';
import 'package:news_view/providers/app_providers.dart';

class ArticleDetailPage extends ConsumerWidget {
  const ArticleDetailPage({super.key, required this.articleId});

  final int articleId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final articleAsync = ref.watch(articleProvider(articleId));
    final notesAsync = ref.watch(articleNotesProvider(articleId));

    return Scaffold(
      appBar: AppBar(title: const Text('阅读')),
      body: articleAsync.when(
        data: (article) {
          if (article == null) {
            return const Center(child: Text('文章不存在'));
          }
          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Text(article.title, style: Theme.of(context).textTheme.headlineSmall),
              const SizedBox(height: 8),
              Text(article.summary, style: Theme.of(context).textTheme.bodyLarge),
              const SizedBox(height: 12),
              Wrap(
                spacing: 8,
                children: [
                  FilledButton.icon(
                    onPressed: () => _openLink(article.link),
                    icon: const Icon(Icons.open_in_new),
                    label: const Text('原文'),
                  ),
                  _FeedbackBar(articleId: articleId, sourceId: article.sourceId),
                ],
              ),
              const Divider(height: 32),
              Text('批注（Markdown）', style: Theme.of(context).textTheme.titleMedium),
              const SizedBox(height: 8),
              _NoteEditor(articleId: articleId),
              const SizedBox(height: 16),
              notesAsync.when(
                data: (notes) {
                  if (notes.isEmpty) {
                    return const Text('尚无笔记');
                  }
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: notes
                        .map(
                          (n) => Card(
                            child: Padding(
                              padding: const EdgeInsets.all(12),
                              child: MarkdownBody(data: n.bodyMarkdown),
                            ),
                          ),
                        )
                        .toList(),
                  );
                },
                loading: () => const LinearProgressIndicator(),
                error: (e, _) => Text('笔记加载失败: $e'),
              ),
            ],
          );
        },
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(child: Text('错误: $e')),
      ),
    );
  }

  Future<void> _openLink(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null) return;
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }
}

class _FeedbackBar extends ConsumerWidget {
  const _FeedbackBar({required this.articleId, required this.sourceId});

  final int articleId;
  final String sourceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final fb = ref.watch(articleFeedbackProvider(articleId));
    final liked = fb.valueOrNull?.liked ?? false;
    final disliked = fb.valueOrNull?.disliked ?? false;
    final repo = ref.read(newsRepositoryProvider);

    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        FilterChip(
          label: const Text('💗'),
          selected: liked,
          onSelected: (_) async {
            await repo.setLike(articleId, !liked);
            ref.invalidate(articleFeedbackProvider(articleId));
            ref.invalidate(rankedFeedProvider(null));
          },
        ),
        FilterChip(
          label: const Text('不喜欢'),
          selected: disliked,
          onSelected: (_) async {
            await repo.setDislike(articleId, !disliked);
            ref.invalidate(articleFeedbackProvider(articleId));
            ref.invalidate(rankedFeedProvider(null));
          },
        ),
        TextButton(
          onPressed: () async {
            final ok = await showDialog<bool>(
              context: context,
              builder: (ctx) => AlertDialog(
                title: const Text('隐藏来源'),
                content: const Text('隐藏后该源不再参与刷新列表，可在设置中恢复。'),
                actions: [
                  TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('取消')),
                  FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('隐藏')),
                ],
              ),
            );
            if (ok == true) {
              await repo.hideSource(sourceId);
              if (context.mounted) Navigator.of(context).pop();
            }
          },
          child: const Text('隐藏来源'),
        ),
      ],
    );
  }
}

class _NoteEditor extends ConsumerStatefulWidget {
  const _NoteEditor({required this.articleId});

  final int articleId;

  @override
  ConsumerState<_NoteEditor> createState() => _NoteEditorState();
}

class _NoteEditorState extends ConsumerState<_NoteEditor> {
  final _controller = TextEditingController();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final notes = ref.read(noteRepositoryProvider);
    return Column(
      children: [
        TextField(
          controller: _controller,
          minLines: 3,
          maxLines: 8,
          decoration: const InputDecoration(
            hintText: '支持 Markdown，例如 **重点** 与列表',
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 8),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton(
            onPressed: () async {
              final text = _controller.text.trim();
              if (text.isEmpty) return;
              await notes.upsertNote(articleId: widget.articleId, body: text);
              _controller.clear();
              ref.invalidate(articleNotesProvider(widget.articleId));
              ref.invalidate(notesSearchProvider(''));
            },
            child: const Text('保存笔记'),
          ),
        ),
      ],
    );
  }
}

final articleProvider =
    FutureProvider.family<Article?, int>((ref, id) async {
  final db = ref.watch(databaseProvider);
  return (db.select(db.articles)..where((a) => a.id.equals(id))).getSingleOrNull();
});

final articleFeedbackProvider =
    FutureProvider.family<ArticleFeedbackData?, int>((ref, id) async {
  final db = ref.watch(databaseProvider);
  return (db.select(db.articleFeedback)
        ..where((f) => f.articleId.equals(id)))
      .getSingleOrNull();
});

final articleNotesProvider =
    FutureProvider.family<List<Note>, int>((ref, id) async {
  final repo = ref.watch(noteRepositoryProvider);
  return repo.notesForArticle(id);
});