# task.md — 自动化任务规格（可重建）

这份文件记录 DSH「自动化任务」里那条周更任务的全部参数。换机器、换 profile、或想再建一条同样规则的任务时，照抄即可。

## 任务卡

| 字段 | 值 |
| --- | --- |
| 任务 ID | `schedule-931e3f88-ceb2-4500-a71f-67f9feb2b0d2` |
| 名称 | 每周扫描 skills / 插件 / MCP 市场并生成榜单 |
| 状态 | active（已开启） |
| 重复 | 每周一 09:00，`Asia/Shanghai`（`DTSTART;TZID=Asia/Shanghai:20261130T090000` + `RRULE:FREQ=WEEKLY;BYDAY=MO`） |
| 执行位置 | 新建对话并复用（`new_once`）：第一次投递时建会话，之后一直复用同一条对话 |
| 关联工作区 | `ai-all`（cwd = `/Users/liurui/workspace/ai-all`） |
| Agent preset | `standard` |
| 存储 | `~/.dsh/storages/schedule.json`（profile = web） |

## 指令全文

> 跑一次 Skill / 插件雷达（周更）。仓库：/Users/liurui/workspace/ai-all
>
> 优先按 skill `skill-radar` 的步骤执行：采集 → 挑 4–6 条写 picks.md → `--render` → 输出。
>
> 若该 skill 不可用，按下面兜底：
> 1) `node docs-for-ai/skill-radar/scripts/scan.mjs`
> 2) 读 `docs/ai-market/skill-radar.md`，挑 4–6 条真正值得用的写进 `docs-for-ai/skill-radar/state/picks.md`，格式：`- [**名字**](链接) — 一句话中文理由（带量级，如"周下载 39k"）`
> 3) `node docs-for-ai/skill-radar/scripts/scan.mjs --render`
>
> 最后在会话里贴出：
> - 本周新增条数 + 各板块条数
> - 按板块分组的 markdown 表：名称 | 链接 | 说明 | 热度（每板块最多 15 行，优先本周新增）
> - 「本周值得看」4–6 条，各一句理由
> - 报告路径 `docs/ai-market/skill-radar.html`
>
> 约束：不要手改生成的 `skill-radar.html`；不要删 `state/seen.json`（删了下次会全量标成新增）；某源连续失败就在 `status.md` 的「已知坑」记一行。

设计意图：真正会变的东西（源、排序、输出格式）都收在 skill `skill-radar` 和脚本里，任务指令只做"调谁、交什么"。改流程时改 skill / 脚本，不用动任务。

## 怎么改 / 怎么手动跑

- **改规则**：Web UI → 左栏「自动化任务」→ 点这条 → 右侧「规则」面板，可改名称、指令、执行位置、重复（仅一次 / 每分钟…每月 / 自定义 RRULE）、暂停、立即执行、删除。
- **立刻跑一次**：任务详情右上「⋯」→「立即执行」（受最小投递间隔限制；`new_once` 的间隔是 60 秒）。
- **看历史**：任务详情「任务运行记录」——记录的是"指令已投进会话"，不代表模型执行成功；执行结果要去关联会话里看。
- **换频率**：直接改重复规则；改成「每次新建对话」也行，适合"每周换一条新对话、各自留档"。

## 换机器 / 换 profile 怎么重建

让任意 agent 调一次 `schedule_create`，参数照抄任务卡：

```
title:  每周扫描 skills / 插件 / MCP 市场并生成榜单
rrule:  DTSTART;TZID=Asia/Shanghai:20260907T090000
        RRULE:FREQ=WEEKLY;BYDAY=MO
target: new_once
prompt: （上面「指令全文」，去掉引用符号）
```

注意 `DTSTART` 必须是一个**未来**的周一 09:00，否则第一次投递可能落在过去。手动新建也可以：自动化任务页「新建 → 手动创建」，粘贴「指令全文」，重复选「每周 / 周一 / 09:00」。

任务和 `state/seen.json` 是两套东西：任务在 DSH profile 里（`~/.dsh/storages/schedule.json`），"本周新增"的判断在仓库里（`docs-for-ai/skill-radar/state/seen.json`）。换机器时仓库跟着走，任务要重建。
