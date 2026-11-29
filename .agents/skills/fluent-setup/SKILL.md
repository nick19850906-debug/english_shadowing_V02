---
name: fluent-setup
description: >-
  One-time interactive onboarding skill that creates the learner's personalized English (or any target language) learning profile — name, target language, native language, current/target CEFR level, timeline, daily minutes, and exam/career goals. Activate ONLY when the user explicitly types /fluent-setup or explicitly asks to initialize or reset their Fluent profile. Never auto-invoke on ambiguous messages because re-running can reset progress.
---

# Fluent Language Learning Setup (Antigravity Edition)

## Overview

One-time onboarding that seeds all 6 JSON databases in the Fluent data directory (`~/.gemini/fluent-data/` by default, or `./data/` in repo clone mode). After setup, every other Fluent skill reads from these 6 files. Also handles profile updates and safe progress resets for returning learners.

### Resolving Paths in Antigravity

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file (for example, `C:/Users/domod/.gemini/config/plugins/fluent` when installed globally, or `<workspace>/.agents` in workspace mode).

Always resolve `<DATA_DIR>`, `<RESULTS_DIR>`, and `<BACKUPS_DIR>` using `ensure_data_dir.py` via `run_command` (use `python`, never `python3` on Windows):

```powershell
python "<FLUENT_ROOT>/hooks/ensure_data_dir.py" --json
```

## When to Use

- Activate **only** when the learner explicitly types `/fluent-setup` (or explicitly requests Fluent profile setup/reset).
- If `learner-profile.json` already exists and the learner did not ask to modify or reset it, jump to **Profile Updates** below rather than overwriting existing progress.

## Instructions

### 1. Check for Existing Profile

Run `ensure_data_dir.py --json` via `run_command` to get `data_dir`, then check whether `<DATA_DIR>/learner-profile.json` exists (with `read_file` or `Test-Path`).
- If `<DATA_DIR>/learner-profile.json` already exists → jump to **Profile Updates (Existing Profile)**.
- Otherwise → continue to Step 2.

### 2. Welcome Message

Greet the learner warmly (match the language of their prompt — e.g., Korean if they wrote in Korean, English if in English):

```markdown
# 🌍 Fluent 개인 맞춤형 AI 어학 튜터에 오신 것을 환영합니다!

Antigravity에 최적화된 과학적 언어 학습 시스템입니다:
- 📊 **6종 데이터베이스 정밀 추적** (정답률, 오답 패턴, 영역별 숙련도)
- 🧠 **SM-2 간격 반복 알고리즘** (잊어버리기 직전 최적 타이밍 복습)
- 🎯 **적응형 난이도 조절** (정답률 60~70% 몰입 구간 자동 유지)
- 🏆 **게이미피케이션** (연속 학습 스트릭 🔥, 성취 배지, 5단계 별점)

**맞춤 학습 설계를 시작해 볼까요?** (약 2~3분 소요)
```

### 3. Collect Learner Info (`ask_question` Tool)

Use Antigravity's native **`ask_question`** tool in 2–3 concise batches (and plain text only for free-form text like the learner's name if needed). Gather:

1. **Name** — Learner's preferred name for greetings.
2. **Target language** — Default/recommended: `(Recommended) English (영어)`, plus options like Business English, Spanish, Japanese, French, German, etc.
3. **Native language** — Default/recommended: `(Recommended) Korean (한국어)`, or English / other.
4. **Other languages spoken** — Optional (used for linguistic transfer tips).
5. **Current CEFR level** — `A1 (입문)`, `A2 (초급)`, `B1 (중급)`, `B2 (중상급)`, `C1 (고급)`, `Not sure (5문항 레벨 테스트 진행)`.
6. **Target CEFR level** — `A2`, `B1`, `B2`, `C1`, `C2`.
7. **Timeline** — `3 months`, `6 months`, `12 months`, `2+ years`.
8. **Daily study minutes** — `(Recommended) 15 min`, `10 min`, `30 min`, `60 min`.
9. **Primary learning goal** — `Daily conversation & travel (일상 회화·여행)`, `Work & Business English (실무 이메일·미팅·면접)`, `Speaking/Writing Exam (OPIc / TOEIC Speaking / IELTS / TOEFL)`, `Tech & Academic reading/writing (개발 문서·논문·원서)`.
10. **Learning style** — `(Recommended) Balanced (균형형)`, `Conversational (실전 회화 중심)`, `Academic (문법·원리 분석 중심)`, `Immersive (최대한 영어 몰입)`.
11. **Gamification & emojis** — Default `true` for both (`gamification_enabled: true`, `use_emojis: true`).

#### Quick 5-Question Level Placement (if learner chose "Not sure")

Present **one question at a time** (wait for each answer before showing the next!):
1. **A1 (Basic vocabulary/greeting)** — Everyday word or simple "be" verb check.
2. **A2 (Past & daily routine)** — Simple past tense & preposition (`in/on/at`) sentence.
3. **B1 (Experience & reason)** — Present perfect vs. past simple or subordinate clause (`although` / `because`).
4. **B2 (Nuance & conditionals/workplace)** — Polite business request (`Would you mind -ing...`) or second conditional.
5. **C1 (Idiomatic & register precision)** — Subtle collocation or nuanced synthesis.

Map score: `0–1 = A1`, `2 = A2`, `3 = B1`, `4 = B2`, `5 = C1`.

### 4. Generate Personalized Learning Plan

Compute estimated hours and months:
- `A1 → A2`: ~100 hours
- `A2 → B1`: ~150 hours
- `B1 → B2`: ~200 hours
- `B2 → C1`: ~300 hours
- `C1 → C2`: ~400 hours
- `months = round(hours_needed / ((daily_minutes / 60) * 30), 1)` (apply `-10%` per additional related language known, up to `-30%`).

Present the summary & weekly routine:

```markdown
## 🎉 프로필 설정 완료!

**학습자 프로필 요약:**
- 👤 이름: {name}
- 🌍 목표 언어: {target_language} (모국어: {native_language})
- 📊 레벨 목표: {current} → {target} (기간: {timeline}, 하루 {minutes}분)
- 🎯 핵심 목표: {goal}

## 📋 맞춤 학습 로드맵
- **예상 총 학습 시간:** 약 {hours}시간 (~{months}개월)

### 추천 주간 루틴
- **매일 필수:** `/fluent-review` (간격 반복 복습) + `/fluent-vocab` (핵심 어휘·구동사)
- **요일별 집중:**
  - 월·수·금: `/fluent-writing` (이메일·영작·문장 교정)
  - 화·목·토: `/fluent-speaking` (상황별 롤플레이·실전 대화)
  - 일요일: `/fluent-reading` (독해·문맥 어휘) & `/fluent-progress` (주간 성적표 점검)

### 다음 단계
지금 바로 첫 수업을 시작하려면 **`/fluent-learn`** 또는 **`/fluent-vocab`** 을 입력해 주세요! 🚀
```

### 5. Bootstrap All 6 Databases

Read the schema templates from `<FLUENT_ROOT>/data-examples/` if needed, and use **`write_file`** (`Overwrite: true`) to create all 6 clean JSON files inside `<DATA_DIR>`:

1. `<DATA_DIR>/learner-profile.json`:
   - Fill `learner` (`name`, `native_language`, `other_languages`, `target_language`, `current_level`, `target_level`, `daily_goal_minutes`, `learning_style`, `motivation`), `profile_created` (`YYYY-MM-DD`), `last_updated` (`YYYY-MM-DD`), `current_streak_days: 0`, `total_sessions: 0`, `total_study_minutes: 0`, `skills` (`writing`, `speaking`, `vocabulary`, `reading`, `listening` all initialized to `0`), `focus_areas` (derived from goal), `achievements` (include initial `"profile_created"` badge), `preferences`.
2. `<DATA_DIR>/progress-db.json`:
   - `metadata`, zeroed `overall_stats`, empty `accuracy_trend: []`, zeroed `skill_progress`, empty `weekly_summary: []`.
3. `<DATA_DIR>/mistakes-db.json`:
   - `metadata` (`total_patterns_tracked: 0`), empty `error_patterns: {}` (do **not** copy `example_pattern_1`!).
4. `<DATA_DIR>/mastery-db.json`:
   - `metadata`, `skills` (all 5 skills at `mastery_level: 0`), empty `patterns: {}`, `mastery_scale`.
5. `<DATA_DIR>/spaced-repetition.json`:
   - `metadata` (`algorithm: "SM-2"`, `total_items_tracked: 0`), empty `review_queue` (`today`, `tomorrow`, `this_week`, `later` all `[]`), `daily_limits: {"review_items_per_day": 20}`, empty `items: {}` (do **not** copy `example_item_id`!).
6. `<DATA_DIR>/session-log.json`:
   - `metadata` (`total_sessions: 0`), empty `sessions: []`, empty `milestones: []`.

> **Important**: Do **not** call `update-db.py` during bootstrap — `update-db.py` applies session deltas on top of these 6 seeded files. End here and wait for the learner to type `/fluent-learn` or another session command.

## Profile Updates (Existing Profile)

If `<DATA_DIR>/learner-profile.json` already exists, greet `{name}` and ask (via `ask_question` or numbered menu):
1. **Update profile** — Change target level, daily minutes, focus areas, or exam goal (preserve all stats and history).
2. **View current plan** — Show their current profile & recommended weekly schedule (read-only).
3. **Reset progress (⚠️ Initializes all 6 DBs)** — Confirm **twice** (show current sessions, streak, and tracked items first, and require explicit `RESET` confirmation). Before overwriting, run:
   ```powershell
   python "<FLUENT_ROOT>/hooks/backup-snapshot.py" --tag pre-reset
   ```
4. **Cancel** — Exit without changing anything.

## Critical Rules

- **Never auto-invoke** from casual chat.
- **Always seed all 6 JSON files** with valid UTF-8 JSON and empty collections (no placeholder dummy entries).
- **Confirm twice and back up first** before any reset.
