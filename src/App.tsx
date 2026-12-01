/**
 * 메인 애플리케이션 루트 컨테이너 (src/App.tsx)
 *
 * [실생활 비유]
 * 4개의 학습 스튜디오(섀도잉, 유튜브, 롤플레잉, SM-2 하네스 랩)와
 * 마이크 시스템(useDualStt), 원어민 음성(ttsService), Fluent 6종 DB(fluentHarnessService),
 * 그리고 localStorage 상태 영속성을 하나로 총괄하는 '스튜디오 본부 컨트롤러'입니다!
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BUILTIN_DECKS, STORAGE_KEY, TUTORS, YT_PRESETS } from './constants/studioData';
import { FluentHarnessLab } from './components/FluentHarnessLab';
import { HeaderNav, type FontScaleMode } from './components/HeaderNav';
import { BackupModal, SettingsModal, ToastContainer, type ToastItem } from './components/Modals';
import { RoleplayChat } from './components/RoleplayChat';
import { ShadowingStudio } from './components/ShadowingStudio';
import { YoutubeShadowing } from './components/YoutubeShadowing';
import { useDualStt } from './hooks/useDualStt';
import {
  loadFluentSnapshot,
  recordFluentSession,
  saveFluentProfileSetup,
} from './services/fluentHarnessService';
import { setRuntimeCustomApiKey } from './services/geminiService';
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

function loadInitialStudioState(): PersistedStudioState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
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

  const [activeTab, setActiveTab] = useState<MainTabId>('shadow');
  const [fontScale, setFontScale] = useState<FontScaleMode>(() => {
    try {
      const saved = localStorage.getItem('ag_senior_font_scale');
      if (saved === 'normal' || saved === 'large' || saved === 'xlarge') return saved;
    } catch {
      // ignore
    }
    return 'large';
  });
  const [tutorId, setTutorId] = useState<TutorId>(initial.tutorId);
  const [ttsMode, setTtsMode] = useState<TtsMode>('hd');
  const [sttMode, setSttMode] = useState<SttEngineMode>('wav');
  const [vadTimeoutMs, setVadTimeoutMs] = useState<number>(2200);
  const [customApiKey, setCustomApiKey] = useState<string>(initial.customApiKey);
  const [completedCount, setCompletedCount] = useState<number>(initial.completedCount);
  const [bookmarks, setBookmarks] = useState<ShadowSentence[]>(initial.bookmarks);
  const [customDecks, setCustomDecks] = useState<Record<string, ShadowDeck>>(initial.customDecks);

  // 섀도잉 탭 상태
  const [activeDeckId, setActiveDeckId] = useState<string>('daily');
  const [shadowIndex, setShadowIndex] = useState<number>(0);
  const [shadowEval, setShadowEval] = useState<ShadowEvaluation | null>(null);

  // 유튜브 탭 상태 (기본 FRIENDS 치즈케이크 100% 실제 자막 대본 탑재)
  const [ytVideoId, setYtVideoId] = useState<string>(YT_PRESETS.friends.videoId);
  const [ytTitle, setYtTitle] = useState<string>(YT_PRESETS.friends.title);
  const [ytChannel, setYtChannel] = useState<string>(YT_PRESETS.friends.channel);
  const [ytSegments, setYtSegments] = useState<YoutubeSegment[]>(YT_PRESETS.friends.segments);
  const [ytIdx, setYtIdx] = useState<number>(0);
  const [ytResults, setYtResults] = useState<Record<number, YoutubeSegmentResult>>({});

  // 롤플레잉 & SM-2 탭 상태
  const [pendingRpVoice, setPendingRpVoice] = useState<string>('');
  const [sm2Eval, setSm2Eval] = useState<ShadowEvaluation | null>(null);
  const [fluent, setFluent] = useState<FluentSnapshot>(INITIAL_FLUENT_SNAPSHOT);

  // 모달 & 토스트 & PWA 설치 프롬프트
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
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

  // API 키 및 중장년 시력보호 글자 배율 런타임 반영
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

  // Fluent 6-DB 초기 로드 & PWA beforeinstallprompt 이벤트 수신
  useEffect(() => {
    void loadFluentSnapshot().then(setFluent);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPwaPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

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

  // Fluent 6종 DB에 학습 세션 반영 헬퍼
  const handleRecordFluentSession = useCallback(async (payload: FluentSessionPayload) => {
    const updated = await recordFluentSession(payload);
    setFluent(updated);
  }, []);

  // 듀얼 하이브리드 STT 평가 완료 콜백 (섀도잉 / 유튜브 / SM-2 공통)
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
      } else if (ctx === 'sm2') {
        setSm2Eval(result);
      }
    },
    [currentShadowSentence, fluent.learner.currentLevel, handleRecordFluentSession, ytIdx, ytSegments]
  );

  const stt = useDualStt({
    sttMode,
    onChangeSttMode: (m) => {
      setSttMode(m);
      showToast(
        m === 'wav' ? '🎙️ Gemini 16kHz WAV 정밀 인식 모드' : '⚡ 브라우저 실시간 STT 모드',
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

  // 단어 클릭 -> SM-2 단어장에 원클릭 저장 핸들러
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
            content: `문맥 속 핵심 단어: "${contextSentence}" 에서 "${clean}" 포함 문장 말하기`,
            answer: contextSentence,
            category: 'clicked_word',
            difficulty: fluent.learner.currentLevel,
            initial_quality: 3,
            priority: 'high',
          },
        ],
      });
      showToast(`🧠 "${clean}" 표현이 SM-2 복습 큐에 추가되었어요!`, 'success');
    },
    [fluent.learner.currentLevel, handleRecordFluentSession, showToast]
  );

  // 현재 덱에 사용자 문장 즉시 추가 핸들러
  const handleAddSentenceToCurrentDeck = useCallback(
    (sentence: ShadowSentence) => {
      const targetId = activeDeckId.startsWith('custom_') ? activeDeckId : 'custom_my_sentences';
      setCustomDecks((prev) => {
        const existing = prev[targetId] || {
          id: targetId,
          title: '✍️ 내 맞춤 문장장',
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
        showToast('복습함에서 제거했어요.', 'info');
        return prev.filter((b) => b.en !== sent.en);
      }
      showToast('⭐ 복습함 및 Fluent SM-2 단어장에 저장했어요!', 'success');
      const slug = sent.en
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 30);
      void handleRecordFluentSession({
        duration_minutes: 1,
        command_used: '/fluent-vocab',
        skills_practiced: ['vocabulary'],
        skill_scores: {},
        new_vocabulary: [
          {
            item_id: `bm_${slug}`,
            item_type: 'vocabulary',
            content: sent.ko || sent.en,
            answer: sent.en,
            category: 'bookmarked_sentence',
            difficulty: sent.cefr || fluent.learner.currentLevel,
            initial_quality: 3,
            priority: 'high',
          },
        ],
      });
      return [...prev, { ...sent }];
    });
  };

  return (
    <div className="min-h-screen flex flex-col pb-20 sm:pb-8">
      <HeaderNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        completedCount={completedCount}
        fluent={fluent}
        ttsMode={ttsMode}
        onToggleTtsMode={() => {
          setTtsMode((prev) => {
            const next = prev === 'hd' ? 'fast' : 'hd';
            showToast(
              next === 'hd'
                ? 'AI 성우 고음질 음성으로 전환했어요.'
                : '기기 내장 빠른 음성으로 전환했어요.',
              'info'
            );
            return next;
          });
        }}
        fontScale={fontScale}
        onChangeFontScale={(nextScale) => {
          setFontScale(nextScale);
          try {
            localStorage.setItem('ag_senior_font_scale', nextScale);
          } catch {
            // ignore
          }
          document.documentElement.setAttribute('data-font-scale', nextScale);
          const label =
            nextScale === 'xlarge' ? '특대(돋보기 모드)' : nextScale === 'large' ? '크게(권장)' : '보통';
          showToast(`🔍 화면 글자 크기를 '${label}'로 변경했어요.`, 'info');
        }}
        onOpenBackupModal={() => setBackupOpen(true)}
        onOpenSettingsModal={() => setSettingsOpen(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-5 sm:py-7 pb-24 sm:pb-10 space-y-6">
        {activeTab === 'shadow' && (
          <ShadowingStudio
            isActive={activeTab === 'shadow'}
            tutorId={tutorId}
            onSelectTutor={setTutorId}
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
            sttMode={sttMode}
            onChangeSttMode={setSttMode}
            vadTimeoutMs={vadTimeoutMs}
            onChangeVadTimeout={setVadTimeoutMs}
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
              if (weak.length > 0) {
                void handleRecordFluentSession({
                  duration_minutes: 2,
                  command_used: '/fluent-vocab',
                  skills_practiced: ['vocabulary'],
                  skill_scores: {},
                  new_vocabulary: weak.map((w, idx) => ({
                    item_id: `yt_weak_${ytVideoId}_${idx}`,
                    item_type: 'vocabulary',
                    content: w.ko || w.en,
                    answer: w.en,
                    category: 'youtube_shadowing',
                    difficulty: fluent.learner.currentLevel,
                    initial_quality: 2,
                    priority: 'high' as const,
                  })),
                });
              }
              showToast(
                added > 0
                  ? `⭐ 취약 문장 ${added}개를 복습함과 Fluent SM-2 큐에 저장했어요!`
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
              showToast('📚 유튜브 분할 문장을 섀도잉 스튜디오 덱으로 옮겼어요!', 'success');
            }}
            stt={stt}
            onToast={showToast}
          />
        )}

        {activeTab === 'roleplay' && (
          <RoleplayChat
            tutorId={tutorId}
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
              showToast('🎯 롤플레잉 원어민 교정 표현을 섀도잉 덱으로 가져왔어요!', 'success');
            }}
            onRecordFluentTurn={handleRecordFluentSession}
            stt={stt}
            onToast={showToast}
          />
        )}

        {activeTab === 'harness' && (
          <FluentHarnessLab
            fluent={fluent}
            tutorId={tutorId}
            ttsMode={ttsMode}
            sm2Eval={sm2Eval}
            onClearSm2Eval={() => setSm2Eval(null)}
            onSaveProfile={async (params) => {
              const snap = await saveFluentProfileSetup(params);
              setFluent(snap);
            }}
            onRecordFluentSession={handleRecordFluentSession}
            stt={stt}
            onToast={showToast}
          />
        )}
      </main>

      <SettingsModal
        open={settingsOpen}
        initialKey={customApiKey}
        onClose={() => setSettingsOpen(false)}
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
          setSettingsOpen(false);
          showToast('스튜디오 로컬 기록이 초기화되었어요.', 'info');
        }}
      />

      <BackupModal
        open={backupOpen}
        canInstallPwa={Boolean(deferredPwaPrompt)}
        onTriggerInstallPwa={async () => {
          if (!deferredPwaPrompt) return;
          deferredPwaPrompt.prompt();
          await deferredPwaPrompt.userChoice;
          setDeferredPwaPrompt(null);
          setBackupOpen(false);
        }}
        onExportJson={() => {
          const payload = {
            exportedAt: new Date().toISOString(),
            version: 'antigravity-warm-v4-fluent',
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
          showToast('📦 학습 데이터를 JSON으로 백업했어요!', 'success');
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
            setBackupOpen(false);
            showToast('✅ 백업 JSON 데이터를 성공적으로 복원했어요!', 'success');
          } catch {
            showToast('올바른 JSON 백업 파일이 아니에요.', 'error');
          }
        }}
        onClose={() => setBackupOpen(false)}
      />

      <ToastContainer toasts={toasts} />
    </div>
  );
};

export default App;
