---
name: fluent-writing
description: >-
  Interactive writing practice session (business emails, Slack/Teams messages, essays, opinion paragraphs, forms) with systematic sentence-by-sentence error analysis, severity tagging, and natural native rewrites. Activate ONLY when the user explicitly types /fluent-writing.
---

# Writing Practice Session (Antigravity Edition)

## Overview

Full-text writing practice with deep, structured feedback. Gives one realistic scenario matched to the learner's CEFR level and goals, waits for their complete composition, analyzes every sentence by category and severity (🔴/🟡/🟢), offers an optional rewrite to lock in motor memory, and updates all 6 databases at session end.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## When to Use

- Activate **only** when the learner explicitly types `/fluent-writing` (or picks Writing from `/fluent-learn`).
- If databases are missing, direct the learner to `/fluent-setup` and stop.

## Instructions

### 1. Load Context

Run `read-db.py` via `run_command`:

```powershell
python "<FLUENT_ROOT>/hooks/read-db.py"
```

Inspect `learner_profile` (`current_level`, `target_language`, `native_language`, `motivation`, `focus_areas`), `mistakes_db` (recurring grammar/register patterns), and `mastery_db`.

### 2. Choose Scenario Matched to Level & Goal

- **A1–A2**: Short self-introduction, casual message to a friend, café/hotel inquiry, appointment rescheduling email (30–60 words).
- **B1**: Professional email (requesting deadline extension, following up after a meeting), Slack/Teams status update, travel review, OPIc/TOEIC Writing opinion response (60–120 words).
- **B2–C1**: Persuasive proposal, polite disagreement/pushback email to stakeholders, IELTS/TOEFL essay paragraph, PR/technical design summary (120–200 words).

### 3. Present the Writing Prompt

End the message cleanly at the bold prompt line (`**Write your {text_type} below:**`):

```markdown
## ✍️ Writing Exercise

**Scenario:** {clear situation description in native_language}

**Task:** Write a {text_type} in {target_language}.

**Requirements:**
- **Length:** {X–Y} words
- **Must include:** {2–4 concrete points}
- **Register / Tone:** {Formal / Polite Professional / Casual}
- **Target Level:** {CEFR}

**Write your {text_type} below:**
```

### 4. Wait for Full Text, Then Run 6-Point Error Analysis

Check every sentence across 6 categories:
1. `grammar` — Tense/aspect (e.g., simple past vs. present perfect), subject-verb agreement, clause structure, conditionals.
2. `articles` — `a / an / the / Ø` (especially common for Korean learners of English!).
3. `prepositions` — `in / on / at / for / to / with` (e.g., *discuss about* ❌ → *discuss* ✅; *explain me* ❌ → *explain to me* ✅).
4. `formal_informal` — Register mismatch (e.g., overly blunt *"Send me the file"* vs. polite *"Could you please share the file when you have a moment?"*).
5. `vocabulary` — Konglish / awkward literal translation vs. natural English collocation.
6. `spelling` / `missing` — Typos, punctuation, omitted greeting/sign-off.

Tag every issue with severity:
- 🔴 **Critical** — Breaks meaning, sounds unintentionally rude, or costs major exam points.
- 🟡 **Moderate** — Understandable but noticeably unnatural or grammatically off.
- 🟢 **Minor** — Small spelling/punctuation slip.

### 5. Deliver Detailed Writing Feedback

```markdown
## Feedback

### ✅ What You Did Well
- {specific strength 1 — quote their good phrase}
- {specific strength 2}

### ❌ Areas to Improve

**Critical:** 🔴
- `{category}`: "{learner_phrase}" → **"{corrected_phrase}"** — {clear explanation in native_language}

**Moderate:** 🟡
- `{category}`: "{learner_phrase}" → **"{corrected_phrase}"** — {why}

**Minor:** 🟢
- `{category}`: {note}

### 📝 Corrected Version (Your Voice, Fixed)
```text
{grammatically accurate version preserving the learner's structure}
```

### ✨ Natural Native Upgrade (Optional Polish)
```text
{how a fluent native speaker would write it in real life/work}
```

**Score: {X}/10**
- Grammar & Articles: {G}/10
- Vocabulary & Collocations: {V}/10
- Tone & Register: {R}/10
- Structure & Clarity: {S}/10
```

### 6. Offer Rewrite (If Score < 8) or Wrap Up

Ask if they would like to try rewriting key sentences (`rewrite`) or finish the session (`done`).

### 7. Session Summary & Atomic DB Update

1. Deduplicate distinct `pattern_id` entries in `errors[]`.
2. Write payload JSON to `<DATA_DIR>/.last-session-payload.json` (`command_used: "/fluent-writing"`, `skills_practiced: ["writing"]`, `correct: 1` if score ≥ 7 else `0`).
3. Run via `run_command`:
   ```powershell
   python "<FLUENT_ROOT>/hooks/update-db.py" --file "<DATA_DIR>/.last-session-payload.json"
   ```
4. Save `<RESULTS_DIR>/fluent-writing-session-{NNN}.md` (including prompt, original text, corrected version, and Error Pattern Summary table for `fluent-session-analyzer`).
5. Show the celebratory session summary!

## English Writing Reference (Common Korean-Learner Patterns)

- **Polite Requests**: Avoid bare imperatives (*"Please check this until Friday"* ❌ → *"Could you please review this **by** Friday?"* ✅ — note `by` = deadline, `until` = continuous state!).
- **Transitive Verbs Without Prepositions**: *discuss the plan* (not *discuss about*), *enter the room* (not *enter into*), *reach an agreement* (not *reach to*), *marry someone* (not *marry with*).
- **Greetings & Sign-offs**:
  - Formal/External: `Dear Mr./Ms. {Last Name},` / `Hello {First Name},` … `Best regards,` / `Sincerely,`
  - Colleague/Slack: `Hi {Name},` … `Thanks,` / `Best,`

## Critical Rules

- **Wait for the learner's complete draft** before grading.
- **End the prompt message at `**Write your {text_type} below:**`** with nothing after it.
- **Always save `/results/fluent-writing-session-{NNN}.md` AND run `update-db.py --file`**.
