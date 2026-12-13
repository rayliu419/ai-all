# status.md — skill-radar

## 当前状态（2026-12-07）

**已上线，每周自动跑。**

- 脚本：`scripts/scan.mjs`，6 个源全部跑通（现在的实际耗时约 27–35 分钟，已经不是 100 秒，见「已知坑」）。
- 第三期（12-07）：210 条，**新增 69**（mcp 60 / dsh 8 / ghNew 1），6 个源全 ✅，报告 + 快照已生成。
- 第二期（11-30）：210 条，**新增 38**（mcp 34 / skillsSh 3 / dsh 1），6 个源全 ✅，报告 + 快照已生成。
- 首期报告：`docs/ai-market/skill-radar.md` / `.html`（210 条，含 6 条「本周值得看」）。
- 去重状态：`state/seen.json` 已建立（210 条），第二周起「本周新增」只列真正新出现的。
- 定时任务：已注册进 DSH「自动化任务」（id `schedule-931e3f88…`），每周一 09:00 Asia/Shanghai，执行位置「新建对话并复用」，工作区 ai-all。规格见 `task.md`。
- 复用入口：项目级 skill `.dsh/skills/skill-radar/SKILL.md`（DSH 从 `<repo>/.dsh/skills/` 自动发现，已确认热加载进目录）。

## 验证记录

- 首跑：210 条，6 个源全 ✅。
- 复跑：`新增 0` —— 去重逻辑按 id 判定正常。
- 第二期（11-30）：210 条，新增 38；`seen.json` 由 210 → 248 条，没有出现「全量重标新增」。
- 第三期（12-07）：210 条，新增 69；`seen.json` 248 → 293 条。单实例跑仍是 ~27 分钟，说明慢不是并发造成的（见「已知坑」）。ghNew 只捞到 1 条新仓库，说明 topic 池子这两周没怎么动。
- 注意 MCP 段「新增 60 = 全量」：registry 按 `updated_since` 窗口取值，上一期那 60 条这周已滑出窗口，所以整段都算新；不代表 60 个都是新面孔。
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

- **skills.sh 变慢是系统性的**（11-30 与 12-07 两期都踩到）：单实例跑也要 ~27 分钟，`api/search` 大量 429、`get()` 的 3 次退避重试把 100 秒的扫描拖成半小时。教训：一次只跑一个实例（并发只会更糟）；跑之前先看 `pgrep -fl scan.mjs`，跑起来就耐心等，别叠加新进程；真要提速就降低 `SKILL_QUERIES` 数量或把 `get()` 的 429 重试改成"记一次失败就跳过"。
- **MCP registry 不保证域名可解析**：11-30 期 `www.skilltotal.ai` 直接 DNS 解析失败（`curl` exit 6），12-07 期又恢复了 200。所以写进 `picks.md` 的链接每次都要 `curl -L` 验一遍，别只信 registry 的 `websiteUrl`。
- `skills.sh` 详情页必须逐个抓才能拿到 description（搜索接口不返回），48 条并行 8 路约 10 秒；改并发数注意别被限流。
- GitHub 未带 token 时 search API 是 10 次/分、REST 60 次/小时；脚本一次只用 3 个 REST/search 请求，留了余量。要更稳就 `export GITHUB_TOKEN=...`。
- MCP registry 的 `updated_since` 会因重新发布而重复命中，已按 server name 去重只留最新版本。
- `@deepseek-ai/*` 是内核包，必须在 npm 段排除，否则周下载量上百万的内部包会把社区插件全部压到后面。
- skills.sh 的详情页 URL 有两种形态：3 段 id（`owner/repo/skill`）走 `/owner/repo/skill`，2 段 id（source 是域名，如 `uizze.sh/ui-taste`）要走 `/skills/<source>/<skill>`；脚本两种都试，都打不开的条目直接丢弃（不放 404 链接）。
