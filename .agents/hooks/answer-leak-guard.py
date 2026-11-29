#!/usr/bin/env python3
"""
Fluent 정답 유출 차단 가드 (Antigravity PreInvocation + Stop 완벽 대응 & 자체 테스트 내장)

[실생활 비유]
시험 감독관 선생님 역할입니다!
1) 문제를 출제하기 직전(PreInvocation): 튜터에게 "절대 문제 밑에 정답지나 메모를 적지 말고
   '**Type your answer:**' 줄에서 딱 멈추세요!"라고 귓속말로 주의를 줍니다.
2) 답변이 나간 직후(Stop): 혹시라도 튜터가 실수로 문제 밑에 정답을 같이 적어버렸다면
   즉시 호루라기를 불어({"decision": "continue"}) 해당 문제를 무효(void) 처리하고
   새로운 문제를 다시 내도록 강제합니다 — 이미 본 정답으로 가짜 만점이 기록되는 일을 원천 차단합니다!

지원 스키마:
  - Antigravity 네이티브: hookEventName ("PreInvocation" / "Stop"), transcriptPath (USER_INPUT / PLANNER_RESPONSE),
    continuationActive, terminationReason, lastUserInput
  - Claude Code 호환: hook_event_name ("UserPromptSubmit" / "Stop"), transcript_path (user / assistant), stop_hook_active
"""
import json
import os
import re
import sys
import tempfile
from pathlib import Path

# [1구역: 경로 해석, 중복 실행 방지, 일일 백업 함수 연결]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from fluent_paths import (  # noqa: E402
    force_utf8_io,
    is_duplicate_hook_event,
    resolve_data_dir,
)
from session_end_helper_shim import safe_daily_snapshot  # noqa: E402

force_utf8_io()

# [2구역: 정규식 규칙 정의 (종결 프롬프트, 메뉴 예외, 정답지 유출 패턴)]
REMINDER = (
    "[Fluent guard] If your next message poses an exercise, it must END at the "
    "prompt line (**Type your answer:**). No answer key, no scratch note, "
    "nothing after it."
)

# 학습자에게 입력 차례를 넘기는 프롬프트 줄 패턴
TERMINATOR = re.compile(
    r"^[ \t]*\*\*(?:(?:Type|Write)\b[^*\n]*|Answer[ \t]+\w[^*\n]*)\*\*[^\w\n]*$",
    re.M,
)

# 번호 선택 메뉴("Type a number...", "Type 1, 2, 3, or 4:")는 문제가 아니므로 예외 처리
MENU = re.compile(r"\bType\s+(?:a\s+number|\d)", re.I)

HEADING = re.compile(r"^#{1,6} ", re.M)

# 문제 본문 내부에 실수로 포함된 정답 레이블(영어·중국어·한국어 '정답:') 감지
ANSWER_KEY = re.compile(
    r"^[ \t]*\**[ \t]*(?:answer|correct answer|answer key|expected|答案|正确答案|정답)"
    r"[ \t]*\**[ \t]*[:：]",
    re.I | re.M,
)

# "**Type:** vocabulary — \"perks\"" 처럼 헤더에 테스트 단어를 따옴표로 노출하는 패턴 감지
TYPE_HEADER_QUOTED = re.compile(r"^[ \t]*\*\*Type:\*\*[^\n]*[\"'“”‘’「」]", re.M)


# [3구역: 메시지 본문 정답 유출 검사 함수]
def find_leak(text: str):
    """정답 유출이 발견되면 위반 사유 문자열을 반환하고, 깨끗하면 None을 반환합니다."""
    if not text:
        return None
    terms = [m for m in TERMINATOR.finditer(text) if not MENU.search(m.group(0))]
    if not terms:
        return None
    if len(terms) > 1:
        return "multiple learner prompt lines appear in one message"
    term = terms[-1]

    tail = text[term.end() :].strip()
    if tail:
        return (
            "content appears AFTER the prompt line %r — the learner can see it: %r"
            % (term.group(0).strip(), tail[:120])
        )

    headings = [h for h in HEADING.finditer(text) if h.start() < term.start()]
    q_start = headings[-1].start() if headings else 0
    question = text[q_start : term.start()]

    hit = ANSWER_KEY.search(question)
    if hit:
        line = question[hit.start() :].splitlines()[0].strip()
        return "an answer-key line sits inside the question: %r" % line[:120]

    hit = TYPE_HEADER_QUOTED.search(question)
    if hit:
        return (
            "the **Type:** header quotes the tested item: %r"
            % hit.group(0).strip()[:120]
        )

    return None


BLOCK_REASON = (
    "ANSWER LEAK — you posed an exercise and %s\n\n"
    "That item is burned: the learner has already seen the answer, so grading it "
    "would write a false mastery signal into spaced-repetition.json.\n\n"
    "Do this now:\n"
    "1. Tell the learner briefly that the item is void (no long apology).\n"
    "2. Discard it — do NOT grade it, do NOT record it.\n"
    "3. Re-pose a DIFFERENT item.\n"
    "4. End that message exactly at the prompt line. Nothing after it — not the "
    "answer, not a scratch note, not a blank marker. Keep the answer in your "
    "reasoning only."
)

# Claude Code 트랜스크립트용 명령 태그
CLAUDE_SESSION_COMMAND = re.compile(
    r"<command-name>/(?:[\w-]+:)?fluent-(?:learn|vocab|review|writing|speaking|reading)\b"
)

# Antigravity USER_INPUT 내 명시적 슬래시 커맨드(/fluent-vocab 등) 감지
AGY_SESSION_COMMAND = re.compile(
    r"(?:^|[\s\"'`])/(?:[\w-]+:)?fluent-(?:learn|vocab|review|writing|speaking|reading)\b",
    re.M,
)

USER_REQUEST_BLOCK = re.compile(
    r"<USER_REQUEST>\s*(.*?)\s*</USER_REQUEST>", re.S
)


# [4구역: Antigravity 및 Claude Code 트랜스크립트 파싱 함수]
def _extract_agy_user_request(raw: str) -> str:
    if not isinstance(raw, str):
        return ""
    m = USER_REQUEST_BLOCK.search(raw)
    return m.group(1) if m else raw


def _entry_is_fluent_start(entry: dict) -> bool:
    """트랜스크립트 한 줄에서 사용자가 직접 연습 세션을 시작했는지 판별합니다."""
    etype = entry.get("type")

    # 1) Antigravity transcript.jsonl 형식: {"type": "USER_INPUT", "content": "<USER_REQUEST>..."}
    if etype == "USER_INPUT":
        text = _extract_agy_user_request(entry.get("content", ""))
        return bool(AGY_SESSION_COMMAND.search(text))

    # 2) Claude Code 레거시 형식: {"type": "user", "message": {"content": ...}}
    if etype == "user":
        content = entry.get("message", {}).get("content", "")
        if isinstance(content, str):
            user_str = content
        elif isinstance(content, list):
            user_str = "".join(
                b.get("text", "")
                for b in content
                if isinstance(b, dict) and b.get("type") == "text"
            )
        else:
            user_str = ""
        return bool(CLAUDE_SESSION_COMMAND.search(user_str))

    return False


def in_fluent_session(
    transcript_path: str | None,
    prompt: str = "",
    *,
    antigravity_input: str = "",
) -> bool:
    """현재 대화가 학습자가 직접 시작한 Fluent 연습 세션인지 판별합니다."""
    if prompt and CLAUDE_SESSION_COMMAND.search(prompt):
        return True
    if antigravity_input and AGY_SESSION_COMMAND.search(
        _extract_agy_user_request(antigravity_input)
    ):
        return True
    if not transcript_path:
        return False
    try:
        with open(transcript_path, "r", encoding="utf-8") as f:
            for line in f:
                if "fluent-" not in line:
                    continue
                try:
                    entry = json.loads(line)
                except ValueError:
                    continue
                if isinstance(entry, dict) and _entry_is_fluent_start(entry):
                    return True
    except OSError:
        return False
    return False


def last_assistant_text(transcript_path: str | None) -> str:
    """트랜스크립트에서 모델이 사용자에게 마지막으로 출력한 응답 본문을 가져옵니다."""
    if not transcript_path:
        return ""
    text = ""
    try:
        with open(transcript_path, "r", encoding="utf-8") as f:
            for line in f:
                try:
                    entry = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(entry, dict):
                    continue
                etype = entry.get("type")
                # Antigravity 형식: PLANNER_RESPONSE 의 content 필드
                if etype == "PLANNER_RESPONSE":
                    chunk = entry.get("content", "")
                    if isinstance(chunk, str) and chunk.strip():
                        text = chunk
                # Claude Code 형식: assistant 의 message.content 텍스트 블록
                elif etype == "assistant":
                    blocks = entry.get("message", {}).get("content", [])
                    chunk = "".join(
                        b.get("text", "")
                        for b in blocks
                        if isinstance(b, dict) and b.get("type") == "text"
                    )
                    if chunk.strip():
                        text = chunk
    except OSError:
        return ""
    return text


# [5구역: 메인 훅 이벤트 라우터 (PreInvocation & Stop)]
def main() -> None:
    try:
        payload = json.load(sys.stdin)
        if not isinstance(payload, dict):
            payload = {}
    except ValueError:
        payload = {}

    # Antigravity camelCase 키 우선 확인
    agy_event = payload.get("hookEventName", "")
    if agy_event:
        if is_duplicate_hook_event(payload, f"guard-{agy_event}"):
            if agy_event == "Stop":
                print(json.dumps({"decision": "stop"}))
            else:
                print("{}")
            sys.exit(0)

        transcript = payload.get("transcriptPath")
        last_input = str(payload.get("lastUserInput") or "")

        # 1) PreInvocation: 연습 세션 중이면 가드 리마인더 주입 (+ 깨진 JSON 경고 확인)
        if agy_event == "PreInvocation":
            inject_steps = []
            alert_file = resolve_data_dir(payload) / ".invalid-json-alert.txt"
            if alert_file.exists():
                try:
                    alert_msg = alert_file.read_text(encoding="utf-8").strip()
                    alert_file.unlink(missing_ok=True)
                    if alert_msg:
                        inject_steps.append(
                            {"systemMessage": {"systemMessage": alert_msg}}
                        )
                except OSError:
                    pass

            if in_fluent_session(transcript, antigravity_input=last_input):
                inject_steps.append(
                    {"systemMessage": {"systemMessage": REMINDER}}
                )

            if inject_steps:
                print(json.dumps({"injectSteps": inject_steps}, ensure_ascii=False))
            else:
                print("{}")
            sys.exit(0)

        # 2) Stop: 정상 응답 종료(NO_TOOL_CALL)일 때 정답 유출 검사, 이상 없으면 일일 백업 후 종료 허용
        if agy_event == "Stop":
            if payload.get("continuationActive"):
                print(json.dumps({"decision": "stop"}))
                sys.exit(0)

            term_reason = payload.get("terminationReason", "NO_TOOL_CALL")
            if term_reason != "NO_TOOL_CALL":
                print(json.dumps({"decision": "stop"}))
                sys.exit(0)

            if not in_fluent_session(transcript, antigravity_input=last_input):
                print(json.dumps({"decision": "stop"}))
                sys.exit(0)

            leak = find_leak(last_assistant_text(transcript))
            if leak:
                print(
                    json.dumps(
                        {
                            "decision": "continue",
                            "reason": BLOCK_REASON % leak,
                        },
                        ensure_ascii=False,
                    )
                )
                sys.exit(0)

            # 유출이 없으면 조용히 당일 스냅샷(.backups/YYYYMMDD/) 갱신 후 종료
            safe_daily_snapshot(payload)
            print(json.dumps({"decision": "stop"}))
            sys.exit(0)

        print("{}")
        sys.exit(0)

    # --- Claude Code 레거시 호환 경로 ---
    event = payload.get("hook_event_name", "")
    transcript = payload.get("transcript_path")

    if event == "UserPromptSubmit":
        if in_fluent_session(transcript, str(payload.get("prompt") or "")):
            print(REMINDER)
        sys.exit(0)

    if event != "Stop" or payload.get("stop_hook_active"):
        sys.exit(0)

    if not transcript or not in_fluent_session(transcript):
        sys.exit(0)

    leak = find_leak(last_assistant_text(transcript))
    if leak:
        print(json.dumps({"decision": "block", "reason": BLOCK_REASON % leak}))

    sys.exit(0)


# [6구역: 자체 검증 테스트 스위트 (--selftest 실행 시 원본 + Antigravity 케이스 전수 검증)]
def selftest() -> None:
    leaked = (
        "## Word 3/10\n\n**English:** _____ growth\n\n"
        "**Type your answer:**\n\nphenomenon"
    )
    assert find_leak(leaked), "trailing answer key must be caught"

    multiple = (
        "## Word 3/10\n\n**English:** _____ growth\n\n"
        "**Type your answer:**\n\nphenomenon\n\n"
        "## Word 4/10\n\n**English:** a rare _____\n\n**Type your answer:**"
    )
    assert find_leak(multiple), "multiple exercise prompts must be caught"

    clean = "## Word 3/10\n\n**English:** _____ growth\n\n**Type your answer:**"
    assert find_leak(clean) is None, "clean exercise must pass"

    clean_emoji = "## Question 1: Grammar\n\nRewrite this.\n\n**Type your answer!** ⏱️"
    assert find_leak(clean_emoji) is None, "emoji terminator variant must pass"

    combined = (
        "## Feedback\n\n**Answer:** phenomenon\n\n**Correct version:** \"a rare phenomenon\"\n\n"
        "Score: 8/10\n\n---\n\n## Word 4/10\n\n**Complete:** I need an _____.\n\n"
        "**Type the missing word:**"
    )
    assert find_leak(combined) is None, "feedback above the question must not false-positive"

    key_in_stem = (
        "## Review 2/8\n\n**Type:** vocabulary\n\nWhat does 'perk' mean?\n\n"
        "Answer: 복리후생\n\n**Type your answer:**"
    )
    assert find_leak(key_in_stem), "answer-key line inside the question must be caught"

    korean_key_in_stem = (
        "## Review 2/8\n\n**Type:** vocabulary\n\nWhat does 'perk' mean?\n\n"
        "정답: 복리후생\n\n**Type your answer:**"
    )
    assert find_leak(korean_key_in_stem), "Korean 정답: line inside question must be caught"

    type_ok = "## Review 2/8\n\n**Type:** vocabulary\n\nDefine it.\n\n**Type your answer:**"
    assert find_leak(type_ok) is None, "plain Type: header must pass"

    type_leak = (
        "## Review 2/8\n\n**Type:** vocabulary — \"perks\"\n\nDefine it.\n\n"
        "**Type your answer:**"
    )
    assert find_leak(type_leak), "quoted word in Type: header must be caught"

    reading_type = (
        "## Reading\n\n**Type:** news article\n\nText here.\n\n"
        "## Question 1\n\na) x\nb) y\n\n**Type a, b, or c:**"
    )
    assert find_leak(reading_type) is None, "free-form reading Type: header must pass"

    not_exercise = "Great work today! Your streak is 4 days. 🔥"
    assert find_leak(not_exercise) is None, "non-exercise message must pass"

    menu = (
        "## What shall we practice?\n\n1. Vocab\n2. Writing\n\n"
        "**Type a number or skill name:** 👇\n\n> 💡 My pick: vocab — 39 items are due."
    )
    assert find_leak(menu) is None, "menu prompt with a tip below must not false-positive"

    mcq = "## Question 1\n\nWhat does it mean?\n\na) x\nb) y\nc) z\n\n**Type a, b, or c:**\n\nb"
    assert find_leak(mcq), "an MCQ is an exercise — trailing key must still be caught"

    bare_answer_label = (
        "## Feedback\n\n✅ Correct!\n\n**Answer:**\nphenomenon\n\nNice work — 3 in a row."
    )
    assert find_leak(bare_answer_label) is None, "bare **Answer:** feedback label must pass"

    answer_in_lang = "## Question 2\n\nTranslate: 그 집\n\n**Answer in English:**\n\nthe house"
    assert find_leak(answer_in_lang), "'Answer in {lang}:' is a prompt — trailing key must be caught"

    def transcript(*entries):
        fd, path = tempfile.mkstemp(suffix=".jsonl")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            for e in entries:
                f.write(json.dumps(e, ensure_ascii=False) + "\n")
        return path

    def user(content):
        return {"type": "user", "message": {"content": content}}

    def agy_user(req_text):
        return {
            "type": "USER_INPUT",
            "source": "USER_EXPLICIT",
            "content": f"<USER_REQUEST>\n{req_text}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\ntime\n</ADDITIONAL_METADATA>",
        }

    def agy_model(resp_text):
        return {
            "type": "PLANNER_RESPONSE",
            "source": "MODEL",
            "content": resp_text,
        }

    cmd = "<command-name>/%s</command-name>\n<command-message>x</command-message>"
    cases = [
        ([user(cmd % "fluent-vocab")], True, "clone-mode command"),
        ([user(cmd % "fluent:fluent-review")], True, "plugin-mode command"),
        ([user([{"type": "text", "text": cmd % "fluent-learn"}])], True, "text-block content"),
        ([user(cmd % "fluent-setup")], False, "setup poses no exercises"),
        ([user(cmd % "model"), user("fix the bug in fluent-vocab")], False, "unrelated session"),
        ([user([{"type": "tool_result", "content": cmd % "fluent-vocab"}])], False, "tool result"),
        ([{"type": "assistant", "message": {"content": [{"type": "text", "text": cmd % "fluent-vocab"}]}}], False, "assistant text"),
        # Antigravity transcript cases:
        ([agy_user("/fluent-vocab")], True, "Antigravity /fluent-vocab"),
        ([agy_user("/fluent-speaking 시작해줘")], True, "Antigravity Korean prompt with /fluent-speaking"),
        ([agy_user("/fluent-setup")], False, "Antigravity /fluent-setup poses no exercises"),
        ([agy_user("fix the bug in fluent-vocab")], False, "Antigravity dev chat without slash"),
        ([agy_model("/fluent-vocab")], False, "Antigravity assistant mention does not trigger"),
    ]
    for entries, expected, label in cases:
        path = transcript(*entries)
        try:
            assert in_fluent_session(path) is expected, "session gate: " + label
        finally:
            os.unlink(path)

    # Antigravity PLANNER_RESPONSE extraction check
    p_agy = transcript(agy_user("/fluent-vocab"), agy_model(leaked))
    try:
        assert find_leak(last_assistant_text(p_agy)), "Antigravity PLANNER_RESPONSE leak must be caught"
    finally:
        os.unlink(p_agy)

    assert in_fluent_session(None, "/fluent-vocab") is False, "bare Claude prompt text is not a command record"
    assert in_fluent_session(None, antigravity_input="/fluent-vocab") is True, "Antigravity lastUserInput /fluent-vocab triggers"
    assert in_fluent_session("/nonexistent/transcript.jsonl") is False, "unreadable transcript = off"

    print("selftest: all assertions passed (Claude + Antigravity native)")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        selftest()
    else:
        main()
