# AGENTS.md（ai-all 仓库层）

通用协议见全局 `~/.pi/agent/AGENTS.md`（上下文分层、docs-for-ai 结构、读写时机都在那里）。
本文件只写 **本 repo 特有** 的部分；原 `CONTEXT.md` 的项目背景与约定已并入本文件。

## 项目背景

- ai-all 是个人知识库：以 `.md` 记录核心知识（LLM 源），生成 `.html` 供人阅读。
- 通过 GitHub Pages 发布：https://rayliu419.github.io/ai-all/

## 目录结构

- `docs/<topic>/<note>.md` + 同名 `.html`：每个主题一个子目录，一篇笔记一对文件；但有的笔记只保留 html（如部分迁移稿），以实际存在的文件为准。
- `docs/index.html`：总索引（按内容 / 章节列出各笔记）。
- `AGENTS.md`：本 repo 给 AI 的协议（含项目背景与约定）。
- `docs-for-ai/<slug>/`：复杂任务的专属上下文目录（`index.md` / `background.md` / `status.md`，可选 `scripts/`）；原 `tasks/<slug>/` 已废弃。
- `notes-lint.py`：笔记格式检查（第 7 条“单行多要点”）。
- `.claude/skills/recall-memory/`：触发项目级 memory 回忆的 skill。

## 本 repo 的上下文位置

- 项目背景：见本文件上半部分。
- 任务上下文：`docs-for-ai/<slug>/`（三件套 `index.md` / `background.md` / `status.md`，可选 `scripts/`）。
- 触发词 / slug 路由：`.claude/skills/recall-memory/SKILL.md` 的 Active tasks 清单。

## 本 repo 额外约定

1. **区分两种产物**：`docs-for-ai/` 是给 AI 续接工作的上下文；`docs/<topic>/<note>.md` + `.html` 是给人读的成稿笔记。不要把成稿笔记写进 `docs-for-ai/`。
2. **md 与 html**：有 md 的笔记，md 是 LLM 源、html 是阅读版；修改时先改 md，再同步更新对应 html，不要反向用 html 覆盖 md。md 记录简洁核心知识，html 可用例子、图表和更好的排版展开；有的 html 由 md 生成，有的 html 直接编写或只保留 html（如部分迁移稿）。md 里的 `enrich: {xxx}` 注解表示 html 应在该点展开为例或图。没有 md 的文件不要擅自新增 md，除非用户明确要求。
3. **数学**：公式用 LaTeX（html 用 KaTeX）；矩阵用 `\begin{bmatrix}`，不用 HTML 表格或 `[[...]]` 模拟。数学类笔记的图用 matplotlib 生成，不用 ASCII art。
4. **图**：新画的一般架构 / 流程图优先用 draw.io——源文件放 `docs/<topic>/assets/*.drawio`，导出 svg 放同目录，html 用 `<img>` 引用；导出命令：
   `/Applications/draw.io.app/Contents/MacOS/draw.io -x -f svg -p <页码，0 起> -b 12 -o pageN.svg x.drawio`
   新图不要手写 SVG；已有的手写 SVG / 内联 SVG 不强制迁移，不要为统一格式无故重画。数学图按上一条用 matplotlib。
5. 新增笔记后记得更新 `docs/index.html`。
6. 新建 `docs-for-ai/<slug>/` 时，同步把 slug + 触发词加进 `recall-memory` skill 的 Active tasks。
7. **分点列举与 lint**：列举多个问题或要点时，分行并用缩进列表（每条一个要点，子项再缩进一级），不要把多个独立要点挤在同一行。修改 `docs/` 下的 `.md` / `.html` 后运行 `python3 notes-lint.py <改过的文件...>`（不带路径时检查 git 工作区里 `docs/` 的改动；`--all` 全量）；退出码为 1 时，按本条把命中项拆成列表并重跑，除确认是误报外不要忽略。当前程序用“冒号 / 枚举提示 + 同一句 2 个以上中文分号”的启发式检查；用逗号、顿号分隔的并列仍需人工按本条判断。
8. **表格列隔离与列宽**：笔记里的表格必须有清晰的列间隔离（列与列之间加竖线/边框或等价分隔），并用显式列宽（优先 `<colgroup>` 百分比 + `table-layout: fixed`）控制各列比例；不要只依赖 `table-layout: auto`，避免长内容把某列压窄、让相邻列的内容视觉上混在一起。窄屏用可横向滚动的容器，不在页面级别溢出。共享表格样式优先，自包含页面同步等价规则。
