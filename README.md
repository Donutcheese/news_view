# News view

跨平台（iOS / Windows / Linux）轻量资讯客户端：**纯本地优先（方案 A）**，以 Drift/SQLite 为唯一数据真源，聚合三个领域的 RSS，支持 💗/不喜欢驱动的可解释排序与 Markdown 笔记库。

## 功能概览

| 模块 | 说明 |
|------|------|
| Drift 五表 | `FeedSources`、`Articles`、`ArticleFeedback`、`Notes`、`UserPreferences` |
| 资讯源 | 内置 `assets/data/sources.json`（AI Agent / 电气继保 / 国际政治各 3 源） |
| RSS 刷新 | 设置页「立即刷新」或资讯页刷新按钮；单源失败不阻断 |
| Tab UI | 推荐 / AI / 继保 / 国际 / 笔记库 + 设置 |
| 排序 | `lib/data/services/ranking.dart` 可解释加权 |
| 反馈 | 详情页 💗、不喜欢、隐藏来源（设置可恢复） |
| 笔记 | 详情页 Markdown 批注；笔记库 Tab + LIKE 检索 |

## 环境

- Flutter stable 3.x（Dart 3.5+）
- Windows：Visual Studio 2022 +「使用 C++ 的桌面开发」
- iOS/macOS：Xcode

## 运行

```bash
flutter pub get
dart run build_runner build --delete-conflicting-outputs
flutter run -d windows   # 或 linux / ios
```

首次启动会迁移 `sources.json` 中**新 id** 到 SQLite。请在 **设置 → 立即刷新** 拉取 RSS（MVP 无后台定时任务）。

## 配置资讯源

编辑 `assets/data/sources.json` 字段：`id`、`title`、`url`、`domain`、`language`、`category`（`aiAgent` \| `powerProtection` \| `worldPolitics`）。

> **IEEE Spectrum** 等占位 URL 若返回 HTML 而非 RSS，请在 JSON 中替换为有效 feed 地址。

## 质量检查

```bash
flutter analyze
flutter test
```

## 已知限制

- 无账号、无云同步（数据在本地 `news_view` SQLite）
- 摘要为规则 strip HTML，无 LLM
- OPML 导入列为后续版本

## 许可证

Apache-2.0（见 `LICENSE`）。