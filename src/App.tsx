/**
 * Calm Editorial v5 메인 애플리케이션 루트 컨테이너 (src/App.tsx)
 *
 * [실생활 비유]
 * 3대 핵심 스튜디오(섀도잉 / 유튜브 4모드 & 종합 리포트 / AI 대화 연습)와
 * 반실사 AI 튜터 초상화 시스템, 듀얼 하이브리드 STT, HD TTS 선행 캐싱,
 * 통합 설정 모달, 그리고 Fluent 6종 DB 백그라운드 동기화를 하나로 연결하는 '스튜디오 본부'입니다.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BUILTIN_DECKS,
  LEGACY_STORAGE_KEY,
  STORAGE_KEY,
  TUTORS,
  YT_PRESETS,
} from './constants/studioData';
import { HeaderNav, type FontScaleMode } from './components/HeaderNav';
import { SettingsModal, ToastContainer, type ToastItem } from './components/Modals';
import { RoleplayChat } from './components/RoleplayChat';
import { ShadowingStudio } from './components/ShadowingStudio';
import { YoutubeShadowing } from './components/YoutubeShadowing';
import { useDualStt } from './hooks/useDualStt';
import { loadFluentSnapshot, recordFluentSession } from './services/fluentHarnessService';
import { setRuntimeCustomApiKey } from './services/geminiService';
import {
  clearCustomTutorPortraits,
  generateSemiRealisticTutorPortrait,
  getBundledTutorPortraits,
  loadInitialTutorPortraits,
  saveCustomTutorPortraits,
  type TutorPortraitMap,
} from './services/tutorPortraitService';
import { stopAllTtsAudio } from './services/ttsService';
import { buildHarnessItemsFromShadowing, matchSentenceWords } from './utils/fuzzyMatcher';
import type {
  FluentSessionPayload,
  FluentSnapshot,
  MainTabId,
  ShadowDeck,
  ShadowEvaluation,
  ShadowSentence,
  SttEngineMode,
  TtsMode,
  TutorId,
  YoutubeSegment,
  YoutubeSegmentResult,
} from './types/studio';

interface PersistedStudioState {
  completedCount: number;
  bookmarks: ShadowSentence[];
  customDecks: Record<string, ShadowDeck>;
  tutorId: TutorId;
  customApiKey: string;
}

// [1구역: v5 상태 로드 (기존 v4 저장 데이터가 있으면 손실 없이 자동 이관)]
function loadInitialStudioState(): PersistedStudioState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        completedCount: typeof parsed.completedCount === 'number' ? parsed.completedCount : 0,
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
        customDecks:
          parsed.customDecks && typeof parsed.customDecks === 'object' ? parsed.customDecks : {},
        tutorId: parsed.tutorId && TUTORS[parsed.tutorId as TutorId] ? parsed.tutorId : 'maya',
        customApiKey: typeof parsed.customApiKey === 'string' ? parsed.customApiKey : '',
      };
    }
  } catch {
    // ignore
  }
  return {
    completedCount: 0,
    bookmarks: [],
    customDecks: {},
    tutorId: 'maya',
    customApiKey: '',
  };
}

const INITIAL_FLUENT_SNAPSHOT: FluentSnapshot = {
  bridgeMode: 'hybrid-local',
  initialized: false,
  learner: {
    name: 'Studio Learner',
    nativeLanguage: 'Korean',
    targetLanguage: 'English',
    currentLevel: 'B1',
    targetLevel: 'C1',
    dailyGoalMinutes: 20,
    motivation: 'speaking_fluency',
  },
  streakDays: 0,
  totalSessions: 0,
  totalStudyMinutes: 0,
  overallAccuracy: 0,
  totalExercises: 0,
  dueReviewsCount: 0,
  dueItems: [],
  allSrItemsCount: 0,
  skillsMastery: {},
  errorPatterns: {},
  recentSessions: [],
  nextSessionId: 'session-001',
};

export const App: React.FC = () => {
  const initial = useMemo(() => loadInitialStudioState(), []);

  // 핵심 내비게이션 & 스튜디오 설정 상태
  const [activeTab, setActiveTab] = useState<MainTabId>('shadow');
  const [fontScale, setFontScale] = useState<FontScaleMode>(() => {
    try {
      const saved = localStorage.getItem('ag_calm_v5_font_scale');
      if (saved === 'normal' || saved === 'large' || saved === 'xlarge') return saved;
    } catch {
      // ignore
    }
    return 'normal';
  });
  const [tutorId, setTutorId] = useState<TutorId>(initial.tutorId);
  const [ttsMode, setTtsMode] = useState<TtsMode>('hd');
  const [sttMode, setSttMode] = useState<SttEngineMode>('wav');
  const [vadTimeoutMs, setVadTimeoutMs] = useState<number>(2200);
  const [customApiKey, setCustomApiKey] = useState<string>(initial.customApiKey);
  const [completedCount, setCompletedCount] = useState<number>(initial.completedCount);
  const [bookmarks, setBookmarks] = useState<ShadowSentence[]>(initial.bookmarks);
  const [customDecks, setCustomDecks] = useState<Record<string, ShadowDeck>>(initial.customDecks);

  // [2구역: 반실사 AI 튜터 초상화 캐시 및 로딩 쉬머 상태]
  const [tutorPortraits, setTutorPortraits] = useState<TutorPortraitMap>(() =>
    loadInitialTutorPortraits()
  );
  const [portraitLoading, setPortraitLoading] = useState<Partial<Record<TutorId, boolean>>>({});
  const [isRefreshingPortraits, setIsRefreshingPortraits] = useState(false);

  // 탭 1: 섀도잉 상태
  const [activeDeckId, setActiveDeckId] = useState<string>('daily');
  const [shadowIndex, setShadowIndex] = useState<number>(0);
  const [shadowEval, setShadowEval] = useState<ShadowEvaluation | null>(null);

  // 탭 2: 유튜브 4모드 & 리포트 상태 (100% 실제 자막 대본 프리셋 기본 탑재)
  const [ytVideoId, setYtVideoId] = useState<string>(YT_PRESETS.friends.videoId);
  const [ytTitle, setYtTitle] = useState<string>(YT_PRESETS.friends.title);
  const [ytChannel, setYtChannel] = useState<string>(YT_PRESETS.friends.channel);
  const [ytSegments, setYtSegments] = useState<YoutubeSegment[]>(YT_PRESETS.friends.segments);
  const [ytIdx, setYtIdx] = useState<number>(0);
  const [ytResults, setYtResults] = useState<Record<number, YoutubeSegmentResult>>({});

  // 탭 3: AI 대화 연습 & 백그라운드 Fluent 6종 DB 스냅샷
  const [pendingRpVoice, setPendingRpVoice] = useState<string>('');
  const [fluent, setFluent] = useState<FluentSnapshot>(INITIAL_FLUENT_SNAPSHOT);

  // 설정 모달 · 토스트 · PWA 설치 이벤트
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [deferredPwaPrompt, setDeferredPwaPrompt] = useState<any>(null);

  const showToast = useCallback(
    (message: string, type: ToastItem['type'] = 'info') => {
      const id = Date.now() + Math.random();
      setToasts((prev) => [...prev, { id, message, type }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );

  // API 키 & 폰트 배율 & localStorage 동기화
  useEffect(() => {
    setRuntimeCustomApiKey(customApiKey);
  }, [customApiKey]);

  useEffect(() => {
    document.documentElement.setAttribute('data-font-scale', fontScale);
  }, [fontScale]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          completedCount,
          bookmarks,
          customDecks,
          tutorId,
          customApiKey,
        })
      );
    } catch {
      // ignore
    }
  }, [bookmarks, completedCount, customApiKey, customDecks, tutorId]);

  useEffect(() => {
    void loadFluentSnapshot().then(setFluent);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPwaPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  // [3구역: 반실사 AI 튜터 초상화 재생성 (gemini-3.1-flash-lite-image)]
  const handleRefreshAllPortraits = useCallback(async () => {
    if (isRefreshingPortraits) return;
    setIsRefreshingPortraits(true);
    showToast('✨ 세 튜터의 반실사 초상화를 새롭게 그리고 있어요...', 'info');

    let updatedCount = 0;
    let latestMap: TutorPortraitMap = { ...tutorPortraits };
    try {
      for (const id of ['maya', 'liam', 'victoria'] as TutorId[]) {
        setPortraitLoading((prev) => ({ ...prev, [id]: true }));
        const dataUrl = await generateSemiRealisticTutorPortrait(id);
        if (dataUrl) {
          latestMap = { ...latestMap, [id]: dataUrl };
          setTutorPortraits(latestMap);
          saveCustomTutorPortraits(latestMap);
          updatedCount++;
        }
        setPortraitLoading((prev) => ({ ...prev, [id]: false }));
      }

      if (updatedCount > 0) {
        showToast(`🎨 ${updatedCount}명의 세련된 반실사 튜터 프로필이 완성되었어요!`, 'success');
      } else {
        showToast(
          '이미지 생성 API 연결이 필요해요. 현재 기본 고화질 반실사 프로필을 그대로 유지합니다.',
          'warning'
        );
      }
    } finally {
      setIsRefreshingPortraits(false);
    }
  }, [isRefreshingPortraits, showToast, tutorPortraits]);

  // 전체 덱 병합 (기본 3종 + 맞춤 덱 + 복습함)
  const allDecks = useMemo<Record<string, ShadowDeck>>(() => {
    const merged: Record<string, ShadowDeck> = { ...BUILTIN_DECKS, ...customDecks };
    if (bookmarks.length > 0) {
      merged.bookmarks = {
        id: 'bookmarks',
        title: `⭐ 복습함 (${bookmarks.length})`,
        sentences: bookmarks,
      };
    }
    return merged;
  }, [bookmarks, customDecks]);

  const currentShadowDeck = allDecks[activeDeckId] || allDecks.daily;
  const currentShadowSentence =
    currentShadowDeck.sentences[
      Math.max(0, Math.min(shadowIndex, currentShadowDeck.sentences.length - 1))
    ];

  const handleRecordFluentSession = useCallback(async (payload: FluentSessionPayload) => {
    const updated = await recordFluentSession(payload);
    setFluent(updated);
  }, []);

  // [4구역: 듀얼 하이브리드 STT 평가 결과 콜백]
  const handleShadowEvaluation = useCallback(
    (ctx: 'shadow' | 'youtube' | 'sm2', result: ShadowEvaluation) => {
      setCompletedCount((c) => c + 1);

      if (ctx === 'shadow' && currentShadowSentence) {
        setShadowEval(result);
        const match = matchSentenceWords(currentShadowSentence.en, result.transcript);
        const harnessItems = buildHarnessItemsFromShadowing(
          currentShadowSentence.en,
          currentShadowSentence.ko,
          result.transcript,
          match,
          fluent.learner.currentLevel
        );
        void handleRecordFluentSession({
          duration_minutes: 1,
          command_used: '/fluent-speaking',
          skills_practiced: ['speaking'],
          skill_scores: {
            speaking: {
              exercises: 1,
              correct: result.accuracy >= 75 ? 1 : 0,
              time_minutes: 1,
            },
          },
          ...harnessItems,
        });
      } else if (ctx === 'youtube') {
        const seg = ytSegments[ytIdx];
        setYtResults((prev) => ({
          ...prev,
          [ytIdx]: {
            transcript: result.transcript,
            accuracy: result.accuracy,
            fluency: result.fluency,
            comment: result.comment,
            tips: result.tips,
          },
        }));
        if (seg) {
          const match = matchSentenceWords(seg.en, result.transcript);
          const harnessItems = buildHarnessItemsFromShadowing(
            seg.en,
            seg.ko,
            result.transcript,
            match,
            fluent.learner.currentLevel
          );
          void handleRecordFluentSession({
            duration_minutes: 2,
            command_used: '/fluent-learn',
            skills_practiced: ['listening'],
            skill_scores: {
              listening: {
                exercises: 1,
                correct: result.accuracy >= 75 ? 1 : 0,
                time_minutes: 2,
              },
            },
            ...harnessItems,
          });
        }
      }
    },
    [
      currentShadowSentence,
      fluent.learner.currentLevel,
      handleRecordFluentSession,
      ytIdx,
      ytSegments,
    ]
  );

  const stt = useDualStt({
    sttMode,
    onChangeSttMode: (m) => {
      setSttMode(m);
      showToast(
        m === 'wav' ? '정밀 WAV 모드로 전환했어요.' : '실시간 브라우저 음성 인식으로 전환했어요.',
        'info'
      );
    },
    vadTimeoutMs,
    tutor: TUTORS[tutorId],
    onShadowResult: handleShadowEvaluation,
    onRoleplayTranscript: (txt) => setPendingRpVoice(txt),
    onToast: showToast,
  });

  const handleSelectTab = (tab: MainTabId) => {
    stopAllTtsAudio();
    void stt.stopRecording(true);
    setActiveTab(tab);
  };

  const handleSaveWordToSm2 = useCallback(
    (word: string, contextSentence: string) => {
      const clean = word.toLowerCase().replace(/[^a-z0-9']/g, '');
      if (!clean) return;
      void handleRecordFluentSession({
        duration_minutes: 1,
        command_used: '/fluent-vocab',
        skills_practiced: ['vocabulary'],
        skill_scores: {},
        new_vocabulary: [
          {
            item_id: `word_${clean}`,
            item_type: 'vocabulary',
            content: `문맥 속 표현: "${contextSentence}"`,
            answer: contextSentence,
            category: 'clicked_word',
            difficulty: fluent.learner.currentLevel,
            initial_quality: 3,
            priority: 'high',
          },
        ],
      });
      showToast(`⭐ "${clean}" 표현을 복습 큐에 기록했어요!`, 'success');
    },
    [fluent.learner.currentLevel, handleRecordFluentSession, showToast]
  );

  const handleAddSentenceToCurrentDeck = useCallback(
    (sentence: ShadowSentence) => {
      const targetId = activeDeckId.startsWith('custom_') ? activeDeckId : 'custom_my_sentences';
      setCustomDecks((prev) => {
        const existing = prev[targetId] || {
          id: targetId,
          title: '✍️ 내 맞춤 문장',
          sentences: [],
        };
        const updatedSentences = [...existing.sentences, sentence];
        setActiveDeckId(targetId);
        setShadowIndex(updatedSentences.length - 1);
        setShadowEval(null);
        return {
          ...prev,
          [targetId]: {
            ...existing,
            sentences: updatedSentences,
          },
        };
      });
    },
    [activeDeckId]
  );

  const handleToggleBookmark = (sent: ShadowSentence) => {
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.en === sent.en);
      if (exists) {
        showToast('복습함에서 뺐어요.', 'info');
        return prev.filter((b) => b.en !== sent.en);
      }
      showToast('⭐ 복습함에 저장했어요!', 'success');
      return [...prev, { ...sent }];
    });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <HeaderNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        completedCount={completedCount}
        onOpenSettingsModal={() => setSettingsOpen(true)}
      />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-7">
        {activeTab === 'shadow' && (
          <ShadowingStudio
            isActive={activeTab === 'shadow'}
            tutorId={tutorId}
            tutorPortraits={tutorPortraits}
            portraitLoading={portraitLoading}
            onOpenSettingsModal={() => setSettingsOpen(true)}
            decks={allDecks}
            activeDeckId={activeDeckId}
            sentenceIndex={shadowIndex}
            onSelectDeck={(id) => {
              setActiveDeckId(id);
              setShadowIndex(0);
              setShadowEval(null);
            }}
            onMoveSentence={(delta) => {
              const len = currentShadowDeck.sentences.length;
              setShadowIndex((prev) => (prev + delta + len) % len);
              setShadowEval(null);
            }}
            onAddCustomDeck={(deck) => {
              setCustomDecks((prev) => ({ ...prev, [deck.id]: deck }));
              setActiveDeckId(deck.id);
              setShadowIndex(0);
              setShadowEval(null);
            }}
            onAddSentenceToCurrentDeck={handleAddSentenceToCurrentDeck}
            onSaveWordToSm2={handleSaveWordToSm2}
            bookmarks={bookmarks}
            onToggleBookmark={handleToggleBookmark}
            ttsMode={ttsMode}
            cefrLevel={fluent.learner.currentLevel}
            lastEval={shadowEval}
            stt={stt}
            onToast={showToast}
          />
        )}

        {activeTab === 'youtube' && (
          <YoutubeShadowing
            isActive={activeTab === 'youtube'}
            tutorId={tutorId}
            ttsMode={ttsMode}
            segments={ytSegments}
            videoId={ytVideoId}
            videoTitle={ytTitle}
            videoChannel={ytChannel}
            currentIdx={ytIdx}
            results={ytResults}
            onSelectSegment={setYtIdx}
            onApplySession={({ videoId, title, channel, segments, initialIdx = 0 }) => {
              setYtVideoId(videoId);
              setYtTitle(title);
              setYtChannel(channel);
              setYtSegments(segments);
              setYtIdx(initialIdx);
              setYtResults({});
            }}
            onSaveWordToSm2={handleSaveWordToSm2}
            onSaveWeakToBookmarks={(weak) => {
              let added = 0;
              setBookmarks((prev) => {
                const next = [...prev];
                for (const s of weak) {
                  if (!next.some((b) => b.en === s.en)) {
                    next.push({ ...s });
                    added++;
                  }
                }
                return next;
              });
              showToast(
                added > 0
                  ? `⭐ 취약 문장 ${added}개를 복습함에 담았어요!`
                  : '이미 복습함에 저장되어 있어요.',
                'success'
              );
            }}
            onSaveDeckToStudio={(deck) => {
              setCustomDecks((prev) => ({ ...prev, [deck.id]: deck }));
              setActiveDeckId(deck.id);
              setShadowIndex(0);
              setShadowEval(null);
              handleSelectTab('shadow');
              showToast('📚 섀도잉 탭으로 옮겨드렸어요!', 'success');
            }}
            stt={stt}
            onToast={showToast}
          />
        )}

        {activeTab === 'roleplay' && (
          <RoleplayChat
            tutorId={tutorId}
            tutorPortraits={tutorPortraits}
            portraitLoading={portraitLoading}
            onOpenSettingsModal={() => setSettingsOpen(true)}
            ttsMode={ttsMode}
            cefrLevel={fluent.learner.currentLevel}
            pendingVoiceText={pendingRpVoice}
            onConsumeVoiceText={() => setPendingRpVoice('')}
            onConvertCorrectionsToDeck={(deck) => {
              setCustomDecks((prev) => ({ ...prev, [deck.id]: deck }));
              setActiveDeckId(deck.id);
              setShadowIndex(0);
              setShadowEval(null);
              handleSelectTab('shadow');
              showToast('🎯 대화에서 배운 표현을 섀도잉 탭으로 가져왔어요!', 'success');
            }}
            onRecordFluentTurn={handleRecordFluentSession}
            stt={stt}
            onToast={showToast}
          />
        )}
      </main>

      {/* 통합 스튜디오 설정 모달 (튜터 · 반실사 프로필 · 음성/인식 · 글자 크기 · 백업 · API 키) */}
      <SettingsModal
        open={settingsOpen}
        tutorId={tutorId}
        tutorPortraits={tutorPortraits}
        portraitLoading={portraitLoading}
        isRefreshingPortraits={isRefreshingPortraits}
        ttsMode={ttsMode}
        sttMode={sttMode}
        vadTimeoutMs={vadTimeoutMs}
        fontScale={fontScale}
        initialKey={customApiKey}
        canInstallPwa={Boolean(deferredPwaPrompt)}
        onSelectTutor={(id) => {
          setTutorId(id);
          showToast(`${TUTORS[id].name}와 함께 연습해요 ☀️`, 'info');
        }}
        onRefreshPortraits={handleRefreshAllPortraits}
        onToggleTtsMode={() => {
          setTtsMode((prev) => {
            const next = prev === 'hd' ? 'fast' : 'hd';
            showToast(
              next === 'hd'
                ? 'HD 원어민 음성으로 설정했어요.'
                : '브라우저 초고속 음성으로 설정했어요.',
              'info'
            );
            return next;
          });
        }}
        onChangeSttMode={setSttMode}
        onChangeVadTimeout={setVadTimeoutMs}
        onChangeFontScale={(nextScale) => {
          setFontScale(nextScale);
          try {
            localStorage.setItem('ag_calm_v5_font_scale', nextScale);
          } catch {
            // ignore
          }
          document.documentElement.setAttribute('data-font-scale', nextScale);
        }}
        onTriggerInstallPwa={async () => {
          if (!deferredPwaPrompt) return;
          deferredPwaPrompt.prompt();
          await deferredPwaPrompt.userChoice;
          setDeferredPwaPrompt(null);
          setSettingsOpen(false);
        }}
        onExportJson={() => {
          const payload = {
            exportedAt: new Date().toISOString(),
            version: 'antigravity-calm-v5',
            completedCount,
            tutorId,
            bookmarks,
            customDecks,
          };
          const blob = new Blob([JSON.stringify(payload, null, 2)], {
            type: 'application/json',
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'antigravity-learning-data.json';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          showToast('📦 학습 기록을 백업했어요!', 'success');
        }}
        onImportJson={async (file) => {
          try {
            const data = JSON.parse(await file.text());
            if (typeof data.completedCount === 'number') setCompletedCount(data.completedCount);
            if (Array.isArray(data.bookmarks)) setBookmarks(data.bookmarks);
            if (data.customDecks && typeof data.customDecks === 'object') {
              setCustomDecks((prev) => ({ ...prev, ...data.customDecks }));
            }
            if (data.tutorId && TUTORS[data.tutorId as TutorId]) setTutorId(data.tutorId);
            showToast('✅ 학습 기록을 불러왔어요!', 'success');
          } catch {
            showToast('올바른 백업 파일이 아니에요.', 'error');
          }
        }}
        onSaveKey={(k) => {
          setCustomApiKey(k.trim());
          setSettingsOpen(false);
          showToast('설정이 저장되었어요 ☀️', 'success');
        }}
        onClearLocalData={() => {
          setCompletedCount(0);
          setBookmarks([]);
          setCustomDecks({});
          setActiveDeckId('daily');
          setShadowIndex(0);
          setShadowEval(null);
          clearCustomTutorPortraits();
          setTutorPortraits(getBundledTutorPortraits());
          try {
            localStorage.removeItem(STORAGE_KEY);
          } catch {
            // ignore
          }
          setSettingsOpen(false);
          showToast('학습 기록을 깔끔하게 초기화했어요.', 'info');
        }}
        onClose={() => setSettingsOpen(false)}
      />

      <ToastContainer toasts={toasts} />
    </div>
  );
};

export default App;
