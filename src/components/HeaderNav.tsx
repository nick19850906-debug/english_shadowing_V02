/**
 * 상단 글래스 헤더 & 하이브리드 모바일 하단 고정 탭 내비게이션 (src/components/HeaderNav.tsx)
 */
import React from 'react';
import type { FluentSnapshot, MainTabId, TtsMode } from '../types/studio';

interface HeaderNavProps {
  activeTab: MainTabId;
  onSelectTab: (tab: MainTabId) => void;
  completedCount: number;
  fluent: FluentSnapshot;
  ttsMode: TtsMode;
  onToggleTtsMode: () => void;
  onOpenBackupModal: () => void;
  onOpenSettingsModal: () => void;
}

const TABS: Array<{ id: MainTabId; label: string; shortLabel: string; icon: string }> = [
  { id: 'shadow', label: '🎙️ 섀도잉', shortLabel: '섀도잉', icon: '🎙️' },
  { id: 'youtube', label: '🎬 유튜브', shortLabel: '유튜브', icon: '🎬' },
  { id: 'roleplay', label: '💬 롤플레잉', shortLabel: '롤플레이', icon: '💬' },
  { id: 'harness', label: '🧠 SM-2 · 리포트', shortLabel: 'SM-2 랩', icon: '🧠' },
];

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeTab,
  onSelectTab,
  completedCount,
  fluent,
  ttsMode,
  onToggleTtsMode,
  onOpenBackupModal,
  onOpenSettingsModal,
}) => {
  return (
    <>
      <header className="sticky top-0 z-40 bg-cream/90 backdrop-blur-md border-b border-orange-200/70">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2.5">
          {/* 좌측: 브랜드 로고 & Fluent 하네스 연결 배지 */}
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-orange-400 via-amber-400 to-rose-400 flex items-center justify-center text-white shadow-warm shrink-0">
              <svg
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                <line x1="12" y1="19" x2="12" y2="22" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-espresso">
                  Anti-Gravity Studio
                </h1>
                <span className="inline-flex items-center justify-center px-2 py-0.5 text-[10px] font-bold rounded-full bg-orange-100 text-orange-700 border border-orange-200">
                  Warm v4 × Fluent
                </span>
                <span
                  className={`hidden md:inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full border ${
                    fluent.bridgeMode === 'python-6db'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-800 border-amber-200'
                  }`}
                  title={
                    fluent.bridgeMode === 'python-6db'
                      ? '로컬 Python Fluent 6종 JSON 데이터베이스와 실시간 연결됨'
                      : '모바일/클라우드 하이브리드 로컬 SM-2 DB 동작 중'
                  }
                >
                  <span>{fluent.bridgeMode === 'python-6db' ? '🟢' : '📱'}</span>
                  <span>
                    {fluent.bridgeMode === 'python-6db' ? '6-DB 실시간 연동' : '하이브리드 앱 모드'}
                  </span>
                </span>
              </div>
              <p className="text-[11px] text-cocoa font-medium">
                햇살처럼 편안한 AI 섀도잉 · 유튜브 분석 · 롤플레잉 · SM-2 간격 반복
              </p>
            </div>
          </div>

          {/* 중앙: 데스크톱/태블릿 메인 4대 탭 */}
          <nav className="hidden sm:flex items-center bg-oat/90 p-1 rounded-2xl border border-orange-200/80 shadow-inner">
            {TABS.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTab(t.id)}
                  className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm transition ${
                    active
                      ? 'font-extrabold bg-white text-orange-700 shadow-sm'
                      : 'font-bold text-cocoa hover:text-espresso'
                  }`}
                >
                  <span>{t.label}</span>
                  {t.id === 'harness' && fluent.dueReviewsCount > 0 && (
                    <span className="inline-flex items-center justify-center px-1.5 py-0.5 text-[10px] font-extrabold rounded-full bg-rose-500 text-white">
                      {fluent.dueReviewsCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* 우측: 연속 스트릭 배지, TTS 전환, 하이브리드 백업, 설정 */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="hidden lg:inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200/80 text-xs font-bold text-amber-800">
              <span>🔥</span>
              <span>
                {fluent.streakDays}일 연속 · {completedCount}문장
              </span>
            </div>
            <button
              type="button"
              onClick={onToggleTtsMode}
              className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-200/80 text-[11px] font-bold text-espresso shadow-sm transition"
              title="Gemini HD 원어민 음성과 브라우저 초고속 음성을 전환합니다"
            >
              {ttsMode === 'hd' ? '🔊 HD 음성' : '⚡ 초고속 음성'}
            </button>
            <button
              type="button"
              onClick={onOpenBackupModal}
              className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-[11px] font-extrabold text-white shadow-sm transition"
              title="하이브리드 앱 설치 및 학습 데이터 백업/복원"
            >
              📲 앱 · 백업
            </button>
            <button
              type="button"
              onClick={onOpenSettingsModal}
              className="inline-flex items-center justify-center px-2.5 py-1.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-200/80 text-[11px] font-bold text-cocoa hover:text-espresso shadow-sm transition"
              title="음성 인식 및 API 설정"
            >
              ⚙️ 설정
            </button>
          </div>
        </div>
      </header>

      {/* 모바일 전용 하단 Safe-Area 고정 하이브리드 앱 탭 바 */}
      <nav className="sm:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-orange-200/80 px-2 pt-1.5 pb-safe flex items-center justify-around shadow-warm">
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              className={`relative flex flex-col items-center justify-center py-1 px-3 rounded-xl transition ${
                active ? 'text-orange-600 font-extrabold' : 'text-cocoa font-semibold'
              }`}
            >
              <span className="text-base leading-none">{t.icon}</span>
              <span className="text-[11px] mt-1">{t.shortLabel}</span>
              {t.id === 'harness' && fluent.dueReviewsCount > 0 && (
                <span className="absolute top-0.5 right-1 px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[9px] font-extrabold">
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
