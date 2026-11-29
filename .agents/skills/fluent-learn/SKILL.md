---
name: fluent-learn
description: >-
  Main adaptive language-learning session mixing skills (writing, speaking, vocabulary, reading, spaced review) based on the learner's CEFR level, error patterns, and due reviews. Activate ONLY when the user explicitly types /fluent-learn. Greets the learner, shows today's status, offers skill choices or adaptive mix, presents exercises strictly ONE AT A TIME, and atomically updates all 6 databases at session end.
---

# Main Adaptive Learning Session (Antigravity Edition)

## Overview

The flagship daily session command. Interleaves skills, adapts difficulty dynamically to keep accuracy in the 60–70% sweet spot, and runs the complete cognitive-science loop: **Active Recall → Immediate Feedback → SM-2 Spaced Repetition → Atomic DB Tracking**.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## When to Use

- Activate **only** when the learner explicitly types `/fluent-learn`.
- If any of the 6 databases are missing, instruct the learner to run `/fluent-setup` first and stop.

## Instructions

### 1. Load Learner Context

Run `read-db.py` via `run_command` (use `python`, never `python3`):

```powershell
python "<FLUENT_ROOT>/hooks/read-db.py"
```

If exit code is `1` (`_warnings` reports missing files), guide the learner to `/fluent-setup` and stop.
Note `computed.next_session_id`, `computed.due_reviews_count`, `computed.data_dir`, and `computed.results_dir`.

### 2. Analyze Today's Plan

From the JSON returned by `read-db.py`:
- **Profile**: `name`, `target_language` (e.g. English), `native_language` (e.g. Korean), `current_level`, `target_level`, `current_streak_days`, `focus_areas`.
- **Due reviews**: `computed.due_reviews_count`.
- **Weak patterns**: `mistakes_db.error_patterns` where `mastery_level <= 2` (sorted by `frequency` descending).
- **Least recently practiced skill**: inspect `mastery_db.skills`.

### 3. Personalized Greeting & Menu

```markdown
# {Greeting in target_language}, {name}! 👋

**Today's Status:**
- 🔥 Streak: {X} {day/days}
- 📚 Review items due today: {Y}
- 🎯 Focus area: {top weak pattern or focus_area}
- ⭐ Level: {current} → {target}

**오늘 어떤 영역을 연습할까요? (What would you like to practice today?)**

1. 📝 **Writing** (실전 이메일·메시지·문장 영작)
2. 🗣️ **Speaking** (상황별 롤플레이·자연스러운 회화)
3. 📖 **Vocabulary** (핵심 어휘·구동사·빈칸 채우기)
4. 👀 **Reading** (짧은 지문 독해·문맥 추론)
5. 🔄 **Spaced Review** (오늘 복습 기한이 도래한 항목)
6. 🎲 **Surprise me!** (약점 공략 맞춤형 혼합 세션 — 추천!)

**Type a number or skill name:**
```

### 4. Route Learner's Choice

- **1–5**: Open the matching sibling skill with `read_file` (`../fluent-writing/SKILL.md`, `../fluent-speaking/SKILL.md`, `../fluent-vocab/SKILL.md`, `../fluent-reading/SKILL.md`, or `../fluent-review/SKILL.md`) and follow its flow from Step 2 (databases are already loaded!).
- **6 (Adaptive Mix)**: Run the interleaved sequencer below.

### 5. Adaptive Mix Sequencer (Option 6)

Read `../fluent-feedback-formatter/SKILL.md` (and `../fluent-session-analyzer/SKILL.md` if `/results` files exist) to keep feedback canonical. Run **8–10 exercises total, strictly ONE AT A TIME**:

1. **Warm-up (2 items)** — Confidence-building vocabulary or expression check on familiar material.
2. **Targeted Drill 1 (3 items)** — Top weak pattern (e.g., for Korean learners of English: article `a/the/Ø`, present perfect `have p.p.` vs. simple past, prepositions `in/on/at`, or polite workplace phrasal verbs).
3. **Targeted Drill 2 (2–3 items)** — Second weak pattern or due review items (interleaved so the learner must discriminate!).
4. **Integration (1–2 items)** — Short practical sentence/mini-reply combining both patterns in a realistic scenario.

### 6. Real-Time Adaptive Difficulty

Check rolling accuracy every 3–4 items:
- **< 50%** → Lower difficulty (shorter sentences, provide word bank or Korean hint).
- **50–70%** → Hold steady (optimal desirable-difficulty zone!).
- **> 70%** → Raise difficulty (nuanced collocations, full-sentence production, fewer hints).

### 7. Presenting Exercises & Immediate Feedback

Every exercise message **MUST end right at the bold prompt line** (enforced by `answer-leak-guard.py`!):
- Examples of valid ending prompt lines:
  - `**Type your answer:**`
  - `**Type the missing word:**`
  - `**Answer in English:**`
- **NEVER** write the answer key, translation of the answer, or notes below that prompt line!

After the learner replies:
1. Give immediate structured feedback using `fluent-feedback-formatter` (0–10 score + 🔴/🟡/🟢 severity + Korean/native explanation of *why* + natural native alternative).
2. On a 🔴 critical error, optionally ask them to echo-type the corrected sentence once, or pose the next single exercise in the same turn (feedback above `---`, next `## Question N` below, ending at `**Type your answer:**`).

### 8. Session Summary & Atomic DB Update

When the learner finishes (completes the planned items or says "stop" / "그만" / "종료"):

1. Read `../fluent-db-updater/SKILL.md` if not yet read.
2. Write the session report JSON to `<DATA_DIR>/.last-session-payload.json` using `write_file`, and execute via `run_command`:
   ```powershell
   python "<FLUENT_ROOT>/hooks/update-db.py" --file "<DATA_DIR>/.last-session-payload.json"
   ```
3. Save the detailed markdown session log to `<RESULTS_DIR>/fluent-learn-session-{NNN}.md` following `<FLUENT_ROOT>/references/session-file-template.md`.
4. Display the final celebratory summary using the updated streak and stats printed by `update-db.py`!

## Critical Rules

- **Never auto-invoke** without `/fluent-learn`.
- **One exercise per turn** — wait for the learner's answer every single time.
- **End every exercise message at the prompt line** (`**Type your answer:**`) with nothing after it.
- **Interleave 2–3 patterns** rather than drilling one pattern mechanically.
- **Always persist via `update-db.py --file`** at session end.
