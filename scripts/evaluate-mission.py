#!/usr/bin/env python3
r"""
Fluent (Claude Code -> Antigravity) 하네스 컨버전 종합 자동 검증 스크립트

[실생활 비유]
리모델링이 끝난 새 학원 건물의 '최종 안전·기능 점검표(체크리스트)'입니다.
전기 배선(훅 JSON 계약), 교실 문패(plugin.json), 12과목 교재(SKILL.md 프론트매터),
시험 감독관(정답 유출 차단기), 성적 전산망(6종 DB 원자적 트랜잭션 및 한글 UTF-8 처리),
그리고 구형 클로드 잔재 제거 여부까지 총 10개 핵심 항목을 자동으로 점검하고 PASS/FAIL을 판정합니다.

실행 방법 (Windows CMD):
  cd C:\Users\domod\.gemini\antigravity\scratch\fluent
  python scripts\evaluate-mission.py
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

# [1구역: 경로 상수 및 출력 인코딩 고정]
for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8")
    except Exception:
        pass

REPO_ROOT = Path(__file__).resolve().parent.parent
GLOBAL_PLUGIN_DIR = Path.home() / ".gemini" / "config" / "plugins" / "fluent"

EXPECTED_SKILLS = [
    "fluent-setup",
    "fluent-learn",
    "fluent-vocab",
    "fluent-writing",
    "fluent-speaking",
    "fluent-reading",
    "fluent-review",
    "fluent-progress",
    "fluent-sm2-calculator",
    "fluent-feedback-formatter",
    "fluent-db-updater",
    "fluent-session-analyzer",
]

ALLOWED_PLUGIN_JSON_KEYS = {
    "name",
    "displayName",
    "version",
    "description",
    "logo",
    "suggestedPrompts",
    "author",
    "homepage",
    "repository",
    "disabled",
}


# [2구역: 검증 헬퍼 클래스]
class HarnessVerifier:
    def __init__(self) -> None:
        self.results: list[tuple[str, bool, str]] = []

    def check(self, title: str, ok: bool, detail: str = "") -> None:
        self.results.append((title, ok, detail))
        mark = "[PASS]" if ok else "[FAIL]"
        print(f"{mark} {title}" + (f" — {detail}" if detail else ""))


def parse_frontmatter(md_text: str) -> dict:
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n", md_text, re.S)
    if not m:
        return {}
    fm = {}
    current_key = None
    for line in m.group(1).splitlines():
        kv = re.match(r"^([a-zA-Z0-9_-]+):\s*(.*)$", line)
        if kv:
            current_key = kv.group(1)
            val = kv.group(2).strip()
            fm[current_key] = "" if val in (">-", ">", "|") else val
        elif current_key and line.startswith("  "):
            fm[current_key] = (fm[current_key] + " " + line.strip()).strip()
    return fm


# [3구역: 10대 핵심 요구사항 정밀 점검]
def main() -> None:
    v = HarnessVerifier()
    print("=" * 72)
    print(" Fluent Antigravity Harness Conversion — Automated Verification Suite")
    print("=" * 72)

    # 1. 레거시 Claude Code 전용 폴더(.claude, .claude-plugin, CLAUDE.md) 제거 확인
    legacy_left = [
        name
        for name in (".claude", ".claude-plugin", "CLAUDE.md")
        if (REPO_ROOT / name).exists()
    ]
    v.check(
        "1. Legacy Claude artifacts removed from workspace",
        len(legacy_left) == 0,
        "clean" if not legacy_left else f"remaining: {legacy_left}",
    )

    # 2. 글로벌 플러그인 plugin.json 스키마 및 로고 검증
    pjson_path = GLOBAL_PLUGIN_DIR / "plugin.json"
    try:
        pjson = json.loads(pjson_path.read_text(encoding="utf-8"))
        unknown_keys = set(pjson.keys()) - ALLOWED_PLUGIN_JSON_KEYS
        logo_ok = bool(pjson.get("logo")) and (GLOBAL_PLUGIN_DIR / pjson["logo"]).exists()
        prompts_ok = isinstance(pjson.get("suggestedPrompts"), list) and len(pjson["suggestedPrompts"]) == 3
        v.check(
            "2. Global plugin.json schema & logo asset",
            pjson.get("name") == "fluent" and not unknown_keys and logo_ok and prompts_ok,
            f"dir={GLOBAL_PLUGIN_DIR}, unknown_keys={sorted(unknown_keys)}",
        )
    except Exception as e:
        v.check("2. Global plugin.json schema & logo asset", False, str(e))

    # 3. hooks.json 위치(플러그인 루트 + 워크스페이스 .agents/) 및 Antigravity 이벤트 규격 검증
    try:
        ws_hooks = json.loads((REPO_ROOT / ".agents" / "hooks.json").read_text(encoding="utf-8"))
        pl_hooks = json.loads((GLOBAL_PLUGIN_DIR / "hooks.json").read_text(encoding="utf-8"))
        spec = pl_hooks.get("fluent-tutor-harness", {})
        events_ok = set(spec.keys()) == {"SessionStart", "PreInvocation", "PostToolUse", "Stop"}
        no_python3 = "python3" not in json.dumps(pl_hooks) and "bash " not in json.dumps(pl_hooks)
        v.check(
            "3. Antigravity hooks.json structure & Windows command safety",
            ws_hooks == pl_hooks and events_ok and no_python3,
            f"events={sorted(spec.keys())}",
        )
    except Exception as e:
        v.check("3. Antigravity hooks.json structure & Windows command safety", False, str(e))

    # 4. 12개 스킬 전수 검증 (워크스페이스 & 글로벌 플러그인 양쪽 프론트매터 및 클로드 잔재 제로 확인)
    skill_errors = []
    for root_label, sroot in [
        ("workspace", REPO_ROOT / ".agents" / "skills"),
        ("plugin", GLOBAL_PLUGIN_DIR / "skills"),
    ]:
        for sname in EXPECTED_SKILLS:
            spath = sroot / sname / "SKILL.md"
            if not spath.exists():
                skill_errors.append(f"{root_label}:{sname} missing")
                continue
            txt = spath.read_text(encoding="utf-8")
            fm = parse_frontmatter(txt)
            if fm.get("name") != sname or not fm.get("description"):
                skill_errors.append(f"{root_label}:{sname} invalid frontmatter")
            for forbidden in ("allowed-tools:", "disable-model-invocation:", "CLAUDE_PLUGIN_ROOT", "AskUserQuestion", "<<'EOF'"):
                if forbidden in txt:
                    skill_errors.append(f"{root_label}:{sname} contains forbidden '{forbidden}'")
    v.check(
        "4. All 12 SKILL.md files converted (workspace + global plugin)",
        len(skill_errors) == 0,
        f"12/12 verified in both locations" if not skill_errors else "; ".join(skill_errors[:5]),
    )

    # 5. 규칙 파일 크기 제한(<24KB) 및 컨텍스트 게이팅 검증
    ws_rule = REPO_ROOT / "AGENTS.md"
    pl_rule = GLOBAL_PLUGIN_DIR / "rules" / "AGENTS.md"
    rules_ok = (
        ws_rule.exists()
        and pl_rule.exists()
        and ws_rule.stat().st_size < 24000
        and pl_rule.stat().st_size < 24000
        and "Stay completely inactive" in pl_rule.read_text(encoding="utf-8")
    )
    v.check(
        "5. Workspace & Global rules/AGENTS.md (<24KB & context-gated)",
        rules_ok,
        f"ws={ws_rule.stat().st_size}B, plugin={pl_rule.stat().st_size}B",
    )

    # 6. answer-leak-guard.py --selftest (원본 + Antigravity transcript 케이스)
    proc_self = subprocess.run(
        [sys.executable, str(GLOBAL_PLUGIN_DIR / "hooks" / "answer-leak-guard.py"), "--selftest"],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    v.check(
        "6. Answer-leak guard selftest (Claude + Antigravity transcripts)",
        proc_self.returncode == 0,
        proc_self.stdout.strip() or proc_self.stderr.strip(),
    )

    # 7. Antigravity 4대 훅 실시간 stdin -> stdout JSON 계약 시뮬레이션 테스트
    tmp_dir = Path(tempfile.mkdtemp(prefix="fluent-agy-verify-"))
    try:
        env = dict(os.environ, FLUENT_DATA_DIR=str(tmp_dir / "data"))
        # (a) SessionStart in Fluent workspace -> valid JSON with injectSteps
        p_start = subprocess.run(
            [sys.executable, str(GLOBAL_PLUGIN_DIR / "hooks" / "session-start.py")],
            input=json.dumps(
                {
                    "hookEventName": "SessionStart",
                    "conversationId": "verify-conv-1",
                    "workspacePaths": [str(REPO_ROOT)],
                    "cwd": str(REPO_ROOT),
                }
            ),
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=env,
        )
        out_start = json.loads(p_start.stdout)

        # (b) SessionStart in non-Fluent workspace with no profile -> silent {}
        p_start_other = subprocess.run(
            [sys.executable, str(GLOBAL_PLUGIN_DIR / "hooks" / "session-start.py")],
            input=json.dumps(
                {
                    "hookEventName": "SessionStart",
                    "conversationId": "verify-conv-2",
                    "workspacePaths": [str(tmp_dir)],
                    "cwd": str(tmp_dir),
                }
            ),
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=env,
        )
        out_start_other = json.loads(p_start_other.stdout)

        # (c) PreInvocation with /fluent-vocab -> injects guard reminder
        p_pre = subprocess.run(
            [sys.executable, str(GLOBAL_PLUGIN_DIR / "hooks" / "answer-leak-guard.py")],
            input=json.dumps(
                {
                    "hookEventName": "PreInvocation",
                    "conversationId": "verify-conv-3",
                    "invocationNum": 1,
                    "lastUserInput": "/fluent-vocab",
                }
            ),
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=env,
        )
        out_pre = json.loads(p_pre.stdout)

        # (d) Stop hook when PLANNER_RESPONSE leaks an answer -> {"decision": "continue", "reason": ...}
        tp = tmp_dir / "transcript.jsonl"
        tp.write_text(
            "\n".join(
                [
                    json.dumps(
                        {
                            "type": "USER_INPUT",
                            "content": "<USER_REQUEST>\n/fluent-vocab\n</USER_REQUEST>",
                        }
                    ),
                    json.dumps(
                        {
                            "type": "PLANNER_RESPONSE",
                            "content": "## Word 1/5\n\n**English:** call it a day\n\n**Type your answer:**\n\n오늘 일과를 마무리하다",
                        },
                        ensure_ascii=False,
                    ),
                ]
            )
            + "\n",
            encoding="utf-8",
        )
        p_stop_leak = subprocess.run(
            [sys.executable, str(GLOBAL_PLUGIN_DIR / "hooks" / "answer-leak-guard.py")],
            input=json.dumps(
                {
                    "hookEventName": "Stop",
                    "conversationId": "verify-conv-4",
                    "executionNum": 0,
                    "continuationActive": False,
                    "terminationReason": "NO_TOOL_CALL",
                    "transcriptPath": str(tp),
                }
            ),
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=env,
        )
        out_stop_leak = json.loads(p_stop_leak.stdout)

        # (e) PostToolUse on valid JSON inside data_dir -> creates .backup-* and prints {}
        (tmp_dir / "data").mkdir(parents=True, exist_ok=True)
        sample_json = tmp_dir / "data" / "learner-profile.json"
        sample_json.write_text(json.dumps({"learner": {"name": "Eunik", "target_language": "English"}}), encoding="utf-8")
        p_post = subprocess.run(
            [sys.executable, str(GLOBAL_PLUGIN_DIR / "hooks" / "validate-data.py")],
            input=json.dumps(
                {
                    "hookEventName": "PostToolUse",
                    "conversationId": "verify-conv-5",
                    "stepIdx": 1,
                    "toolCall": {"id": "t1", "name": "write_file", "args": {"Path": str(sample_json)}},
                }
            ),
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=env,
        )
        out_post = json.loads(p_post.stdout)
        backups_created = list((tmp_dir / "data").glob("learner-profile.json.backup-*"))

        hooks_contract_ok = (
            "injectSteps" in out_start
            and out_start_other == {}
            and "injectSteps" in out_pre
            and out_stop_leak.get("decision") == "continue"
            and "ANSWER LEAK" in out_stop_leak.get("reason", "")
            and out_post == {}
            and len(backups_created) == 1
        )
        v.check(
            "7. Live Antigravity Hook JSON contracts (SessionStart/PreInvocation/PostToolUse/Stop)",
            hooks_contract_ok,
            f"Stop leak decision={out_stop_leak.get('decision')}, PostToolUse backups={len(backups_created)}",
        )

        # 8. 중복 훅 실행 방지기(Deduplicator) 동작 검증
        p_dup = subprocess.run(
            [sys.executable, str(GLOBAL_PLUGIN_DIR / "hooks" / "answer-leak-guard.py")],
            input=json.dumps(
                {
                    "hookEventName": "PreInvocation",
                    "conversationId": "verify-conv-3",
                    "invocationNum": 1,
                    "lastUserInput": "/fluent-vocab",
                }
            ),
            capture_output=True,
            text=True,
            encoding="utf-8",
            env=env,
        )
        v.check(
            "8. Dual-mode hook deduplication (workspace + global plugin no-double-fire)",
            json.loads(p_dup.stdout) == {},
            "second identical event cleanly suppressed -> {}",
        )
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    # 9. update-db.py 전체 단위 테스트 스위트 (기존 18개 + 한국어 UTF-8 --file 테스트 = 19개)
    p_unit = subprocess.run(
        [sys.executable, str(REPO_ROOT / "tests" / "test_update_db.py")],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    v.check(
        "9. Atomic DB update unit test suite (tests/test_update_db.py)",
        p_unit.returncode == 0,
        (p_unit.stderr.strip().splitlines()[-1] if p_unit.stderr.strip() else "OK"),
    )

    # 10. read-db.py + backup-snapshot.py 크로스플랫폼 실행 검증
    p_backup = subprocess.run(
        [sys.executable, str(GLOBAL_PLUGIN_DIR / "hooks" / "backup-snapshot.py")],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    v.check(
        "10. Pure-Python cross-platform backup-snapshot.py (replaces Bash script)",
        p_backup.returncode == 0,
        p_backup.stdout.strip(),
    )

    print("=" * 72)
    passed = sum(1 for _, ok, _ in v.results if ok)
    total = len(v.results)
    print(f" RESULT: {passed}/{total} CHECKS PASSED")
    print("=" * 72)
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
