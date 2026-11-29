import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:news_view/core/news_category.dart';
import 'package:news_view/data/repositories/news_repository.dart';
import 'package:news_view/providers/app_providers.dart';

class FeedTabHost extends ConsumerStatefulWidget {
  const FeedTabHost({super.key, this.category});

  final String? category;

  @override
  ConsumerState<FeedTabHost> createState() => _FeedTabHostState();
}

class _FeedTabHostState extends ConsumerState<FeedTabHost> {
  var _refreshing = false;

  String get _title {
    if (widget.category == null) return '推荐时间线';
    final c = NewsCategory.fromKey(widget.category);
    return c?.labelZh ?? '资讯';
  }

  Future<void> _reload() async {
    setState(() => _refreshing = true);
    ref.invalidate(rankedFeedProvider(widget.category));
    await Future<void>.delayed(Duration.zero);
    if (mounted) setState(() => _refreshing = false);
  }

  Future<void> _pullRefresh() async {
    final rss = ref.read(rssServiceProvider);
    await rss.refreshAll();
    ref.invalidate(rankedFeedProvider(widget.category));
  }

  @override
  Widget build(BuildContext context) {
    final feed = ref.watch(rankedFeedProvider(widget.category));

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 8, 0),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  _title,
                  style: Theme.of(context).textTheme.titleLarge,
                ),
              ),
              IconButton(
                tooltip: '刷新 RSS',
                onPressed: _refreshing
                    ? null
                    : () async {
                        setState(() => _refreshing = true);
                        try {
                          await _pullRefresh();
                        } finally {
                          if (mounted) setState(() => _refreshing = false);
                        }
                      },
                icon: _refreshing
                    ? const SizedBox(
                        width: 20,
                        height: 20,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.refresh),
              ),
            ],
          ),
        ),
        Expanded(
          child: feed.when(
            data: (items) {
              if (items.isEmpty) {
                return Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Text(
                      '暂无条目。请在设置中「立即刷新」拉取 RSS。',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodyLarge,
                    ),
                  ),
                );
              }
              return RefreshIndicator(
                onRefresh: _pullRefresh,
                child: ListView.separated(
                  physics: const AlwaysScrollableScrollPhysics(),
                  itemCount: items.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (context, index) {
                    final row = items[index];
                    final a = row.article;
                    final date = a.publishedAt ?? a.fetchedAt;
                    final dateStr = DateFormat.yMMMd().add_Hm().format(date);
                    return ListTile(
                      title: Text(a.title),
                      subtitle: Text(
                        '${row.sourceTitle} · $dateStr\n${a.summary}',
                        maxLines: 3,
                        overflow: TextOverflow.ellipsis,
                      ),
                      isThreeLine: true,
                      trailing: row.feedback?.liked == true
                          ? const Text('💗')
                          : null,
                      onTap: () => context.push('/article/${a.id}'),
                    );
                  },
                ),
              );
            },
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (e, _) => Center(child: Text('加载失败: $e')),
          ),
        ),
      ],
    );
  }

  @override
  void didUpdateWidget(covariant FeedTabHost oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.category != widget.category) {
      _reload();
    }
  }
}

final rankedFeedProvider = FutureProvider.family
    .autoDispose<List<RankedArticle>, String?>((ref, category) async {
  await ref.watch(bootstrapProvider.future);
  final repo = ref.watch(newsRepositoryProvider);
  final ctx = await repo.defaultRankingContext();
  return repo.rankedArticles(category: category, ctx: ctx);
});