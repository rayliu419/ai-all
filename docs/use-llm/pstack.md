# pstack：把「不写 slop」做成一套可执行流程

> 仓库笔记：[cursor/plugins/pstack](https://github.com/cursor/plugins/tree/main/pstack)，作者 Lauren Tan（poteto），MIT。
> 读于 2026-12-13。对照 README、`poteto-mode/SKILL.md`、`docs/guide/`、插件清单与社区移植版交叉阅读。

## 0. 一句话

**pstack 是一套给编程 Agent 用的「工程工作流资产」，不是框架、不是代码库、不是提示词合集。**

它是 60 个 `SKILL.md` + 22 个 playbook + 24 条 principle 组成的目录树，装进 Cursor / Claude Code 后，你只需要记一个入口 `/poteto-mode`，剩下由它按任务类型挑流程、调技能、要证据。

作者的原话把动机讲得很直白：*"if you want to go fast, go deep first."* 目标不是多写代码，**恰恰是少写、但写对**。

先澄清一个常见误传：pstack 不在她的个人账号下（`github.com/poteto/pstack` 是 404），而在 Cursor 官方插件仓库 `cursor/plugins` 的 `pstack/` 子目录里，随插件市场分发。

## 1. 它想解决的那个具体问题

上一代（也就是现在大多数团队）的用法是：给 Agent 一段需求 → 它写 → 人读 diff → 指出问题 → 它改。这个循环里，**审查是原价的，生成已经免费了**。规模一上来，人就变成瓶颈，而且每次纠正都只活在对话里。

pstack 的回答不是「换个更强的模型」，而是**把资深工程师的工作习惯固化成流程**，让 Agent 在流程里自己走完「复现 → 定位 → 改 → 验证 → 交付证据」，人只看证据。

三个判断支撑整套设计：

| 判断 | 在仓库里对应什么 |
| --- | --- |
| 写得多不等于交付多 | laziness-protocol、subtract-before-you-add；反 planning |
| 没有被验证的「我修好了」等于没说 | prove-it-works、explain-the-number；每个 playbook 的收尾都是证据 |
| 一个 Agent 深做完，才敢开多个并行 | poteto-mode 的 playbook 单线程跑完再 swarm/arena；guard-the-context-window |

## 2. 仓库里到底有什么

```
pstack/
├── plugin.json / .cursor-plugin/   # 插件清单，声明 skills、agents、规则
├── skills/                         # 60 个目录，每个一个 SKILL.md
│   ├── poteto-mode/                # 主入口 + playbooks/（22 个流程）
│   ├── how/ why/ architect/ ...    # 36 个可单独调用的技能
│   └── principle-*/                # 24 条原则，一条一个技能
├── agents/                         # poteto-agent、comment-sicko 两个 subagent
├── docs/guide/                     # 从第一次任务到 overnight run 的教程
├── automations/benny/              # 休眠的 Slack 报障 → 修复流水线（仅 Cursor）
└── assets/
```

数量关系值得记一下：**60 = 1 个入口 + 35 个技能 + 24 条原则**；22 个 playbook 挂在入口下面，不是独立技能。

## 3. 主入口 `/poteto-mode` 怎么跑

它是唯一的「记住就行」的斜杠命令。被调用后做四件事：

1. **匹配 playbook**：读你的任务，从 22 个里挑一个（不够像就退到 `figure-it-out`，现设计一个）。
2. **抄一份 todo list**：把该 playbook 的步骤**逐字**复制成 todo，不重新发明流程。
3. **按需路由**：某一步需要「搞清楚这段怎么运作」就调 `/how`，需要「为什么当初这么写」就调 `/why`，要并行就调 `/swarm`，要挑刺就调 `/interrogate`。
4. **写「不 slop」的回复**：面向消费者和维护者组织语言，先说结论和证据。

想让它跨轮常驻，从 `/` 菜单选中后按 `option+enter`（macOS）/ `alt+enter`，变成 custom mode；直接回车只对当条消息生效。

## 4. 22 个 playbook：它认为「工作」有哪几种

这是整套东西最有信息量的部分——**它其实是一份「工程任务分类学」**。

| playbook | 干什么 | 关键动作 |
| --- | --- | --- |
| investigation | 只读的问题：这怎么运作 / 当初为什么这么设计 | 先机制、后历史，报告要列检索过哪些源 |
| bug fix | 修缺陷 | 先复现，再根因，再用运行时证据证明修好 |
| perf | 有度量基线的性能优化 | 先抓 trace 定瓶颈，改完跟基线比 |
| hillclimb | 对着一个指标做持续科学优化 | 一次一个假设，测前测后，每个被采纳的改进一个 commit |
| runtime forensics | 活体症状（泄漏、空转 CPU、抖动） | 靠插桩定位，不靠猜 |
| trace forensics | 已捕获的 profiling 产物 | cpuprofile / trace / spindump / heap snapshot |
| feature | 新行为或改行为 | 从命名的数据结构出发写 |
| refactoring | 行为不变的改结构 | 先立验证，再动刀 |
| prototype | 只为做决定的抛弃式原型 | 用最便宜的方式把选项摊开 |
| visual parity | 像素级 UI 对齐 | 拿正确图当基准，反复比到一致 |
| authoring a skill | 写 / 改 SKILL.md | 有格式与验收标准 |
| eval | 评测一个 skill 或提示词的改动 | 盲评，避免自证 |
| babysit | 把 PR / PR 栈推到可合并 | 解冲突、回评审、盯 CI |
| shipping | 独立验证后落地 | 自底向上合并连续通过的栈 |
| autonomous run | 长时间跑到完成 | 不停下、不半途汇报 |
| autopilot-full | 多个独立 PR 各自跑到合并 | 一个 PR 一个 owner，swarm 验证每个 head |
| autopilot-stack | 同上但不合并 | 给操作者审，只在依赖的 PR 上叠 |
| session pickup | 接手别人/上一轮的活 | 从记录恢复状态 |
| pause safely | 安全地暂停 | 留下可续接的现场 |
| multi-phase plan | 跨阶段或跨 PR 栈 | 只在这里才「做计划」 |
| worktree cleanup | 回收磁盘 | 清已合并/废弃的 worktree 和旧模拟器，带安全闸 |
| opening a pr | 从有序小 commit 开 PR | conventional commits 标题 + 简报式正文；每个流程的收尾 |

注意最后一行：`opening a pr` 被挂在**其他所有流程的末尾**——它把「交付形态」当成流程的固有部分，而不是事后补的。

## 5. 值得单独记的 10 个技能

其余 25 个偏辅助（`bro`、`unslop`、`ketchup`、`teach`…），这 10 个是真能改工作方式的：

| 技能 | 一句话 | 为什么值得单独用 |
| --- | --- | --- |
| `/how` | 讲清一个子系统怎么运作 | 强制「先机制」：读代码 + 调用链，而不是让模型凭印象解释 |
| `/why` | 讲清为什么这么设计 | **答案来自 commit / PR 讨论与作者原话，不来自代码**；自己推断的部分要标注 |
| `/architect` | 动手前先把跨边界的形状定下来 | 调用方用法、类型、模块形状先定，避免写完再改接口 |
| `/arena` | 同一件事做 N 个并行版本 | 取各家最好的部分，而不是赌第一个答案 |
| `/swarm` | N 个 worker 分片干，汇一份报告 | 大批量检查/迁移的正确姿势，主线程只留摘要 |
| `/interrogate` | 让不同厂商的模型来拆你的 diff | 只保留**能被一次运行证明**的发现，滤掉幻觉 |
| `/tdd` | 先写失败的测试 | 有廉价本地测试路径时的默认做法 |
| `/benchmark-checklist` | 在报数字前先审数字 | 限流器、调参、误差、重复运行、端到端相关性 |
| `/create-verification-skill` | 给项目生成一个「证明 app 真能用」的脚本化技能 | 没有验收手段的项目，这是第一步 |
| `/setup-pstack` | 探测可用模型并按角色分配 | 换环境/换模型后必须先跑，否则旧 pin 会拖住默认值 |

另外两个「元技能」很说明性格：`/reflect`（这次跑太久了，把学到的东西写成 skill 改动）和 `/automate-me`（挖你的历史对话，生成 `<你的名字>-mode`，pstack 只当底座）。

## 6. 24 条原则：整套东西的地基

原则是**可被其他技能按名引用**的短规则，`poteto-mode` 在任务开始时读一份内联索引。分五组：

| 组 | 原则 | 大致主张 |
| --- | --- | --- |
| core（10） | laziness-protocol、foundational-thinking、redesign-from-first-principles、attack-the-premise、subtract-before-you-add、minimize-reader-load、outcome-oriented-execution、experience-first、exhaust-the-design-space、build-the-lever | 先删再加；把核心数据结构定对；两个修复共用同一前提且都失败时，去质疑前提；造工具而不是手工干 |
| architecture（6） | model-the-domain、boundary-discipline、type-system-discipline、make-operations-idempotent、migrate-callers-then-delete-legacy-apis、separate-before-serializing-shared-state | 用结构表达领域；守卫集中在边界；让非法状态不可表示；同一波迁移完调用方就删旧 API |
| verification（5） | prove-it-works、fix-root-causes、sequence-verifiable-units、test-behavior-not-implementation、explain-the-number | 对着真实产物验证；症状追到第一处出错；把工作切成可验证的小单元；测行为不测实现；报数字前先解释数字 |
| delegation（2） | guard-the-context-window、never-block-on-the-human | 大批量丢给 subagent；别为可逆的事等人确认 |
| meta（1） | encode-lessons-in-structure | **把教训写成 lint / 元数据 / 运行时检查 / 脚本，而不是再加一段文字** |

最后这条是理解 pstack 的钥匙：它自己在做的事，就是把「工程师的判断」编码成流程文本；而它教你的下一步，是把流程文本再编码进机器。

## 7. 两个 subagent，一个容易踩的坑

- `poteto-agent`：跑流程时派生出去的活要用它，它会在干活前**完整读一遍 `poteto-mode`**（含原则索引）。README 明说：换成通用的 `generalPurpose` 会跳过这次阅读，然后跑偏。并且**不要**用 `poteto-agent` 去跑 poteto-mode 本身。
- `comment-sicko`：只读的注释审查员，通常通过 `/no-comments` 调用，不直接喊。

## 8. 设计取向：六个不妥协

1. **不信 planning**：README 直接说「我不相信 planning，最好的 spec 是 code」。所以仓库里**没有 planning 技能**，plan mode 用宿主自带的；`multi-phase-plan` 只用在跨阶段/跨 PR 栈的场合。
2. **先深后快**：深度是并行度的前提，不是速度的敌人。所以有 `autopilot-full` 这种「多个 PR 各自合并」的流程，但每个 head 都要 swarm 重验。
3. **验证替自述**：每个流程的收尾都是证据（截图、录屏、trace、前后对比），不是「已修复」。
4. **少写**：存在一条 `no-prose` 技能专门砍 AI 面文档的膨胀——先盘点，把可强制的论断换成代码/类型/lint/测试，删死文本，剩下的用盲评消融决定去留。
5. **把规则编码进结构**：`encode-lessons-in-structure` 反复强调：能写成检查的，不要写成提醒。
6. **可 fork**：作者原话是 "fork it. improve it. make it yours."；`/automate-me` 就是为了让你长出自己的版本。

## 9. 怎么用（以及默认配置有多「她」）

```bash
# Cursor
/add-plugin pstack

# Claude Code
/plugin marketplace add cursor/plugins
/plugin install pstack@cursor-plugins
```

然后两步：`/setup-pstack`（选推理预算、按角色分模型）→ 之后所有需要严谨的活都从 `/poteto-mode <任务>` 进。

默认配置是个有意思的观察样本（说明她怎么想「模型分工」）：

- 代码类委派（feature / 重构 / bug fix / perf / hillclimb）、散文、判断，全部走 **opus 5.5 @ xhigh**；
- **没有任何角色超过 xhigh**；
- 评审面板之外，**fable 5.2 只在两种情况下上场**：你点名，或者同一个 brief 用 opus 5.5 连续失败两次；
- 默认评审面板是 **fable 5.2 / opus 5.5 / gemini 4 neon**——故意跨厂商，让不同训练分布的模型互相拆台。

换句话说：单一主力 + 跨厂商评审 + 「强模型要有触发条件才用」，而不是把每个角色都配成最强。

## 10. 什么时候别用

- **小改动**：一句话能改完的事，整套流程的固定开销比改动本身贵。
- **token 预算紧**：playbook + 原则索引 + 子代理，起步就是几万 token。
- **很难自动验证的活**：这套的力气全花在「证明它真 work」上；没有验证路径（一次性脚本、探索性数据分析、离线演示），大部分机制空转。
- **照抄**：她的流程是她被几千个 PR 磨出来的形状；直接套用容易变成负担。正确做法是挑 2–3 个 playbook 用熟，再用 `/automate-me` 长自己的版本。

## 11. 生态：它已经外溢成一组移植

pstack 本身以 `SKILL.md` 分发，天然可移植，于是长出了一圈「同方法的其他宿主实现」：

| 目标宿主 | 项目 | 说明 |
| --- | --- | --- |
| Claude Code | 官方自带 adapter | `/poteto-mode` 变成 `/pstack:poteto-mode`；`/setup-pstack` 把模型选择写进 `~/.claude/rules/pstack-models.md`；Cursor 独有能力（bugbot、automations）跳过并注明 |
| Codex | [lengjingxu/pstack-for-codex](https://github.com/lengjingxu/pstack-for-codex) | 把 spawn_agent、skills 目录、session log 映射到 Codex 原语 |
| Kiro | [Kiro power 版](https://github.com/gitfool/kiro-dungeon/tree/HEAD/pstack) | 打包成 power，关键词激活，无需转换 |
| Google Antigravity | [theBenForce/antigravity-potatoes](https://github.com/theBenForce/antigravity-potatoes) | 社区移植，明确声明非官方 |
| DeepSeek Harness | [qybaihe/dsh-pstack](https://github.com/qybaihe/dsh-pstack)、[duo2530/pstack-dsh](https://dpharness.com/plugin/duo2530/pstack-dsh) | 关键差异：**把「运行时能强制的规则」从提示词搬进工具守卫**——否决 `git add -A`、草稿 PR，强推/发布前触发审批 |

最后一行值得多想一层：pstack 原生是纯 prose 分发，所以「只提交你改过的文件」「先写失败测试」「裁判来自另一家厂商」这些规则**全靠模型自觉，上头了就会跳过**。谁能把这些规则下沉到运行时，谁就拿到了这套方法的下一个形态。这也是 pstack 自己那条 `encode-lessons-in-structure` 的推论。

## 12. 与其他笔记的关系

- [`agent-trust-pyramid.md`](./agent-trust-pyramid.md)：同一个人的另一面。那篇讲**为什么**（信任倒金字塔、纠正该往哪落），这篇讲**怎么做**（把金字塔第 ④ 层 prose 做成一个可安装的产品）。两篇一起读，pstack 的每条原则都能在金字塔上找到位置。
- [`harness.md`](./harness.md)：怎么让模型稳定输出（模板 / skill / context）。pstack 是这套思路的一个大规模样例，也是「skill 胜过提示词」的论据。
- [`best-practices.md`](./best-practices.md)：日常使用技巧。pstack 属于「进新领域的第三步：积累」——把跑通的流程沉淀下来。
- [`vibe-coding.md`](./vibe-coding.md)：造系统前先把六个形状定死。对照 pstack 的 `architect` 与「不信 planning」看很有意思：**形状可以先定，计划不必先写。**
- [`worktree.md`](./worktree.md)：并行 Agent 的隔离原语。pstack 的 `autopilot-full` / `swarm` 靠它才不会互相踩。

## 参考

- [pstack README](https://github.com/cursor/plugins/tree/main/pstack)
- [pstack guide](https://github.com/cursor/plugins/blob/main/pstack/docs/guide/README.md)
- [中文讲解版（第三方）](https://hustlecoding.github.io/pstack-explained/)
- [Lauren Tan 访谈：一个月 2,000 个 PR 是怎么合的](https://podscan.fm/podcasts/ai-lan-ren-bao/episodes/ep435-cursor-gong-cheng-shi-yi-ge-yue-2000-ge-pr-ta-ping-shen-me-gan-rang-ai-zi-ji-mergepstack)
