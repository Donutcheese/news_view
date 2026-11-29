import 'package:drift/drift.dart';

/// 表 1：RSS 资讯源（由 sources.json 种子化）。
class FeedSources extends Table {
  TextColumn get id => text()();
  TextColumn get title => text()();
  TextColumn get url => text()();
  TextColumn get domain => text()();
  TextColumn get language => text().withDefault(const Constant('en'))();
  TextColumn get category => text()();
  DateTimeColumn get createdAt => dateTime().withDefault(currentDateAndTime)();

  @override
  Set<Column<Object>> get primaryKey => {id};
}

/// 表 2：已抓取文章（按 guid 去重）。
class Articles extends Table {
  IntColumn get id => integer().autoIncrement()();
  TextColumn get sourceId => text().references(FeedSources, #id)();
  TextColumn get guid => text()();
  TextColumn get title => text()();
  TextColumn get link => text()();
  TextColumn get summary => text().withDefault(const Constant(''))();
  TextColumn get category => text()();
  DateTimeColumn get publishedAt => dateTime().nullable()();
  DateTimeColumn get fetchedAt => dateTime().withDefault(currentDateAndTime)();
}

/// 表 3：用户对单篇文章的 💗 / 不喜欢。
class ArticleFeedback extends Table {
  IntColumn get articleId => integer().references(Articles, #id)();
  BoolColumn get liked => boolean().withDefault(const Constant(false))();
  BoolColumn get disliked => boolean().withDefault(const Constant(false))();
  DateTimeColumn get updatedAt => dateTime().withDefault(currentDateAndTime)();

  @override
  Set<Column<Object>> get primaryKey => {articleId};
}

/// 表 4：Markdown 批注笔记。
class Notes extends Table {
  IntColumn get id => integer().autoIncrement()();
  IntColumn get articleId => integer().references(Articles, #id)();
  TextColumn get bodyMarkdown => text()();
  DateTimeColumn get createdAt => dateTime().withDefault(currentDateAndTime)();
  DateTimeColumn get updatedAt => dateTime().withDefault(currentDateAndTime)();
}

/// 表 5：隐藏来源 + 领域权重等偏好（key-value）。
class UserPreferences extends Table {
  TextColumn get key => text()();
  TextColumn get value => text()();
  DateTimeColumn get updatedAt => dateTime().withDefault(currentDateAndTime)();

  @override
  Set<Column<Object>> get primaryKey => {key};
}