#!/usr/bin/env python3
"""
Fluent 세션 시작 환영 훅 (Antigravity SessionStart 계약 완벽 대응)

[실생활 비유]
학생이 어학원 강의실 문을 열고 들어왔을 때, 칠판 한쪽에 오늘의 연속 출석일(🔥 Streak)과
복습해야 할 단어 카드 개수(📅 Due Reviews)를 깔끔하게 띄워주는 '등교 환영 알림판'입니다.
단, 다른 코딩 프로젝트를 작업할 때는 방해하지 않도록 조용히 대기합니다!

Antigravity SessionStart 계약:
  - 입력(stdin): {"conversationId": "...", "workspacePaths": [...], "cwd": "...", "hookEventName": "SessionStart"}
  - 출력(stdout): {"injectSteps": [{"systemMessage": {"systemMessage": "...", "metadata": {"user_markdown": "..."}}}]} 또는 {}
"""
import json
import sys
from datetime import datetime
from pathlib import Path

# [1구역: 경로 해석 및 중복 방지 모듈 연결]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fluent_paths import (  # noqa: E402
    force_utf8_io,
    is_duplicate_hook_event,
    resolve_data_dir,
)

force_utf8_io()


# [2구역: 현재 열려 있는 워크스페이스가 Fluent 전용 강의실인지 판별]
def _is_fluent_workspace(payload: dict) -> bool:
    candidates = []
    for wp in payload.get("workspacePaths") or []:
        if wp:
            candidates.append(Path(wp))
    if payload.get("cwd"):
        candidates.append(Path(payload["cwd"]))
    for c in candidates:
        try:
            if (c / "LEARNING_SYSTEM.md").exists():
                return True
        except OSError:
            continue
    return False


def _count_due_reviews(sr_path: Path) -> int:
    if not sr_path.exists():
        return 0
    try:
        with open(sr_path, "r", encoding="utf-8") as f:
            sr_data = json.load(f)
        today = datetime.now().strftime("%Y-%m-%d")
        items = sr_data.get("items", {})
        iterable = items.values() if isinstance(items, dict) else items
        due_count = 0
        for item in iterable:
            if isinstance(item, dict):
                due = item.get("due_date") or item.get("next_review_date", "")
                if due and due <= today:
                    due_count += 1
        return due_count
    except Exception:
        return 0


# [3구역: 환영 메시지 구성 및 Antigravity JSON 형식 출력]
def main() -> None:
    try:
        payload = json.load(sys.stdin)
        if not isinstance(payload, dict):
            payload = {}
    except Exception:
        payload = {}

    is_agy = "hookEventName" in payload or "conversationId" in payload or "workspacePaths" in payload

    if is_agy and is_duplicate_hook_event(payload, "session-start"):
        print("{}")
        sys.exit(0)

    in_fluent_ws = _is_fluent_workspace(payload)
    data = resolve_data_dir(payload)
    profile_path = data / "learner-profile.json"

    # 아직 학습 프로필이 없는 경우
    if not profile_path.exists():
        if not is_agy:
            print("[Fluent] 🌍 Welcome to Fluent (Antigravity Edition)!")
            print("[Fluent] 📝 Run /fluent-setup to create your personalized English/language profile")
            sys.exit(0)
        if in_fluent_ws:
            md = (
                "🌍 **Fluent (Antigravity Edition)** 에 오신 것을 환영합니다!\n"
                "- 처음이시라면 `/fluent-setup` 을 입력해 영어(또는 원하는 외국어) 맞춤 학습 프로필을 만들어 보세요."
            )
            sys_msg = (
                "[Fluent] No learner-profile.json found yet. Wait for the user's request; "
                "if they want to begin learning, guide them to `/fluent-setup`."
            )
            print(
                json.dumps(
                    {
                        "injectSteps": [
                            {
                                "systemMessage": {
                                    "systemMessage": sys_msg,
                                    "metadata": {"user_markdown": md},
                                }
                            }
                        ]
                    },
                    ensure_ascii=False,
                )
            )
        else:
            # 일반 코딩 워크스페이스에서는 방해하지 않고 무응답({}) 처리
            print("{}")
        sys.exit(0)

    # 학습 프로필이 존재하는 경우
    try:
        with open(profile_path, "r", encoding="utf-8") as f:
            profile = json.load(f)

        learner = profile.get("learner", {})
        name = learner.get("name", "Learner")
        target_lang = learner.get("target_language", "English")
        current_level = learner.get("current_level", "...")
        target_level = learner.get("target_level", "...")
        streak = profile.get("current_streak_days", 0)
        due_count = _count_due_reviews(data / "spaced-repetition.json")

        if not is_agy:
            print(f"[Fluent] 🌍 Welcome back, {name}!")
            print(f"[Fluent] 📚 Learning: {target_lang} ({current_level} → {target_level})")
            print(f"[Fluent] 🔥 Streak: {streak} days")
            if due_count > 0:
                print(f"[Fluent] 📅 {due_count} items due for review today - Run /fluent-review!")
            sys.exit(0)

        if in_fluent_ws:
            lines = [
                f"🌍 **Welcome back, {name}!** (`{target_lang}` · `{current_level} → {target_level}` · 🔥 `{streak}일 연속`)"
            ]
            if due_count > 0:
                lines.append(f"- 📅 오늘 복습할 항목 **{due_count}개** 대기 중 → `/fluent-review` 또는 `/fluent-learn` 으로 시작해 보세요!")
            else:
                lines.append("- ✨ 오늘 복습 큐 완료! `/fluent-learn`, `/fluent-vocab`, `/fluent-speaking`, `/fluent-writing` 중 원하는 세션을 시작해 보세요.")
            sys_msg = (
                f"[Fluent] Active learner: {name}, target={target_lang} ({current_level}->{target_level}), "
                f"streak={streak}d, due_reviews={due_count}, data_dir={data}. "
                "Do not start a practice session unless the user explicitly invokes a /fluent-* command."
            )
            print(
                json.dumps(
                    {
                        "injectSteps": [
                            {
                                "systemMessage": {
                                    "systemMessage": sys_msg,
                                    "metadata": {"user_markdown": "\n".join(lines)},
                                }
                            }
                        ]
                    },
                    ensure_ascii=False,
                )
            )
        elif due_count > 0:
            # 다른 워크스페이스에서는 모델 컨텍스트는 전혀 건드리지 않고(systemMessage=""),
            # 복습 항목이 있을 때만 사용자에게 한 줄 알림 배지만 표시
            badge = f"🌍 **Fluent 알림**: {name}님, 오늘 `{target_lang}` 복습 항목 **{due_count}개**가 대기 중입니다 (`/fluent-review`)."
            print(
                json.dumps(
                    {
                        "injectSteps": [
                            {
                                "systemMessage": {
                                    "systemMessage": "",
                                    "metadata": {"user_markdown": badge},
                                }
                            }
                        ]
                    },
                    ensure_ascii=False,
                )
            )
        else:
            print("{}")

    except Exception:
        print("{}" if is_agy else "[Fluent] Error loading profile", file=sys.stdout if is_agy else sys.stderr)

    sys.exit(0)


if __name__ == "__main__":
    main()
