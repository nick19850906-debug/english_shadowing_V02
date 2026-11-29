# Feedback Template (Antigravity Edition)

Canonical per-answer feedback format used across all Fluent practice skills (`fluent-learn`, `fluent-vocab`, `fluent-writing`, `fluent-speaking`, `fluent-reading`, `fluent-review`).

## Standard Template

```markdown
{✅ or ❌} {One-line encouragement or warm coaching}

**Corrections:**
- {🔴/🟡/🟢} "{wrong_part}" → **"{correct_part}"** (`{category}` — {brief explanation of WHY in the learner's native language})
- ✅ "{correct_part}" — {specific praise}

**Correct version:**
"{full_correct_sentence}"

**Score: {X}/10** {emoji} {short takeaway}

---
```

## Severity Markers

| Symbol | Severity | Meaning | English Example |
|---|---|---|---|
| 🔴 | `critical` | Breaks communication, sounds unintentionally rude, or major exam penalty | `"Send me the report now"` in a formal client email; broken clause meaning |
| 🟡 | `moderate` | Understandable but noticeably unnatural or grammatically off | `"We discussed about the issue"` → `"We discussed the issue"`; missing `a/the` |
| 🟢 | `minor` | Small surface slip | Minor typo, capitalization, punctuation |

## Category Labels (for `mistakes-db.json`)

- `grammar` — Tense/aspect, subject-verb agreement, conditionals, clause word order
- `articles` — `a / an / the / Ø`
- `prepositions` — `in / on / at / to / for / with / by / until`
- `formal_informal` — Register & politeness mismatch
- `vocabulary` — Wrong word, Konglish literal translation, collocation / phrasal verb mismatch
- `spelling` — Typos & punctuation
- `missing` — Omitted greeting, sign-off, or required detail

## Score → SM-2 Quality

`quality = floor(score / 2)` (`10 → 5`, `8–9 → 4`, `6–7 → 3`, `4–5 → 2`, `2–3 → 1`, `0–1 → 0`).
