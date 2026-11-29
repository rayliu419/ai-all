# background.md — skill-radar

## 需求（2026-11-29）

用户原话：想要一个自动任务，去各种应用市场爬取、分析好用的 skills 或 DeepSeek 插件，每次启动时生成一个列表：`网站 link | 插件或 skill 说明`。

确认过的约束：

- 频率：**每周一次**
- 产出：**HTML 报告页**（另出 md 版做 LLM 源）
- 范围：Claude Skills 市场 + DeepSeek/DSH 插件 + MCP servers（中文社区如扣子/Dify 不上）

## 各源可用性实测（2026-11-29，curl 直连）

| 源 | 结果 | 结论 |
| --- | --- | --- |
| `registry.modelcontextprotocol.io/v0/servers` | 200，JSON，支持 `updated_since` / `cursor` / `limit=100` | ✅ 主源，能精确拿"本周新增/更新" |
| `skills.sh/api/search?q=` | 200，JSON，返回 id/source/name/**installs** | ✅ 主源；详情页 `<meta og:description>` 就是 SKILL.md 的 description |
| `skills.sh/api/v1/skills` | 401（要 key） | ❌ 不用 |
| npm `/-/v1/search?text=keywords:dsh-plugin` | 200，带 weekly/monthly downloads | ✅ 主源，DSH 插件生态事实上都在 npm 上 |
| `api.github.com/search/repositories?q=topic:claude-skills` | 200（未带 token，10 次/分） | ✅ 够用，每次只发 3 个 GitHub API 请求 |
| `raw.githubusercontent.com` | 200，**不占 API 限额** | ✅ 官方 skills 的 SKILL.md 靠它逐个拿 |
| `skillsmp.com` | **403**（Cloudflare challenge） | ❌ 抓不到，放弃 |
| `claudeskills.directory` | 200 但内容是 Namecheap 停放页 | ❌ 域名已死 |
| `smithery.ai` 页面 | 200 | 未采用：与 MCP registry 重复，且无公开稳定 JSON |
| `dsh` 的 `plugin_market` | 需要用户自己配置 index URL，**没有默认全局目录** | ❌ 不能当市场源 |

## 决策 log

- **2026-11-29**：定下 6 个源（official / skillsSh / awesome / ghNew / dsh / mcp）。
  - Claude Skills 侧用 skills.sh 提供"热度"（安装量），用官方仓库和 awesome 列表提供"说明质量"，两者互补。
  - DSH 插件侧只认 npm —— `dsh plugin add` 本身就是 pnpm 转发，npm 就是它的市场。
  - MCP 侧只取 registry 的 `updated_since` 增量，不做全量榜（registry 没有下载量，全量排不出"好用"）。
- **2026-11-29**：`@deepseek-ai/*` 全量排除。这些是 harness 自己的内部包（`dsh-llm` 周下载 110 万），混进插件榜会把真正的社区插件全压下去。
- **2026-11-29**：md 和 html 由同一个 payload 渲染，不让 AI 手改 html —— 否则 weekly 任务没法稳定复现。
- **2026-11-29**：`state/picks.md` 作为人工/AI 的「本周值得看」插槽，写了就插到报告最前面，没写就跳过。这样"分析"这一步留给模型，排版仍归脚本。

## 被否掉的方案

- **纯 cron / launchd 跑脚本**：不用 LLM，最省钱最稳，但用户要的是"分析好用的"，纯脚本只能排序不能判断。折中：脚本采集 + 排序，模型只做点评。
- **skillsmp 爬虫**：Cloudflare 挡死；且它是聚合站，数据源头还是 GitHub。
- **每次全量重扫所有源**：MCP registry 全量有上万条，`updated_since` 增量才现实。
