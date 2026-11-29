#!/usr/bin/env python3
"""
Fluent 일일 스냅샷 백업 및 세션 종료 도우미 (Antigravity Edition)

[실생활 비유]
하교할 때 오늘 공부한 공책 6권을 날짜가 적힌 서랍(.backups/YYYYMMDD/)에 통째로
복사해 넣는 '하루 마감 안전 금고지기'입니다.
"""
import json
import shutil
import sys
from datetime import datetime
from pathlib import Path
from typing import Optional

# [1구역: 경로 해석기 연결]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fluent_paths import (  # noqa: E402
    ensure_backups_dir,
    force_utf8_io,
    resolve_data_dir,
)

force_utf8_io()


# [2구역: 일일 스냅샷 백업 함수 (다른 훅에서도 직접 호출 가능)]
def create_daily_snapshot(hook_payload: Optional[dict] = None) -> list[str]:
    """오늘 날짜(.backups/YYYYMMDD/) 폴더에 6종 JSON을 복사하고 백업된 파일명 목록을 반환합니다."""
    data = resolve_data_dir(hook_payload)
    if not data.exists():
        return []

    json_files = list(data.glob("*.json"))
    if not json_files:
        return []

    backup_dir = ensure_backups_dir(hook_payload) / datetime.now().strftime("%Y%m%d")
    backup_dir.mkdir(parents=True, exist_ok=True)

    backed_up = []
    for json_file in json_files:
        try:
            shutil.copy2(json_file, backup_dir / json_file.name)
            backed_up.append(json_file.name)
        except OSError:
            pass
    return backed_up


# [3구역: 단독 실행 또는 Stop 훅 직접 연결 시 진입점]
def main() -> None:
    try:
        payload = json.load(sys.stdin) if not sys.stdin.isatty() else {}
        if not isinstance(payload, dict):
            payload = {}
    except Exception:
        payload = {}

    is_agy = "hookEventName" in payload or "conversationId" in payload
    backed_up = create_daily_snapshot(payload)

    if is_agy:
        if payload.get("hookEventName") == "Stop":
            print(json.dumps({"decision": "stop"}))
        else:
            print("{}")
        sys.exit(0)

    if backed_up:
        bdir = ensure_backups_dir(payload) / datetime.now().strftime("%Y%m%d")
        print(f"[Fluent] 📦 Session backup created: {bdir}/")
        print(f"[Fluent] 💾 Files backed up: {', '.join(backed_up)}")

    profile_path = resolve_data_dir(payload) / "learner-profile.json"
    if profile_path.exists():
        try:
            with open(profile_path, "r", encoding="utf-8") as f:
                profile = json.load(f)
            print(f"[Fluent] 🔥 Current streak: {profile.get('current_streak_days', 0)} days")
            print(f"[Fluent] 📊 Total sessions: {profile.get('total_sessions', 0)}")
            print("[Fluent] 👋 Great work today!")
        except Exception as e:
            print(f"[Fluent] Could not read stats: {e}", file=sys.stderr)

    sys.exit(0)


if __name__ == "__main__":
    main()
