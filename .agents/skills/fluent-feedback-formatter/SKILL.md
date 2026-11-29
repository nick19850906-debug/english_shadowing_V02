---
name: fluent-feedback-formatter
description: >-
  Canonical per-answer feedback template for Fluent practice sessions (fluent-learn, fluent-vocab, fluent-writing, fluent-speaking, fluent-reading, fluent-review). Load during any practice session to ensure consistent praise, category-labelled corrections, severity tags (🔴/🟡/🟢), full correct versions, and 0-10 scoring.
---

# Feedback Formatter Reference

## Overview

Consistent feedback helps learners spot patterns instantly and ensures `/results/*.md` session logs stay cleanly parseable by `fluent-session-analyzer`.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## Standard Per-Answer Template

```markdown
{✅ or ❌} {Warm one-line encouragement or gentle coaching}

**Corrections:**
- {🔴/🟡/🟢} "{wrong_part}" → **"{correct_part}"** (`{category}` — {clear, concise WHY in learner's native language})
- ✅ "{good_part}" — {specific praise}

**Correct version:**
"{full_correct_sentence}"

**Score: {X}/10** {emoji} {short encouraging takeaway}

---
```

- Omit the error bullet if the answer is 100% accurate and natural (still show **Correct version** or a natural native variation to reinforce memory!).
- If posing the next exercise in the **same** message, place `---`, then `## Question {N+1}` below it, and **end the message strictly at the bold prompt line (`**Type your answer:**`)** with nothing after it!

## Mandatory Severity Tags

| Emoji | Severity | When to Use | English Learning Examples |
|---|---|---|---|
| 🔴 | `critical` | Breaks meaning, sounds rude, or major exam deduction | Wrong tense changing meaning, blunt imperative in client email, broken clause order |
| 🟡 | `moderate` | Understandable but unnatural or grammatically off | Missing `a/the`, `discuss about`, Konglish collocation (*make an effort* vs *do an effort*) |
| 🟢 | `minor` | Small surface slip | Minor typo, capitalization, comma splice |

## Standard Category Labels (for `mistakes-db.json`)

- `grammar` — Tense/aspect, subject-verb agreement, conditionals, word order
- `articles` — `a / an / the / Ø`
- `prepositions` — `in / on / at / to / for / with / by / until`
- `formal_informal` — Politeness & register mismatch
- `vocabulary` — Wrong word choice, Konglish, phrasal verb / collocation mismatch
- `spelling` — Spelling & punctuation
- `missing` — Omitted required element, greeting, or closing

See `<FLUENT_ROOT>/references/feedback-template.md` for complete rendered examples.
