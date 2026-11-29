# 🎤 Fluent (Claude Code → Antigravity) 하네스 컨버전 설명 및 검증 대본

> 이 문서는 클로드 코드(Claude Code)용 오픈소스 어학 하네스 `m98/fluent`를 **Google Antigravity** 전용 아키텍처로 컨버전한 원리와 구조를 비전공자도 한눈에 이해하고 설명할 수 있도록 정리한 가이드 대본입니다.

---

## 1. 전체 구조 요약 (30초 핵심 비유)

"기존 `fluent`가 **클로드 코드라는 학교 건물에 맞춘 영어 학원 시스템**이었다면, 이번 컨버전 작업은 **교재와 과학적 학습법(SM-2 간격 반복, 오답 추적 DB 6종)의 장점은 100% 살리면서, Antigravity라는 새 학교 건물의 전기 규격(JSON 훅), 교실 문패(`plugin.json`), 수업 도구(`ask_question`, `write_file`), 그리고 Windows 운영체제 환경에 완벽히 맞게 리모델링한 작업**입니다."

---

## 2. 다섯 가지 핵심 컨버전 포인트

1. **글로벌 플러그인 & 워크스페이스 이중 지원 (`plugin.json` + `.agents/`)**
   - `C:\Users\domod\.gemini\config\plugins\fluent` 경로에 Antigravity 표준 플러그인 번들로 설치하여 어느 대화창에서든 `/fluent-setup`, `/fluent-learn` 등을 즉시 실행할 수 있습니다.
   - 동시에 `C:\Users\domod\.gemini\antigravity\scratch\fluent` 워크스페이스 안에도 `.agents/` 구조를 완비하여 프로젝트 단독 모드에서도 동일하게 동작합니다.
   - 두 모드가 동시에 켜져 있어도 `fluent_paths.py`의 **이벤트 중복 방지 도장(`is_duplicate_hook_event`)** 덕분에 훅이 절대 두 번 중복 실행되지 않습니다.

2. **Antigravity 생명주기 훅(`hooks.json`) 입출력 규격 100% 재설계**
   - 클로드 코드는 훅이 화면에 일반 글자를 출력했지만, Antigravity는 모든 훅이 **반드시 표준 JSON 객체(`{}`, `{"injectSteps": ...}`, `{"decision": ...}`)** 를 출력해야 합니다.
   - `SessionStart` → 등교 환영 배너(`metadata.user_markdown`) 주입
   - `PreInvocation` → 문제 출제 직전 정답 노출 금지 리마인더 주입
   - `PostToolUse` → JSON 문법 자동 검수 및 타임스탬프 백업 회전(최대 10개)
   - `Stop` → Antigravity의 `transcript.jsonl` (`USER_INPUT` / `PLANNER_RESPONSE`)을 분석하여 정답 유출 발견 시 `{"decision": "continue"}`로 즉시 무효화 및 재출제 강제 + 정상 종료 시 당일 스냅샷 백업

3. **Windows 11 + 한국어 UTF-8 환경 완벽 대응**
   - Windows에서 Microsoft Store 빈 껍데기 별칭을 호출해 오류를 내던 `python3` 명령과 리눅스 전용 `precompact-backup.sh`(Bash), PowerShell에서 깨지는 `<<'EOF'` 문법을 전면 제거했습니다.
   - 순수 `python` 실행과 `update-db.py --file <경로>` 방식을 도입하여 한국어 뜻풀이·발음기호·이모지가 단 한 글자도 깨지지 않고 2단계 원자적 커밋(`.tmp` → `fsync` → `os.replace`)으로 안전하게 저장됩니다.

4. **한국인 학습자 맞춤형 영어 교육 커리큘럼 강화 (12개 스킬 전수 변환)**
   - 기존 저장소에 섞여 있던 네덜란드어(`Dutch A2`, `Vraag 1`, `/dutch-*`) 잔재를 정리하고, 한국인 영어 학습자가 가장 자주 헷갈리는 **관사(`a/the`), 전치사(`discuss about` 등 타동사 착각, `by` vs `until`), 현재완료 vs 과거시제, 콩글리시 vs 원어민 구동사/비즈니스 정중 표현, OPIc/TOEIC/IELTS 실전 시나리오**를 각 스킬에 탑재했습니다.

5. **평소 코딩 작업 방해 제로 (Smart Context Gating)**
   - 글로벌 플러그인의 `rules/AGENTS.md`와 훅들이 평소 React/Python/클라우드 코딩을 할 때는 개입하지 않고 조용히 대기하다가, `/fluent-*` 명령이 호출되거나 영어 학습 워크스페이스에 들어왔을 때만 전담 영어 튜터로 동작합니다.

---

## 3. 자동 검증 시연 명령어 (Windows CMD)

```cmd
cd C:\Users\domod\.gemini\antigravity\scratch\fluent
python scripts\evaluate-mission.py
```

위 한 줄로 플러그인 매니페스트, 12개 스킬 프론트매터, 4대 생명주기 훅 JSON 입출력, 정답 유출 차단 셀프테스트, 6종 DB 원자적 업데이트(한글/영어 UTF-8 포함) 및 Antigravity 언어 서버 등록 상태까지 전 항목 `PASS` 여부를 즉시 확인할 수 있습니다.
