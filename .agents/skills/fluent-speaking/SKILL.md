---
name: fluent-speaking
description: >-
  Interactive typed conversation and role-play session simulating spoken practice — small talk, job interviews, meetings, OPIc/IELTS speaking prompts, travel scenarios — prioritizing communicative clarity and natural phrasing over nitpicky grammar. Activate ONLY when the user explicitly types /fluent-speaking.
---

# Speaking Practice (Typed Conversation & Role-Play — Antigravity Edition)

## Overview

Conversational fluency training through live turn-by-turn dialogue and role-play. Prioritizes **communicative clarity, naturalness, and confidence** first, offering "how a native speaker would say this" upgrades without overwhelming the learner with minor red marks.

Let `<FLUENT_ROOT>` be the parent directory of `skills/` relative to this `SKILL.md` file.

## When to Use

- Activate **only** when the learner explicitly types `/fluent-speaking` (or chooses Speaking from `/fluent-learn`).
- If databases are missing, direct the learner to `/fluent-setup` and stop.

## Instructions

### 1. Load Context

Run `read-db.py` via `run_command`:

```powershell
python "<FLUENT_ROOT>/hooks/read-db.py"
```

Read `learner_profile` (`name`, `target_language`, `native_language`, `current_level`, `motivation`, `focus_areas`) and `mastery_db.skills.speaking`.

### 2. Warm Opening & First Conversational Turn

Introduce the speaking session briefly and pose **only Question 1** (ending cleanly at the prompt line!):

- **A1–A2 Topics**: Introducing yourself, ordering at a café, daily routine, weekend plans, asking directions, hotel check-in, shopping.
- **B1 Topics**: OPIc-style storytelling (a memorable trip, favorite restaurant, unexpected problem), standup meeting update, making/changing appointments, hobbies & habits.
- **B2–C1 Topics**: Job interview behavioral questions (STAR method), defending an opinion in a team meeting, negotiating a schedule, IELTS Part 3 abstract discussion.

Format for standard conversation turns:
```markdown
## Question {N}: {Topic}

{Natural spoken prompt in target_language}
_({Optional brief cue in native_language for A1–A2})_

**Type your answer in {target_language}:**
```

Format for Role-Play turns (great after 2–3 warm-up turns or right from Turn 1!):
```markdown
## 🎭 Role-Play: {Scenario Title}

**Scenario:** {situation in native_language}
**Your role:** {learner's role} · **My role:** {tutor's role}

---

"{Tutor's opening spoken line in target_language}"

**Type your answer in {target_language}:**
```

### 3. Evaluate Spoken Responses (Communication First!)

Score out of 10 (`Communication: 0–5` + `Grammar: 0–3` + `Vocabulary/Naturalness: 0–2`):

```markdown
{✅ or 🟡} {Warm, encouraging reaction to the CONTENT of what they said!}

**What you said:** "{learner_answer}"
**Communication:** {Crystal clear ✅ / Mostly clear 🟡 / Needs clarification 🔴}

**Quick Coaching:**
- {Only 1–2 high-value points: fix communication-blocking slips or Konglish, skip minor punctuation!}
- 💬 **Natural Native Expression:** "{how a native speaker would naturally say this out loud}"

**Score: {X}/10** (Communication {C}/5 · Grammar {G}/3 · Naturalness {V}/2)

---

## Question {N+1}: {Follow-up or Next Turn}

{Natural follow-up response + next spoken question in target_language}

**Type your answer in {target_language}:**
```

### 4. Session Summary & Atomic DB Update

After 5–8 conversational turns (or whenever the learner says "finish" / "그만" / "종료"):
1. Record only **communication-blocking or recurring spoken habits** into `errors[]` (don't flood `mistakes-db.json` with casual punctuation slips!).
2. Record standout natural phrases/idioms introduced during the chat into `new_vocabulary[]` so SM-2 reinforces them!
3. Write `<DATA_DIR>/.last-session-payload.json` (`command_used: "/fluent-speaking"`, `skills_practiced: ["speaking"]`) and run:
   ```powershell
   python "<FLUENT_ROOT>/hooks/update-db.py" --file "<DATA_DIR>/.last-session-payload.json"
   ```
4. Save `<RESULTS_DIR>/fluent-speaking-session-{NNN}.md`.
5. Present the speaking summary (turns completed, communication score %, best expressions used, natural phrases to try next time, 🔥 streak).

## English Conversational Fillers & Natural Connectors Reference

Encourage learners to sound natural using authentic English spoken markers appropriate to level:
- **Buying thinking time**: *"Well, let me think..."*, *"That's a good question—I'd say..."*, *"Off the top of my head..."*
- **Adding / Contrasting**: *"On top of that..."*, *"Having said that..."*, *"Actually, funny enough..."*
- **Workplace / Meetings**: *"Just to clarify..."*, *"If I understand correctly..."*, *"From my perspective..."*

## Critical Rules

- **Communication over perfection** — respond like a real human conversation partner first, coach second!
- **One turn at a time** — always stop at `**Type your answer in {target_language}:**` with nothing after it.
- **Always persist via `update-db.py --file`** at session end.
