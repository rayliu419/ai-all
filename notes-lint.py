#!/usr/bin/env python3
"""notes-lint.py — 检查笔记中的“单行多要点”写法。

规则来自 AGENTS.md 第 7 条：列举多个问题或要点时，应分行用缩进列表，
不要把多个独立要点挤在同一行。

当前检查的是常见模式：
- HTML 的 <p> / <li> 中，冒号后的同一句用两个以上中文分号（；）串起多个要点；
- 或“包括 / 如下 / 分别是 / 三处 / 三类 / 两点”等枚举提示后的同一句这样做。

HTML 只检查 <p> 和 <li> 的直接文本；忽略 <pre> / <code> / <script> /
<style> 和表格单元格。Markdown 逐行检查（跳过代码 fence、表格和标题）。
用逗号、顿号分隔的并列仍需人工按第 7 条判断。

用法：
    python3 notes-lint.py                    # 检查 git 工作区里 docs/ 下的改动
    python3 notes-lint.py docs/a.html ...    # 检查指定文件 / 目录
    python3 notes-lint.py --all              # 全量检查 docs/

退出码：0 = 未发现；1 = 发现疑似违规；2 = 用法 / 输入错误。
"""

from __future__ import annotations

import argparse
import re
import subprocess
import sys
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Iterable, Iterator


SENTENCE_END_RE = re.compile(r"[。！？!?]")
SEMICOLON = "；"
COLON = "："
ENUM_CUE_RE = re.compile(
    r"(包括|如下|分别是|分别为|主要有|主要分为|主要包含|分为|"
    r"三处|三点|三类|两类|两种|两个方面|两部分|三个|两个|一是|二是|三是)"
)


@dataclass(frozen=True)
class Finding:
    path: Path
    line: int
    tag: str
    reason: str
    text: str


class HtmlBlockCollector(HTMLParser):
    """收集 <p> / <li> 的直接文本，保留起始行号。"""

    BLOCK_TAGS = {"p", "li"}
    SKIP_TAGS = {"pre", "code", "script", "style"}

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.frames: list[dict[str, object]] = []
        self.skip_depth = 0
        self.records: list[tuple[int, str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in self.SKIP_TAGS:
            self.skip_depth += 1
        if tag == "br" and self.frames:
            self.frames[-1]["parts"].append(" ")  # type: ignore[union-attr]
            return
        if tag in self.BLOCK_TAGS:
            self.frames.append({"tag": tag, "line": self.getpos()[0], "parts": []})

    def handle_endtag(self, tag: str) -> None:
        if tag in self.SKIP_TAGS and self.skip_depth:
            self.skip_depth -= 1
        if tag not in self.BLOCK_TAGS:
            return
        # HTML 应该正确嵌套；如果遇到畸形输入，尽量找最近的同名块。
        for i in range(len(self.frames) - 1, -1, -1):
            frame = self.frames[i]
            if frame["tag"] == tag:
                text = "".join(frame["parts"]).strip()  # type: ignore[arg-type]
                if text:
                    self.records.append(
                        (int(frame["line"]), tag, normalize_text(text))
                    )
                del self.frames[i:]
                break

    def handle_data(self, data: str) -> None:
        if self.skip_depth or not self.frames:
            return
        self.frames[-1]["parts"].append(data)  # type: ignore[union-attr]


def normalize_text(text: str) -> str:
    text = text.replace("\xa0", " ")
    return re.sub(r"\s+", " ", text).strip()


def tail_to_sentence_end(text: str, start: int) -> str:
    match = SENTENCE_END_RE.search(text, start)
    return text[start : match.start()] if match else text[start:]


def detect_inline_enumeration(text: str) -> str | None:
    """返回命中的原因，未命中返回 None。"""
    if text.count(SEMICOLON) < 2:
        return None

    for match in re.finditer(COLON, text):
        tail = tail_to_sentence_end(text, match.end())
        if tail.count(SEMICOLON) >= 2:
            return "冒号后用“；”列举了多个要点"

    for match in ENUM_CUE_RE.finditer(text):
        tail = tail_to_sentence_end(text, match.end())
        if tail.count(SEMICOLON) >= 2:
            return f"“{match.group(1)}”后用“；”列举了多个要点"

    return None


def lint_html(path: Path) -> Iterator[Finding]:
    text = path.read_text(encoding="utf-8")
    parser = HtmlBlockCollector()
    parser.feed(text)
    parser.close()
    for line, tag, block in parser.records:
        reason = detect_inline_enumeration(block)
        if reason:
            yield Finding(path, line, tag, reason, block)


def strip_inline_code(line: str) -> str:
    return re.sub(r"`[^`]*`", "", line)


def markdown_blocks(lines: list[str]) -> Iterator[tuple[int, str]]:
    """把 Markdown 粗略拆成要检查的段落 / 列表项。"""
    in_frontmatter = bool(lines and lines[0].strip() == "---")
    in_fence = False

    i = 0
    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        if in_frontmatter:
            if i > 0 and stripped == "---":
                in_frontmatter = False
            i += 1
            continue

        if stripped.startswith("```") or stripped.startswith("~~~"):
            in_fence = not in_fence
            i += 1
            continue
        if in_fence:
            i += 1
            continue

        if not stripped:
            i += 1
            continue
        if re.match(r"^\s{0,3}#{1,6}\s", line):
            i += 1
            continue
        if re.match(r"^\s*\|", line):
            i += 1
            continue
        if re.match(r"^\s*([-*_])(\s*\1){2,}\s*$", line):
            i += 1
            continue

        # 去掉引用前缀和列表标记，但保持每一条作为一个独立的块。
        candidate = re.sub(r"^\s*>\s?", "", line)
        candidate = re.sub(r"^\s*(?:[-*+]|\d+[.)])\s+", "", candidate)
        candidate = strip_inline_code(candidate)
        if candidate.strip():
            yield i + 1, normalize_text(candidate)
        i += 1


def lint_markdown(path: Path) -> Iterator[Finding]:
    lines = path.read_text(encoding="utf-8").splitlines()
    for line, block in markdown_blocks(lines):
        reason = detect_inline_enumeration(block)
        if reason:
            yield Finding(path, line, "md", reason, block)


def note_files(paths: Iterable[Path]) -> list[Path]:
    result: set[Path] = set()
    for path in paths:
        if path.is_dir():
            for candidate in path.rglob("*"):
                if candidate.is_file() and candidate.suffix.lower() in {".html", ".md"}:
                    result.add(candidate)
        elif path.is_file():
            if path.suffix.lower() in {".html", ".md"}:
                result.add(path)
        else:
            print(f"路径不存在，跳过：{path}", file=sys.stderr)
    return sorted(result)


def changed_docs_files() -> list[Path]:
    """git 工作区中 docs/ 下被修改、新增的 HTML / Markdown 文件。"""
    try:
        diff = subprocess.run(
            ["git", "diff", "--name-only", "-z", "HEAD", "--", "docs"],
            check=True,
            capture_output=True,
        ).stdout
        untracked = subprocess.run(
            ["git", "ls-files", "--others", "--exclude-standard", "-z", "--", "docs"],
            check=True,
            capture_output=True,
        ).stdout
    except (subprocess.CalledProcessError, FileNotFoundError) as exc:
        print(f"无法读取 git 改动（{exc}）；请显式传入文件路径。", file=sys.stderr)
        return []

    names = [name for name in (diff + untracked).split(b"\0") if name]
    paths = [Path(name.decode("utf-8")) for name in names]
    return note_files(p for p in paths if p.exists())


def explain(finding: Finding) -> str:
    snippet = finding.text
    if len(snippet) > 180:
        snippet = snippet[:177] + "..."
    return (
        f"{finding.path}:{finding.line}: <{finding.tag}> {finding.reason}\n"
        f"  {snippet}\n"
        f"  建议：把并列项拆成 <ul><li>（Markdown 用分行列表）后重跑。"
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="检查笔记中的单行多要点写法（AGENTS.md 第 7 条）",
    )
    parser.add_argument("paths", nargs="*", type=Path, help="要检查的文件或目录")
    parser.add_argument(
        "--all",
        action="store_true",
        help="全量检查 docs/（否则无参数时只检查 git 中 docs/ 的改动）",
    )
    args = parser.parse_args(argv)

    if args.all and args.paths:
        parser.error("--all 不能和显式路径一起使用")

    if args.paths:
        files = note_files(args.paths)
        if not files:
            print("没有找到可检查的 .md / .html 文件。", file=sys.stderr)
            return 2
    elif args.all:
        files = note_files([Path("docs")])
        if not files:
            print("没有找到 docs/ 下的 .md / .html 文件。", file=sys.stderr)
            return 2
    else:
        files = changed_docs_files()
        if not files:
            print("没有需要检查的变更笔记（docs/ 下无新增或修改的 .md / .html）。")
            return 0

    findings: list[Finding] = []
    for path in files:
        if path.suffix.lower() == ".html":
            findings.extend(lint_html(path))
        else:
            findings.extend(lint_markdown(path))

    if findings:
        for finding in findings:
            print(explain(finding))
            print()
        print(
            f"发现 {len(findings)} 处疑似“单行多要点”，"
            f"涉及 {len({f.path for f in findings})} 个文件。"
        )
        print("请按 AGENTS.md 第 7 条改成列表后重跑。")
        return 1

    print(f"检查了 {len(files)} 个文件，未发现“单行多要点”。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
