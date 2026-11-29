#!/usr/bin/env python3
"""
Fluent 데이터 검증 및 자동 백업 훅 (Antigravity PostToolUse + 호환 모드)

[실생활 비유]
서류 보관실의 '자동 검수 스캐너'입니다. 에이전트가 학습 데이터(.json)를 저장하거나 수정할 때마다
문법(JSON 형식)이 깨지지 않았는지 즉시 검사하고, 정상이면 타임스탬프 복사본(.backup-날짜시간)을
최대 10개까지 자동 보관합니다. 만약 깨진 JSON이 감지되면 다음 턴에 경고 알림표를 붙여 복구를 유도합니다.

Antigravity PostToolUse 계약:
  - 입력(stdin): {"toolCall": {"name": "write_file", "args": {"Path": "..."}}, ...}
  - 출력(stdout): 반드시 빈 JSON 객체 {} 반환
"""
import json
import os
import shutil
import sys
from datetime import datetime
from pathlib import Path

# [1구역: 경로 해석 및 중복 실행 방지기 불러오기]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fluent_paths import (  # noqa: E402
    force_utf8_io,
    is_duplicate_hook_event,
    resolve_data_dir,
)

force_utf8_io()
MAX_BACKUPS_PER_FILE = 10


# [2구역: 백업본 개수 회전 관리 (최근 10개 유지)]
def rotate_backups(file_path: str, keep: int = MAX_BACKUPS_PER_FILE) -> None:
    """특정 데이터 파일의 .backup-* 복사본을 최신순으로 정렬해 keep개만 남기고 정리합니다."""
    parent = Path(file_path).parent
    stem = Path(file_path).name
    backups = sorted(parent.glob(f"{stem}.backup-*"), reverse=True)
    for old in backups[keep:]:
        try:
            old.unlink()
        except OSError:
            pass


def _extract_file_path(hook_input: dict) -> str:
    """Antigravity(toolCall.args.Path)와 레거시(tool_input.file_path) 모두에서 파일 경로를 추출합니다."""
    tool_call = hook_input.get("toolCall")
    if isinstance(tool_call, dict):
        args = tool_call.get("args") or {}
        for key in ("Path", "TargetFile", "file_path", "path"):
            if args.get(key):
                return str(args[key])
    tool_input = hook_input.get("tool_input")
    if isinstance(tool_input, dict):
        for key in ("file_path", "Path", "path"):
            if tool_input.get(key):
                return str(tool_input[key])
    return ""


# [3구역: JSON 유효성 검증, 백업 생성 및 Antigravity JSON 응답 반환]
def main() -> None:
    try:
        hook_input = json.load(sys.stdin)
    except json.JSONDecodeError:
        hook_input = {}

    is_agy = "hookEventName" in hook_input or "toolCall" in hook_input or "conversationId" in hook_input

    if is_agy and is_duplicate_hook_event(hook_input, "validate-data"):
        print("{}")
        sys.exit(0)

    file_path = _extract_file_path(hook_input)
    if not file_path or not file_path.endswith(".json"):
        if is_agy:
            print("{}")
        sys.exit(0)

    data = resolve_data_dir(hook_input).resolve()
    try:
        resolved = Path(file_path).resolve()
        resolved.relative_to(data)
    except (ValueError, OSError):
        if is_agy:
            print("{}")
        sys.exit(0)

    if not os.path.exists(file_path):
        if is_agy:
            print("{}")
        sys.exit(0)

    alert_file = data / ".invalid-json-alert.txt"

    try:
        with open(file_path, "r", encoding="utf-8") as f:
            json.load(f)

        timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        backup_path = f"{file_path}.backup-{timestamp}"
        shutil.copy2(file_path, backup_path)
        rotate_backups(file_path)

        if alert_file.exists():
            try:
                alert_file.unlink()
            except OSError:
                pass

        if is_agy:
            print("{}")
        else:
            print(f"[Fluent] ✓ Data saved and validated: {file_path}")
            print(f"[Fluent] 💾 Backup created: {backup_path}")
        sys.exit(0)

    except json.JSONDecodeError as e:
        msg = (
            f"[Fluent] WARNING: Invalid JSON written to {file_path} ({e}). "
            f"Restore from the latest {file_path}.backup-* file immediately."
        )
        try:
            alert_file.write_text(msg, encoding="utf-8")
        except OSError:
            pass
        if is_agy:
            # Antigravity PostToolUse 계약 준수를 위해 stdout에는 {}를 출력하고,
            # 다음 PreInvocation에서 systemMessage로 경고를 주입합니다.
            print("{}")
            sys.exit(0)
        print(msg, file=sys.stderr)
        sys.exit(2)
    except Exception as e:
        if is_agy:
            print("{}")
            sys.exit(0)
        print(f"[Fluent] Error processing {file_path}: {e}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
