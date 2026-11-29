---
name: fluent-sm2-calculator
description: >-
  SM-2 (SuperMemo 2) spaced-repetition reference for Fluent. Load during practice or review sessions whenever mapping a 0-10 exercise score to an SM-2 quality rating (0-5) or explaining review intervals and mastery transitions. Note that update-db.py executes the exact SM-2 calculation automatically at session end.
---

# SM-2 Spaced Repetition Calculator Reference

## Overview

Fluent schedules every vocabulary item, grammar rule, and error pattern using the **SM-2 (SuperMemo 2)** algorithm so reviews occur right before forgetting.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## Score (0–10) → SM-2 Quality (0–5) Mapping

Formula: **`quality = floor(score / 2)`**

| Exercise Score | SM-2 `quality` | Meaning | Scheduling Effect |
|---|---|---|---|
| **10 / 10** | **5** | Instant, effortless recall | Interval grows (`× EF`), `EF` increases (+0.10) |
| **8–9 / 10** | **4** | Correct with slight hesitation | Interval grows (`× EF`), `EF` unchanged (+0.00) |
| **6–7 / 10** | **3** | Correct, required effort | Interval grows (`× EF`), `EF` dips slightly (-0.14) |
| **4–5 / 10** | **2** | Wrong, but recognized immediately when shown | Resets to **1 day** (`repetitions = 0`), `EF` drops |
| **2–3 / 10** | **1** | Wrong, vaguely familiar | Resets to **1 day** (`repetitions = 0`), `EF` drops |
| **0–1 / 10** | **0** | Complete blank | Resets to **1 day** (`repetitions = 0`), `EF` drops (min `1.3`) |

## Interval & Easiness Factor (`EF`) Rules (Implemented in `update-db.py`)

```python
if quality >= 3:
    if repetitions == 0:
        interval = 1
    elif repetitions == 1:
        interval = 6
    else:
        interval = math.ceil(previous_interval * easiness_factor)
    repetitions += 1
else:
    repetitions = 0
    interval = 1

ef = max(1.3, round(ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)), 2))
```

## Queue Routing

- `due_date <= today` → `review_queue.today`
- `due_date == tomorrow` → `review_queue.tomorrow`
- `due_date <= today + 7 days` → `review_queue.this_week`
- `due_date > today + 7 days` → `review_queue.later`

See `<FLUENT_ROOT>/references/sm2-worked-examples.md` for full worked before/after examples.

## Critical Rules

- **Never hand-edit `spaced-repetition.json`** — stage `{"item_id": "...", "quality": Q, "score": S}` in `review_results[]` and pass it to `update-db.py --file` via `fluent-db-updater`.
- **Floor `EF` at `1.3`** and **never inflate `quality`** on guessed/missed items.
