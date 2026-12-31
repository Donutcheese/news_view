# News view

轻量资讯客户端（React + Vite + Express）：从原 Flutter 项目重写而来，保留本地优先架构、RSS/Atom 聚合、喜欢/不喜欢驱动的可解释排序以及 Markdown 笔记库。

## 功能概览

| 模块 | 说明 |
|------|------|
| 本地存储 | `localStorage` 持久化 5 张数据模型（`FeedSources`、`Articles`、`ArticleFeedback`、`Notes`、`UserPreferences`） |
| 资讯源 | 内置 `src/data/sources.json`（保留原 `assets/data/sources.json`，覆盖 AI Agent / 电气继保 / 国际政治各 3 源） |
| RSS 刷新 | 服务端 `/api/rss` 代理（仅允许已配置来源 URL）；单源失败不阻断整体刷新 |
| 导航视图 | 推荐 / AI / 继保 / 国际 / 笔记库 + 设置 |
| 可解释排序 | `src/services/ranking.ts`：领域权重 + 来源信任 + 36 小时半衰期时效衰减 + 喜欢/不喜欢加减分 |
| 反馈控制 | 详情页支持喜欢、不喜欢与隐藏来源（设置页可恢复） |
| 笔记库 | 详情页添加 Markdown 批注；笔记库支持实时关键词子串检索 |

## 本地运行

```bash
npm install
npm run dev
```

开发服务监听 `http://0.0.0.0:3000`。

## 构建与检查

```bash
npm run lint
npm run build
```

## 已知限制

- 无账号、无云同步，数据存储在浏览器 `localStorage` 中（清理浏览器数据会丢失）
- 摘要为规则去除 HTML 标签并截断，无 LLM
- RSS 刷新仅允许 `sources.json` 中的预设订阅地址
- 不支持 OPML 导入与后台定时抓取