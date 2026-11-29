# 🎨 Anti-Gravity Studio × Fluent Harness — UI/UX & Hybrid Architecture Spec

## 1. 디자인 시스템 (Warm Studio v4 톤앤매너 100% 계승 + 하이브리드 앱 확장)

- **핵심 컬러 토큰 (`tailwind.config.js` & CSS 변수)**:
  - `cream` (`#FFFBF5`): 기본 배경 — 눈의 피로를 덜어주는 따뜻한 아이보리 크림
  - `oat` (`#F7EFE5`): 보조 서피스 / 탭 트랙 / 비활성 칩 배경
  - `peach` (`#FFE8D6`): 호버 강조 및 아바타 배경 포인트
  - `espresso` (`#2C221E`): 메인 타이포그래피 — 순수 검정 대신 깊이감 있는 에스프레소 브라운
  - `cocoa` (`#6E584F`): 보조 설명 텍스트 및 아이콘
  - `coral` (`#F97316`): 주요 CTA, 파형 렌더링, 진행 강조 컬러
- **글래스 카드 & 조명**:
  - `.warm-sunlight-bg`: 3중 라디얼 그라데이션(피치·로즈·앰버)으로 햇살이 스며드는 스튜디오 공간감 연출
  - `.studio-card`: `rgba(255, 255, 255, 0.90)` + `backdrop-filter: blur(12px)` + 따뜻한 브라운 그림자(`shadow-warm`)
- **모션 접근성 & 하이브리드 반응형**:
  - `@media (prefers-reduced-motion: reduce)` 적용으로 모션 민감 사용자 배려 (`avatar-float`, `recording-ring`, `animate-fade-in` 자동 완화)
  - 데스크톱 상단 글래스 탭 바 + 모바일 하단 Safe-Area 고정 내비게이션 바로 **PWA / Capacitor 모바일 하이브리드 앱** 조작성 확보

---

## 2. 영어교육 하네스(Fluent) × 스튜디오 하이브리드 통합 설계

1. **실시간 양방향 6종 DB 브리지 (`vite-plugin-fluent-bridge` + `fluentHarnessService.ts`)**
   - 로컬 실행 시 Vite 서버가 `.agents/hooks/read-db.py` 및 `update-db.py --file`을 직접 호출하여, 웹에서 연습한 섀도잉·유튜브·롤플레잉 결과가 `~/.gemini/fluent-data/`의 6종 JSON DB(`learner-profile`, `progress-db`, `mistakes-db`, `mastery-db`, `spaced-repetition`, `session-log`)에 원자적으로 즉시 기록됩니다.
   - 클라우드(Netlify) 배포나 모바일 오프라인 환경에서는 동일한 SM-2 알고리즘이 브라우저 `localStorage`에서 무중단 동작합니다.
2. **4대 핵심 모듈 구성**
   - `ShadowingStudio`: 의미 단위 청크 개별 재생 + AI 맞춤 덱 생성 + 듀얼 STT + 3단계 퍼지 하이라이팅 + 취약 단어 SM-2 자동 등록
   - `YoutubeShadowing`: 유튜브 5패턴 URL 파싱 + `noembed` + Gemini/자막 분할 + 4모드 플레이어(노쿠키/표준/팝업/로컬) + S~C+ 종합 리포트
   - `RoleplayChat`: 튜터 3인(Maya/Liam/Victoria) + Fluent 6대 오류 카테고리 & 심각도(🔴/🟡/🟢) 교정 + 원클릭 섀도잉 덱 변환
   - `FluentHarnessLab`: SM-2 오늘 복습 액티브 리콜 훈련(정답 유출 차단 가드 적용) + 6종 DB 숙련도 별점(0~5⭐) & 오답 패턴 대시보드
