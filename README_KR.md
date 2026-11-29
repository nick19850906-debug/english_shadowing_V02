# 🌍 Anti-Gravity Studio (Warm v4) × Fluent 영어교육 하네스 (하이브리드 앱 통합본)

> 따뜻한 크림·피치·코랄 감성의 **Warm Studio v4 프로토타입(`antigravity-studio.html`)** 을 **Vite + React 18 + TypeScript + Tailwind CSS** 모듈형 아키텍처로 완벽 이관하고, **Antigravity 네이티브 Fluent 영어교육 하네스(6종 JSON DB + SM-2 간격 반복 + 정답 유출 차단 가드)** 와 실시간 양방향으로 결합한 **온·오프라인 하이브리드 웹/모바일(PWA·Capacitor) 애플리케이션**입니다.

---

## ✨ 핵심 모듈 및 아키텍처 구성

| 모듈 / 파일 경로 | 주요 기능 및 Fluent 하네스 결합 포인트 |
| :--- | :--- |
| **`src/hooks/useDualStt.ts`** | **듀얼 하이브리드 STT 훅**: ① Web Audio API 직접 16kHz Mono PCM WAV 인코딩 + 실시간 파형 `<canvas>` + RMS 음량 게이지 + Auto-VAD 묵음 종료 + Gemini 3 Flash 오디오 직접 채점 + 내 녹음 A/B 비교 재생 / ② Web Speech API(`continuous=true`, 묵음 타이머, 오류 시 WAV 자동 폴백) + 텍스트/음성파일 테스트 폴백 |
| **`src/utils/fuzzyMatcher.ts`** | **정밀 단어 매칭 엔진**: 축약형 확장(`I've → i have` 등 38종) + 동음이의어 사전(`buy/by`, `two/to` 등 20그룹) + Levenshtein 편집거리 기반 3단계 하이라이팅(`exact` 초록 / `similar` 노랑 밑줄 / `missed` 로즈 취소선) + 누락 핵심어 SM-2 자동 추출기 |
| **`src/services/ttsService.ts`** | **HD TTS 선행 캐싱 서비스**: `gemini-2.5-flash-preview-tts` 원어민 음성(PCM16 → 24kHz RIFF WAV 변환) 메모리 `Map` 사전 캐싱 + 다음 문장 선행 캐싱(Prefetch) + 브라우저 `speechSynthesis` 초고속 폴백 |
| **`src/server/youtubeExtractor.ts` & `src/hooks/useYoutubePlayer.ts`** | **실제 유튜브 자막 자동 추출 & 공식 IFrame Player 동기화**: API 키 없이도 유튜브 링크를 붙여넣는 즉시 Innertube 실제 영어·한국어 자막 트랙(`<timedtext>` XML)과 타임스탬프를 추출·병합하며, 공식 `window.YT.Player`로 깜빡임 없는 `seekTo`, 실제 영상 배속(`0.5x~1.25x`), 실시간 노래방 자막 추적(`Auto-Follow`), 문장 끝 자동정지(`Auto-Pause`), 구간 무한반복(`A-B Loop`) 및 퍼가기 차단(Error 101/150) 스마트 폴백 지원 |
| **`src/components/ShadowingStudio.tsx`** | **모듈 1 (섀도잉 스튜디오)**: 자연 호흡 청크 개별 재생, **3단계 스크립트 보기(전체 / 블라인드 영문가림 / 영어만)**, **핸즈프리 A/B 연속 비교(원어민 → 내 발음 자동 연속 재생)**, 클릭형 단어 사전 & SM-2 저장, 내 문장 직접 추가, CEFR `i+1` ✨ AI 맞춤 덱 생성, 단축키(`Space/R/←/→`) |
| **`src/components/YoutubeShadowing.tsx`** | **모듈 2 (유튜브 섀도잉)**: 클립보드 링크 붙여넣기 즉시 자막 추출, 챕터 페이지네이션(`Part 1, 2...`), 영상 내 대사 키워드 검색, 실시간 타임코드 진행 바, 블라인드 모드, 4모드 플레이어(공식 동기화/미니 팝업/자막 오디오 코칭/로컬 MP4), 완료 후 **S ~ C+ 종합 분석 리포트** |
| **`src/components/RoleplayChat.tsx`** | **모듈 3 (AI 롤플레잉)**: 튜터 3인(Maya/Liam/Victoria) + **`+ 내 상황 만들기` 커스텀 시나리오**, 자동 발음 토글, 한/영 해석 토글, 오프라인 한국인 빈출 콩글리시 문법 코치(`englishCoachRules.ts`), 교정문 원어민 발음 듣기 및 섀도잉 덱 원클릭 추가 |
| **`src/components/FluentHarnessLab.tsx`** | **모듈 4 (Fluent SM-2 · 6-DB 센터)**: 일일 학습 목표 프로그레스 바, 정답 유출 차단(Active Recall) + **2단계 스캐폴딩 힌트(단어 수·첫 글자 / 앞부분 발음 힌트)**, 나만의 암기 카드 직접 추가, CEFR 프로필·5단계 숙련도·오답 패턴 대시보드 |
| **`vite.config.ts` & `netlify/`** | 로컬 실행 시 `/api/youtube/extract` 및 `/api/fluent/*` 미들웨어가 실제 유튜브 자막 추출기와 파이썬 `read-db.py` / `update-db.py`를 직접 구동하며, 클라우드 배포 시 `netlify/functions/youtube-extract.ts` · `gemini-proxy.ts` 서버리스 함수 및 PWA 오프라인 SM-2 모드로 자동 전환 |

---

## 🚀 실행 및 검증 방법 (Windows CMD 기준 — 1단계 `cd` 필수!)

### 1. 개발 서버 실행 (Warm Studio v4 + 로컬 Python 6종 DB 실시간 연동)
```cmd
cd C:\Users\domod\.gemini\antigravity\scratch\fluent
npm run dev
```
- 브라우저에서 `http://localhost:5173` 접속 (API 키는 `.env` 파일에 `VITE_GEMINI_API_KEY=발급받은키`로 넣거나 화면 우측 상단 `⚙️ 설정`에서 입력 가능하며, 키 없이도 퍼지 매칭·브라우저 STT/TTS·SM-2 복습이 모두 동작합니다!)

### 2. 프로덕션 빌드 및 전체 자동화 테스트 실행
```cmd
cd C:\Users\domod\.gemini\antigravity\scratch\fluent
npx tsc --noEmit
npm test
npm run build
python scripts\evaluate-mission.py
```
