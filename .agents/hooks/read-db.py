#!/usr/bin/env python3
"""
Fluent 통합 데이터베이스 리더 스크립트 (Antigravity Edition)

[실생활 비유]
수업을 시작하기 직전 선생님이 학생의 생활기록부 6권(프로필, 진도, 오답노트, 숙련도,
복습 카드함, 수업 일지)을 한 번에 책상 위에 펼쳐놓고, '오늘 복습할 단어 수'와
'다음 수업 번호(session-NNN)'까지 자동 계산해 주는 일괄 조회 도구입니다.

종료 코드(Exit codes):
  0 = 6개 데이터베이스 모두 정상 로드 완료
  1 = 일부 파일 누락 (/fluent-setup 온보딩 필요 상태, _warnings 포함)
  2 = 치명적 읽기 오류
"""
import json
import re
import sys
from datetime import datetime, timedelta
from pathlib import Path

# [1구역: 경로 해석기 연결 및 UTF-8 입출력 고정]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fluent_paths import (  # noqa: E402
    backups_dir,
    data_dir,
    force_utf8_io,
    results_dir,
)

force_utf8_io()
DATA_DIR = data_dir()

# [2구역: 6종 핵심 JSON 데이터베이스 파일 목록 정의]
FILES = {
    "learner_profile": DATA_DIR / "learner-profile.json",
    "progress_db": DATA_DIR / "progress-db.json",
    "mistakes_db": DATA_DIR / "mistakes-db.json",
    "mastery_db": DATA_DIR / "mastery-db.json",
    "spaced_repetition": DATA_DIR / "spaced-repetition.json",
    "session_log": DATA_DIR / "session-log.json",
}


# [3구역: JSON 안전 로드 및 다음 세션 ID 계산 함수]
def load_json(path: Path):
    """파일이 존재하면 UTF-8로 읽어 딕셔너리로 반환하고, 없으면 None을 반환합니다."""
    if not path.exists():
        return None
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def next_session_id(sessions: list) -> str:
    """마지막 세션 ID('session-004')에서 숫자를 뽑아 +1 한 'session-005'를 생성합니다."""
    if not sessions:
        return "session-001"
    last_id = sessions[-1].get("session_id", "")
    m = re.search(r"(\d+)", last_id)
    if m:
        return f"session-{int(m.group(1)) + 1:03d}"
    return f"session-{len(sessions) + 1:03d}"


# [4구역: 전체 DB 통합 조회 및 파생 지표(오늘 복습량·연속 학습일) 계산]
def main() -> None:
    databases = {}
    missing = []

    for key, path in FILES.items():
        data = load_json(path)
        if data is None:
            missing.append(str(path))
            databases[key] = {}
        else:
            databases[key] = data

    now = datetime.now()
    today = now.strftime("%Y-%m-%d")
    yesterday = (now - timedelta(days=1)).strftime("%Y-%m-%d")

    # SM-2 간격 반복 큐에서 오늘 날짜 이하(만기 도래)인 복습 항목 추출
    sr = databases.get("spaced_repetition", {})
    items = sr.get("items", {})
    if isinstance(items, dict):
        due_items = [
            iid
            for iid, item in items.items()
            if (item.get("due_date") or item.get("next_review_date") or "") != ""
            and (item.get("due_date") or item.get("next_review_date") or "") <= today
        ]
    else:
        due_items = []

    log = databases.get("session_log", {})
    sessions = log.get("sessions", [])

    profile = databases.get("learner_profile", {})
    last_updated = profile.get("last_updated", "")
    streak_active = last_updated in (today, yesterday)
    try:
        days_since = (
            (now - datetime.strptime(last_updated, "%Y-%m-%d")).days
            if last_updated
            else None
        )
    except ValueError:
        days_since = None

    result = {
        "databases": databases,
        "computed": {
            "today": today,
            "due_reviews_count": len(due_items),
            "due_review_items": due_items,
            "next_session_id": next_session_id(sessions),
            "streak_active": streak_active,
            "days_since_last_session": days_since,
            "data_dir": str(DATA_DIR),
            "results_dir": str(results_dir()),
            "backups_dir": str(backups_dir()),
        },
    }

    if missing:
        result["_warnings"] = [f"Missing file: {m}" for m in missing]

    json.dump(result, sys.stdout, indent=2, ensure_ascii=False)
    print()

    sys.exit(1 if missing else 0)


if __name__ == "__main__":
    main()
