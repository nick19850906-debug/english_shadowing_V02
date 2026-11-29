---
name: fluent-db-updater
description: >-
  Atomically update all 6 Fluent databases (learner-profile, progress-db, mistakes-db, mastery-db, spaced-repetition, session-log) at the end of any practice session using update-db.py --file. Load at the end of fluent-learn, fluent-vocab, fluent-writing, fluent-speaking, fluent-reading, or fluent-review.
---

# Atomic Database Updater (Antigravity Windows-Safe Workflow)

## Overview

Every practice session ends with **one atomic update** across all 6 JSON databases. Instead of hand-editing 6 files (which risks desyncing streaks, session counts, and SM-2 queues) or using Unix-only Bash heredocs (which fail in Windows PowerShell and can mangle UTF-8 Korean/emojis), write a UTF-8 payload file and pass `--file` to `update-db.py`.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## Step-by-Step Instructions

### 1. Ensure You Have `next_session_id` and `data_dir`

From the `read-db.py` output loaded at session start:
- `session_id`: `computed.next_session_id` (e.g., `"session-001"`)
- `DATA_DIR`: `computed.data_dir`
- `RESULTS_DIR`: `computed.results_dir`

### 2. Write UTF-8 Payload JSON Using `write_file`

Write `<DATA_DIR>/.last-session-payload.json` (`Overwrite: true`) following `<FLUENT_ROOT>/references/db-updater-payload.example.json`:

```json
{
  "session_id": "session-001",
  "date": "2026-11-28",
  "duration_minutes": 15,
  "command_used": "/fluent-vocab",
  "skills_practiced": ["vocabulary"],
  "skill_scores": {
    "vocabulary": { "exercises": 10, "correct": 8, "time_minutes": 15 }
  },
  "errors": [
    {
      "pattern_id": "preposition_discuss_about",
      "category": "prepositions",
      "subcategory": "transitive_verb",
      "your_answer": "We discussed about the schedule.",
      "correct_answer": "We discussed the schedule.",
      "context": "Business English sentence production",
      "difficulty_score": 0.5,
      "severity": "moderate",
      "notes": "'discuss'는 타동사이므로 뒤에 'about'을 쓰지 않습니다."
    }
  ],
  "new_vocabulary": [
    {
      "item_id": "vocab_call_it_a_day",
      "item_type": "vocabulary",
      "content": "call it a day",
      "answer": "오늘 일과를 이만 마무리하다",
      "category": "workplace_idioms",
      "difficulty": "B1",
      "initial_quality": 4,
      "priority": "medium"
    }
  ],
  "review_results": [
    { "item_id": "vocab_follow_up", "quality": 5, "score": 10 }
  ],
  "topics_covered": ["workplace_idioms", "transitive_verbs"],
  "breakthroughs": ["Used 'follow up on' naturally in context"],
  "focus_next_session": ["Transitive verbs without prepositions (discuss, enter, reach)"],
  "session_notes": "Great energy and strong recall on idioms.",
  "milestones": ["Completed first English vocabulary session"]
}
```

### 3. Run `update-db.py --file` via `run_command`

```powershell
python "<FLUENT_ROOT>/hooks/update-db.py" --file "<DATA_DIR>/.last-session-payload.json"
```

- **Exit code `0`**: All 6 DBs updated atomically (`.tmp` + `fsync` + `os.replace`), pre-update backup saved to `<DATA_DIR>/.backups/pre-update-<session_id>/`, and daily snapshot `<DATA_DIR>/.backups/YYYYMMDD/` refreshed!
- **Exit code `1`**: Payload validation error — disk was NOT modified. Fix the payload JSON and re-run.
- **Idempotency**: Re-sending the **same** `session_id` (for the most recent session) safely **replaces** that session from its `pre-update-<session_id>` backup instead of double-counting!

## Critical Rules

- **Call once at session end** — never mid-session after every single exercise.
- **Deduplicate `errors[]` by `pattern_id`** within a single session payload.
- **Use `python` + `--file`** (never `python3` or Bash heredocs on Windows).
