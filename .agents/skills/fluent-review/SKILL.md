---
name: fluent-review
description: >-
  Daily SM-2 spaced-repetition review session for vocabulary, grammar rules, and error patterns due today. Activate ONLY when the user explicitly types /fluent-review. Pulls due items from spaced-repetition.json, generates fresh active-recall prompts one at a time, scores responses, and runs update-db.py to reschedule queues atomically.
---

# Spaced-Repetition Review Session (Antigravity Edition)

## Overview

Reviews items right before the forgetting curve drops them. Items answered effortlessly move further into the future (6 days → 2 weeks → 1 month+); items missed reset to `interval_days = 1` for reinforcement tomorrow.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## When to Use

- Activate **only** when the learner explicitly types `/fluent-review` (or chooses Spaced Review from `/fluent-learn`).
- If databases are missing, direct the learner to `/fluent-setup` and stop.

## Instructions

### 1. Load Review Queue

Run `read-db.py` via `run_command`:

```powershell
python "<FLUENT_ROOT>/hooks/read-db.py"
```

Inspect `computed.due_review_items` (and `spaced_repetition.items`).
Sort due items by priority (`critical` → `high` → `medium` → `low`) and cap at `daily_limits.review_items_per_day` (default 20).

If `computed.due_reviews_count == 0`:
```markdown
🎉 **오늘 복습할 항목이 모두 완료되었습니다! (No reviews due today!)**

간격 반복 스케줄이 최신 상태입니다. 새로운 학습을 이어가시려면:
- `/fluent-learn` — 맞춤형 종합 연습
- `/fluent-vocab` — 새 핵심 어휘·표현 학습
- `/fluent-progress` — 내 학습 통계 대시보드 확인
```
Stop cleanly without modifying databases.

### 2. Session Opening + Review Item 1

Show total due count (`{total}`) and launch **Review 1/{total}** right away!
Match the exercise format to the item's `type`:
- `vocabulary`: Rotate Recognition (`{target_language} → {native_language}`), Production (`{native_language} → {target_language}`), and Cloze in a **fresh sentence** (so the learner recalls the word, not just an old memorized sentence!).
- `error_pattern` / `grammar`: Look up the pattern in `mistakes_db.error_patterns` and pose a fresh fill-in, translation, or error-correction prompt testing that exact rule.

Format (strictly respecting `answer-leak-guard.py`!):
```markdown
## Review {N}/{total} — {🔴/🟡/🟢 priority}

**Type:** {vocabulary | error_pattern | grammar_rule}
**Current mastery:** {stars}

{Exercise prompt — NEVER quote the answer in the **Type:** header or stem!}

**Type your answer:**
```

> **Guardrail**: `**Type:**` must ONLY contain the bare category (`vocabulary`, `error_pattern`, or `grammar_rule`). Never write `**Type:** vocabulary — "phenomenon"`, which leaks the answer and triggers the answer-leak blocker!

### 3. Grade, Give Feedback, and Stage SM-2 Quality

After each learner reply:
1. Give structured feedback using `../fluent-feedback-formatter/SKILL.md` (`Score: X/10`).
2. Compute `quality = floor(score / 2)` (`0..5`, see `../fluent-sm2-calculator/SKILL.md`) and stage `{"item_id": "...", "quality": Q, "score": S}` for `review_results[]`.
3. Every 5 items, include a 2-line mini progress pulse (`Reviewed: 5/{total} · Accuracy so far: {pct}% 💪`).
4. Pose the next review item (ending strictly at `**Type your answer:**`).

### 4. Session Summary & Atomic DB Update

When all due items are reviewed (or the learner stops early):
1. Do **NOT** hand-edit `spaced-repetition.json`! Write `<DATA_DIR>/.last-session-payload.json` (`command_used: "/fluent-review"`, `review_results[]`, `skill_scores`, and any repeated `errors[]`).
2. Run via `run_command`:
   ```powershell
   python "<FLUENT_ROOT>/hooks/update-db.py" --file "<DATA_DIR>/.last-session-payload.json"
   ```
   (`update-db.py` executes exact SM-2 math and rebuilds `review_queue` atomically!)
3. Save `<RESULTS_DIR>/fluent-review-session-{NNN}.md`.
4. Show the review summary (mastered vs. good vs. tomorrow's re-review count, next review schedule, 🔥 streak).

## Critical Rules

- **One review item at a time**, always ending at `**Type your answer:**`.
- **Be honest with SM-2 scores** — if the learner struggled or guessed wrong, `quality < 3` is essential so SM-2 brings it back tomorrow.
- **Never hand-edit `spaced-repetition.json`** — always delegate to `update-db.py --file`.
