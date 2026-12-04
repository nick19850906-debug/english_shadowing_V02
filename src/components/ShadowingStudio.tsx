/**
 * 탭 1: 성인 친화 Calm Editorial v5 섀도잉 스튜디오 (src/components/ShadowingStudio.tsx)
 *
 * [실생활 비유]
 * 군더더기 버튼을 모두 정리하고, 큼직한 문장 카드(24~32px)와 대형 터치 컨트롤 독(56~88px),
 * 그리고 반실사 AI 튜터 초상화가 담긴 피드백 카드에 집중할 수 있도록 설계한 '1인 섀도잉 연습실'입니다.
 */
import React, { useEffect, useRef, useState } from 'react';
import { SPEED_STEPS, TUTORS } from '../constants/studioData';
import { generateCustomDeckWithGemini } from '../services/geminiService';
import type { TutorPortraitMap } from '../services/tutorPortraitService';
import {
  prefetchSentencePair,
  speakStudioText,
  stopAllTtsAudio,
} from '../services/ttsService';
import {
  buildNaturalMeaningChunks,
  generatePronunciationTip,
} from '../utils/englishCoachRules';
import type {
  CefrLevel,
  RecordingContext,
  ShadowDeck,
  ShadowEvaluation,
  ShadowSentence,
  TtsMode,
  TutorId,
} from '../types/studio';
import { TutorAvatar } from './TutorAvatar';
import { WordHighlightText } from './WordHighlightText';

interface ShadowingStudioProps {
  isActive: boolean;
  tutorId: TutorId;
  tutorPortraits: TutorPortraitMap;
  portraitLoading: Partial<Record<TutorId, boolean>>;
  onOpenSettingsModal: () => void;
  decks: Record<string, ShadowDeck>;
  activeDeckId: string;
  sentenceIndex: number;
  onSelectDeck: (deckId: string) => void;
  onMoveSentence: (delta: number) => void;
  onAddCustomDeck: (deck: ShadowDeck) => void;
  onAddSentenceToCurrentDeck: (sentence: ShadowSentence) => void;
  onSaveWordToSm2: (word: string, contextSentence: string) => void;
  bookmarks: ShadowSentence[];
  onToggleBookmark: (sentence: ShadowSentence) => void;
  ttsMode: TtsMode;
  cefrLevel: CefrLevel;
  lastEval: ShadowEvaluation | null;
  stt: {
    isRecording: boolean;
    isAnalyzing: boolean;
    activeContext: RecordingContext | null;
    volumePct: number;
    liveTranscript: string;
    statusMessage: string;
    diagMessage: string | null;
    userAudioUrls: Partial<Record<RecordingContext, string>>;
    waveCanvasRef: React.RefObject<HTMLCanvasElement>;
    toggleRecording: (ctx: RecordingContext, targetSentence?: string) => Promise<void>;
    playMyRecording: (ctx: RecordingContext) => Promise<void>;
    evaluateManualInput: (
      ctx: RecordingContext,
      targetSentence: string,
      manualText: string
    ) => Promise<void>;
    evaluateUploadedAudioFile: (
      ctx: RecordingContext,
      targetSentence: string,
      file: File
    ) => Promise<void>;
    resetTranscriptView: () => void;
  };
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const ShadowingStudio: React.FC<ShadowingStudioProps> = ({
  isActive,
  tutorId,
  tutorPortraits,
  portraitLoading,
  onOpenSettingsModal,
  decks,
  activeDeckId,
  sentenceIndex,
  onSelectDeck,
  onMoveSentence,
  onAddCustomDeck,
  onAddSentenceToCurrentDeck,
  onSaveWordToSm2,
  bookmarks,
  onToggleBookmark,
  ttsMode,
  cefrLevel,
  lastEval,
  stt,
  onToast,
}) => {
  const [speedIdx, setSpeedIdx] = useState<number>(1); // 0.8x / 1.0x / 1.15x
  const [loop, setLoop] = useState<boolean>(false);
  const [showCustomDrawer, setShowCustomDrawer] = useState(false);
  const [customTopic, setCustomTopic] = useState('');
  const [isGeneratingDeck, setIsGeneratingDeck] = useState(false);
  const [showManualDrawer, setShowManualDrawer] = useState(false);
  const [manualInput, setManualInput] = useState('');

  const customInputRef = useRef<HTMLInputElement | null>(null);
  const loopTimerRef = useRef<number | null>(null);
  const loopActiveRef = useRef(loop);

  useEffect(() => {
    loopActiveRef.current = loop;
    if (!loop && loopTimerRef.current !== null) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
  }, [loop]);

  const deck = decks[activeDeckId] || Object.values(decks)[0];
  const safeIdx = deck ? Math.max(0, Math.min(sentenceIndex, deck.sentences.length - 1)) : 0;
  const currentSent = deck?.sentences[safeIdx];
  const nextSent = deck?.sentences[(safeIdx + 1) % Math.max(1, deck.sentences.length)];
  const tutor = TUTORS[tutorId];
  const speedStep = SPEED_STEPS[speedIdx] || SPEED_STEPS[1];
  const isBookmarked = currentSent ? bookmarks.some((b) => b.en === currentSent.en) : false;

  // [1구역: 현재 문장 및 다음 문장 HD TTS 선행 캐싱(Prefetch)]
  useEffect(() => {
    if (!currentSent) return;
    stt.resetTranscriptView();
    prefetchSentencePair(currentSent.en, nextSent?.en, tutor.voiceName, ttsMode);
  }, [currentSent?.en, nextSent?.en, tutor.voiceName, ttsMode]);

  useEffect(() => {
    return () => {
      if (loopTimerRef.current !== null) {
        window.clearTimeout(loopTimerRef.current);
      }
    };
  }, []);

  const playNativeSentence = () => {
    if (!currentSent) return;
    if (loopTimerRef.current !== null) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    const playOnce = () => {
      void speakStudioText(currentSent.en, {
        voiceName: tutor.voiceName,
        rate: speedStep.value,
        mode: ttsMode,
        onEnded: () => {
          if (loopActiveRef.current) {
            loopTimerRef.current = window.setTimeout(playOnce, 850);
          }
        },
      });
    };
    playOnce();
  };

  const playChunk = (chunkText: string) => {
    if (loopTimerRef.current !== null) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    void speakStudioText(chunkText, {
      voiceName: tutor.voiceName,
      rate: speedStep.value,
      mode: ttsMode,
    });
  };

  // [2구역: 섀도잉 단축키 (Space: 원어민 듣기, R: 마이크 녹음, ←/→: 문장 이동)]
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase() || '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') {
        e.preventDefault();
        playNativeSentence();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        if (currentSent) void stt.toggleRecording('shadow', currentSent.en);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stopAllTtsAudio();
        onMoveSentence(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stopAllTtsAudio();
        onMoveSentence(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // [3구역: 내 상황 맞춤 4문장 덱 생성 (API 미연결 시 영어 문장 직접 추가 폴백)]
  const handleGenerateCustomDeck = async () => {
    const topic = customTopic.trim();
    if (!topic) {
      onToast('원하는 상황을 입력해 주세요.', 'warning');
      return;
    }
    setIsGeneratingDeck(true);
    try {
      const parsed = await generateCustomDeckWithGemini(topic, cefrLevel);
      if (parsed && Array.isArray(parsed.sentences) && parsed.sentences.length > 0) {
        const id = `custom_${Date.now()}`;
        onAddCustomDeck({
          id,
          title: `✨ ${parsed.deckTitle || topic.slice(0, 12)}`,
          sentences: parsed.sentences.map((s) => ({ ...s, cefr: cefrLevel })),
        });
        setCustomTopic('');
        setShowCustomDrawer(false);
        onToast('✨ 나만의 섀도잉 문장이 준비되었어요!', 'success');
        return;
      }
      throw new Error('Empty deck');
    } catch {
      // 영어 문장을 직접 입력한 경우 오프라인 규칙 엔진으로 즉시 문장장에 추가
      if (/[a-zA-Z]{3,}/.test(topic)) {
        onAddSentenceToCurrentDeck({
          en: topic,
          ko: '직접 추가한 연습 문장',
          chunks: buildNaturalMeaningChunks(topic),
          tip: generatePronunciationTip(topic),
          cefr: cefrLevel,
        });
        setCustomTopic('');
        setShowCustomDrawer(false);
        onToast('✨ 입력하신 영어 문장을 청크·발음 팁과 함께 추가했어요!', 'success');
      } else {
        onToast(
          'AI 맞춤 덱 생성을 위해 ⚙️ 설정에서 Gemini API 키를 연결하거나, 영어 문장을 직접 입력해 보세요.',
          'warning'
        );
      }
    } finally {
      setIsGeneratingDeck(false);
    }
  };

  if (!currentSent) return null;
  const isShadowRec = stt.isRecording && stt.activeContext === 'shadow';
  const chunks = currentSent.chunks?.length ? currentSent.chunks : [currentSent.en];

  return (
    <section className="space-y-6 anim-enter">
      {/* [상단: 주제 덱 칩 + 내 상황 만들기 드로어] */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {Object.values(decks).map((d) => {
              const active = d.id === deck.id;
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => {
                    stopAllTtsAudio();
                    onSelectDeck(d.id);
                  }}
                  className={`btn-lift px-5 py-2.5 rounded-2xl text-sm sm:text-base font-bold border ${
                    active
                      ? 'bg-ink text-white border-ink shadow-soft'
                      : 'bg-white hover:bg-sand text-ink border-stone-200/90'
                  }`}
                >
                  {d.title}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setShowCustomDrawer((prev) => {
                const next = !prev;
                if (next) window.setTimeout(() => customInputRef.current?.focus(), 40);
                return next;
              });
            }}
            className="btn-lift px-4 py-2.5 rounded-2xl bg-white hover:bg-sand border border-stone-300/80 text-sm font-bold text-ink shadow-sm inline-flex items-center justify-center gap-1.5"
          >
            <span>＋</span>
            <span>내 상황 만들기</span>
          </button>
        </div>

        {showCustomDrawer && (
          <div className="calm-card rounded-3xl p-5 anim-enter">
            <p className="text-sm font-bold text-ink mb-3">
              연습하고 싶은 나만의 상황을 알려주시면 4개의 핵심 문장을 만들어 드려요
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                ref={customInputRef}
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleGenerateCustomDeck();
                }}
                placeholder="예: 해외 출장 호텔 체크인, 외국 친구와 주말 브런치 수다"
                className="flex-1 h-[52px] px-5 py-3.5 rounded-2xl bg-linen border border-stone-300/80 text-base text-ink placeholder-muted/65 focus:outline-none focus:ring-2 focus:ring-clay/40"
              />
              <button
                type="button"
                disabled={isGeneratingDeck}
                onClick={() => void handleGenerateCustomDeck()}
                className="btn-lift px-6 py-3.5 rounded-2xl bg-clay hover:bg-clay-deep disabled:opacity-55 text-white text-base font-bold shadow-glow whitespace-nowrap"
              >
                {isGeneratingDeck ? '만드는 중...' : '✨ 문장 만들기'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* [중앙: 메인 섀도잉 히어로 카드 (큼직한 24~32px 폰트 & 56~88px 터치 독)] */}
      <div className="calm-card rounded-[32px] p-6 sm:p-10 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="px-4 py-1.5 rounded-full bg-orange-50 border border-orange-200/80 text-sm font-bold text-clay">
              {deck.title}
            </span>
            <span className="text-base font-bold text-muted">
              {safeIdx + 1} / {deck.sentences.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSpeedIdx((prev) => (prev + 1) % SPEED_STEPS.length)}
              className="btn-lift h-11 px-4 rounded-2xl bg-sand/90 hover:bg-sand text-sm font-bold text-ink inline-flex items-center justify-center gap-1.5"
              title="재생 속도를 변경합니다 (0.8x / 1.0x / 1.15x)"
            >
              <span>⏱️</span>
              <span>{speedStep.label}</span>
            </button>
            <button
              type="button"
              onClick={() => setLoop((v) => !v)}
              className={
                loop
                  ? 'btn-lift h-11 px-4 rounded-2xl bg-orange-50 border border-clay/40 text-sm font-bold text-clay'
                  : 'btn-lift h-11 px-4 rounded-2xl bg-sand/90 hover:bg-sand text-sm font-bold text-muted'
              }
              title="문장을 반복해서 듣습니다"
            >
              {loop ? '🔁 반복 중' : '🔁 반복'}
            </button>
            <button
              type="button"
              onClick={() => onToggleBookmark(currentSent)}
              className="btn-lift h-11 px-4 rounded-2xl bg-sand/90 hover:bg-amber-50 text-sm font-bold text-ink"
              title="나중에 다시 연습할 복습함에 저장합니다"
            >
              {isBookmarked ? '⭐ 저장됨' : '☆ 저장'}
            </button>
          </div>
        </div>

        {/* 영어 문장(24~32px) & 한국어 뜻 & 발음 팁 */}
        <div className="py-2 space-y-4">
          <WordHighlightText
            targetSentence={currentSent.en}
            spokenText={lastEval?.transcript || ''}
            onSpeakWord={(w) =>
              void speakStudioText(w, {
                voiceName: tutor.voiceName,
                rate: 0.9,
                mode: ttsMode,
              })
            }
            onSaveWordToSm2={onSaveWordToSm2}
            className="text-2xl sm:text-[32px] font-extrabold leading-[1.48] tracking-tight text-ink break-words"
          />

          <p className="text-base sm:text-lg text-muted font-medium leading-relaxed">
            {currentSent.ko}
          </p>

          <div className="inline-flex items-start gap-2.5 px-4 py-3 rounded-2xl bg-linen border border-stone-200/80 text-sm sm:text-[15px] text-ink/90 font-medium">
            <span className="text-base mt-0.5">💡</span>
            <span>{currentSent.tip || '강세와 리듬을 살려 편안하게 따라 말해 보세요.'}</span>
          </div>
        </div>

        {/* 의미 단위 끊어 듣기 */}
        <div className="space-y-2.5">
          <p className="text-sm font-bold text-muted">부분별로 끊어 들어보세요</p>
          <div className="flex flex-wrap gap-2.5">
            {chunks.map((chunk, idx) => (
              <button
                key={`${idx}-${chunk}`}
                type="button"
                onClick={() => playChunk(chunk)}
                className="btn-lift px-4 py-2.5 rounded-2xl bg-linen hover:bg-sand border border-stone-200/90 text-sm sm:text-base font-semibold text-ink inline-flex items-center gap-2"
              >
                <span className="text-clay text-xs">▶</span>
                <span>{chunk}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 대형 터치 메인 컨트롤 독 (52~88px) */}
        <div className="pt-6 border-t border-stone-200/75 flex flex-col items-center gap-5">
          <div className="w-full flex flex-wrap items-center justify-center gap-3 sm:gap-5">
            <button
              type="button"
              onClick={() => {
                stopAllTtsAudio();
                onMoveSentence(-1);
              }}
              className="btn-lift w-[52px] h-[52px] sm:w-14 sm:h-14 rounded-2xl bg-sand/90 hover:bg-sand text-ink flex items-center justify-center"
              title="이전 문장 (←)"
              aria-label="이전 문장"
            >
              <svg
                className="w-6 h-6"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </button>

            <button
              type="button"
              onClick={playNativeSentence}
              className="btn-lift h-14 sm:h-16 px-6 sm:px-8 rounded-2xl bg-white hover:bg-linen border-2 border-stone-300/90 text-ink text-base sm:text-lg font-extrabold shadow-sm inline-flex items-center justify-center gap-2.5"
            >
              <svg className="w-6 h-6 text-clay" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5.14v14l11-7-11-7Z" />
              </svg>
              <span>원어민 듣기</span>
            </button>

            <button
              type="button"
              onClick={() => void stt.toggleRecording('shadow', currentSent.en)}
              className={`btn-lift relative w-20 h-20 sm:w-[88px] sm:h-[88px] rounded-full bg-gradient-to-br from-clay to-amber-500 hover:from-clay-deep hover:to-amber-600 text-white shadow-glow flex items-center justify-center shrink-0 ${
                isShadowRec ? 'mic-recording scale-105' : ''
              }`}
              title="마이크를 눌러 따라 말하세요 (단축키 R)"
              aria-label="따라 말하기 녹음"
            >
              <svg
                className="w-9 h-9"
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
            </button>

            <button
              type="button"
              disabled={!stt.userAudioUrls.shadow}
              onClick={() => void stt.playMyRecording('shadow')}
              className="btn-lift h-14 sm:h-16 px-5 sm:px-6 rounded-2xl bg-white border-2 border-stone-200 text-ink text-base font-bold disabled:opacity-40 hover:bg-linen inline-flex items-center justify-center gap-2"
            >
              <span className="text-xl leading-none">🎧</span>
              <span>내 발음</span>
            </button>

            <button
              type="button"
              onClick={() => {
                stopAllTtsAudio();
                onMoveSentence(1);
              }}
              className="btn-lift w-[52px] h-[52px] sm:w-14 sm:h-14 rounded-2xl bg-sand/90 hover:bg-sand text-ink flex items-center justify-center"
              title="다음 문장 (→)"
              aria-label="다음 문장"
            >
              <svg
                className="w-6 h-6"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </button>
          </div>

          <p className="text-sm sm:text-base font-semibold text-muted text-center">
            {stt.statusMessage}
          </p>

          {/* 녹음 중 실시간 파형 & 음량 바 */}
          <div
            className={`${
              isShadowRec ? 'block' : 'hidden'
            } w-full max-w-xl rounded-2xl bg-linen border border-stone-200/90 p-4 space-y-2.5 anim-enter`}
          >
            <canvas ref={stt.waveCanvasRef} className="w-full h-14 rounded-xl bg-white" />
            <div className="flex items-center gap-3 text-xs font-bold text-muted">
              <span>목소리 크기</span>
              <div className="flex-1 h-2.5 rounded-full bg-sand overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sage via-amber-400 to-clay transition-all duration-75"
                  style={{ width: `${isShadowRec ? stt.volumePct : 0}%` }}
                />
              </div>
              <span className="w-9 text-right font-mono">
                {isShadowRec ? stt.volumePct : 0}%
              </span>
            </div>
          </div>

          {/* 마이크 진단 안내 배너 */}
          {stt.diagMessage && (
            <div className="w-full max-w-xl rounded-2xl bg-amber-50 border border-amber-200 px-5 py-3.5 text-sm text-amber-950 font-medium leading-relaxed">
              {stt.diagMessage}
            </div>
          )}

          {/* 키보드 · 음성파일 테스트 드로어 */}
          <div className="w-full flex flex-col items-center">
            <button
              type="button"
              onClick={() => setShowManualDrawer((v) => !v)}
              className="text-sm font-semibold text-muted hover:text-ink underline underline-offset-4 transition"
            >
              마이크 없이 키보드 · 음성파일로 테스트하기
            </button>

            {showManualDrawer && (
              <div className="w-full max-w-xl mt-3 flex flex-col sm:flex-row gap-2.5 anim-enter">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const val = manualInput;
                      setManualInput('');
                      void stt.evaluateManualInput('shadow', currentSent.en, val);
                    }
                  }}
                  placeholder="들은 영어 문장을 입력하고 엔터를 누르세요"
                  className="flex-1 px-4 py-3 rounded-2xl bg-linen border border-stone-300 text-base text-ink focus:outline-none focus:ring-2 focus:ring-clay/40"
                />
                <button
                  type="button"
                  disabled={stt.isAnalyzing}
                  onClick={() => {
                    const val = manualInput;
                    setManualInput('');
                    void stt.evaluateManualInput('shadow', currentSent.en, val);
                  }}
                  className="btn-lift px-5 py-3 rounded-2xl bg-ink hover:bg-stone-800 disabled:opacity-50 text-white text-sm font-bold whitespace-nowrap"
                >
                  평가하기
                </button>
                <label className="btn-lift px-4 py-3 rounded-2xl bg-sand hover:bg-stone-200 text-ink text-sm font-bold cursor-pointer text-center whitespace-nowrap">
                  📁 파일
                  <input
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (file) {
                        void stt.evaluateUploadedAudioFile('shadow', currentSent.en, file);
                      }
                    }}
                  />
                </label>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* [하단: 반실사 AI 튜터 피드백 카드] */}
      <div className="calm-card rounded-[32px] p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onOpenSettingsModal}
              title="튜터 변경 및 반실사 프로필 설정"
              className="tutor-frame relative w-20 h-20 rounded-[24px] bg-sand border-[3px] border-white ring-2 ring-clay/20 shadow-soft overflow-hidden shrink-0 cursor-pointer"
            >
              <TutorAvatar
                tutorId={tutorId}
                portraitUrl={tutorPortraits[tutorId]}
                isLoading={Boolean(portraitLoading[tutorId])}
              />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-lg sm:text-xl font-extrabold text-ink">{tutor.name}</h3>
                <span className="px-3 py-0.5 rounded-full bg-orange-50 text-clay text-xs font-bold">
                  {tutor.styleBadge}
                </span>
              </div>
              <p className="text-sm text-muted mt-0.5">
                {lastEval
                  ? lastEval.accuracy >= 85
                    ? '아주 훌륭한 발음이에요 🌟'
                    : '한 번 더 연습하면 훨씬 매끄러워져요 💪'
                  : '따라 말하시면 발음과 억양을 따뜻하게 짚어드려요'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="px-5 py-3 rounded-2xl bg-linen border border-stone-200/80 text-center min-w-[104px]">
              <p className="text-xs font-bold text-muted">단어 정확도</p>
              <p className="text-2xl font-extrabold text-clay mt-0.5">
                {lastEval ? `${lastEval.accuracy}%` : '--%'}
              </p>
            </div>
            <div className="px-5 py-3 rounded-2xl bg-linen border border-stone-200/80 text-center min-w-[104px]">
              <p className="text-xs font-bold text-muted">억양 · 리듬</p>
              <p className="text-2xl font-extrabold text-sage mt-0.5">
                {lastEval ? `${lastEval.fluency}%` : '--%'}
              </p>
            </div>
          </div>
        </div>

        {(lastEval?.transcript || stt.liveTranscript) && (
          <div className="rounded-2xl bg-linen border border-stone-200/80 px-5 py-3.5 anim-enter">
            <span className="text-xs font-bold text-muted block mb-1">내가 말한 문장</span>
            <p className="text-base font-bold text-ink">
              {stt.liveTranscript || lastEval?.transcript}
            </p>
          </div>
        )}

        <div className="space-y-3">
          <p className="text-base sm:text-[17px] text-ink leading-relaxed font-medium">
            {lastEval?.comment || tutor.greeting}
          </p>

          {lastEval?.tips && lastEval.tips.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              {lastEval.tips.map((tip, i) => (
                <div
                  key={i}
                  className="rounded-2xl bg-linen border border-stone-200/80 px-4 py-3 text-sm text-ink font-medium leading-relaxed"
                >
                  💡 {tip}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-3 border-t border-stone-200/70 text-xs sm:text-sm font-medium text-muted">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-emerald-500" />
            정확한 발음
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-amber-400" />
            비슷한 소리 · 축약
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-full bg-rose-400" />
            놓친 단어
          </span>
        </div>
      </div>
    </section>
  );
};
