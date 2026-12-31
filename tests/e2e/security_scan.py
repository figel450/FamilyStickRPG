#!/usr/bin/env python3
"""Redacted static security & privacy scanner for Family Stick RPG bundles.

NEVER echoes matched secret or email literals. Findings strictly format as:
    <rel_path>:<line_no> [<SEVERITY>] <RULE_ID> <redacted len=N>

Note: ``.py`` files are intentionally excluded from ``SCANNABLE_EXTENSIONS``
so the harness's own rule definitions and test assertions are not self-flagged.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import urllib.parse
from dataclasses import dataclass
from pathlib import Path
from typing import Any

SCANNABLE_EXTENSIONS = frozenset(
    {
        ".html",
        ".htm",
        ".js",
        ".mjs",
        ".cjs",
        ".ts",
        ".tsx",
        ".css",
        ".json",
        ".svg",
        ".md",
        ".txt",
    }
)

SKIP_DIR_NAMES = frozenset({".git", "node_modules", "_selftest", "__pycache__"})

RETINA_SUFFIX_RE = re.compile(r"@[123]x\.(?:png|jpg|jpeg|webp|gif)$", re.IGNORECASE)

DREAMLO_URL_RE = re.compile(r"dreamlo\.com", re.IGNORECASE)
DREAMLO_CODE_RE = re.compile(
    r"(?:dreamlo[_-]?(?:key|url|code|public|private)|/lb/[A-Za-z0-9_-]{32,})",
    re.IGNORECASE,
)
RAW_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
SCRIPT_TAG_RE = re.compile(r"<script\b[^>]*>", re.IGNORECASE)
LINK_TAG_RE = re.compile(r"<link\b[^>]*>", re.IGNORECASE)
SCRIPT_SRC_CDN_RE = re.compile(
    r"""(?<![\w-])src\s*=\s*["']?\s*(?:https?:)?//""",
    re.IGNORECASE,
)
LINK_REL_STYLE_RE = re.compile(
    r"""(?<![\w-])rel\s*=\s*["']?[^"'>]*\bstylesheet\b""",
    re.IGNORECASE,
)
LINK_REL_PRELOAD_STYLE_RE = re.compile(
    r"""(?=[^>]*\b(?<![\w-])rel\s*=\s*["']?[^"'>]*\bpreload\b)(?=[^>]*\b(?<![\w-])as\s*=\s*["']?\s*style\b)""",
    re.IGNORECASE,
)
LINK_HREF_CDN_RE = re.compile(
    r"""(?<![\w-])href\s*=\s*["']?\s*((?:https?:)?//[^"'\s>]+)""",
    re.IGNORECASE,
)
PLAINTEXT_HTTP_URL_RE = re.compile(
    r"http:(?://|\\/\\/)(?!(?:"
    r"(?:127\.0\.0\.1|localhost|0\.0\.0\.0|\[::1\])(?::\d+)?(?:/|\\/|[\s\"'<>),;#?]|$)"
    r"|www\.w3\.org(?:/|\\/)2000(?:/|\\/)svg(?:[\s\"'<>),;/#?]|\\/|$)"
    r"|www\.w3\.org(?:/|\\/)1999(?:/|\\/)xlink(?:[\s\"'<>),;/#?]|\\/|$)"
    r"|www\.w3\.org(?:/|\\/)1998(?:/|\\/)MathML(?:[\s\"'<>),;/#?]|\\/|$)"
    r"))",
    re.IGNORECASE,
)
UNSAFE_INNER_HTML_RE = re.compile(
    r"\.(?:innerHTML|outerHTML)\s*(?:=|\+=)"
    r"|\[\s*[\"'`](?:innerHTML|outerHTML)[\"'`]\s*\]\s*(?:=|\+=)"
    r"|\binsertAdjacentHTML\s*\("
    r"|\[\s*[\"'`]insertAdjacentHTML[\"'`]\s*\]\s*\("
    r"|\bdocument\.write(?:ln)?\s*\("
    r"|\bdocument\s*\[\s*[\"'`]write(?:ln)?[\"'`]\s*\]\s*\("
)
EVAL_NEW_FUNCTION_RE = re.compile(
    r"\beval\s*(?:\?\.)?\s*\("
    r"|\[\s*[\"'`](?:eval|Function)[\"'`]\s*\]\s*(?:\?\.)?\s*\("
    r"|\b(?:new\s+)?Function\s*(?:\?\.)?\s*\("
    r"|\(\s*(?:0|void\s+0)\s*,\s*(?:(?:globalThis|window|self)(?:\s*\.\s*(?:eval|Function)|\s*(?:\?\.)?\s*\[\s*[\"'`](?:eval|Function)[\"'`]\s*\])|(?:eval|Function))\s*\)\s*(?:\?\.)?\s*\("
)
PLAYER_DIED_EMIT_RE = re.compile(r"""["'`]playerDied["'`]""")
HARDCODED_SECRET_TOKEN_RE = re.compile(
    r"(?:shenanigans_ak_[A-Za-z0-9_-]{8,}|"
    r"re_[A-Za-z0-9_-]{20,}|"
    r"AIza[0-9A-Za-z_-]{30,}|"
    r"ghp_[0-9A-Za-z]{30,}|"
    r"github_pat_[0-9A-Za-z_]{30,}|"
    r"sk-[A-Za-z0-9_-]{20,})"
)
NON_NULL_GAMEPLAY_EFFECT_RE = re.compile(
    r"""(?<![.?])(?:\[\s*["'`]gameplay[_-]?effect["'`]\s*\]|["'`]gameplay[_-]?effect["'`]|\bgameplay[_-]?effect|\[\s*["'`]gameplay["'`]\s*\+\s*["'`][_-]?effect["'`]\s*\])\s*:(?!\s*null(?:\s*(?:[,;}\r\n]|$)))""",
    re.IGNORECASE,
)
_REGEX_PRECEDING_KEYWORDS = frozenset(
    {
        "return",
        "throw",
        "case",
        "typeof",
        "void",
        "delete",
        "in",
        "instanceof",
        "of",
        "new",
        "yield",
        "await",
        "else",
        "do",
    }
)
_COND_PAREN_KEYWORDS = frozenset({"if", "while", "for", "with"})


@dataclass(frozen=True)
class Finding:
    file: str
    line: int
    severity: str
    rule_id: str
    match_len: int

    def format_line(self) -> str:
        return f"{self.file}:{self.line} [{self.severity}] {self.rule_id} <redacted len={self.match_len}>"

    def to_dict(self) -> dict[str, Any]:
        return {
            "file": self.file,
            "line": self.line,
            "severity": self.severity,
            "rule_id": self.rule_id,
            "redacted": True,
            "match_len": self.match_len,
        }


def _iter_target_files(targets: list[Path], include_selftest: bool = False) -> list[Path]:
    files: list[Path] = []
    seen: set[Path] = set()
    skip_dirs = SKIP_DIR_NAMES - ({"_selftest"} if include_selftest else set())

    for target in targets:
        if not target.exists():
            continue
        if target.is_file():
            resolved = target.resolve()
            if resolved not in seen and resolved.suffix.lower() in SCANNABLE_EXTENSIONS:
                seen.add(resolved)
                files.append(resolved)
            continue
        for path in sorted(target.rglob("*")):
            if not path.is_file():
                continue
            if any(part in skip_dirs for part in path.parts):
                continue
            if path.suffix.lower() not in SCANNABLE_EXTENSIONS:
                continue
            resolved = path.resolve()
            if resolved not in seen:
                seen.add(resolved)
                files.append(resolved)
    return files


def _classify_scope(path: Path) -> tuple[bool, bool, bool]:
    posix = path.as_posix()
    in_src_or_dist = bool(re.search(r"/(?:src|dist)(?:/|$)", posix))
    in_dist_js = bool(re.search(r"/dist(?:/|$)", posix)) and path.suffix.lower() in (".js", ".mjs", ".cjs")
    is_mock_host = path.name == "mock-shenanigans-host.html"
    is_cosmetics_file = (
        path.name.lower() in ("cosmetics.ts", "cosmetics.js", "cosmetics.mjs")
        and in_src_or_dist
    ) or in_dist_js
    check_dom_sinks = in_src_or_dist or is_mock_host or path.name == "spoof-sender.html"
    return check_dom_sinks, in_src_or_dist, is_cosmetics_file


def _line_number_at(text: str, offset: int) -> int:
    return text.count("\n", 0, offset) + 1


def _strip_js_comments(text: str) -> str:
    """Blank out JS/TS // and /* */ comments while preserving strings, template literals, regex literals, and line offsets."""
    n = len(text)
    out: list[str] = []
    i = 0
    can_start_regex = True
    in_template_text = False
    # Stack entries: [brace_depth, paren_stack, pending_cond_paren, after_dot, prev_word]
    template_stack: list[list[Any]] = []
    paren_stack: list[bool] = []
    pending_cond_paren = False
    after_dot = False
    prev_word = ""

    while i < n:
        ch = text[i]

        # Template-literal body (outside ${...}); // and /* are literal text here.
        if in_template_text:
            if ch == "\\" and i + 1 < n:
                out.append(ch)
                out.append(text[i + 1])
                i += 2
                continue
            if ch == "`":
                out.append(ch)
                i += 1
                in_template_text = False
                can_start_regex = False
                pending_cond_paren = False
                after_dot = False
                prev_word = ""
                continue
            if ch == "$" and i + 1 < n and text[i + 1] == "{":
                out.append("${")
                i += 2
                template_stack.append([1, paren_stack, pending_cond_paren, after_dot, prev_word])
                paren_stack = []
                pending_cond_paren = False
                after_dot = False
                prev_word = ""
                can_start_regex = True
                in_template_text = False
                continue
            out.append(ch)
            i += 1
            continue

        # Entering template literal from JS code
        if ch == "`":
            out.append(ch)
            i += 1
            in_template_text = True
            pending_cond_paren = False
            after_dot = False
            prev_word = ""
            continue

        # Single- and double-quoted strings
        if ch in ("'", '"'):
            quote = ch
            out.append(ch)
            i += 1
            while i < n:
                c = text[i]
                out.append(c)
                if c == "\\" and i + 1 < n:
                    i += 1
                    out.append(text[i])
                elif c == quote:
                    i += 1
                    break
                i += 1
            can_start_regex = False
            pending_cond_paren = False
            after_dot = False
            prev_word = ""
            continue

        # Line comment
        if ch == "/" and i + 1 < n and text[i + 1] == "/":
            out.append("  ")
            i += 2
            while i < n and text[i] != "\n":
                out.append(" ")
                i += 1
            continue

        # Block comment
        if ch == "/" and i + 1 < n and text[i + 1] == "*":
            out.append("  ")
            i += 2
            while i < n:
                if text[i] == "*" and i + 1 < n and text[i + 1] == "/":
                    out.append("  ")
                    i += 2
                    break
                out.append("\n" if text[i] == "\n" else " ")
                i += 1
            continue

        # Regex literal (handles escapes and character classes like [/*])
        if ch == "/" and can_start_regex:
            j = i + 1
            in_class = False
            found_end = False
            while j < n and text[j] != "\n":
                rc = text[j]
                if rc == "\\":
                    j += 2
                    continue
                if rc == "[":
                    in_class = True
                elif rc == "]":
                    in_class = False
                elif rc == "/" and not in_class:
                    found_end = True
                    j += 1
                    break
                j += 1
            if found_end:
                while j < n and text[j].isalpha():
                    j += 1
                out.append(text[i:j])
                i = j
                can_start_regex = False
                pending_cond_paren = False
                after_dot = False
                prev_word = ""
                continue

        # Identifiers / keywords
        if ch.isalpha() or ch in ("_", "$"):
            j = i + 1
            while j < n and (text[j].isalnum() or text[j] in ("_", "$")):
                j += 1
            word = text[i:j]
            out.append(word)
            if after_dot:
                can_start_regex = False
                pending_cond_paren = False
                prev_word = ""
            else:
                can_start_regex = word in _REGEX_PRECEDING_KEYWORDS
                pending_cond_paren = (word in _COND_PAREN_KEYWORDS) or (
                    word == "await" and prev_word == "for"
                )
                prev_word = word
            after_dot = False
            i = j
            continue

        # Numbers
        if ch.isdigit():
            j = i + 1
            while j < n and (text[j].isalnum() or text[j] in (".", "_")):
                j += 1
            out.append(text[i:j])
            can_start_regex = False
            pending_cond_paren = False
            after_dot = False
            prev_word = ""
            i = j
            continue

        out.append(ch)
        if not ch.isspace():
            if ch == "{":
                if template_stack:
                    template_stack[-1][0] += 1
                can_start_regex = True
                pending_cond_paren = False
                after_dot = False
                prev_word = ""
            elif ch == "}":
                if template_stack:
                    template_stack[-1][0] -= 1
                    if template_stack[-1][0] == 0:
                        _, paren_stack, pending_cond_paren, after_dot, prev_word = template_stack.pop()
                        in_template_text = True
                        i += 1
                        continue
                can_start_regex = True
                pending_cond_paren = False
                after_dot = False
                prev_word = ""
            elif ch == "(":
                paren_stack.append(pending_cond_paren)
                pending_cond_paren = False
                can_start_regex = True
                after_dot = False
                prev_word = ""
            elif ch == ")":
                is_cond = paren_stack.pop() if paren_stack else False
                can_start_regex = is_cond
                pending_cond_paren = False
                after_dot = False
                prev_word = ""
            elif ch == "]":
                can_start_regex = False
                pending_cond_paren = False
                after_dot = False
                prev_word = ""
            elif ch == ".":
                after_dot = True
                pending_cond_paren = False
                prev_word = ""
            elif ch in "[,;:?=!&|^~+-*%<>/":
                can_start_regex = True
                pending_cond_paren = False
                after_dot = False
                prev_word = ""
            else:
                pending_cond_paren = False
                after_dot = False
                prev_word = ""
        i += 1

    return "".join(out)


def scan_file(path: Path, display_root: Path | None = None) -> list[Finding]:
    resolved_path = path.resolve()
    try:
        text = resolved_path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return []

    if display_root is not None:
        try:
            rel = resolved_path.relative_to(display_root.resolve()).as_posix()
        except ValueError:
            rel = resolved_path.as_posix()
    else:
        rel = resolved_path.as_posix()

    check_dom_sinks, in_src_or_dist, is_cosmetics_ts = _classify_scope(resolved_path)
    findings: list[Finding] = []

    def _add(rule_id: str, severity: str, match: re.Match[str]) -> None:
        findings.append(
            Finding(
                file=rel,
                line=_line_number_at(text, match.start()),
                severity=severity,
                rule_id=rule_id,
                match_len=len(match.group(0)),
            )
        )

    for m in DREAMLO_URL_RE.finditer(text):
        _add("DREAMLO_URL", "CRITICAL", m)
    for m in DREAMLO_CODE_RE.finditer(text):
        _add("DREAMLO_CODE", "CRITICAL", m)
    for m in RAW_EMAIL_RE.finditer(text):
        if RETINA_SUFFIX_RE.search(m.group(0)):
            continue
        _add("RAW_EMAIL", "CRITICAL", m)
    for tm in SCRIPT_TAG_RE.finditer(text):
        unescaped_tag = html.unescape(tm.group(0))
        if SCRIPT_SRC_CDN_RE.search(unescaped_tag):
            _add("EXTERNAL_SCRIPT_CDN", "CRITICAL", tm)
    for tm in LINK_TAG_RE.finditer(text):
        unescaped_tag = html.unescape(tm.group(0))
        if not (LINK_REL_STYLE_RE.search(unescaped_tag) or LINK_REL_PRELOAD_STYLE_RE.search(unescaped_tag)):
            continue
        hm = LINK_HREF_CDN_RE.search(unescaped_tag)
        if not hm:
            continue
        href = (hm.group(1) or "").strip()
        parsed_href = urllib.parse.urlsplit(f"https:{href}" if href.startswith("//") else href)
        is_google_fonts = (
            parsed_href.scheme.lower() == "https"
            and (parsed_href.hostname or "").lower() == "fonts.googleapis.com"
        )
        sev = "WARN" if is_google_fonts else "CRITICAL"
        _add("EXTERNAL_STYLESHEET_CDN", sev, tm)
    for m in PLAINTEXT_HTTP_URL_RE.finditer(text):
        _add("PLAINTEXT_HTTP_URL", "HIGH", m)
    for m in HARDCODED_SECRET_TOKEN_RE.finditer(text):
        _add("HARDCODED_SECRET_TOKEN", "CRITICAL", m)

    if check_dom_sinks:
        for m in UNSAFE_INNER_HTML_RE.finditer(text):
            _add("UNSAFE_INNER_HTML", "CRITICAL", m)
        for m in EVAL_NEW_FUNCTION_RE.finditer(text):
            _add("EVAL_NEW_FUNCTION", "CRITICAL", m)

    stripped_code = _strip_js_comments(text) if (in_src_or_dist or is_cosmetics_ts) else ""
    if in_src_or_dist:
        for m in PLAYER_DIED_EMIT_RE.finditer(stripped_code):
            _add("PLAYER_DIED_EMIT", "CRITICAL", m)

    if is_cosmetics_ts:
        for m in NON_NULL_GAMEPLAY_EFFECT_RE.finditer(stripped_code):
            _add("NON_NULL_GAMEPLAY_EFFECT", "CRITICAL", m)

    return findings


def scan_targets(
    targets: list[Path | str],
    *,
    display_root: Path | None = None,
    include_selftest: bool = False,
) -> dict[str, Any]:
    paths = [Path(t) for t in targets]
    existing = [p for p in paths if p.exists()]
    missing = [str(p) for p in paths if not p.exists()]
    files = _iter_target_files(existing, include_selftest=include_selftest)

    all_findings: list[Finding] = []
    for file_path in files:
        all_findings.extend(scan_file(file_path, display_root=display_root))

    critical_or_high = sum(1 for f in all_findings if f.severity in ("CRITICAL", "HIGH"))
    warn_count = sum(1 for f in all_findings if f.severity == "WARN")
    return {
        "files_scanned": len(files),
        "missing_targets": missing,
        "critical_or_high": critical_or_high,
        "warnings": warn_count,
        "findings": [f.to_dict() for f in all_findings],
        "formatted": [f.format_line() for f in all_findings],
        "ok": critical_or_high == 0,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Redacted static security scanner for Family Stick RPG bundles"
    )
    parser.add_argument(
        "--targets",
        nargs="+",
        required=True,
        help="Files or directories to scan",
    )
    parser.add_argument("--root", type=Path, help="Display root for relative file paths")
    parser.add_argument("--json", action="store_true", help="Emit redacted JSON report")
    parser.add_argument("--include-selftest", action="store_true")
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)

    result = scan_targets(
        [Path(t) for t in args.targets],
        display_root=args.root,
        include_selftest=args.include_selftest,
    )

    if args.json:
        sys.stdout.write(json.dumps(result, indent=2) + "\n")
    elif not args.quiet:
        for line in result["formatted"]:
            sys.stdout.write(line + "\n")
        if result["missing_targets"]:
            sys.stdout.write(
                f"Skipped missing optional targets: {', '.join(result['missing_targets'])}\n"
            )
        sys.stdout.write(
            f"Scanned {result['files_scanned']} files: "
            f"{result['critical_or_high']} CRITICAL/HIGH, {result['warnings']} WARN\n"
        )

    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
