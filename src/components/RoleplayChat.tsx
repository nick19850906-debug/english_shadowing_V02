/**
 * 탭 3: Calm Editorial v5 AI 대화 연습 (롤플레잉 & 원어민 표현 교정) (src/components/RoleplayChat.tsx)
 *
 * [실생활 비유]
 * 반실사 AI 튜터(Maya·Liam·Victoria)와 카페·공항·팀 미팅·친구 수다 상황을 편안하게 영어로 나누고,
 * 내가 쓴 문장을 원어민 표현으로 부드럽게 다듬어 모아두었다가 섀도잉 덱으로 바로 옮기는 '1:1 영어 라운지'입니다.
 */
import React, { useEffect, useRef, useState } from 'react';
import { RP_SCENARIOS, TUTORS } from '../constants/studioData';
import { sendRoleplayTurnWithGemini } from '../services/geminiService';
import type { TutorPortraitMap } from '../services/tutorPortraitService';
import { speakStudioText, stopAllTtsAudio } from '../services/ttsService';
import {
  analyzeOfflineRoleplayTurn,
  buildNaturalMeaningChunks,
  generatePronunciationTip,
} from '../utils/englishCoachRules';
import type {
  CefrLevel,
  FluentSessionPayload,
  RecordingContext,
  RoleplayMessage,
  ShadowDeck,
  ShadowSentence,
  TtsMode,
  TutorId,
} from '../types/studio';
import { TutorAvatar } from './TutorAvatar';

interface RoleplayChatProps {
  tutorId: TutorId;
  tutorPortraits: TutorPortraitMap;
  portraitLoading: Partial<Record<TutorId, boolean>>;
  onOpenSettingsModal: () => void;
  ttsMode: TtsMode;
  cefrLevel: CefrLevel;
  pendingVoiceText: string;
  onConsumeVoiceText: () => void;
  onConvertCorrectionsToDeck: (deck: ShadowDeck) => void;
  onRecordFluentTurn: (payload: FluentSessionPayload) => Promise<void>;
  stt: {
    isRecording: boolean;
    activeContext: RecordingContext | null;
    toggleRecording: (ctx: RecordingContext, targetSentence?: string) => Promise<void>;
  };
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export const RoleplayChat: React.FC<RoleplayChatProps> = ({
  tutorId,
  tutorPortraits,
  portraitLoading,
  onOpenSettingsModal,
  ttsMode,
  cefrLevel,
  pendingVoiceText,
  onConsumeVoiceText,
  onConvertCorrectionsToDeck,
  onRecordFluentTurn,
  stt,
  onToast,
}) => {
  const [scenarioId, setScenarioId] = useState<string>('cafe');
  const [messages, setMessages] = useState<RoleplayMessage[]>([]);
  const [corrections, setCorrections] = useState<ShadowSentence[]>([]);
  const [hints, setHints] = useState<string[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);

  const chatBoxRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const tutor = TUTORS[tutorId];
  const scenario = RP_SCENARIOS.find((s) => s.id === scenarioId) || RP_SCENARIOS[0];
  const isRpRec = stt.isRecording && stt.activeContext === 'roleplay';

  // [1구역: 시나리오 초기화 및 스크롤 동기화]
  const resetChat = (targetScenarioId = scenarioId) => {
    stopAllTtsAudio();
    const sc = RP_SCENARIOS.find((s) => s.id === targetScenarioId) || RP_SCENARIOS[0];
    setMessages([
      {
        id: `ai-init-${Date.now()}`,
        role: 'ai',
        text: sc.opening,
        ko: '아래 추천 표현을 누르거나 편하게 영어로 답해보세요.',
      },
    ]);
    setCorrections([]);
    setHints([...sc.hints]);
  };

  useEffect(() => {
    resetChat(scenarioId);
  }, [scenarioId]);

  useEffect(() => {
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (pendingVoiceText.trim()) {
      const txt = pendingVoiceText.trim();
      onConsumeVoiceText();
      void handleSendMessage(txt);
    }
  }, [pendingVoiceText]);

  // [2구역: AI 응답 및 원어민 교정 반영 (Gemini + 오프라인 규칙 코치 폴백)]
  const applyTurnResponse = (
    userMsgId: string,
    userText: string,
    parsed: {
      reply: string;
      replyKo: string;
      betterExpression: string;
      correctionReasonKo: string;
      errorCategory: NonNullable<RoleplayMessage['correction']>['category'];
      severity: NonNullable<RoleplayMessage['correction']>['severity'];
      nextHints: string[];
    }
  ) => {
    setMessages((prev) => [
      ...prev.map((m) =>
        m.id === userMsgId && parsed.betterExpression
          ? {
              ...m,
              correction: {
                better: parsed.betterExpression,
                reason: parsed.correctionReasonKo,
                category: parsed.errorCategory,
                severity: parsed.severity,
              },
            }
          : m
      ),
      {
        id: `ai-${Date.now()}`,
        role: 'ai',
        text: parsed.reply,
        ko: parsed.replyKo,
      },
    ]);

    if (parsed.betterExpression) {
      setCorrections((prev) => {
        if (prev.some((c) => c.en === parsed.betterExpression)) return prev;
        return [
          ...prev,
          {
            en: parsed.betterExpression,
            ko: parsed.correctionReasonKo || '대화 연습 원어민 표현',
            chunks: buildNaturalMeaningChunks(parsed.betterExpression),
            tip: generatePronunciationTip(parsed.betterExpression),
            cefr: cefrLevel,
          },
        ];
      });

      const slug = parsed.betterExpression
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 28);

      void onRecordFluentTurn({
        duration_minutes: 2,
        command_used: '/fluent-speaking',
        skills_practiced: ['speaking'],
        skill_scores: {
          speaking: {
            exercises: 1,
            correct: parsed.severity === 'critical' ? 0 : 1,
            time_minutes: 2,
          },
        },
        errors:
          parsed.betterExpression.toLowerCase() !== userText.toLowerCase()
            ? [
                {
                  pattern_id: `rp_${parsed.errorCategory}_${slug}`,
                  category: parsed.errorCategory,
                  subcategory: scenario.id,
                  your_answer: userText,
                  correct_answer: parsed.betterExpression,
                  context: scenario.title,
                  severity: parsed.severity,
                  notes: parsed.correctionReasonKo,
                },
              ]
            : [],
        new_vocabulary: [
          {
            item_id: `rp_expr_${slug}`,
            item_type: 'vocabulary',
            content: parsed.correctionReasonKo || userText,
            answer: parsed.betterExpression,
            category: `roleplay_${scenario.id}`,
            difficulty: cefrLevel,
            initial_quality: parsed.severity === 'critical' ? 2 : 4,
            priority: parsed.severity === 'critical' ? 'high' : 'medium',
          },
        ],
      });
    }

    if (parsed.nextHints?.length) {
      setHints(parsed.nextHints);
    }

    void speakStudioText(parsed.reply, {
      voiceName: tutor.voiceName,
      rate: 1.0,
      mode: ttsMode,
    });
  };

  const handleSendMessage = async (overrideText?: string) => {
    const userText = (overrideText ?? inputText).trim();
    if (!userText || isSending) return;
    if (!overrideText) setInputText('');

    const userMsgId = `u-${Date.now()}`;
    const nextHistory: RoleplayMessage[] = [
      ...messages,
      { id: userMsgId, role: 'user', text: userText, correction: null },
    ];
    setMessages(nextHistory);
    setIsSending(true);

    const userTurnCount = nextHistory.filter((m) => m.role === 'user').length - 1;
    const historyText = nextHistory
      .slice(-6)
      .map((m) => `${m.role === 'ai' ? 'Tutor' : 'Learner'}: ${m.text}`)
      .join('\n');

    try {
      const parsed = await sendRoleplayTurnWithGemini(
        scenario.title,
        historyText,
        tutor,
        cefrLevel
      );
      if (parsed && parsed.reply) {
        applyTurnResponse(userMsgId, userText, parsed);
        setIsSending(false);
        return;
      }
    } catch {
      // API 미연결 시 스마트 오프라인 롤플레이 문법 코치로 매끄럽게 폴백
    }

    const offlineTurn = analyzeOfflineRoleplayTurn(scenario.id, userText, userTurnCount);
    applyTurnResponse(userMsgId, userText, offlineTurn);
    setIsSending(false);
  };

  return (
    <section className="space-y-5 anim-enter">
      {/* [상단: 시나리오 선택 칩 & 교정 표현 섀도잉 전환] */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {RP_SCENARIOS.map((sc) => {
            const active = sc.id === scenarioId;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => setScenarioId(sc.id)}
                className={`btn-lift px-4 py-2.5 rounded-2xl text-sm sm:text-base font-bold border ${
                  active
                    ? 'bg-ink text-white border-ink shadow-soft'
                    : 'bg-white hover:bg-sand text-ink border-stone-200/90'
                }`}
              >
                {sc.badge}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!corrections.length) {
                onToast('먼저 대화를 한 번 이상 나누면 교정 표현이 자동으로 모여요!', 'warning');
                return;
              }
              onConvertCorrectionsToDeck({
                id: `rp_${Date.now()}`,
                title: `💬 대화 교정 (${corrections.length})`,
                sentences: [...corrections],
              });
            }}
            className="btn-lift px-4 py-2.5 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-sm font-bold text-sage"
          >
            🎯 교정 표현 연습 ({corrections.length})
          </button>
          <button
            type="button"
            onClick={() => resetChat(scenarioId)}
            className="btn-lift px-3.5 py-2.5 rounded-2xl bg-white hover:bg-sand border border-stone-200 text-sm font-bold text-muted hover:text-ink"
          >
            🔄 새로 시작
          </button>
        </div>
      </div>

      {/* [메인 대화 카드 (620px 여유로운 채팅 캔버스)] */}
      <div className="calm-card rounded-[32px] p-5 sm:p-7 flex flex-col h-[620px]">
        {/* 튜터 헤더 */}
        <div className="flex items-center gap-4 pb-4 border-b border-stone-200/80">
          <button
            type="button"
            onClick={onOpenSettingsModal}
            title="튜터 변경 및 반실사 프로필 설정"
            className="tutor-frame relative w-16 h-16 rounded-2xl bg-sand border-[2.5px] border-white ring-2 ring-clay/20 shadow-sm overflow-hidden shrink-0 cursor-pointer"
          >
            <TutorAvatar
              tutorId={tutorId}
              portraitUrl={tutorPortraits[tutorId]}
              isLoading={Boolean(portraitLoading[tutorId])}
            />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-ink">{tutor.name}</h2>
              <span className="px-3 py-0.5 rounded-full bg-orange-50 text-clay text-xs font-bold">
                {scenario.badge}
              </span>
            </div>
            <p className="text-sm text-muted">{tutor.desc}</p>
          </div>
        </div>

        {/* 메시지 영역 */}
        <div ref={chatBoxRef} className="flex-1 overflow-y-auto py-5 space-y-5 pr-1">
          {messages.map((m) => {
            if (m.role === 'ai') {
              return (
                <div key={m.id} className="flex items-start gap-3 anim-enter">
                  <div className="w-12 h-12 rounded-2xl bg-sand border-2 border-white shadow-sm overflow-hidden shrink-0">
                    <TutorAvatar
                      tutorId={tutorId}
                      portraitUrl={tutorPortraits[tutorId]}
                      isLoading={Boolean(portraitLoading[tutorId])}
                    />
                  </div>
                  <div className="max-w-[82%] space-y-1.5">
                    <div className="rounded-3xl rounded-tl-md bg-linen border border-stone-200/90 px-5 py-3.5 text-base sm:text-[17px] text-ink font-medium leading-relaxed">
                      {m.text}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 px-1">
                      <button
                        type="button"
                        onClick={() =>
                          void speakStudioText(m.text, {
                            voiceName: tutor.voiceName,
                            rate: 1.0,
                            mode: ttsMode,
                          })
                        }
                        className="text-xs font-bold text-clay hover:underline"
                      >
                        🔊 다시 듣기
                      </button>
                      {m.ko && <span className="text-xs sm:text-sm text-muted">{m.ko}</span>}
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div key={m.id} className="flex flex-col items-end gap-2 anim-enter">
                <div className="max-w-[82%] rounded-3xl rounded-tr-md bg-clay text-white px-5 py-3.5 text-base sm:text-[17px] font-medium shadow-sm leading-relaxed">
                  {m.text}
                </div>
                {m.correction && (
                  <div className="max-w-[84%] rounded-2xl bg-emerald-50/90 border border-emerald-200/90 px-4 py-3 text-sm space-y-1">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-extrabold text-sage">✨ 더 자연스러운 원어민 표현</p>
                      <button
                        type="button"
                        onClick={() =>
                          void speakStudioText(m.correction!.better, {
                            voiceName: tutor.voiceName,
                            rate: 0.95,
                            mode: ttsMode,
                          })
                        }
                        className="text-xs font-bold text-sage hover:underline shrink-0"
                      >
                        🔊 듣기
                      </button>
                    </div>
                    <p className="font-bold text-ink text-base">
                      &ldquo;{m.correction.better}&rdquo;
                    </p>
                    <p className="text-muted">{m.correction.reason}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* 추천 답변 칩 */}
        <div className="flex flex-wrap gap-2 py-3 border-t border-stone-200/80">
          <span className="text-xs font-bold text-muted self-center mr-1">💡 추천 답변</span>
          {hints.map((h, i) => (
            <button
              key={`${i}-${h}`}
              type="button"
              onClick={() => {
                setInputText(h);
                inputRef.current?.focus();
              }}
              className="btn-lift px-3.5 py-2 rounded-xl bg-linen hover:bg-sand border border-stone-200 text-sm font-medium text-ink text-left"
            >
              {h}
            </button>
          ))}
        </div>

        {/* 하단 음성·텍스트 입력 바 (56px 대형 터치) */}
        <div className="flex items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => void stt.toggleRecording('roleplay')}
            className={`btn-lift relative w-14 h-14 rounded-2xl bg-gradient-to-br from-clay to-amber-500 text-white shadow-glow flex items-center justify-center shrink-0 ${
              isRpRec ? 'mic-recording scale-105' : ''
            }`}
            title="음성으로 말하기"
            aria-label="음성으로 대답하기"
          >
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
          </button>
          <input
            ref={inputRef}
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleSendMessage();
            }}
            placeholder="영어로 편하게 답해보세요..."
            className="flex-1 h-14 px-5 rounded-2xl bg-linen border border-stone-300/90 text-base text-ink placeholder-muted/65 focus:outline-none focus:ring-2 focus:ring-clay/40"
          />
          <button
            type="button"
            disabled={isSending}
            onClick={() => void handleSendMessage()}
            className="btn-lift h-14 px-6 rounded-2xl bg-ink hover:bg-stone-800 disabled:opacity-50 text-white text-base font-bold whitespace-nowrap"
          >
            {isSending ? '...' : '전송'}
          </button>
        </div>
      </div>
    </section>
  );
};
