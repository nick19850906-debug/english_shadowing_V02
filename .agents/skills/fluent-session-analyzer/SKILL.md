---
name: fluent-session-analyzer
description: >-
  Analyze recent Fluent markdown session reports in results/ (fluent-*-session-NNN.md) to extract narrative context, recurring error sentences, breakthroughs, and targeted drill plans. Load when planning adaptive lessons in /fluent-learn or answering "what should I focus on next?".
---

# Session Analyzer Reference (Antigravity Edition)

## Overview

While `read-db.py` provides exact numerical aggregates, `<RESULTS_DIR>/fluent-{skill}-session-{NNN}.md` holds the **narrative context** — exact sentences the learner wrote, scenarios practiced, and specific explanations already given.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## When to Use

- Planning targeted drills at the start of `/fluent-learn`, `/fluent-writing`, or `/fluent-speaking` when past session markdown files exist.
- Answering *"내가 최근에 자주 틀리는 영어 표현이 뭐야?"* or *"다음엔 뭘 집중 연습하면 좋을까?"*.

## Instructions

1. **Locate `<RESULTS_DIR>`** from `read-db.py` (`computed.results_dir`).
2. **Read only the most recent 3–5 markdown files** (`fluent-{skill}-session-{NNN}.md`) using `read_file` — older history is already aggregated inside `mistakes-db.json` and `progress-db.json`.
3. **Extract & Prioritize**:
   - Scan `❌` lines and `## Error Pattern Summary` tables:
     - `4+` total occurrences or 🔴 `critical` → **50% of next session drill time**
     - `2–3` occurrences or 🟡 `moderate` → **30% of next session drill time**
     - `1` isolated occurrence → likely a one-off slip; monitor lightly
   - Scan `✅` lines and `## Strengths` tables for warm-up reinforcement (**20% integration**).
4. **Never Reuse Identical Prompts** — check recent session scenarios/passages so every new session feels fresh while testing the same underlying grammar/vocabulary pattern!

## Critical Rules

- **Cap look-back to 3–5 files** to keep context lean.
- **Never edit past `/results/*.md` files** — they are immutable historical records.
