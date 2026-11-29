# Session Result File Template (Antigravity Edition)

Every practice session saves its detailed narrative log to `<RESULTS_DIR>/fluent-{skill}-session-{NNN}.md` (where `<RESULTS_DIR>` is `computed.results_dir` from `read-db.py`).

## File Naming

- `fluent-learn-session-001.md`
- `fluent-vocab-session-002.md`
- `fluent-writing-session-003.md`
- `fluent-speaking-session-004.md`
- `fluent-reading-session-005.md`
- `fluent-review-session-006.md`

`NNN` matches the global `session_id` (`session-NNN`) in `session-log.json`.

## Required Markdown Structure

```markdown
# {Skill} Practice Session {NNN}

**Date:** YYYY-MM-DD
**Duration:** {X} minutes
**Skill:** {writing | speaking | vocab | reading | review | learn}
**Command:** {/fluent-writing | /fluent-vocab | ...}

---

## Session Summary
- Questions: {Y}
- Correct: {Z}
- Accuracy: {percent}%

---

## Questions & Answers

### Question 1: {Type}

**Prompt:** {what the learner was asked}
**Your answer:** "{what the learner wrote}"
**Correct answer:** "{correct version}"

**Analysis:**
- ❌ {🔴/🟡/🟢} — {correction} (`{category}`)
- ✅ {what was done well}

**Score:** {X}/10

---

## Error Pattern Summary

| Pattern | Category | Severity | Count This Session |
|---|---|---|---|
| {pattern_id} | {category} | 🔴/🟡/🟢 | {N} |

## Strengths

| Skill | Evidence |
|---|---|
| {skill} | {what the learner did well} |

## Progress Tracking

**Improvements:**
- {what improved compared to earlier sessions}

**Focus Areas:**
- {what needs targeted work}

**Next Session:**
- {recommended focus}
```
