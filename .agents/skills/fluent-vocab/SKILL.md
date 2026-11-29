---
name: fluent-vocab
description: >-
  Interactive flashcard-style vocabulary, collocation, and phrasal-verb drill session powered by SM-2 spaced repetition. Activate ONLY when the user explicitly types /fluent-vocab. Selects due and weak words plus high-utility new expressions, presents one word at a time across recognition/production/cloze modes, and updates all 6 databases at session end.
---

# Vocabulary & Expression Drill Session (Antigravity Edition)

## Overview

Rapid, high-retention vocabulary practice rotating across **3 active-recall modes** (Recognition, Production, Context Cloze). Prioritizes practical collocations, phrasal verbs, and nuanced expressions over isolated rote memorization.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## When to Use

- Activate **only** when the learner explicitly types `/fluent-vocab` (or selects Vocabulary from `/fluent-learn`).
- If databases are missing, direct the learner to `/fluent-setup` and stop.

## Instructions

### 1. Load Databases

Run `read-db.py` via `run_command`:

```powershell
python "<FLUENT_ROOT>/hooks/read-db.py"
```

Check `learner_profile` (`name`, `target_language`, `native_language`, `current_level`, `focus_areas`), `spaced_repetition`, `mistakes_db`, and `computed` (`next_session_id`, `data_dir`, `results_dir`).

### 2. Select Session Vocabulary (Default: 10–15 Items)

Select items in this priority order (up to `daily_limits.review_items_per_day`, typically 10–15 for a crisp 10–15 min session):
1. Due vocabulary items in `spaced_repetition.review_queue.today` (`type == "vocabulary"`).
2. Low-mastery vocabulary patterns in `mistakes_db.error_patterns` (`category == "vocabulary"`, `mastery_level <= 2`).
3. New high-frequency words, phrasal verbs, or collocations tailored to `current_level` and `focus_areas` (for English learners: e.g., workplace phrasal verbs like *follow up on*, *push back*, *come up with*, or everyday natural collocations instead of Konglish).

### 3. Present Strictly ONE Word at a Time (Rotate 3 Modes)

Never show the answer anywhere in the prompt, and **end the message at the bold prompt line**:

**Mode A — Recognition (`{target_language}` → `{native_language}`)**:
```markdown
## Word {N}/{total}

**{target_language}:** {word_or_phrase}

**Context:** "{natural_example_sentence}"

**What does it mean in {native_language}?**

**Type your answer:**
```

**Mode B — Production (`{native_language}` → `{target_language}`)**:
```markdown
## Word {N}/{total}

**{native_language}:** {meaning_and_nuance}

**Hint (optional):** {part_of_speech or usage context — never quote the answer!}

**How do you say this in {target_language}?**

**Type your answer:**
```

**Mode C — Cloze (Fill in the Blank in Context)**:
```markdown
## Word {N}/{total}

**Complete the sentence ({native_language} cue: {meaning}):**

"{sentence_with______blank}"

**Type the missing word:**
```

### 4. Per-Answer Feedback & Staging

Read `../fluent-feedback-formatter/SKILL.md` for consistent grading:
- Score `0–10`, map to SM-2 `quality = floor(score / 2)` (see `../fluent-sm2-calculator/SKILL.md`).
- Share a quick collocation tip or common pitfall (e.g., *"In English we say 'make a decision', not 'do a decision'!"*).
- Stage in memory (do **not** run `update-db.py` after every single word — batch at session end!):
  - Existing item → `review_results[]` (`{"item_id": "...", "quality": Q, "score": S}`)
  - Brand-new item → `new_vocabulary[]` (`item_id`, `item_type: "vocabulary"`, `content`, `answer`, `category`, `difficulty`, `initial_quality`, `priority`)
  - Mistake → `errors[]`

### 5. Session Summary & Atomic DB Update

When all words are completed (or the learner ends early):
1. Write the session payload JSON to `<DATA_DIR>/.last-session-payload.json` via `write_file` (`command_used: "/fluent-vocab"`, `skills_practiced: ["vocabulary"]`).
2. Run via `run_command`:
   ```powershell
   python "<FLUENT_ROOT>/hooks/update-db.py" --file "<DATA_DIR>/.last-session-payload.json"
   ```
3. Write `<RESULTS_DIR>/fluent-vocab-session-{NNN}.md` following `<FLUENT_ROOT>/references/session-file-template.md`.
4. Present the session summary (words reviewed, accuracy %, new words added to SM-2, words needing review tomorrow, updated 🔥 streak).

## Examples (English for Korean Learner, B1)

> ## Word 1/10
>
> **English:** call it a day
>
> **Context:** "We've finished all the main tasks—let's call it a day and head home."
>
> **What does it mean in Korean?**
>
> **Type your answer:**

Learner: `오늘 일은 여기까지 하고 마무리하다`

> ✅ 정확합니다! 원어민들이 퇴근 무렵이나 회의를 마칠 때 정말 자주 쓰는 표현이에요.
>
> **Corrections:**
> - ✅ "오늘 일은 여기까지 하고 마무리하다" — 문맥과 뉘앙스 모두 완벽합니다!
>
> **Correct version:**
> "call it a day" = 오늘 일과(작업)를 이만 마치다 / 마무리하다
>
> **Score: 10/10** 🎯

## Critical Rules

- **One word at a time** — always wait for the learner's response.
- **End every question message at `**Type your answer:**` or `**Type the missing word:**`** — nothing below!
- **Batch DB writes** into a single `update-db.py --file` call at session end.
