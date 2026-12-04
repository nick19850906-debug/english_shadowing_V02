/**
 * Calm Editorial v5 상단 미니멀 헤더 & 3대 핵심 탭 네비게이션 (src/components/HeaderNav.tsx)
 *
 * [실생활 비유]
 * 성인 학습자가 한눈에 편안하게 길을 찾을 수 있도록 꼭 필요한 3대 핵심 탭(섀도잉 / 유튜브 / 대화 연습)과
 * 완료 문장 수, 그리고 모든 보조 옵션을 모아둔 [⚙️ 설정] 버튼만 남긴 '미니멀 스튜디오 로비'입니다.
 */
import React from 'react';
import type { MainTabId } from '../types/studio';

export type FontScaleMode = 'normal' | 'large' | 'xlarge';

interface HeaderNavProps {
  activeTab: MainTabId;
  onSelectTab: (tab: MainTabId) => void;
  completedCount: number;
  onOpenSettingsModal: () => void;
}

// [1구역: 3대 핵심 학습 탭 정의 (Calm Editorial v5 표준)]
const CORE_TABS: Array<{ id: 'shadow' | 'youtube' | 'roleplay'; icon: string; label: string }> = [
  { id: 'shadow', icon: '🎙️', label: '섀도잉' },
  { id: 'youtube', icon: '🎬', label: '유튜브' },
  { id: 'roleplay', icon: '💬', label: '대화 연습' },
];

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeTab,
  onSelectTab,
  completedCount,
  onOpenSettingsModal,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-linen/90 backdrop-blur-lg border-b border-stone-200/80">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
        {/* 좌측: 브랜드 아이덴티티 */}
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-clay to-amber-500 flex items-center justify-center text-white shadow-glow shrink-0">
            <svg
              className="w-6 h-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-ink leading-tight">
              Anti-Gravity
            </h1>
            <p className="text-xs text-muted font-medium">
              매일 가볍게 말하는 나만의 영어 스튜디오
            </p>
          </div>
        </div>

        {/* 중앙(모바일 하단 행): 3대 핵심 탭 */}
        <nav
          aria-label="주요 학습 탭"
          className="flex items-center bg-sand/90 p-1.5 rounded-2xl border border-stone-200/80 order-3 md:order-2 w-full md:w-auto"
        >
          {CORE_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`flex-1 md:flex-initial px-4 sm:px-6 py-2.5 rounded-xl text-sm sm:text-base transition-all duration-200 inline-flex items-center justify-center gap-2 ${
                  active
                    ? 'font-bold bg-white text-clay shadow-sm'
                    : 'font-semibold text-muted hover:text-ink'
                }`}
              >
                <span className="text-lg leading-none">{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* 우측: 완료 카운트 & 통합 설정 버튼 */}
        <div className="flex items-center gap-2.5 order-2 md:order-3">
          <div
            className="hidden sm:inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white border border-stone-200/80 text-sm font-bold text-ink shadow-sm"
            title="누적 연습 완료 문장 수"
          >
            <span>✨</span>
            <span>{completedCount}문장</span>
          </div>
          <button
            type="button"
            onClick={onOpenSettingsModal}
            className="btn-lift h-11 px-4 rounded-2xl bg-white hover:bg-sand border border-stone-200/90 text-sm font-bold text-ink shadow-sm inline-flex items-center justify-center gap-2"
            title="튜터 프로필 · 음성 엔진 · 백업 및 API 키 통합 설정"
          >
            <svg
              className="w-5 h-5 text-muted"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
            <span>설정</span>
          </button>
        </div>
      </div>
    </header>
  );
};
