/**
 * 핵심 모듈 1 (UX 업그레이드): 섀도잉 스튜디오 (src/components/ShadowingStudio.tsx)
 *
 * [업그레이드된 사용자 친화 기능]
 * - 👁️ 스크립트 표시 모드 3종: [전체 보기 / 🙈 영문 블라인드(청취력 극대화) / 해석 숨기기]
 * - 🔄 [원어민 ↔ 내 발음 연속 A/B 비교]: 버튼 한 번에 원어민 문장 재생 직후 내 녹음 자동 이어 재생!
 * - ➕ [내 문장 직접 추가]: API 키 없이도 연습하고 싶은 문장을 넣으면 자동 청크·발음팁 생성!
 * - 단어 클릭 시 개별 단어 발음 즉시 청취 + SM-2 단어장 원클릭 저장
 */
import React, { useEffect, useRef, useState } from 'react';
import { TUTORS } from '../constants/studioData';
import { generateCustomDeckWithGemini } from '../services/geminiService';
import {
  playBlobUrlAudio,
  prefetchSentencePair,
  speakStudioText,
  stopAllTtsAudio,
  type TtsCacheStatus,
} from '../services/ttsService';
import {
  buildNaturalMeaningChunks,
  generatePronunciationTip,
} from '../utils/englishCoachRules';
import { WordHighlightText } from './WordHighlightText';
import type {
  CefrLevel,
  RecordingContext,
  ShadowDeck,
  ShadowEvaluation,
  ShadowSentence,
  SttEngineMode,
  TtsMode,
  TutorId,
} from '../types/studio';

type ScriptVisibility = 'all' | 'blind-en' | 'hide-ko';

interface ShadowingStudioProps {
  isActive: boolean;
  tutorId: TutorId;
  onSelectTutor: (id: TutorId) => void;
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
  sttMode: SttEngineMode;
  onChangeSttMode: (mode: SttEngineMode) => void;
  vadTimeoutMs: number;
  onChangeVadTimeout: (ms: number) => void;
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
  onSelectTutor,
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
  sttMode,
  onChangeSttMode,
  vadTimeoutMs,
  onChangeVadTimeout,
  cefrLevel,
  lastEval,
  stt,
  onToast,
}) => {
  const [speed, setSpeed] = useState<number>(1.0);
  const [loop, setLoop] = useState<boolean>(false);
  const [visibility, setVisibility] = useState<ScriptVisibility>('all');
  const [cacheStatus, setCacheStatus] = useState<TtsCacheStatus>('loading');
  const [customTopic, setCustomTopic] = useState('');
  const [isGeneratingDeck, setIsGeneratingDeck] = useState(false);
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [quickEn, setQuickEn] = useState('');
  const [quickKo, setQuickKo] = useState('');
  const [manualInput, setManualInput] = useState('');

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
  const isBookmarked = currentSent ? bookmarks.some((b) => b.en === currentSent.en) : false;

  useEffect(() => {
    if (!currentSent) return;
    stt.resetTranscriptView();
    prefetchSentencePair(
      currentSent.en,
      nextSent?.en,
      tutor.voiceName,
      ttsMode,
      setCacheStatus
    );
  }, [currentSent?.en, nextSent?.en, tutor.voiceName, ttsMode]);

  const playNativeSentence = () => {
    if (!currentSent) return;
    if (loopTimerRef.current !== null) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    const playOnce = () => {
      void speakStudioText(currentSent.en, {
        voiceName: tutor.voiceName,
        rate: speed,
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

  // 원어민 음성 재생 후 0.35초 뒤 내 녹음 목소리를 자동으로 이어 재생하는 A/B 연속 비교!
  const playAbCompare = () => {
    if (!currentSent) return;
    const myUrl = stt.userAudioUrls.shadow;
    if (!myUrl) {
      onToast('먼저 마이크로 문장을 한 번 녹음하면 원어민과 연속 비교할 수 있어요!', 'warning');
      return;
    }
    void speakStudioText(currentSent.en, {
      voiceName: tutor.voiceName,
      rate: speed,
      mode: ttsMode,
      onEnded: () => {
        window.setTimeout(() => {
          void playBlobUrlAudio(myUrl);
        }, 350);
      },
    });
  };

  const playChunk = (chunkText: string) => {
    if (loopTimerRef.current !== null) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    void speakStudioText(chunkText, {
      voiceName: tutor.voiceName,
      rate: speed,
      mode: ttsMode,
    });
  };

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

  const handleGenerateCustomDeck = async () => {
    const topic = customTopic.trim();
    if (!topic) {
      onToast('연습하고 싶은 상황이나 주제를 입력해 주세요!', 'warning');
      return;
    }
    setIsGeneratingDeck(true);
    try {
      const parsed = await generateCustomDeckWithGemini(topic, cefrLevel);
      if (parsed && Array.isArray(parsed.sentences) && parsed.sentences.length > 0) {
        const id = `custom_${Date.now()}`;
        onAddCustomDeck({
          id,
          title: `✨ ${parsed.deckTitle || topic.slice(0, 14)}`,
          sentences: parsed.sentences.map((s) => ({ ...s, cefr: cefrLevel })),
        });
        setCustomTopic('');
        onToast(`✨ ${cefrLevel} 맞춤 섀도잉 덱이 완성되었어요!`, 'success');
      } else {
        throw new Error('Invalid custom deck');
      }
    } catch {
      onToast(
        'AI 자동 생성을 쓰려면 ⚙️ 설정에서 Gemini API 키를 연결하거나, 우측 [➕ 내 문장 추가]를 이용해 보세요!',
        'warning'
      );
    } finally {
      setIsGeneratingDeck(false);
    }
  };

  const handleQuickAddSentence = () => {
    const en = quickEn.trim();
    if (!en) {
      onToast('연습할 영어 문장을 입력해 주세요!', 'warning');
      return;
    }
    onAddSentenceToCurrentDeck({
      en,
      ko: quickKo.trim() || '직접 추가한 맞춤 연습 문장',
      chunks: buildNaturalMeaningChunks(en),
      tip: generatePronunciationTip(en),
      cefr: cefrLevel,
    });
    setQuickEn('');
    setQuickKo('');
    setShowQuickAdd(false);
    onToast('➕ 내 문장이 청크·연음 팁과 함께 추가되었어요!', 'success');
  };

  if (!currentSent) return null;
  const isShadowRec = stt.isRecording && stt.activeContext === 'shadow';

  return (
    <section className="space-y-5 animate-fade-in">
      {/* 상단 테마 & 튜터 & 맞춤 덱 바 */}
      <div className="studio-card rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-base">☀️</span>
            <h2 className="text-sm sm:text-base font-extrabold text-espresso">
              오늘의 섀도잉 테마
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[10px] font-extrabold text-amber-800">
              Fluent {cefrLevel} (i+1)
            </span>
          </div>

          <div className="flex items-center gap-1.5 bg-oat/80 p-1 rounded-2xl border border-orange-200/70">
            {(['maya', 'liam', 'victoria'] as TutorId[]).map((id) => {
              const active = tutorId === id;
              const label =
                id === 'maya'
                  ? '🌸 Maya (다정)'
                  : id === 'liam'
                  ? '☕ Liam (균형)'
                  : '🎓 Victoria (정교)';
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTutor(id)}
                  className={`px-2.5 py-1 rounded-xl text-[11px] transition ${
                    active
                      ? 'font-extrabold bg-white text-orange-700 shadow-sm'
                      : 'font-bold text-cocoa hover:text-espresso'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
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
                  className={`px-3.5 py-2 rounded-2xl text-xs font-extrabold transition border ${
                    active
                      ? 'bg-gradient-to-r from-orange-500 to-amber-500 text-white border-transparent shadow-warm'
                      : 'bg-cream hover:bg-peach text-espresso border-orange-200/80'
                  }`}
                >
                  {d.title}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setShowQuickAdd((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-200 text-xs font-bold text-orange-700 transition"
          >
            ➕ 내 문장 직접 추가
          </button>
        </div>

        {showQuickAdd && (
          <div className="rounded-2xl bg-cream border border-orange-200 p-3.5 space-y-2 animate-fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={quickEn}
                onChange={(e) => setQuickEn(e.target.value)}
                placeholder="연습할 영어 문장 입력 (예: Could we push our meeting back by 30 minutes?)"
                className="px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs text-espresso"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={quickKo}
                  onChange={(e) => setQuickKo(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleQuickAddSentence();
                  }}
                  placeholder="한국어 뜻 (선택 사항)"
                  className="flex-1 px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs text-espresso"
                />
                <button
                  type="button"
                  onClick={handleQuickAddSentence}
                  className="px-3.5 py-2 rounded-xl bg-espresso text-white text-xs font-extrabold whitespace-nowrap"
                >
                  추가 ✓
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <input
            type="text"
            value={customTopic}
            onChange={(e) => setCustomTopic(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleGenerateCustomDeck();
            }}
            placeholder="연습하고 싶은 상황을 입력해 보세요 (예: 뉴욕 카페에서 디카페인 라떼 주문하기, 외국계 면접 자기소개)"
            className="flex-1 px-4 py-2.5 rounded-2xl bg-cream border border-orange-200/90 text-xs sm:text-sm text-espresso placeholder-cocoa/60 focus:outline-none focus:ring-2 focus:ring-orange-300 transition"
          />
          <button
            type="button"
            disabled={isGeneratingDeck}
            onClick={() => void handleGenerateCustomDeck()}
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold shadow-warm transition active:scale-95 whitespace-nowrap"
          >
            {isGeneratingDeck ? '⏳ 맞춤 덱 생성 중...' : '✨ AI 맞춤 덱 만들기'}
          </button>
        </div>
      </div>

      {/* 메인 2단 그리드 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="studio-card rounded-3xl p-5 sm:p-6 space-y-5">
            {/* 상단 상태 & 블라인드 모드 토글 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-3 py-1 rounded-full bg-orange-100 text-orange-800 text-xs font-extrabold">
                  {deck.title}
                </span>
                <span className="text-xs font-bold text-cocoa">
                  {safeIdx + 1} / {deck.sentences.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* 스크립트 표시 / 블라인드 모드 3단 스위치 */}
                <div className="flex items-center bg-oat p-0.5 rounded-xl border border-orange-200/70">
                  {[
                    { id: 'all' as const, label: '👁️ 전체' },
                    { id: 'blind-en' as const, label: '🙈 영문가림' },
                    { id: 'hide-ko' as const, label: '🇺🇸 영어만' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setVisibility(m.id)}
                      className={
                        visibility === m.id
                          ? 'px-2 py-0.5 rounded-lg bg-white text-orange-700 text-[11px] font-extrabold shadow-sm'
                          : 'px-2 py-0.5 rounded-lg text-cocoa text-[11px] font-semibold'
                      }
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <span className="hidden sm:inline-block px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                  {cacheStatus === 'cached'
                    ? '⚡ HD 캐시됨'
                    : cacheStatus === 'loading'
                    ? '⏳ 준비 중'
                    : '🔊 빠른 음성'}
                </span>
                <button
                  type="button"
                  onClick={() => onToggleBookmark(currentSent)}
                  className="px-2.5 py-1 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 text-xs font-bold transition"
                >
                  {isBookmarked ? '⭐ 저장됨' : '☆ 복습 저장'}
                </button>
              </div>
            </div>

            {/* 타겟 문장 카드 (큰 글씨 영어·한국어 박스 분리 + 단어 클릭 발음/저장) */}
            <div className="rounded-2xl bg-gradient-to-br from-cream to-orange-50/70 border-2 border-orange-200/90 p-5 sm:p-7 space-y-4">
              <WordHighlightText
                targetSentence={currentSent.en}
                spokenText={lastEval?.transcript || ''}
                blurred={visibility === 'blind-en'}
                onSpeakWord={(w) =>
                  void speakStudioText(w, {
                    voiceName: tutor.voiceName,
                    rate: 0.9,
                    mode: ttsMode,
                  })
                }
                onSaveWordToSm2={onSaveWordToSm2}
                className="text-2xl sm:text-3xl font-extrabold leading-relaxed text-espresso tracking-normal break-words"
              />
              {visibility !== 'hide-ko' && (
                <p className="text-base sm:text-lg text-espresso/95 font-bold bg-white/90 rounded-2xl px-4 py-3 border border-orange-200/80 leading-relaxed">
                  🇰🇷 {currentSent.ko}
                </p>
              )}
              <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-50/90 border border-amber-200 text-sm text-amber-950 font-bold leading-relaxed">
                💡 {currentSent.tip}
              </div>
            </div>

            {/* 의미 단위 청크 개별 듣기 */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-sm font-extrabold text-espresso">
                  🧩 의미 단위로 끊어 듣기 (누르면 그 부분만 천천히 들려줍니다)
                </span>
                <span className="text-xs font-semibold text-cocoa">
                  위 영어 단어를 직접 눌러도 발음이 나옵니다
                </span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {(currentSent.chunks?.length ? currentSent.chunks : [currentSent.en]).map(
                  (chunk, idx) => (
                    <button
                      key={`${idx}-${chunk}`}
                      type="button"
                      onClick={() => playChunk(chunk)}
                      className="px-4 py-2.5 rounded-2xl bg-white hover:bg-orange-50 border-2 border-orange-200 text-sm sm:text-base font-extrabold text-espresso shadow-sm transition active:scale-95"
                    >
                      🔊 {chunk}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* 재생 & A/B 연속 비교 컨트롤 바 */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-orange-200/70">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={playNativeSentence}
                  className="px-5 py-3 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 text-white text-sm sm:text-base font-extrabold shadow-warm transition active:scale-95 inline-flex items-center justify-center gap-1.5"
                >
                  <span>▶</span>
                  <span>원어민 발음 듣기</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLoop((v) => !v)}
                  className={
                    loop
                      ? 'px-4 py-3 rounded-2xl bg-orange-100 border-2 border-orange-400 text-sm font-extrabold text-orange-900 transition'
                      : 'px-4 py-3 rounded-2xl bg-oat hover:bg-peach border border-orange-300/80 text-sm font-extrabold text-espresso transition'
                  }
                >
                  {loop ? '🔁 반복 켜짐' : '🔁 반복 듣기'}
                </button>
                <button
                  type="button"
                  disabled={!stt.userAudioUrls.shadow}
                  onClick={() => void stt.playMyRecording('shadow')}
                  className="px-4 py-3 rounded-2xl bg-white border border-orange-300 text-sm font-extrabold text-espresso disabled:opacity-40 hover:bg-orange-50 transition"
                >
                  🎧 내 목소리
                </button>
                <button
                  type="button"
                  disabled={!stt.userAudioUrls.shadow}
                  onClick={playAbCompare}
                  className="px-4 py-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-sm font-extrabold text-emerald-900 disabled:opacity-40 transition"
                  title="원어민 문장을 먼저 들려준 뒤 바로 이어서 내 녹음을 재생합니다"
                >
                  🔄 연속 비교듣기
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center bg-oat p-1 rounded-xl border border-orange-300/80">
                  {[0.75, 1.0, 1.2].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={
                        speed === sp
                          ? 'px-2.5 py-1.5 rounded-lg text-xs font-extrabold bg-white text-orange-800 shadow-sm'
                          : 'px-2.5 py-1.5 rounded-lg text-xs font-bold text-espresso'
                      }
                    >
                      {sp === 0.75 ? '천천히(0.75x)' : sp === 1.0 ? '보통(1.0x)' : '빠르게(1.2x)'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      stopAllTtsAudio();
                      onMoveSentence(-1);
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-300 text-sm text-espresso font-extrabold transition"
                  >
                    ◀ 이전
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      stopAllTtsAudio();
                      onMoveSentence(1);
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-300 text-sm text-espresso font-extrabold transition"
                  >
                    다음 ▶
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* 듀얼 하이브리드 STT 박스 */}
          <div className="studio-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-base">🎙️</span>
                <h3 className="text-sm font-extrabold text-espresso">
                  따라 말하기 & 실시간 음성 분석
                </h3>
              </div>
              <div className="flex items-center bg-oat p-1 rounded-xl border border-orange-200/80">
                <button
                  type="button"
                  onClick={() => onChangeSttMode('wav')}
                  className={
                    sttMode === 'wav'
                      ? 'px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-white text-orange-700 shadow-sm transition'
                      : 'px-2.5 py-1 rounded-lg text-[11px] font-bold text-cocoa hover:text-espresso transition'
                  }
                >
                  🎙️ Gemini WAV 정밀
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSttMode('webspeech')}
                  className={
                    sttMode === 'webspeech'
                      ? 'px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-white text-orange-700 shadow-sm transition'
                      : 'px-2.5 py-1 rounded-lg text-[11px] font-bold text-cocoa hover:text-espresso transition'
                  }
                >
                  ⚡ 브라우저 실시간
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-cream border border-orange-200/80 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <button
                  type="button"
                  onClick={() => void stt.toggleRecording('shadow', currentSent.en)}
                  className={`relative w-16 h-16 rounded-full bg-gradient-to-br from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 text-white shadow-warm-lg flex items-center justify-center shrink-0 transition active:scale-95 ${
                    isShadowRec ? 'recording-ring scale-105' : ''
                  }`}
                >
                  <svg
                    className="w-7 h-7"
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

                <div className="flex-1 w-full space-y-2">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-extrabold text-espresso">{stt.statusMessage}</span>
                    <span className="text-[11px] font-bold text-orange-700 shrink-0">
                      {vadTimeoutMs > 0
                        ? `자동종료: ${(vadTimeoutMs / 1000).toFixed(1)}초`
                        : '수동 종료'}
                    </span>
                  </div>

                  <canvas
                    ref={stt.waveCanvasRef}
                    className="w-full h-12 rounded-xl bg-white border border-orange-100"
                  />

                  <div className="flex items-center gap-3 text-[11px]">
                    <div className="flex-1 flex items-center gap-2">
                      <span className="font-bold text-cocoa whitespace-nowrap">🎤 입력 음량</span>
                      <div className="flex-1 h-2 rounded-full bg-oat overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                          style={{ width: `${isShadowRec ? stt.volumePct : 0}%` }}
                        />
                      </div>
                      <span className="w-8 text-right font-mono font-bold text-cocoa">
                        {isShadowRec ? stt.volumePct : 0}%
                      </span>
                    </div>
                    <select
                      value={vadTimeoutMs}
                      onChange={(e) => onChangeVadTimeout(Number(e.target.value))}
                      className="px-2 py-1 rounded-lg bg-white border border-orange-200 text-[11px] font-bold text-espresso"
                    >
                      <option value={1800}>묵음 1.8초</option>
                      <option value={2200}>묵음 2.2초</option>
                      <option value={3200}>묵음 3.2초</option>
                      <option value={0}>수동 종료</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-orange-100 px-3.5 py-2.5 min-h-[46px] flex flex-col justify-center">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cocoa/70">
                  인식된 내 발화 (STT)
                </span>
                {lastEval?.transcript || stt.liveTranscript ? (
                  <p className="text-sm font-semibold text-espresso mt-0.5">
                    {stt.liveTranscript || lastEval?.transcript}
                  </p>
                ) : (
                  <p className="text-sm text-cocoa/50 mt-0.5">
                    아직 녹음 전이에요. 마이크(또는 R키)를 누르거나 아래 텍스트로 테스트해 보세요.
                  </p>
                )}
              </div>

              {stt.diagMessage && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-950 font-medium leading-relaxed">
                  {stt.diagMessage}
                </div>
              )}

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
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
                  placeholder="마이크가 없다면 여기에 따라 말한 영어 문장을 입력해 즉시 평가받으세요"
                  className="flex-1 px-3.5 py-2 rounded-xl bg-white border border-orange-200 text-xs text-espresso placeholder-cocoa/50 focus:outline-none focus:ring-2 focus:ring-orange-300"
                />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={stt.isAnalyzing}
                    onClick={() => {
                      const val = manualInput;
                      setManualInput('');
                      void stt.evaluateManualInput('shadow', currentSent.en, val);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-oat hover:bg-peach border border-orange-200 text-xs font-extrabold text-espresso transition whitespace-nowrap"
                  >
                    ⌨️ 텍스트 평가
                  </button>
                  <label className="px-3 py-2 rounded-xl bg-white hover:bg-orange-50 border border-orange-200 text-xs font-bold text-cocoa cursor-pointer transition whitespace-nowrap">
                    📁 음성파일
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
              </div>
            </div>
          </div>
        </div>

        {/* 우측(5칸): 튜터 아바타 & 발음 피드백 리포트 */}
        <div className="lg:col-span-5 space-y-4">
          <div className="studio-card rounded-3xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center gap-4">
              <div
                className="w-16 h-16 rounded-2xl bg-gradient-to-br from-peach to-orange-200 border-2 border-white shadow-warm flex items-center justify-center avatar-float shrink-0 overflow-hidden"
                dangerouslySetInnerHTML={{ __html: tutor.avatarSvg }}
              />
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-extrabold text-espresso">{tutor.name}</h3>
                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold">
                    {tutor.styleBadge}
                  </span>
                </div>
                <p className="text-xs text-cocoa mt-1 leading-relaxed">{tutor.greeting}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
                <p className="text-[11px] font-bold text-cocoa">단어 정확도</p>
                <p className="text-2xl font-extrabold text-orange-600 mt-1">
                  {lastEval ? lastEval.accuracy : '--'}
                  <span className="text-sm font-bold">%</span>
                </p>
                <div className="h-1.5 rounded-full bg-oat mt-2 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-orange-400 to-amber-500 transition-all duration-500"
                    style={{ width: `${lastEval ? lastEval.accuracy : 0}%` }}
                  />
                </div>
              </div>
              <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
                <p className="text-[11px] font-bold text-cocoa">억양 · 유창성</p>
                <p className="text-2xl font-extrabold text-emerald-600 mt-1">
                  {lastEval ? lastEval.fluency : '--'}
                  <span className="text-sm font-bold">%</span>
                </p>
                <div className="h-1.5 rounded-full bg-oat mt-2 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-500"
                    style={{ width: `${lastEval ? lastEval.fluency : 0}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-orange-200/70 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-espresso">
                  ✨ AI 튜터 & Fluent 하네스 피드백
                </span>
                <span
                  className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full ${
                    !lastEval
                      ? 'bg-oat text-cocoa'
                      : lastEval.accuracy >= 85
                      ? 'bg-emerald-100 text-emerald-800'
                      : lastEval.accuracy >= 60
                      ? 'bg-orange-100 text-orange-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {!lastEval
                    ? '대기 중'
                    : lastEval.accuracy >= 85
                    ? '🌟 완벽 마스터'
                    : lastEval.accuracy >= 60
                    ? '🎯 최적 몰입 구간'
                    : '🌱 0.75x 청크 추천'}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-espresso leading-relaxed">
                {lastEval
                  ? lastEval.comment
                  : '1단계로 🙈 영문가림을 켜고 원어민 소리에만 집중해 들어본 뒤, 청크를 따라 말하고 녹음해 보세요! 놓친 단어는 SM-2 복습함에 자동 저장됩니다.'}
              </p>

              {lastEval && lastEval.tips.length > 0 && (
                <div className="space-y-1.5">
                  {lastEval.tips.map((tip, i) => (
                    <div
                      key={i}
                      className="text-xs text-cocoa bg-cream rounded-xl px-3 py-2 border border-orange-100"
                    >
                      💡 {tip}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-cocoa bg-oat/70 rounded-2xl px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
                  정확
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                  유사·축약
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400 inline-block" />
                  누락(SM-2)
                </span>
              </div>
              <span className="hidden sm:inline font-medium">
                단축키: Space 듣기 · R 녹음 · ←/→ 이동
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
