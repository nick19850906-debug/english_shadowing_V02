---
name: fluent-progress
description: >-
  Read-only learning dashboard showing the learner's language progress, accuracy trends, skill mastery stars (0-5), streak, SM-2 queue status, weak error patterns, and achievements. Activate when the user types /fluent-progress OR naturally asks about their stats ("내 영어 실력 통계 보여줘", "진도 어때?", "스트릭 며칠이야?", "how am I doing?", "show my progress"). Safe to auto-invoke (read-only).
---

# Progress Dashboard (Antigravity Edition)

## Overview

Generates a clear, motivating visual dashboard of the learner's statistics across all 6 databases. **Strictly read-only** — never modifies any JSON file.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## When to Use

- Learner types `/fluent-progress`.
- Learner asks naturally in Korean or English: *"내 학습 진도 보여줘"*, *"정답률 어때?"*, *"약점이 뭐야?"*, *"연속 며칠째야?"*, *"how am I doing?"*, *"show my stats"*.
- Skip if the learner is in the middle of answering an active drill question unless they explicitly ask for the full dashboard.

## Instructions

### 1. Load All 6 Databases (Read-Only)

Run `read-db.py` via `run_command`:

```powershell
python "<FLUENT_ROOT>/hooks/read-db.py"
```

If files are missing (exit code `1`), tell the learner no profile exists yet and invite them to run `/fluent-setup`.

### 2. Render the Dashboard

Use real numbers from `databases` and `computed` (never invent numbers; show `"아직 연습 기록 없음 (Not yet practiced)"` for untouched skills, and handle `1 day` vs `N days` accurately):

```markdown
# 📊 {name}'s {target_language} Learning Dashboard

**기준일:** {computed.today} · **레벨 목표:** `{current_level}` → `{target_level}`

---

## 🎯 핵심 요약 (Overview)
- 🔥 **연속 학습 (Streak):** **{current_streak_days}** {day/days} {active badge}
- ⏱️ **누적 학습:** 총 **{total_sessions}회** 세션 · **{total_study_minutes}분** ({hours}시간)
- 📈 **전체 정답률:** **{accuracy_pct}%** (총 {total_exercises}문항 중 {total_correct}문항 정답)
- 🔄 **오늘 복습 대기 (SM-2):** **{due_reviews_count}개** (`{total_items_tracked}`개 항목 추적 중)

---

## 💪 영역별 숙련도 (Skills Mastery)

| 영역 (Skill) | 숙련도 (0–5⭐) | 정확도 (Accuracy) | 연습 횟수 | 최근 학습일 |
|---|---|---|---|---|
| ✍️ Writing | {stars} ({n}/5) | {pct}% | {sessions}회 | {date_or_never} |
| 🗣️ Speaking | {stars} ({n}/5) | {pct}% | {sessions}회 | {date_or_never} |
| 📚 Vocabulary | {stars} ({n}/5) | {pct}% | {sessions}회 | {date_or_never} |
| 👀 Reading | {stars} ({n}/5) | {pct}% | {sessions}회 | {date_or_never} |

---

## 📈 주간 학습 추이 (Weekly Trend)
{ASCII bar chart or table from `progress_db.weekly_summary` and `accuracy_trend`}

---

## 🎯 집중 교정 포인트 (Error Patterns from `mistakes-db`)
- 🔴 **최우선 교정 (Mastery 0–1):** {top high-frequency patterns + example}
- 🟡 **교정 진행 중 (Mastery 2–3):** {patterns}
- 🟢 **안정권 (Mastery 4–5):** {patterns}

---

## 🏆 획득한 성취 배지 (Achievements)
{list from `learner_profile.achievements`}

---

## 📅 최근 세션 기록 (Recent Sessions)
| 세션 ID | 날짜 | 영역 | 문항 수 | 정답률 | 소요 시간 |
|---|---|---|---|---|---|
{last 5 sessions from `session_log.sessions`}

---

## 💡 오늘의 추천 액션
1. {If `due_reviews_count > 0`: "`/fluent-review` 로 오늘 복습 항목 {N}개 먼저 해결하기"}
2. {Top weak pattern recommendation}
3. {Least-recently-practiced skill recommendation}
```

## Critical Rules

- **100% Read-only** — never call `update-db.py` or edit any database file.
- **Zero fabrication** — cite exact values from `read-db.py`.
