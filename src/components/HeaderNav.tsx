/**
 * 상단 글래스 헤더 & 글자 크기 3단계 조절기 & 모바일 하단 탭 내비게이션 (src/components/HeaderNav.tsx)
 * - 중장년·시니어 시력 보호를 위해 상단에서 원클릭으로 [보통 / 크게(기본) / 특대] 글자 크기를 즉시 전환합니다.
 */
import React from 'react';
import type { FluentSnapshot, MainTabId, TtsMode } from '../types/studio';

export type FontScaleMode = 'normal' | 'large' | 'xlarge';

interface HeaderNavProps {
  activeTab: MainTabId;
  onSelectTab: (tab: MainTabId) => void;
  completedCount: number;
  fluent: FluentSnapshot;
  ttsMode: TtsMode;
  onToggleTtsMode: () => void;
  fontScale: FontScaleMode;
  onChangeFontScale: (scale: FontScaleMode) => void;
  onOpenBackupModal: () => void;
  onOpenSettingsModal: () => void;
}

const TABS: Array<{ id: MainTabId; label: string; shortLabel: string; icon: string }> = [
  { id: 'shadow', label: '🎙️ 문장 섀도잉', shortLabel: '섀도잉', icon: '🎙️' },
  { id: 'youtube', label: '🎬 유튜브 학습', shortLabel: '유튜브', icon: '🎬' },
  { id: 'roleplay', label: '💬 회화 연습', shortLabel: '회화연습', icon: '💬' },
  { id: 'harness', label: '🧠 단어장 · 복습', shortLabel: '단어복습', icon: '🧠' },
];

const FONT_SCALE_OPTIONS: Array<{ id: FontScaleMode; label: string; desc: string }> = [
  { id: 'normal', label: '보통', desc: '기본 글자 크기' },
  { id: 'large', label: '크게', desc: '눈이 편안한 큰 글씨 (권장)' },
  { id: 'xlarge', label: '특대', desc: '돋보기 없이 선명한 특대 글씨' },
];

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeTab,
  onSelectTab,
  completedCount,
  fluent,
  ttsMode,
  onToggleTtsMode,
  fontScale,
  onChangeFontScale,
  onOpenBackupModal,
  onOpenSettingsModal,
}) => {
  return (
    <>
      <header className="sticky top-0 z-40 bg-cream/95 backdrop-blur-md border-b-2 border-orange-200/80 shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 space-y-2.5">
          {/* 1단: 브랜드 로고 + 직관적 한글 메인 4대 메뉴 + 글자 크기 & 설정 컨트롤 */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* 좌측: 브랜드 타이틀 */}
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-orange-500 via-amber-500 to-rose-500 flex items-center justify-center text-white shadow-warm shrink-0">
                <svg
                  className="w-6 h-6"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                  <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                  <line x1="12" y1="19" x2="12" y2="22" />
                </svg>
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-espresso">
                    Fluent 영어스튜디오
                  </h1>
                  <span className="hidden xl:inline-flex items-center justify-center px-2.5 py-0.5 text-xs font-extrabold rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                    🔥 {fluent.streakDays}일 연속 · {completedCount}문장 완료
                  </span>
                </div>
                <p className="text-xs text-cocoa font-semibold">
                  눈이 편안한 큰 글씨 AI 영어 섀도잉 · 유튜브 자막 싱크 · 실전 회화
                </p>
              </div>
            </div>

            {/* 우측: 🔍 글자 크기 즉시 조절 스위치 + 음성 모드 + 설정 */}
            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center bg-oat p-1 rounded-2xl border border-orange-300/80"
                role="group"
                aria-label="화면 글자 크기 조절"
              >
                <span className="px-2 text-xs font-extrabold text-espresso whitespace-nowrap">
                  🔍 글자
                </span>
                {FONT_SCALE_OPTIONS.map((opt) => {
                  const active = fontScale === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeFontScale(opt.id)}
                      title={opt.desc}
                      className={`inline-flex items-center justify-center px-2.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
                        active
                          ? 'bg-orange-600 text-white shadow-sm'
                          : 'text-espresso hover:bg-peach/80'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={onToggleTtsMode}
                className="inline-flex items-center justify-center px-3 py-2 rounded-xl bg-white hover:bg-orange-50 border border-orange-300/80 text-xs font-extrabold text-espresso shadow-sm transition"
                title="AI 성우 고음질 음성과 기기 내장 빠른 음성을 전환합니다"
              >
                {ttsMode === 'hd' ? '🔊 AI 성우음성' : '⚡ 기본 음성'}
              </button>
              <button
                type="button"
                onClick={onOpenBackupModal}
                className="inline-flex items-center justify-center px-3 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-xs font-extrabold text-white shadow-sm transition"
                title="스마트폰/PC 앱 설치 및 학습 기록 백업"
              >
                📲 앱 설치
              </button>
              <button
                type="button"
                onClick={onOpenSettingsModal}
                className="inline-flex items-center justify-center px-3 py-2 rounded-xl bg-white hover:bg-orange-50 border border-orange-300/80 text-xs font-extrabold text-espresso shadow-sm transition"
                title="API 키 및 음성 설정"
              >
                ⚙️ 설정
              </button>
            </div>
          </div>

          {/* 2단(데스크톱/태블릿): 큼직하고 누르기 쉬운 4대 학습 메뉴 바 */}
          <nav className="hidden sm:grid grid-cols-4 gap-2 bg-oat/90 p-1.5 rounded-2xl border border-orange-200/90">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTab(t.id)}
                  className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm sm:text-base transition ${
                    active
                      ? 'font-extrabold bg-white text-orange-700 border border-orange-300 shadow-sm'
                      : 'font-bold text-espresso/85 hover:bg-white/60 hover:text-espresso'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.id === 'harness' && fluent.dueReviewsCount > 0 && (
                    <span className="inline-flex items-center justify-center px-2 py-0.5 text-xs font-extrabold rounded-full bg-rose-600 text-white">
                      {fluent.dueReviewsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* 모바일 전용 하단 고정 대형 탭 바 */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/98 backdrop-blur-md border-t-2 border-orange-200 px-2 pt-2 pb-safe flex items-center justify-around shadow-warm">
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              className={`relative flex flex-col items-center justify-center py-1.5 px-3 rounded-xl transition ${
                active
                  ? 'bg-orange-50 text-orange-700 font-extrabold'
                  : 'text-espresso/80 font-bold'
              }`}
            >
              <span className="text-lg leading-none">{t.icon}</span>
              <span className="text-xs mt-1">{t.shortLabel}</span>
              {t.id === 'harness' && fluent.dueReviewsCount > 0 && (
                <span className="absolute top-0.5 right-1 px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-xs font-extrabold">
                  {fluent.dueReviewsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </>
  );
};
