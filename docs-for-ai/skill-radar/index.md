# docs-for-ai/skill-radar

每周自动扫一遍 skill / 插件 / MCP 市场，产出一份「link + 说明」的榜单。对应成稿：`docs/ai-market/skill-radar.md` / `.html`。

## 资料索引

- `index.md` — 本文件：要干什么、源怎么选、怎么跑
- `background.md` — 为什么是这几个源（2026-11-29 的各家可用性实测）+ 决策 log
- `task.md` — **DSH 自动化任务规格**（名称 / 指令 / RRULE / 执行位置 / 存储位置）+ 换机器怎么重建
- `status.md` — 当前状态、待办、已知坑
- `scripts/scan.mjs` — 采集 + 渲染脚本（零依赖，Node ≥ 18）
- `state/seen.json` — 去重状态：判断"本周新增"就靠它
- `state/last-scan.json` — 上次抓取的全部原始条目（`--render` 用）
- `state/picks.md` — 人工/AI 写的「本周值得看」，渲染时插到最前面
- `../../docs/ai-market/archive/<date>.md` — 每周快照

## 怎么跑

三种入口，跑的是同一套脚本：

```bash
# 完整抓取 + 生成（约 100 秒）
node docs-for-ai/skill-radar/scripts/scan.mjs

# 只重新渲染（改了 picks.md 之后用，不联网）
node docs-for-ai/skill-radar/scripts/scan.mjs --render
```

- **自动**：DSH 自动化任务「每周一扫 skills / 插件 / MCP 市场并生成榜单」，每周一 09:00 触发，规格见 `task.md`。
- **手动**：在任何会话里说「跑雷达 / 看看这周有什么 skill」，会命中项目级 skill `.dsh/skills/skill-radar/SKILL.md`（DSH 从 `<repo>/.dsh/skills/` 自动发现，改完不用重启）。
- **命令行**：上面两条，最直接。

## 六个源

| key | 源 | 拿到什么 | 热度信号 |
| --- | --- | --- | --- |
| `official` | `anthropics/skills` 仓库 | 每个 SKILL.md 的 frontmatter description | 官方标 |
| `skillsSh` | `skills.sh/api/search` | 48 个热门 skill（名字/仓库/安装量） | 安装量 |
| `awesome` | `travisvn/awesome-claude-skills` | 人工策展的说明 | 无（策展即质量） |
| `ghNew` | GitHub search `topic:claude-skills` | 近 30 天有推送的新仓库 + 仓库描述 | star |
| `dsh` | npm `keywords:dsh-plugin` 等 | DSH 社区插件（已排除 `@deepseek-ai/*` 内核包） | 周下载量 |
| `mcp` | MCP 官方 registry（`updated_since`） | 本周新增/更新的 MCP server + 远程地址 | 有无开源仓库 |

## 产物约定

- `docs/ai-market/skill-radar.md` 是 LLM 源，`.html` 是阅读版，两者由同一个 `payload` 渲染，不手工改。
- `.html` 是自包含单页（无外部依赖），带搜索框 +「只看本周新增」开关。
- 每周还会写一份 `archive/<date>.md` 快照，方便回头对比。

## 何时看哪个

- 想加/换源、调排序 → `scan.mjs` 顶部的 `SECTIONS` 和各 `scanXxx()` 函数
- 想改报告版式 → `renderHtml()` 里的 CSS / `renderMd()` 的表格
- 想知道为什么不用 skillsmp / claudeskills.directory → `background.md`
- 想知道上周新增了什么 → `state/seen.json` 的 `first` 字段（按日期 grep）
