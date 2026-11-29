import 'dart:io' show HttpDate;

import 'package:drift/drift.dart';
import 'package:http/http.dart' as http;
import 'package:news_view/core/html_summary.dart';
import 'package:news_view/data/database/database.dart';
import 'package:xml/xml.dart';

/// RSS/Atom 抓取：单源失败不阻断整次刷新。
class RssRefreshResult {
  const RssRefreshResult({
    required this.sourcesTried,
    required this.sourcesOk,
    required this.articlesInserted,
    required this.errors,
  });

  final int sourcesTried;
  final int sourcesOk;
  final int articlesInserted;
  final List<String> errors;
}

class RssService {
  RssService(this._db, {http.Client? client}) : _client = client ?? http.Client();

  final AppDatabase _db;
  final http.Client _client;

  Future<RssRefreshResult> refreshAll({Duration timeout = const Duration(seconds: 25)}) async {
    final hidden = await _db.hiddenSourceIds();
    final sources = await _db.select(_db.feedSources).get();
    final active = sources.where((s) => !hidden.contains(s.id)).toList();

    var ok = 0;
    var inserted = 0;
    final errors = <String>[];

    for (final source in active) {
      try {
        final response = await _client
            .get(Uri.parse(source.url))
            .timeout(timeout);
        if (response.statusCode != 200) {
          errors.add('${source.id}: HTTP ${response.statusCode}');
          continue;
        }
        final body = response.body;
        if (body.trim().isEmpty || !body.contains('<')) {
          errors.add('${source.id}: 非 RSS 响应（可替换 URL）');
          continue;
        }
        final items = _parseFeedItems(body);
        var localInsert = 0;
        for (final item in items) {
          final guid = item.guid;
          if (guid.isEmpty) continue;
          final dup = await (_db.select(_db.articles)
                ..where(
                  (a) => a.guid.equals(guid) | a.link.equals(item.link),
                ))
              .getSingleOrNull();
          if (dup != null) continue;

          await _db.into(_db.articles).insert(
                ArticlesCompanion.insert(
                  sourceId: source.id,
                  guid: guid,
                  title: item.title,
                  link: item.link,
                  summary: Value(stripHtmlToSummary(item.description)),
                  category: source.category,
                  publishedAt: Value(item.publishedAt),
                ),
              );
          localInsert++;
        }
        inserted += localInsert;
        ok++;
      } catch (e) {
        errors.add('${source.id}: $e');
      }
    }

    await _db.into(_db.userPreferences).insertOnConflictUpdate(
          UserPreferencesCompanion.insert(
            key: 'last_refresh_at',
            value: DateTime.now().toUtc().toIso8601String(),
          ),
        );

    return RssRefreshResult(
      sourcesTried: active.length,
      sourcesOk: ok,
      articlesInserted: inserted,
      errors: errors,
    );
  }

  void dispose() => _client.close();
}

class _FeedItem {
  _FeedItem({
    required this.guid,
    required this.title,
    required this.link,
    required this.description,
    this.publishedAt,
  });

  final String guid;
  final String title;
  final String link;
  final String description;
  final DateTime? publishedAt;
}

List<_FeedItem> _parseFeedItems(String xmlBody) {
  final doc = XmlDocument.parse(xmlBody);
  final channel = doc.findAllElements('channel').firstOrNull;
  final items = <_FeedItem>[];

  if (channel != null) {
    for (final item in channel.findElements('item')) {
      items.add(_itemFromRss(item));
    }
    return items;
  }

  for (final entry in doc.findAllElements('entry')) {
    items.add(_itemFromAtom(entry));
  }
  return items;
}

_FeedItem _itemFromRss(XmlElement item) {
  String textOf(String name) =>
      item.getElement(name)?.innerText.trim() ?? '';
  final link = item.getElement('link')?.innerText.trim() ??
      item.findElements('link').firstOrNull?.getAttribute('href') ??
      '';
  final guid = textOf('guid').isNotEmpty ? textOf('guid') : link;
  return _FeedItem(
    guid: guid,
    title: textOf('title'),
    link: link,
    description: textOf('description').isNotEmpty
        ? textOf('description')
        : textOf('content:encoded'),
    publishedAt: _parseDate(textOf('pubDate')),
  );
}

_FeedItem _itemFromAtom(XmlElement entry) {
  String textOf(String name) =>
      entry.getElement(name)?.innerText.trim() ?? '';
  final link = entry.findElements('link').firstOrNull?.getAttribute('href') ?? '';
  final guid = entry.getElement('id')?.innerText.trim() ?? link;
  final updated = textOf('updated');
  final published = textOf('published');
  return _FeedItem(
    guid: guid,
    title: textOf('title'),
    link: link,
    description: textOf('summary').isNotEmpty
        ? textOf('summary')
        : textOf('content'),
    publishedAt: _parseDate(published.isNotEmpty ? published : updated),
  );
}

DateTime? _parseDate(String raw) {
  if (raw.isEmpty) return null;
  try {
    return HttpDate.parse(raw);
  } catch (_) {
    return DateTime.tryParse(raw);
  }
}