/// 三个关注领域，与 `sources.json` 中 `category` 字段一致。
enum NewsCategory {
  aiAgent,
  powerProtection,
  worldPolitics;

  String get storageKey => name;

  String get labelZh {
    switch (this) {
      case NewsCategory.aiAgent:
        return 'AI Agent';
      case NewsCategory.powerProtection:
        return '电气 · 继保';
      case NewsCategory.worldPolitics:
        return '国际政治';
    }
  }

  static NewsCategory? fromKey(String? key) {
    if (key == null) return null;
    for (final c in NewsCategory.values) {
      if (c.name == key) return c;
    }
    return null;
  }
}