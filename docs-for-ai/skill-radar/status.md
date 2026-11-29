# status.md — skill-radar

## 当前状态（2026-11-29）

**已上线，每周自动跑。**

- 脚本：`scripts/scan.mjs`，6 个源全部跑通，一次约 100 秒。
- 首期报告：`docs/ai-market/skill-radar.md` / `.html`（210 条，含 6 条「本周值得看」）。
- 去重状态：`state/seen.json` 已建立（210 条），第二周起「本周新增」只列真正新出现的。
- 定时任务：已注册进 DSH「自动化任务」（id `schedule-931e3f88…`），每周一 09:00 Asia/Shanghai，执行位置「新建对话并复用」，工作区 ai-all。规格见 `task.md`。
- 复用入口：项目级 skill `.dsh/skills/skill-radar/SKILL.md`（DSH 从 `<repo>/.dsh/skills/` 自动发现，已确认热加载进目录）。

## 验证记录

- 首跑：210 条，6 个源全 ✅。
- 复跑：`新增 0` —— 去重逻辑按 id 判定正常。
- 搜索框：输入 `browser` 命中 4 行、隐藏空 section，正常。
- 渲染：`--render` 不联网、只重渲染，`picks.md` 改完用它。
- 链接抽检：45 个 skills.sh 链接全部 200；official / ghNew 的 GitHub 链接正常（npmjs 对 curl 返回 403 是反爬，浏览器可开）。
- 时间显示：早期版本用 UTC 时间，已改成 `Asia/Shanghai`（`localDateTime()`），否则周一早上跑会显示成前一天深夜。

## 下一步（可选）

- [ ] 加第二个策展源（`hesreallyhim/awesome-claude-code` 的 skills 段格式不统一，需要单独适配）
- [ ] MCP 段现在有 60 条、约 2/3 是商业 SaaS；如果嫌吵，可以只保留 `stdio / repo`（开源）那 17 条
- [ ] 给 npm 段加"是否兼容当前 dsh 版本"的检查（读包里的 `peerDependencies`）
- [ ] 报告积累 4 期后，做一次横向对比：哪些条目连续上榜、哪些一周就消失

## 已知坑

- `skills.sh` 详情页必须逐个抓才能拿到 description（搜索接口不返回），48 条并行 8 路约 10 秒；改并发数注意别被限流。
- GitHub 未带 token 时 search API 是 10 次/分、REST 60 次/小时；脚本一次只用 3 个 REST/search 请求，留了余量。要更稳就 `export GITHUB_TOKEN=...`。
- MCP registry 的 `updated_since` 会因重新发布而重复命中，已按 server name 去重只留最新版本。
- `@deepseek-ai/*` 是内核包，必须在 npm 段排除，否则周下载量上百万的内部包会把社区插件全部压到后面。
- skills.sh 的详情页 URL 有两种形态：3 段 id（`owner/repo/skill`）走 `/owner/repo/skill`，2 段 id（source 是域名，如 `uizze.sh/ui-taste`）要走 `/skills/<source>/<skill>`；脚本两种都试，都打不开的条目直接丢弃（不放 404 链接）。
