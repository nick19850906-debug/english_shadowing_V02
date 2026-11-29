# AI Guide: English & Language Practice Analysis Methodology (Antigravity Edition)

**Purpose:** Guides Antigravity on analyzing `/results/fluent-{skill}-session-{NNN}.md` session logs, tracking recurring learner error patterns, and designing adaptive follow-up drills (especially for English speaking/writing fluency and exams such as OPIc, TOEIC S&W, IELTS, and TOEFL).

---

## 📁 Result Files Location

- **Resolved Path**: `computed.results_dir` returned by `python ".agents/hooks/read-db.py"` (`~/.gemini/fluent-data/results/` in global plugin mode, or `./results/` in workspace clone mode).
- **File Naming**: `fluent-{skill}-session-{NNN}.md` (matching `session-NNN` in `session-log.json`).
- **Template**: `.agents/references/session-file-template.md`.

---

## 🔍 Error Pattern Categorization (English Focus)

Categorize every `❌` error using canonical category labels so `mistakes-db.json` aggregates cleanly:

1. **`grammar`** — Tense/aspect (e.g., present perfect *have worked* vs. past simple *worked*), subject-verb agreement, conditionals, clause word order (indirect questions: *"Could you tell me where the station is?"*, not *"where is the station"*).
2. **`articles`** — Missing or wrong `a / an / the / Ø` (countable singular nouns without determiners: *"I sent email"* ❌ → *"I sent an email"* ✅).
3. **`prepositions`** — Transitive verbs with redundant prepositions (*discuss about* ❌, *enter into the room* ❌, *explain me* ❌ → *explain to me* ✅) and `by` (deadline) vs. `until` (duration).
4. **`formal_informal`** — Blunt imperatives in professional English vs. polite modal softening (*"Could you..."*, *"Would you mind -ing..."*).
5. **`vocabulary`** — Konglish / literal translation vs. natural English collocations and phrasal verbs (*take a rest* → *get some rest / take a break*; *make a promise* vs. *keep a promise*).
6. **`spelling` / `missing`** — Typos, punctuation, omitted email greeting/sign-off.

---

## 📊 Frequency & Drill Time Allocation

- **1 occurrence**: Possible slip — note lightly.
- **2–3 occurrences**: Emerging habit — allocate **30%** of next session drill time.
- **4+ occurrences or 🔴 Critical**: Priority weakness — allocate **50%** of next session drill time, reserving **20%** for integrated real-world application.
