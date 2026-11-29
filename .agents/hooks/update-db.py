#!/usr/bin/env python3
"""
Fluent 통합 데이터베이스 원자적 업데이트 스크립트 (Antigravity Edition)

[실생활 비유]
은행 창구의 '일괄 정산 시스템'과 같습니다. 수업이 끝났을 때 단 하나의 정산표(JSON)만 넣으면:
1) 기존 장부 6권을 안전 금고(.backups/pre-update-세션ID)에 먼저 복사해 두고,
2) 임시 종이(.tmp)에 새 기록을 모두 적어 이상이 없는지 확인한 뒤(1단계 장바구니 flush),
3) 6권을 동시에 최종 교체(2단계 최종 결제 os.replace)하여 데이터 꼬임을 100% 방지합니다.

지원하는 3가지 입력 방식 (Windows PowerShell 완벽 호환!):
  1. 파일 지정 방식 (권장, 한글/이모지 깨짐 제로):
     python update-db.py --file session-payload.json
  2. 명령줄 인자 방식:
     python update-db.py "{\"session_id\": \"session-001\", \"date\": \"2026-11-28\"}"
  3. 표준 입력(stdin) 파이프 방식:
     type payload.json | python update-db.py

종료 코드: 0=성공, 1=입력값 검증 오류(파일 미변경), 2=입출력/저장 오류(파일 미변경)
"""
import copy
import json
import math
import os
import re
import shutil
import sys
from datetime import datetime, timedelta
from pathlib import Path

# [1구역: 경로 해석기 연결 및 필수 폴더 준비]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fluent_paths import (  # noqa: E402
    ensure_backups_dir,
    ensure_data_dir,
    ensure_results_dir,
    force_utf8_io,
)

force_utf8_io()
DATA_DIR = ensure_data_dir()
BACKUP_DIR = ensure_backups_dir()


# [2구역: 파일 안전 읽기·2단계 원자적 저장(Two-Phase Commit)·날짜 계산 유틸리티]
def load_json(path: Path) -> dict:
    """JSON 파일을 UTF-8로 읽어 딕셔너리로 반환합니다."""
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def save_all(files: dict, data: dict) -> None:
    """6개 DB를 .json.tmp 임시 파일에 먼저 기록·디스크 동기화(fsync)한 뒤 한꺼번에 교체합니다."""
    staged = []
    try:
        for key, path in files.items():
            tmp_path = path.with_suffix(".json.tmp")
            with open(tmp_path, "w", encoding="utf-8") as f:
                json.dump(data[key], f, indent=2, ensure_ascii=False)
                f.write("\n")
                f.flush()
                os.fsync(f.fileno())
            staged.append((tmp_path, path))
    except Exception:
        for path in files.values():
            try:
                path.with_suffix(".json.tmp").unlink(missing_ok=True)
            except OSError:
                pass
        raise
    for tmp_path, path in staged:
        # os.replace는 Windows에서도 기존 파일을 원자적으로 덮어씁니다.
        os.replace(str(tmp_path), str(path))


def parse_date(s: str) -> datetime:
    return datetime.strptime(s, "%Y-%m-%d")


def date_str(d: datetime) -> str:
    return d.strftime("%Y-%m-%d")


def tomorrow(today_str: str) -> str:
    return date_str(parse_date(today_str) + timedelta(days=1))


def yesterday(today_str: str) -> str:
    return date_str(parse_date(today_str) - timedelta(days=1))


def date_plus_days(today_str: str, days: int) -> str:
    return date_str(parse_date(today_str) + timedelta(days=days))


def get_week_start(today_str: str) -> str:
    d = parse_date(today_str)
    monday = d - timedelta(days=d.weekday())
    return date_str(monday)


# [3구역: 마일스톤(성취 배지) 입력값 정규화 및 백업/복원 처리]
def normalize_milestones(session: dict) -> list:
    """milestones 배열의 문자열 또는 객체를 표준 형식으로 검증·정규화합니다."""
    raw = session.get("milestones", [])
    if not raw:
        session["milestones"] = []
        return []
    if not isinstance(raw, list):
        print(
            f"[Fluent] Error: 'milestones' must be a list, got {type(raw).__name__}",
            file=sys.stderr,
        )
        sys.exit(1)

    outer_date = session["date"]
    outer_sid = session["session_id"]
    normalized = []

    for i, ms in enumerate(raw):
        if isinstance(ms, str):
            text = ms.strip()
            if not text:
                print(
                    f"[Fluent] Error: milestone at index {i} is an empty string",
                    file=sys.stderr,
                )
                sys.exit(1)
            when = outer_date
        elif isinstance(ms, dict):
            text = ms.get("milestone")
            if not isinstance(text, str) or not text.strip():
                print(
                    f"[Fluent] Error: milestone at index {i} must have a non-empty string 'milestone' field",
                    file=sys.stderr,
                )
                sys.exit(1)
            text = text.strip()
            when = outer_date
            d = ms.get("date")
            if isinstance(d, str) and d.strip():
                try:
                    parse_date(d.strip())
                    when = d.strip()
                except (ValueError, TypeError):
                    when = outer_date
        else:
            print(
                f"[Fluent] Error: milestone at index {i} must be a string or object, got {type(ms).__name__}",
                file=sys.stderr,
            )
            sys.exit(1)

        slug = re.sub(r"[^a-z0-9]+", "_", text[:30].lower()).strip("_") or "milestone"
        normalized.append(
            {
                "date": when,
                "milestone": text,
                "session_id": outer_sid,
                "_achievement_id": f"session_{outer_sid}_{i}_{slug}",
            }
        )

    session["milestones"] = normalized
    return normalized


def backup_all(tag: str) -> Path:
    """업데이트 직전 원본 6종 JSON을 고유 폴더(.backups/pre-update-세션ID)에 백업합니다."""
    backup_path = BACKUP_DIR / tag
    n = 1
    while backup_path.exists():
        n += 1
        backup_path = BACKUP_DIR / f"{tag}-{n}"
    backup_path.mkdir(parents=True)
    for f in DATA_DIR.glob("*.json"):
        shutil.copy2(f, backup_path / f.name)
    return backup_path


def refresh_daily_snapshot() -> None:
    """당일 스냅샷(.backups/YYYYMMDD/)도 함께 최신 상태로 갱신합니다."""
    daily_dir = BACKUP_DIR / datetime.now().strftime("%Y%m%d")
    daily_dir.mkdir(parents=True, exist_ok=True)
    for f in DATA_DIR.glob("*.json"):
        try:
            shutil.copy2(f, daily_dir / f.name)
        except OSError:
            pass


def load_pre_session_state(sid: str, logged_ids: list, files: dict) -> dict:
    """동일 session_id 재전송 시 중복 집계를 막기 위해 직전 백업본에서 상태를 복원합니다."""
    if logged_ids[-1] != sid:
        raise ValueError(
            f"session {sid} is already recorded and is not the most recent session "
            f"({logged_ids[-1]}), so it cannot be replaced. Use a new session_id."
        )
    backup = BACKUP_DIR / f"pre-update-{sid}"
    missing = [p.name for p in files.values() if not (backup / p.name).exists()]
    if missing:
        raise ValueError(
            f"session {sid} is already recorded and its pre-update backup is "
            f"missing or incomplete ({backup}), so it cannot be replaced. "
            f"Use a new session_id."
        )
    try:
        state = {k: load_json(backup / p.name) for k, p in files.items()}
    except (OSError, ValueError) as e:
        raise ValueError(
            f"session {sid} is already recorded and its pre-update backup could "
            f"not be read ({e}), so it cannot be replaced. Use a new session_id."
        )
    if any(x.get("session_id") == sid for x in state["log"].get("sessions", [])):
        raise ValueError(
            f"session {sid} is already recorded and its pre-update backup already "
            f"contains it, so it cannot be replaced. Use a new session_id."
        )
    return state


# [4구역: SM-2(SuperMemo 2) 간격 반복 알고리즘 계산기]
def calculate_sm2(item: dict, quality: int) -> dict:
    """응답 품질(0~5점)에 따라 다음 복습 간격(interval_days)과 난이도 계수(EF)를 계산합니다."""
    ef = item.get("easiness_factor", 2.5)
    interval = item.get("interval_days", 1)
    reps = item.get("repetitions", 0)

    if quality >= 3:
        if reps == 0:
            interval = 1
        elif reps == 1:
            interval = 6
        else:
            interval = int(math.ceil(interval * ef))
        reps += 1
    else:
        reps = 0
        interval = 1

    ef = ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
    ef = max(1.3, ef)

    return {
        "easiness_factor": round(ef, 2),
        "interval_days": interval,
        "repetitions": reps,
    }


# [5구역: 6개 데이터베이스별 세부 업데이트 로직]
def update_learner_profile(profile: dict, session: dict) -> None:
    today = session["date"]
    last = profile.get("last_updated", "")

    if last == today:
        pass
    elif last == yesterday(today):
        profile["current_streak_days"] = profile.get("current_streak_days", 0) + 1
    else:
        profile["current_streak_days"] = 1

    profile["last_updated"] = today
    profile["total_sessions"] = profile.get("total_sessions", 0) + 1
    profile["total_study_minutes"] = profile.get(
        "total_study_minutes", 0
    ) + session.get("duration_minutes", 0)

    for skill, scores in session.get("skill_scores", {}).items():
        skills = profile.setdefault("skills", {})
        s = skills.setdefault(
            skill,
            {
                "current_level": 0,
                "confidence": 0,
                "last_practiced": None,
                "total_practice_time": 0,
            },
        )
        s["last_practiced"] = today
        s["total_practice_time"] = s.get("total_practice_time", 0) + scores.get(
            "time_minutes", 0
        )
        if scores.get("exercises", 0) > 0:
            new_acc_pct = (scores["correct"] / scores["exercises"]) * 100
            old_conf = s.get("confidence", 0)
            s["confidence"] = round(old_conf * 0.7 + new_acc_pct * 0.3)
        s["current_level"] = max(s.get("current_level", 0), 1)

    if session.get("focus_areas"):
        profile["focus_areas"] = session["focus_areas"]

    for m in session.get("milestones", []):
        profile.setdefault("achievements", []).append(
            {
                "id": m["_achievement_id"],
                "name": m["milestone"],
                "earned_date": m["date"],
                "description": m["milestone"],
            }
        )


def update_progress_db(progress: dict, session: dict) -> None:
    today = session["date"]
    skill_scores = session.get("skill_scores", {})
    total_ex = sum(s.get("exercises", 0) for s in skill_scores.values())
    total_cor = sum(s.get("correct", 0) for s in skill_scores.values())
    accuracy = round(total_cor / total_ex, 3) if total_ex > 0 else 0.0

    stats = progress.setdefault(
        "overall_stats",
        {
            "total_sessions": 0,
            "total_exercises": 0,
            "total_correct": 0,
            "total_incorrect": 0,
            "accuracy_rate": 0.0,
            "total_study_minutes": 0,
            "average_session_duration": 0,
        },
    )
    stats["total_sessions"] = stats.get("total_sessions", 0) + 1
    stats["total_exercises"] = stats.get("total_exercises", 0) + total_ex
    stats["total_correct"] = stats.get("total_correct", 0) + total_cor
    stats["total_incorrect"] = stats.get("total_incorrect", 0) + (total_ex - total_cor)
    stats["accuracy_rate"] = (
        round(stats["total_correct"] / stats["total_exercises"], 3)
        if stats["total_exercises"] > 0
        else 0.0
    )
    stats["total_study_minutes"] = stats.get("total_study_minutes", 0) + session.get(
        "duration_minutes", 0
    )
    stats["average_session_duration"] = round(
        stats["total_study_minutes"] / stats["total_sessions"]
    )

    trend = progress.setdefault("accuracy_trend", [])
    existing = next((t for t in trend if t.get("date") == today), None)
    if existing is not None:
        existing["accuracy"] = accuracy
        existing["exercises"] = existing.get("exercises", 0) + total_ex
    else:
        trend.append({"date": today, "accuracy": accuracy, "exercises": total_ex})

    for skill, scores in skill_scores.items():
        sp = progress.setdefault("skill_progress", {}).setdefault(
            skill,
            {
                "sessions": 0,
                "accuracy": 0.0,
                "last_practiced": None,
                "exercises_completed": 0,
                "correct_count": 0,
                "incorrect_count": 0,
            },
        )
        old_sessions = sp.get("sessions", 0)
        sp["sessions"] = old_sessions + 1
        new_acc = (
            scores["correct"] / scores["exercises"]
            if scores.get("exercises", 0) > 0
            else 0.0
        )
        sp["accuracy"] = round(
            (sp.get("accuracy", 0.0) * old_sessions + new_acc) / sp["sessions"], 3
        )
        sp["last_practiced"] = today
        sp["exercises_completed"] = sp.get("exercises_completed", 0) + scores.get(
            "exercises", 0
        )
        sp["correct_count"] = sp.get("correct_count", 0) + scores.get("correct", 0)
        sp["incorrect_count"] = sp.get("incorrect_count", 0) + (
            scores.get("exercises", 0) - scores.get("correct", 0)
        )

    week_start = get_week_start(today)
    weekly = progress.setdefault("weekly_summary", [])
    week_entry = next((w for w in weekly if w.get("week_start") == week_start), None)
    if week_entry is None:
        week_entry = {
            "week_start": week_start,
            "sessions": 0,
            "total_minutes": 0,
            "accuracy": 0.0,
        }
        weekly.append(week_entry)

    old_s = week_entry.get("sessions", 0)
    week_entry["sessions"] = old_s + 1
    week_entry["total_minutes"] = week_entry.get("total_minutes", 0) + session.get(
        "duration_minutes", 0
    )
    week_entry["accuracy"] = round(
        (week_entry.get("accuracy", 0.0) * old_s + accuracy) / week_entry["sessions"], 3
    )

    progress.setdefault("metadata", {})["last_updated"] = today


def update_mistakes_db(mistakes: dict, session: dict) -> None:
    today = session["date"]
    patterns = mistakes.setdefault("error_patterns", {})

    for error in session.get("errors", []):
        pid = error["pattern_id"]

        if pid in patterns:
            pat = patterns[pid]
            pat["frequency"] = pat.get("frequency", 0) + 1
            pat["last_seen"] = today
            pat["last_occurred"] = today
            pat["next_review"] = tomorrow(today)
            pat["consecutive_incorrect"] = pat.get("consecutive_incorrect", 0) + 1
            pat["consecutive_correct"] = 0
            pat.setdefault("examples", []).append(
                {
                    "incorrect": error.get("your_answer", ""),
                    "correct": error.get("correct_answer", ""),
                    "context": error.get("context", ""),
                    "date": today,
                }
            )
            pat["examples"] = pat["examples"][-5:]
            if error.get("notes"):
                pat["notes"] = error["notes"]
        else:
            patterns[pid] = {
                "category": error.get("category", "other"),
                "subcategory": error.get("subcategory", ""),
                "description": error.get("description", ""),
                "severity": error.get("severity", "minor"),
                "frequency": 1,
                "mastery_level": 0,
                "difficulty_score": error.get("difficulty_score", 0.5),
                "last_seen": today,
                "last_occurred": today,
                "next_review": tomorrow(today),
                "consecutive_correct": 0,
                "consecutive_incorrect": 1,
                "examples": [
                    {
                        "incorrect": error.get("your_answer", ""),
                        "correct": error.get("correct_answer", ""),
                        "context": error.get("context", ""),
                        "date": today,
                    }
                ],
                "notes": error.get("notes", ""),
            }

    mistakes.setdefault("metadata", {})["last_updated"] = today
    mistakes["metadata"]["total_patterns_tracked"] = len(patterns)


def update_mastery_db(mastery: dict, session: dict, progress: dict) -> None:
    today = session["date"]

    for skill, scores in session.get("skill_scores", {}).items():
        s = mastery.setdefault("skills", {}).setdefault(
            skill,
            {
                "mastery_level": 0,
                "confidence_score": 0.0,
                "total_practice_time": 0,
                "last_practiced": None,
                "practice_count": 0,
                "avg_accuracy": 0.0,
            },
        )
        s["last_practiced"] = today
        s["total_practice_time"] = s.get("total_practice_time", 0) + scores.get(
            "time_minutes", 0
        )
        s["practice_count"] = s.get("practice_count", 0) + scores.get("exercises", 0)

        sp = progress.get("skill_progress", {}).get(skill, {})
        acc = sp.get("accuracy", 0)
        sessions = sp.get("sessions", 0)
        s["confidence_score"] = round(acc, 3)
        s["avg_accuracy"] = round(acc, 3)

        if sessions == 0:
            s["mastery_level"] = 0
        elif sessions < 3 or acc < 0.5:
            s["mastery_level"] = max(s.get("mastery_level", 0), 1)
        elif sessions < 5 or acc < 0.65:
            s["mastery_level"] = max(s.get("mastery_level", 0), 2)
        elif sessions < 10 or acc < 0.8:
            s["mastery_level"] = max(s.get("mastery_level", 0), 3)
        elif sessions < 20 or acc < 0.9:
            s["mastery_level"] = max(s.get("mastery_level", 0), 4)
        else:
            s["mastery_level"] = 5

    mastery.setdefault("metadata", {})["last_updated"] = today


def update_spaced_repetition(sr: dict, session: dict) -> None:
    today = session["date"]
    items = sr.setdefault("items", {})

    for review in session.get("review_results", []):
        item_id = review["item_id"]
        quality = review["quality"]
        if item_id in items:
            item = items[item_id]
            result = calculate_sm2(item, quality)
            item["easiness_factor"] = result["easiness_factor"]
            item["interval_days"] = result["interval_days"]
            item["repetitions"] = result["repetitions"]
            item["due_date"] = date_plus_days(today, result["interval_days"])
            item["last_reviewed"] = today
            item["last_quality"] = quality
            item["total_reviews"] = item.get("total_reviews", 0) + 1
            if quality >= 3:
                item["consecutive_correct"] = item.get("consecutive_correct", 0) + 1
                item["consecutive_incorrect"] = 0
            else:
                item["consecutive_incorrect"] = item.get("consecutive_incorrect", 0) + 1
                item["consecutive_correct"] = 0

            current = item.get("mastery_level", 0)
            if item["repetitions"] >= 5 and item["consecutive_correct"] >= 3:
                item["mastery_level"] = min(5, max(current, 3))
            elif (
                item["repetitions"] >= 2
                and item["consecutive_correct"] >= 1
                and quality >= 4
            ):
                item["mastery_level"] = min(5, current + 1)

            if item.get("consecutive_incorrect", 0) >= 2:
                item["priority"] = "high"
            elif item.get("mastery_level", 0) >= 3:
                item["priority"] = "low"
            else:
                item["priority"] = item.get("priority", "medium")
            item.setdefault("review_history", []).append(
                {
                    "date": today,
                    "quality": quality,
                    "score": review.get("score", 0),
                }
            )

    for vocab in session.get("new_vocabulary", []):
        item_id = vocab["item_id"]
        if item_id not in items:
            items[item_id] = {
                "id": item_id,
                "type": vocab.get("item_type", "vocabulary"),
                "content": vocab.get("content", ""),
                "answer": vocab.get("answer", ""),
                "category": vocab.get("category", ""),
                "difficulty": vocab.get("difficulty", ""),
                "created_date": today,
                "due_date": tomorrow(today),
                "interval_days": 1,
                "repetitions": 0,
                "easiness_factor": 2.5,
                "consecutive_correct": 0,
                "consecutive_incorrect": 0,
                "last_reviewed": today,
                "last_quality": vocab.get("initial_quality", 3),
                "mastery_level": 0,
                "total_reviews": 0,
                "priority": vocab.get("priority", "medium"),
            }

    for error in session.get("errors", []):
        item_id = error["pattern_id"]
        if item_id not in items:
            items[item_id] = {
                "id": item_id,
                "type": "error_pattern",
                "content": error.get("your_answer", ""),
                "answer": error.get("correct_answer", ""),
                "category": error.get("category", ""),
                "difficulty": "",
                "created_date": today,
                "due_date": tomorrow(today),
                "interval_days": 1,
                "repetitions": 0,
                "easiness_factor": 2.5,
                "consecutive_correct": 0,
                "consecutive_incorrect": 1,
                "last_reviewed": today,
                "last_quality": 2,
                "mastery_level": 0,
                "total_reviews": 0,
                "priority": "high",
            }

    # 복습 대기열(review_queue) 전체 재구성
    sr["review_queue"] = {"today": [], "tomorrow": [], "this_week": [], "later": []}
    tom = tomorrow(today)
    week_end = date_plus_days(today, 7)
    for item_id, item in items.items():
        due = item.get("due_date", today)
        if due <= today:
            sr["review_queue"]["today"].append(item_id)
        elif due == tom:
            sr["review_queue"]["tomorrow"].append(item_id)
        elif due <= week_end:
            sr["review_queue"]["this_week"].append(item_id)
        else:
            sr["review_queue"]["later"].append(item_id)

    sr.setdefault("metadata", {})["last_updated"] = today
    sr["metadata"]["total_items_tracked"] = len(items)


def update_session_log(log: dict, session: dict, streak: int) -> None:
    today = session["date"]
    skill_scores = session.get("skill_scores", {})
    total_ex = sum(s.get("exercises", 0) for s in skill_scores.values())
    total_cor = sum(s.get("correct", 0) for s in skill_scores.values())

    score_breakdown = {
        skill: round(s["correct"] / s["exercises"], 3)
        if s.get("exercises", 0) > 0
        else 0.0
        for skill, s in skill_scores.items()
    }

    entry = {
        "session_id": session["session_id"],
        "date": today,
        "duration_minutes": session.get("duration_minutes", 0),
        "skills_practiced": session.get("skills_practiced", list(skill_scores.keys())),
        "command_used": session.get("command_used", "/fluent-learn"),
        "exercises_completed": total_ex,
        "accuracy": round(total_cor / total_ex, 3) if total_ex > 0 else 0.0,
        "score_breakdown": score_breakdown,
        "topics_covered": session.get("topics_covered", []),
        "breakthroughs": session.get("breakthroughs", []),
        "focus_next_session": session.get(
            "focus_next_session", session.get("focus_areas", [])
        ),
        "notes": session.get("session_notes", ""),
        "achievements_earned": session.get("achievements_earned", []),
        "streak_day": streak,
    }
    if session.get("exam_focus"):
        entry["exam_focus"] = session["exam_focus"]
    if session.get("critical_errors_identified"):
        entry["critical_errors_identified"] = session["critical_errors_identified"]

    log.setdefault("sessions", []).append(entry)

    for m in session.get("milestones", []):
        log.setdefault("milestones", []).append(
            {
                "date": m["date"],
                "milestone": m["milestone"],
                "session_id": m["session_id"],
            }
        )

    log.setdefault("metadata", {})["total_sessions"] = len(log["sessions"])


# [6구역: 입력 파싱(--file / argv[1] / stdin), 검증, 백업 및 최종 반영]
def _read_session_payload() -> dict:
    if len(sys.argv) >= 3 and sys.argv[1] in ("--file", "-f"):
        payload_path = Path(sys.argv[2])
        with open(payload_path, "r", encoding="utf-8") as f:
            return json.load(f)
    if len(sys.argv) > 1:
        return json.loads(sys.argv[1])
    return json.load(sys.stdin)


def main() -> None:
    try:
        session = _read_session_payload()
    except (OSError, json.JSONDecodeError) as e:
        print(f"[Fluent] Error: Invalid JSON input: {e}", file=sys.stderr)
        sys.exit(1)

    for field in ("session_id", "date"):
        if field not in session:
            print(
                f"[Fluent] Error: Missing required field '{field}'",
                file=sys.stderr,
            )
            sys.exit(1)

    normalize_milestones(session)
    session.setdefault("duration_minutes", 0)

    files = {
        "profile": DATA_DIR / "learner-profile.json",
        "progress": DATA_DIR / "progress-db.json",
        "mistakes": DATA_DIR / "mistakes-db.json",
        "mastery": DATA_DIR / "mastery-db.json",
        "sr": DATA_DIR / "spaced-repetition.json",
        "log": DATA_DIR / "session-log.json",
    }

    try:
        originals = {k: load_json(p) for k, p in files.items()}
    except Exception as e:
        print(f"[Fluent] Error loading databases: {e}", file=sys.stderr)
        sys.exit(2)

    sid = session["session_id"]
    logged_ids = [x.get("session_id") for x in originals["log"].get("sessions", [])]
    replacing = sid in logged_ids
    if replacing:
        try:
            originals = load_pre_session_state(sid, logged_ids, files)
        except ValueError as e:
            print(f"[Fluent] Error: {e}", file=sys.stderr)
            sys.exit(1)

    data = {k: copy.deepcopy(v) for k, v in originals.items()}

    try:
        update_learner_profile(data["profile"], session)
        update_progress_db(data["progress"], session)
        update_mistakes_db(data["mistakes"], session)
        update_mastery_db(data["mastery"], session, data["progress"])
        update_spaced_repetition(data["sr"], session)
        streak = data["profile"].get("current_streak_days", 0)
        update_session_log(data["log"], session, streak)
    except Exception as e:
        import traceback

        print(f"[Fluent] Error updating databases: {e}", file=sys.stderr)
        traceback.print_exc(file=sys.stderr)
        sys.exit(2)

    backup_all(f"pre-update-{session['session_id']}")

    try:
        save_all(files, data)
        refresh_daily_snapshot()
        ensure_results_dir()
    except Exception as e:
        print(f"[Fluent] Error saving databases: {e}", file=sys.stderr)
        sys.exit(2)

    stats = data["progress"]["overall_stats"]
    sr_tomorrow = len(data["sr"]["review_queue"].get("tomorrow", []))
    skill_scores = session.get("skill_scores", {})
    total_ex = sum(s.get("exercises", 0) for s in skill_scores.values())
    total_cor = sum(s.get("correct", 0) for s in skill_scores.values())

    print(f"[Fluent] ✅ Updated 6 databases for session {session['session_id']}")
    if replacing:
        print(
            f"[Fluent] ♻️ Replaced the earlier record of session {session['session_id']} (not counted twice)"
        )
    print(
        f"[Fluent] 🔥 Streak: {streak} days | Sessions: {stats['total_sessions']} | Minutes: {stats['total_study_minutes']}"
    )
    if total_ex > 0:
        print(
            f"[Fluent] 📊 This session: {total_cor}/{total_ex} correct ({round(total_cor / total_ex * 100)}%)"
        )
    else:
        print("[Fluent] 📊 No exercises recorded")
    print(
        f"[Fluent] 📈 Overall accuracy: {stats['accuracy_rate'] * 100:.0f}% ({stats['total_exercises']} exercises)"
    )
    print(
        f"[Fluent] 🧠 SR: {data['sr']['metadata']['total_items_tracked']} items tracked, {sr_tomorrow} due tomorrow"
    )
    print(
        f"[Fluent] 📝 Errors tracked: {data['mistakes']['metadata']['total_patterns_tracked']} patterns"
    )
    print(f"[Fluent] 📂 Results folder: {ensure_results_dir()}")

    sys.exit(0)


if __name__ == "__main__":
    main()
