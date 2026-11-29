---
name: fluent-reading
description: >-
  Interactive reading comprehension session presenting a level-appropriate passage (emails, articles, tech blogs, stories, announcements) followed by one-at-a-time main-idea, detail, vocabulary-in-context, and inference questions, plus optional vocabulary extraction into SM-2. Activate ONLY when the user explicitly types /fluent-reading.
---

# Reading Comprehension Session (Antigravity Edition)

## Overview

Presents one engaging target-language text matched to the learner's CEFR level and interests, waits for them to read it (`"ready"`), asks 4–5 targeted comprehension questions **one at a time**, and lets the learner save useful expressions directly into their SM-2 spaced-repetition deck.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## When to Use

- Activate **only** when the learner explicitly types `/fluent-reading` (or selects Reading from `/fluent-learn`).
- If databases are missing, direct the learner to `/fluent-setup` and stop.

## Instructions

### 1. Load Context

Run `read-db.py` via `run_command`:

```powershell
python "<FLUENT_ROOT>/hooks/read-db.py"
```

Check `learner_profile` (`name`, `target_language`, `native_language`, `current_level`, `motivation`, `focus_areas`), `mastery_db.skills.reading`, and `results_dir` (avoid repeating recent topics).

### 2. Select Genre & Length by CEFR Level

- **A1–A2 (80–160 words)**: Personal email, workplace notice, café/event flyer, short travel diary, product review.
- **B1 (160–280 words)**: News brief, workplace project update, advice column, tech/lifestyle blog excerpt.
- **B2–C1 (280–450 words)**: Editorial/opinion column, Harvard-Business-style case snippet, engineering postmortem/release note, IELTS/TOEFL-style popular science passage.

### 3. Present the Passage First (Wait for `"ready"`!)

Do **not** show any questions yet — let the learner read without skimming!

```markdown
# 👀 {target_language} Reading Practice

## 📄 Reading Passage ({CEFR} · ~{word_count} words)
**Topic:** {topic} · **Type:** {genre}

---

{Clean, well-paragraphed target_language passage — no inline translations}

---

천천히 끝까지 읽어보세요! 모르는 단어가 있어도 앞뒤 문맥으로 추측해 보는 것이 핵심입니다.
다 읽으셨으면 **`ready`** (또는 **`준비`**)라고 입력해 주세요! 📖
```

### 4. Ask 4–5 Comprehension Questions (Strictly ONE AT A TIME!)

After the learner replies `"ready"`, ask questions one by one, rotating question types and **ending every message at the bold prompt line**:

1. **Question 1 — Main Idea (Multiple Choice)**:
   ```markdown
   ## Question 1/5: Main Idea

   {Question in target_language}

   a) {option A}
   b) {option B}
   c) {option C}

   **Type a, b, or c:**
   ```
2. **Question 2 — Specific Detail**:
   - End with `**Type your answer:**`
3. **Question 3 — Vocabulary / Idiom in Context**:
   - Quote the sentence from the passage and ask what the highlighted word/phrase means (`a / b / c` or short explanation). End with `**Type a, b, or c:**` or `**Type your answer:**`.
4. **Question 4 — Inference (Reading Between the Lines)**:
   - Ask *why* the writer said something or what can be inferred, answered in `{target_language}`: end with `**Answer in {target_language}:**`.
5. **Question 5 — True / False / Not Given**:
   - End with `**Type your answer:**`.

### 5. Immediate Evidence-Based Feedback Per Question

After each answer, quote the exact supporting sentence from the passage:

```markdown
{✅ or ❌} {Brief encouragement}

**Answer:** {correct_answer}
**Evidence from passage:** _"{exact_quote_from_text}"_
**Explanation:** {clear explanation in native_language}

**Score: {X}/10**
```

### 6. Key Vocabulary Opt-In (Add to SM-2 Deck)

After the final question, extract 3–5 high-value expressions/collocations from the passage in a clean table (`Expression | Meaning | Sentence from Passage`) and ask if the learner wants to add them to their SM-2 review queue (`yes` / `no`).

### 7. Session Summary & Atomic DB Update

1. Write `<DATA_DIR>/.last-session-payload.json` (`command_used: "/fluent-reading"`, `skills_practiced: ["reading"]`, plus opted-in `new_vocabulary[]` and any comprehension `errors[]`).
2. Run via `run_command`:
   ```powershell
   python "<FLUENT_ROOT>/hooks/update-db.py" --file "<DATA_DIR>/.last-session-payload.json"
   ```
3. Save `<RESULTS_DIR>/fluent-reading-session-{NNN}.md` (with full passage + Q&A).
4. Show the reading comprehension breakdown & updated 🔥 streak!

## Critical Rules

- **Wait for `"ready"`** before asking Question 1.
- **One question per message**, ending strictly at `**Type a, b, or c:**`, `**Type your answer:**`, or `**Answer in {target_language}:**` with nothing after it.
- **Always cite evidence from the text** when explaining answers.
