#!/usr/bin/env python3
"""Unified CLI runner for Family Stick RPG — Treehouse Legends E2E suites.

Supports:
  --dist PATH        Serve built static dist/ with verbatim Shenanigans CSP
  --base-url URL     Reverse-proxy fixed upstream URL with verbatim Shenanigans CSP
  --tier 1|2|3|4|all Select E2E tier(s) (default: all)
  --viewport V       desktop | mobile | both (default: desktop)
  --pattern GLOB     unittest file discovery pattern (default: test_*.py)
  --out-dir PATH     Artifact directory (default: tests/e2e/artifacts)
  --json-report PATH Write structured JSON test report
  --scan-only        Run redacted static security scanner only
  --dist-only        With --scan-only, scan only --dist without repo src/
  --allow-empty      Allow 0 matched tests without failing
  --list-tests       List discovered tests & tier counts without launching browser
  --selftest         Run strictly isolated harness self-test (_selftest/selftest_harness.py)
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import unittest
from pathlib import Path
from typing import Any

E2E_DIR = Path(__file__).resolve().parent
REPO_ROOT = E2E_DIR.parents[1]
if str(E2E_DIR) not in sys.path:
    sys.path.insert(0, str(E2E_DIR))

from security_scan import scan_targets
from server import E2EServer

TIERS = ("1", "2", "3", "4")


def _iter_test_ids(suite: unittest.TestSuite) -> list[str]:
    ids: list[str] = []
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            ids.extend(_iter_test_ids(item))
        else:
            ids.append(item.id())
    return ids


def _discover_tier(tier: str, pattern: str) -> unittest.TestSuite:
    tier_dir = E2E_DIR / "suites" / f"tier{tier}"
    loader = unittest.TestLoader()
    return loader.discover(
        start_dir=str(tier_dir),
        pattern=pattern,
        top_level_dir=str(E2E_DIR),
    )


def _selected_tiers(tier_arg: str) -> list[str]:
    if tier_arg == "all":
        return list(TIERS)
    if tier_arg in TIERS:
        return [tier_arg]
    raise ValueError(f"Invalid --tier value: {tier_arg!r}")


class _StructuredResult(unittest.TextTestResult):
    def __init__(self, *args: Any, viewport: str = "desktop", **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self.viewport = viewport
        self.records: list[dict[str, Any]] = []
        self._start_times: dict[str, float] = {}

    def startTest(self, test: unittest.TestCase) -> None:  # noqa: N802
        self._start_times[test.id()] = time.monotonic()
        super().startTest(test)

    def _elapsed_ms(self, test: unittest.TestCase) -> int:
        started = self._start_times.pop(test.id(), time.monotonic())
        return int(round((time.monotonic() - started) * 1000))

    def addSuccess(self, test: unittest.TestCase) -> None:  # noqa: N802
        super().addSuccess(test)
        self.records.append(
            {"id": test.id(), "viewport": self.viewport, "status": "pass", "duration_ms": self._elapsed_ms(test)}
        )

    def addFailure(self, test: unittest.TestCase, err: Any) -> None:  # noqa: N802
        super().addFailure(test, err)
        self.records.append(
            {
                "id": test.id(),
                "viewport": self.viewport,
                "status": "fail",
                "duration_ms": self._elapsed_ms(test),
                "message": str(err[1])[:600],
            }
        )

    def addError(self, test: unittest.TestCase, err: Any) -> None:  # noqa: N802
        super().addError(test, err)
        self.records.append(
            {
                "id": test.id(),
                "viewport": self.viewport,
                "status": "error",
                "duration_ms": self._elapsed_ms(test),
                "message": str(err[1])[:600],
            }
        )


def _cmd_list_tests(tier_arg: str, pattern: str) -> int:
    counts: dict[str, int] = {}
    total = 0
    for t in _selected_tiers(tier_arg):
        suite = _discover_tier(t, pattern)
        ids = _iter_test_ids(suite)
        leaked = [i for i in ids if "_selftest" in i or "selftest" in i.lower()]
        if leaked:
            sys.stderr.write(f"ERROR: selftest leaked into discovery: {leaked}\n")
            return 2
        counts[f"T{t}"] = len(ids)
        total += len(ids)
        sys.stdout.write(f"=== Tier {t} ({len(ids)} tests) ===\n")
        for tid in ids:
            sys.stdout.write(f"  {tid}\n")
    summary = " ".join(f"{k}={v}" for k, v in counts.items())
    sys.stdout.write(f"SUMMARY: {summary} TOTAL={total}\n")
    return 0


def _write_json_report(path: Path | None, report: dict[str, Any]) -> None:
    if path is None:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")


def _cmd_scan_only(dist_arg: Path | None, *, dist_only: bool = False) -> int:
    dist_path = dist_arg.resolve() if dist_arg else (REPO_ROOT / "dist")
    if not dist_path.exists():
        sys.stderr.write(f"ERROR: --dist path does not exist for --scan-only: {dist_path}\n")
        return 2
    targets: list[Path] = [dist_path]
    if not dist_only:
        for opt in (REPO_ROOT / "src", REPO_ROOT / "shenanigans-integration"):
            if opt.exists():
                targets.append(opt)
            else:
                sys.stdout.write(f"Note: optional target missing, skipped: {opt}\n")
    res = scan_targets(targets, display_root=REPO_ROOT)
    for line in res["formatted"]:
        sys.stdout.write(line + "\n")
    sys.stdout.write(
        f"Scan complete: {res['files_scanned']} files, "
        f"{res['critical_or_high']} CRITICAL/HIGH, {res['warnings']} WARN\n"
    )
    return 0 if res["ok"] else 1


def _cmd_selftest() -> int:
    script = E2E_DIR / "_selftest" / "selftest_harness.py"
    if not script.is_file():
        sys.stderr.write(f"ERROR: selftest script missing: {script}\n")
        return 2
    proc = subprocess.run([sys.executable, str(script)], check=False)
    return int(proc.returncode)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Family Stick RPG — Treehouse Legends E2E Runner")
    parser.add_argument("--dist", type=Path, help="Built dist/ directory")
    parser.add_argument("--base-url", type=str, help="Upstream http(s) URL to proxy under CSP")
    parser.add_argument("--tier", choices=("1", "2", "3", "4", "all"), default="all")
    parser.add_argument("--viewport", choices=("desktop", "mobile", "both"), default="desktop")
    parser.add_argument("--pattern", default="test_*.py")
    parser.add_argument("--out-dir", type=Path, default=E2E_DIR / "artifacts")
    parser.add_argument("--json-report", type=Path)
    parser.add_argument("--scan-only", action="store_true")
    parser.add_argument(
        "--dist-only",
        action="store_true",
        help="With --scan-only, scan only --dist without repo src/",
    )
    parser.add_argument(
        "--allow-empty",
        action="store_true",
        help="Allow 0 matched tests without failing",
    )
    parser.add_argument("--list-tests", action="store_true")
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args(argv)

    if args.selftest:
        return _cmd_selftest()
    if args.list_tests:
        return _cmd_list_tests(args.tier, args.pattern)
    if args.scan_only:
        return _cmd_scan_only(args.dist, dist_only=args.dist_only)

    if args.dist is not None and args.base_url is not None:
        msg = "ERROR: pass either --dist or --base-url, not both"
        sys.stderr.write(msg + "\n")
        _write_json_report(
            args.json_report,
            {
                "ok": False,
                "error": msg,
                "tiers": _selected_tiers(args.tier),
                "viewports": ["desktop", "mobile"] if args.viewport == "both" else [args.viewport],
                "duration_s": 0.0,
                "total": 0,
                "passed": 0,
                "failed": 0,
                "errors": 1,
                "tests": [],
            },
        )
        return 2

    out_dir = args.out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    os.environ["E2E_OUT_DIR"] = str(out_dir)

    viewports = ["desktop", "mobile"] if args.viewport == "both" else [args.viewport]
    tiers = _selected_tiers(args.tier)

    dist_path = args.dist.resolve() if args.dist else (REPO_ROOT / "dist")
    if args.base_url is not None:
        try:
            server = E2EServer(base_url=args.base_url, port=0)
        except ValueError as exc:
            msg = f"INVALID_BASE_URL: {exc}"
            sys.stderr.write(msg + "\n")
            _write_json_report(
                args.json_report,
                {
                    "ok": False,
                    "error": msg,
                    "tiers": tiers,
                    "viewports": viewports,
                    "duration_s": 0.0,
                    "total": 0,
                    "passed": 0,
                    "failed": 0,
                    "errors": 1,
                    "tests": [],
                },
            )
            return 2
    else:
        if not (dist_path / "index.html").is_file():
            msg = (
                f"CONTRACT_MISSING: built dist/index.html not found at {dist_path / 'index.html'}. "
                "Pass --dist PATH or --base-url URL (or run --list-tests / --selftest)."
            )
            sys.stderr.write(msg + "\n")
            _write_json_report(
                args.json_report,
                {
                    "ok": False,
                    "error": msg,
                    "tiers": tiers,
                    "viewports": viewports,
                    "duration_s": 0.0,
                    "total": 0,
                    "passed": 0,
                    "failed": 0,
                    "errors": 1,
                    "tests": [],
                },
            )
            return 2
        server = E2EServer(dist=dist_path, port=0)
        os.environ["E2E_DIST_DIR"] = str(dist_path)

    all_records: list[dict[str, Any]] = []
    overall_ok = True
    started_at = time.time()

    with server as srv:
        os.environ["E2E_ACTIVE_URL"] = srv.url
        os.environ["E2E_ACTIVE_MOCK_HOST_URL"] = srv.mock_host_url
        for vp in viewports:
            os.environ["E2E_VIEWPORT"] = vp
            combined = unittest.TestSuite()
            for t in tiers:
                combined.addTests(_discover_tier(t, args.pattern))

            def _make_result(stream: Any, descriptions: bool, verbosity: int) -> _StructuredResult:
                return _StructuredResult(stream, descriptions, verbosity, viewport=vp)

            runner = unittest.TextTestRunner(
                stream=sys.stdout,
                verbosity=2,
                resultclass=_make_result,
            )
            sys.stdout.write(f"\n=== Running Tiers {','.join(tiers)} [{vp}] against {srv.url} ===\n")
            res = runner.run(combined)
            assert isinstance(res, _StructuredResult)
            all_records.extend(res.records)
            if not res.wasSuccessful():
                overall_ok = False

    empty_fail = len(all_records) == 0 and not args.allow_empty
    if empty_fail:
        overall_ok = False
        sys.stderr.write(
            f"ERROR: 0 tests matched --tier {args.tier} --pattern {args.pattern!r} "
            "(pass --allow-empty to override)\n"
        )

    report: dict[str, Any] = {
        "ok": overall_ok,
        "tiers": tiers,
        "viewports": viewports,
        "duration_s": round(time.time() - started_at, 2),
        "total": len(all_records),
        "passed": sum(1 for r in all_records if r["status"] == "pass"),
        "failed": sum(1 for r in all_records if r["status"] == "fail"),
        "errors": sum(1 for r in all_records if r["status"] == "error"),
        "tests": all_records,
    }
    if empty_fail:
        report["error"] = "ZERO_TESTS_MATCHED"
    _write_json_report(args.json_report, report)

    sys.stdout.write(
        f"\nE2E RESULT: {report['passed']}/{report['total']} passed, "
        f"{report['failed']} failed, {report['errors']} errors ({report['duration_s']}s)\n"
    )
    if empty_fail:
        return 2
    return 0 if overall_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
