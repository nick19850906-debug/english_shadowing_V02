# SM-2 Worked Examples (Antigravity Edition)

Reference for `fluent-sm2-calculator` and `update-db.py`.

## Formula Summary

```python
quality = score // 2  # 0..5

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

## Example 1 — Effortless Recall (`score = 9/10` → `quality = 4`)

- **Item**: `"call it a day"` (`interval_days = 6`, `repetitions = 2`, `easiness_factor = 2.5`)
- **After**: `repetitions = 3`, `interval_days = ceil(6 * 2.5) = 15`, `easiness_factor = 2.5`, `due_date = today + 15 days` (`review_queue.later`).

## Example 2 — Missed Item (`score = 3/10` → `quality = 1`)

- **Item**: `"discuss the plan"` (`interval_days = 6`, `repetitions = 2`, `easiness_factor = 2.3`)
- **After**: `repetitions = 0`, `interval_days = 1`, `easiness_factor = 1.76`, `due_date = tomorrow` (`review_queue.tomorrow`).

## Example 3 — Easiness Factor Floor (`1.3`)

- Even after repeated mistakes, `easiness_factor` never drops below `1.3`, preventing trapped daily loops once the learner begins succeeding again.
