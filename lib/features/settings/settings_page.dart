import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:news_view/core/news_category.dart';
import 'package:news_view/features/feed/feed_page.dart';
import 'package:news_view/data/database/database.dart';
import 'package:news_view/providers/app_providers.dart';

class SettingsPage extends ConsumerStatefulWidget {
  const SettingsPage({super.key});

  @override
  ConsumerState<SettingsPage> createState() => _SettingsPageState();
}

class _SettingsPageState extends ConsumerState<SettingsPage> {
  var _refreshing = false;
  String? _lastRefresh;
  String? _lastResult;

  @override
  Widget build(BuildContext context) {
    final hidden = ref.watch(hiddenSourcesProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('设置')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text('数据与刷新', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          FilledButton.icon(
            onPressed: _refreshing
                ? null
                : () async {
                    setState(() {
                      _refreshing = true;
                      _lastResult = null;
                    });
                    try {
                      final rss = ref.read(rssServiceProvider);
                      final result = await rss.refreshAll();
                      setState(() {
                        _lastRefresh = DateTime.now().toIso8601String();
                        _lastResult =
                            '源 ${result.sourcesOk}/${result.sourcesTried}，新增 ${result.articlesInserted} 条';
                        if (result.errors.isNotEmpty) {
                          _lastResult =
                              '$_lastResult\n失败: ${result.errors.take(3).join('; ')}';
                        }
                      });
                      ref.invalidate(rankedFeedProvider(null));
                    } finally {
                      if (mounted) setState(() => _refreshing = false);
                    }
                  },
            icon: _refreshing
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.cloud_download_outlined),
            label: const Text('立即刷新 RSS'),
          ),
          if (_lastRefresh != null) ...[
            const SizedBox(height: 8),
            Text('上次刷新: $_lastRefresh'),
            if (_lastResult != null) Text(_lastResult!),
          ],
          const Divider(height: 32),
          Text('领域权重（可解释排序）', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          ...NewsCategory.values.map((c) => _DomainWeightTile(category: c)),
          const Divider(height: 32),
          Text('已隐藏的来源', style: Theme.of(context).textTheme.titleMedium),
          hidden.when(
            data: (sources) {
              if (sources.isEmpty) {
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: 8),
                  child: Text('无隐藏来源'),
                );
              }
              return Column(
                children: sources
                    .map(
                      (s) => ListTile(
                        title: Text(s.title),
                        subtitle: Text(s.domain),
                        trailing: TextButton(
                          child: const Text('恢复'),
                          onPressed: () async {
                            await ref
                                .read(newsRepositoryProvider)
                                .unhideSource(s.id);
                            ref.invalidate(hiddenSourcesProvider);
                          },
                        ),
                      ),
                    )
                    .toList(),
              );
            },
            loading: () => const LinearProgressIndicator(),
            error: (e, _) => Text('加载失败: $e'),
          ),
        ],
      ),
    );
  }
}

class _DomainWeightTile extends ConsumerWidget {
  const _DomainWeightTile({required this.category});

  final NewsCategory category;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final key = 'domain_weight:${category.name}';
    final db = ref.watch(databaseProvider);

    return FutureBuilder(
      future: (db.select(db.userPreferences)..where((p) => p.key.equals(key)))
          .getSingleOrNull(),
      builder: (context, snapshot) {
        final current = double.tryParse(snapshot.data?.value ?? '') ?? 1.0;
        return ListTile(
          title: Text(category.labelZh),
          subtitle: Slider(
            min: 0.5,
            max: 3,
            divisions: 10,
            label: current.toStringAsFixed(1),
            value: current.clamp(0.5, 3),
            onChanged: (v) async {
              await db.into(db.userPreferences).insertOnConflictUpdate(
                    UserPreferencesCompanion.insert(
                      key: key,
                      value: v.toStringAsFixed(1),
                    ),
                  );
              ref.invalidate(rankedFeedProvider(null));
              // ignore: use_build_context_synchronously
              (context as Element).markNeedsBuild();
            },
          ),
        );
      },
    );
  }
}

final hiddenSourcesProvider = FutureProvider.autoDispose((ref) async {
  final repo = ref.watch(newsRepositoryProvider);
  return repo.hiddenSources();
});