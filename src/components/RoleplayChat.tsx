/**
 * 핵심 모듈 3 (UX 업그레이드): AI 롤플레잉 & 스마트 문법/뉘앙스 코치 (src/components/RoleplayChat.tsx)
 *
 * [업그레이드된 사용자 친화 기능]
 * - ✨ [내 맞춤 시나리오 직접 만들기]: 원하는 롤플레이 상황을 자유롭게 만들어 즉시 시작!
 * - 🔊 튜터 음성 자동재생 ON/OFF + 🇰🇷 한국어 해석 보기/숨기기 토글
 * - 교정 버블 내부에서 [🔊 원어민 교정문 바로 듣기] 지원
 * - API 키가 없어도 한국인 다빈도 문법 오류(discuss about, I want~, explain me 등)를 정밀 진단하는 내장 코치 탑재!
 */
import React, { useEffect, useRef, useState } from 'react';
import { RP_SCENARIOS, TUTORS } from '../constants/studioData';
import { sendRoleplayTurnWithGemini } from '../services/geminiService';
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
  RoleplayScenario,
  ShadowDeck,
  ShadowSentence,
  TtsMode,
  TutorId,
} from '../types/studio';

interface RoleplayChatProps {
  tutorId: TutorId;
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

const SEVERITY_BADGE = {
  critical: { emoji: '🔴', label: '핵심 교정', cls: 'bg-rose-100 text-rose-800' },
  moderate: { emoji: '🟡', label: '자연스러움 업그레이드', cls: 'bg-amber-100 text-amber-800' },
  minor: { emoji: '🟢', label: '미세 다듬기', cls: 'bg-emerald-100 text-emerald-800' },
};

export const RoleplayChat: React.FC<RoleplayChatProps> = ({
  tutorId,
  ttsMode,
  cefrLevel,
  pendingVoiceText,
  onConsumeVoiceText,
  onConvertCorrectionsToDeck,
  onRecordFluentTurn,
  stt,
  onToast,
}) => {
  const [customScenarios, setCustomScenarios] = useState<RoleplayScenario[]>([]);
  const [scenarioId, setScenarioId] = useState<string>('cafe');
  const [showCustomMaker, setShowCustomMaker] = useState(false);
  const [customScenarioTitle, setCustomScenarioTitle] = useState('');

  const [messages, setMessages] = useState<RoleplayMessage[]>([]);
  const [corrections, setCorrections] = useState<ShadowSentence[]>([]);
  const [hints, setHints] = useState<string[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [autoSpeakReply, setAutoSpeakReply] = useState(true);
  const [showKoTranslation, setShowKoTranslation] = useState(true);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const tutor = TUTORS[tutorId];
  const allScenarios = [...RP_SCENARIOS, ...customScenarios];
  const scenario = allScenarios.find((s) => s.id === scenarioId) || RP_SCENARIOS[0];
  const isRpRec = stt.isRecording && stt.activeContext === 'roleplay';

  const resetChat = (targetScenarioId = scenarioId, list = allScenarios) => {
    stopAllTtsAudio();
    const sc = list.find((s) => s.id === targetScenarioId) || list[0];
    setMessages([
      {
        id: `ai-init-${Date.now()}`,
        role: 'ai',
        text: sc.opening,
        ko: '자연스럽게 영어로 대답하며 대화를 이어가 보세요!',
      },
    ]);
    setCorrections([]);
    setHints([...sc.hints]);
  };

  useEffect(() => {
    resetChat(scenarioId);
  }, [scenarioId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (pendingVoiceText.trim()) {
      const txt = pendingVoiceText.trim();
      onConsumeVoiceText();
      void handleSendMessage(txt);
    }
  }, [pendingVoiceText]);

  const handleCreateCustomScenario = () => {
    const title = customScenarioTitle.trim();
    if (!title) {
      onToast('연습하고 싶은 롤플레이 상황을 입력해 주세요!', 'warning');
      return;
    }
    const newSc: RoleplayScenario = {
      id: `custom_sc_${Date.now()}`,
      badge: `✨ ${title.slice(0, 12)}`,
      title,
      cefr: cefrLevel,
      opening: `Hi! Let's jump right into our scenario: "${title}". How can I help you today?`,
      hints: [
        "Hi! I'd like to ask a quick question about this.",
        'Could you help me figure out the best option?',
        'Thanks for taking the time to speak with me today!',
      ],
    };
    const nextList = [...allScenarios, newSc];
    setCustomScenarios((prev) => [...prev, newSc]);
    setScenarioId(newSc.id);
    setCustomScenarioTitle('');
    setShowCustomMaker(false);
    resetChat(newSc.id, nextList);
    onToast('✨ 나만의 맞춤 롤플레잉이 시작되었어요!', 'success');
  };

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
            ko: parsed.correctionReasonKo || '롤플레잉 원어민 교정 표현',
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
    if (autoSpeakReply) {
      void speakStudioText(parsed.reply, {
        voiceName: tutor.voiceName,
        rate: 1.0,
        mode: ttsMode,
      });
    }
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
      // API 미연결 시 스마트 로컬 롤플레이 & 한국인 문법 코치 가동!
    }

    const offlineTurn = analyzeOfflineRoleplayTurn(scenario.id, userText, userTurnCount);
    applyTurnResponse(userMsgId, userText, offlineTurn);
    setIsSending(false);
  };

  return (
    <section className="space-y-5 animate-fade-in">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 좌측(4칸): 시나리오 선택 + 커스텀 상황 생성 */}
        <div className="lg:col-span-4 space-y-4">
          <div className="studio-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center gap-3">
              <div
                className="w-14 h-14 rounded-2xl bg-gradient-to-br from-peach to-orange-200 border-2 border-white shadow-warm flex items-center justify-center shrink-0 overflow-hidden"
                dangerouslySetInnerHTML={{ __html: tutor.avatarSvg }}
              />
              <div>
                <h2 className="text-base font-extrabold text-espresso">{tutor.name}</h2>
                <p className="text-xs text-cocoa">{tutor.desc}</p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-extrabold text-cocoa">🎭 롤플레잉 상황 선택</p>
                <button
                  type="button"
                  onClick={() => setShowCustomMaker((v) => !v)}
                  className="text-[11px] font-extrabold text-orange-700 hover:underline"
                >
                  + 내 상황 만들기
                </button>
              </div>

              {showCustomMaker && (
                <div className="rounded-2xl bg-cream border border-orange-200 p-3 space-y-2 animate-fade-in">
                  <input
                    type="text"
                    value={customScenarioTitle}
                    onChange={(e) => setCustomScenarioTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateCustomScenario();
                    }}
                    placeholder="예: 호텔 체크인 시 레이트 체크아웃 요청하기"
                    className="w-full px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs text-espresso"
                  />
                  <button
                    type="button"
                    onClick={handleCreateCustomScenario}
                    className="w-full py-1.5 rounded-xl bg-espresso text-white text-xs font-extrabold"
                  >
                    시작하기 ✓
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 max-h-[290px] overflow-y-auto pr-0.5">
                {allScenarios.map((sc) => {
                  const active = sc.id === scenarioId;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setScenarioId(sc.id)}
                      className={`text-left p-3 rounded-2xl border transition ${
                        active
                          ? 'bg-orange-50 border-orange-300 shadow-sm'
                          : 'bg-cream/80 hover:bg-white border-orange-100'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <p
                          className={`text-xs font-extrabold ${
                            active ? 'text-orange-700' : 'text-espresso'
                          }`}
                        >
                          {sc.badge}
                        </p>
                        <span className="px-1.5 py-0.5 rounded bg-oat text-[10px] font-bold text-cocoa">
                          {sc.cefr}
                        </span>
                      </div>
                      <p className="text-[11px] text-cocoa mt-0.5">{sc.title}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-orange-100 space-y-2">
              <button
                type="button"
                onClick={() => {
                  if (corrections.length === 0) {
                    onToast(
                      '먼저 롤플레잉 대화를 나누면 교정 표현이 자동으로 수집돼요!',
                      'warning'
                    );
                    return;
                  }
                  onConvertCorrectionsToDeck({
                    id: `rp_${Date.now()}`,
                    title: `💬 롤플레잉 교정 (${corrections.length})`,
                    sentences: [...corrections],
                  });
                }}
                className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs font-extrabold shadow-sm transition active:scale-95"
              >
                🎯 교정받은 표현({corrections.length}) → 섀도잉 덱으로 보내기
              </button>
              <button
                type="button"
                onClick={() => resetChat(scenarioId)}
                className="w-full py-2 rounded-2xl bg-oat hover:bg-peach border border-orange-200 text-xs font-bold text-cocoa transition"
              >
                🔄 대화 처음부터 다시 시작
              </button>
            </div>
          </div>
        </div>

        {/* 우측(8칸): 실시간 대화창 */}
        <div className="lg:col-span-8">
          <div className="studio-card rounded-3xl p-4 sm:p-6 flex flex-col h-[640px]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-orange-200">
              <span className="px-3 py-1 rounded-full bg-orange-100 text-orange-900 text-sm font-extrabold">
                {scenario.badge}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAutoSpeakReply((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold transition ${
                    autoSpeakReply
                      ? 'bg-orange-50 border-orange-300 text-orange-900'
                      : 'bg-white border-orange-200 text-espresso'
                  }`}
                >
                  {autoSpeakReply ? '🔊 자동발음 켜짐' : '🔇 자동발음 꺼짐'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowKoTranslation((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold transition ${
                    showKoTranslation
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-white border-orange-200 text-espresso'
                  }`}
                >
                  {showKoTranslation ? '🇰🇷 해석 표시' : '🙈 해석 숨김'}
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1.5">
              {messages.map((m) => {
                if (m.role === 'ai') {
                  return (
                    <div key={m.id} className="flex items-start gap-3 animate-fade-in">
                      <div
                        className="w-11 h-11 rounded-2xl bg-peach border border-orange-300 overflow-hidden shrink-0"
                        dangerouslySetInnerHTML={{ __html: tutor.avatarSvg }}
                      />
                      <div className="max-w-[85%] space-y-1.5">
                        <div className="rounded-2xl rounded-tl-sm bg-cream border-2 border-orange-200/90 px-4 py-3.5 text-base text-espresso font-bold leading-relaxed">
                          {m.text}
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 px-1">
                          <button
                            type="button"
                            onClick={() =>
                              void speakStudioText(m.text, {
                                voiceName: tutor.voiceName,
                                rate: 1.0,
                                mode: ttsMode,
                              })
                            }
                            className="text-xs font-extrabold text-orange-800 hover:underline"
                          >
                            🔊 다시 듣기
                          </button>
                          {showKoTranslation && m.ko && (
                            <span className="text-sm font-semibold text-cocoa">{m.ko}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                }

                const sev = m.correction ? SEVERITY_BADGE[m.correction.severity] : null;
                return (
                  <div key={m.id} className="flex flex-col items-end gap-2 animate-fade-in">
                    <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-gradient-to-r from-orange-500 to-amber-500 text-white px-4 py-3.5 text-base font-bold shadow-sm leading-relaxed">
                      {m.text}
                    </div>
                    {m.correction && sev && (
                      <div className="max-w-[88%] rounded-2xl bg-emerald-50 border-2 border-emerald-200 px-4 py-3 text-sm space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-extrabold text-emerald-900">
                            ✨ 더 자연스러운 원어민 표현
                          </p>
                          <div className="flex items-center gap-1.5">
                            <span className="px-2.5 py-0.5 rounded-full bg-white border border-emerald-300 text-xs font-bold text-espresso">
                              {m.correction.category}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${sev.cls}`}
                            >
                              {sev.emoji} {sev.label}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-base font-extrabold text-espresso">
                            &ldquo;{m.correction.better}&rdquo;
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              void speakStudioText(m.correction!.better, {
                                voiceName: tutor.voiceName,
                                rate: 0.95,
                                mode: ttsMode,
                              })
                            }
                            className="px-3 py-1 rounded-xl bg-white hover:bg-emerald-100 border border-emerald-300 text-xs font-extrabold text-emerald-900 shrink-0"
                          >
                            🔊 교정문 듣기
                          </button>
                        </div>
                        <p className="text-sm font-semibold text-cocoa leading-relaxed">
                          {m.correction.reason}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={chatEndRef} />
            </div>

            <div className="flex flex-wrap gap-2 py-2.5 border-t border-orange-200/80">
              <span className="text-xs font-extrabold text-espresso self-center mr-1">
                💡 추천 대답(누르면 자동 입력):
              </span>
              {hints.map((h, i) => (
                <button
                  key={`${i}-${h}`}
                  type="button"
                  onClick={() => setInputText(h)}
                  className="px-3.5 py-2 rounded-xl bg-oat hover:bg-peach border border-orange-300/80 text-sm font-bold text-espresso transition text-left"
                >
                  {h}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => void stt.toggleRecording('roleplay')}
                className={`relative w-12 h-12 rounded-2xl bg-gradient-to-br from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 text-white shadow-warm flex items-center justify-center shrink-0 transition active:scale-95 ${
                  isRpRec ? 'recording-ring scale-105' : ''
                }`}
                title="음성으로 대답하기"
              >
                <svg
                  className="w-5 h-5"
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
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSendMessage();
                }}
                placeholder="영어로 자유롭게 대답해 보세요 (음성 버튼 또는 직접 입력)..."
                className="flex-1 px-4 py-3 rounded-2xl bg-cream border border-orange-200 text-sm text-espresso placeholder-cocoa/55 focus:outline-none focus:ring-2 focus:ring-orange-300"
              />
              <button
                type="button"
                disabled={isSending}
                onClick={() => void handleSendMessage()}
                className="px-4 py-3 rounded-2xl bg-espresso hover:bg-cocoa disabled:opacity-50 text-white text-xs sm:text-sm font-extrabold transition active:scale-95 whitespace-nowrap"
              >
                {isSending ? '생각 중...' : '전송 ↗'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
