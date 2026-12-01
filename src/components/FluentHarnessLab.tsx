/**
 * 핵심 모듈 4 (UX 업그레이드): Fluent 영어교육 하네스 — SM-2 복습 & 6종 DB 센터 (src/components/FluentHarnessLab.tsx)
 *
 * [업그레이드된 사용자 친화 기능]
 * - 🌱 오늘의 일일 학습 시간 목표 달성 게이지 바 표시
 * - 💡 SM-2 액티브 리콜 2단계 친절 힌트: [단어 수·첫 단어 힌트 보기] & [🔊 첫 청크 발음만 살짝 듣기]
 * - ➕ 나만의 SM-2 암기 카드 직접 추가 기능
 */
import React, { useState } from 'react';
import { TUTORS } from '../constants/studioData';
import { calculateSm2 } from '../services/fluentHarnessService';
import { speakStudioText } from '../services/ttsService';
import { buildNaturalMeaningChunks } from '../utils/englishCoachRules';
import { matchSentenceWords } from '../utils/fuzzyMatcher';
import { WordHighlightText } from './WordHighlightText';
import type {
  CefrLevel,
  FluentSessionPayload,
  FluentSnapshot,
  RecordingContext,
  ShadowEvaluation,
  TtsMode,
  TutorId,
} from '../types/studio';

interface FluentHarnessLabProps {
  fluent: FluentSnapshot;
  tutorId: TutorId;
  ttsMode: TtsMode;
  sm2Eval: ShadowEvaluation | null;
  onClearSm2Eval: () => void;
  onSaveProfile: (params: {
    name: string;
    currentLevel: CefrLevel;
    targetLevel: CefrLevel;
    dailyGoalMinutes: number;
    motivation: string;
  }) => Promise<void>;
  onRecordFluentSession: (payload: FluentSessionPayload) => Promise<void>;
  stt: {
    isRecording: boolean;
    isAnalyzing: boolean;
    activeContext: RecordingContext | null;
    toggleRecording: (ctx: RecordingContext, targetSentence?: string) => Promise<void>;
  };
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const CEFR_LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

function renderStars(level: number): string {
  const clamped = Math.max(0, Math.min(5, Math.round(level)));
  return '⭐'.repeat(clamped) + '☆'.repeat(5 - clamped);
}

export const FluentHarnessLab: React.FC<FluentHarnessLabProps> = ({
  fluent,
  tutorId,
  ttsMode,
  sm2Eval,
  onClearSm2Eval,
  onSaveProfile,
  onRecordFluentSession,
  stt,
  onToast,
}) => {
  const [reviewIdx, setReviewIdx] = useState(0);
  const [answerInput, setAnswerInput] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [showTextHint, setShowTextHint] = useState(false);
  const [localScore, setLocalScore] = useState<number | null>(null);
  const [editProfileOpen, setEditProfileOpen] = useState(!fluent.initialized);
  const [addCardOpen, setAddCardOpen] = useState(false);
  const [newCardKo, setNewCardKo] = useState('');
  const [newCardEn, setNewCardEn] = useState('');

  const [name, setName] = useState(fluent.learner.name);
  const [currentLevel, setCurrentLevel] = useState<CefrLevel>(fluent.learner.currentLevel);
  const [targetLevel, setTargetLevel] = useState<CefrLevel>(fluent.learner.targetLevel);
  const [dailyMinutes, setDailyMinutes] = useState(fluent.learner.dailyGoalMinutes);
  const [motivation, setMotivation] = useState(fluent.learner.motivation);

  const dueItem = fluent.dueItems[Math.min(reviewIdx, Math.max(0, fluent.dueItems.length - 1))];
  const isSm2Rec = stt.isRecording && stt.activeContext === 'sm2';

  const effectiveSpoken = sm2Eval?.transcript || '';
  const isAnswerRevealed = revealed || Boolean(effectiveSpoken);
  const computedAccuracy =
    dueItem && (effectiveSpoken || answerInput.trim())
      ? matchSentenceWords(dueItem.answer, effectiveSpoken || answerInput).accuracy
      : 0;
  const scoreOut10 =
    localScore !== null
      ? localScore
      : effectiveSpoken
      ? Math.round((sm2Eval?.accuracy || computedAccuracy) / 10)
      : Math.round(computedAccuracy / 10);
  const sm2Quality = Math.max(0, Math.min(5, Math.floor(scoreOut10 / 2)));

  // 오늘 공부 시간 합산 (일일 목표 달성률 계산)
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayMinutes = fluent.recentSessions
    .filter((s) => s.date === todayStr)
    .reduce((acc, s) => acc + (s.duration_minutes || 0), 0);
  const goalPct = Math.min(
    100,
    Math.round((todayMinutes / Math.max(5, fluent.learner.dailyGoalMinutes)) * 100)
  );

  const handleCheckRecall = () => {
    if (!dueItem) return;
    if (!answerInput.trim()) {
      onToast('기억나는 영어 표현을 입력하거나 마이크로 말해 보세요! 막히면 아래 [💡 힌트]를 눌러보세요.', 'warning');
      return;
    }
    const m = matchSentenceWords(dueItem.answer, answerInput);
    setLocalScore(Math.round(m.accuracy / 10));
    setRevealed(true);
  };

  const handleCommitSm2Review = async (qualityOverride?: number) => {
    if (!dueItem) return;
    const q = qualityOverride ?? sm2Quality;
    const nextSm2 = calculateSm2(dueItem, q);

    await onRecordFluentSession({
      duration_minutes: 2,
      command_used: '/fluent-review',
      skills_practiced: ['vocabulary'],
      skill_scores: {
        vocabulary: {
          exercises: 1,
          correct: q >= 3 ? 1 : 0,
          time_minutes: 2,
        },
      },
      review_results: [
        {
          item_id: dueItem.id,
          quality: q,
          score: q * 2,
        },
      ],
    });

    onToast(
      q >= 3
        ? `🧠 SM-2 복습 완료! 다음 복습은 ${nextSm2.interval_days}일 후입니다 (EF ${nextSm2.easiness_factor})`
        : '🔄 내일 다시 복습 큐에 올라오도록 예약했어요!',
      q >= 3 ? 'success' : 'info'
    );

    setAnswerInput('');
    setLocalScore(null);
    setRevealed(false);
    setShowTextHint(false);
    onClearSm2Eval();
    setReviewIdx(0);
  };

  const handleAddCustomSm2Card = async () => {
    if (!newCardEn.trim() || !newCardKo.trim()) {
      onToast('한국어 프롬프트와 영어 정답 표현을 모두 입력해 주세요!', 'warning');
      return;
    }
    const slug = newCardEn
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 28);
    await onRecordFluentSession({
      duration_minutes: 1,
      command_used: '/fluent-vocab',
      skills_practiced: ['vocabulary'],
      skill_scores: {},
      new_vocabulary: [
        {
          item_id: `custom_sm2_${slug}_${Date.now() % 1000}`,
          item_type: 'vocabulary',
          content: newCardKo.trim(),
          answer: newCardEn.trim(),
          category: 'custom_expression',
          difficulty: fluent.learner.currentLevel,
          initial_quality: 3,
          priority: 'high',
        },
      ],
    });
    setNewCardKo('');
    setNewCardEn('');
    setAddCardOpen(false);
    onToast('➕ 새 표현이 SM-2 간격 반복 단어장에 등록되었어요!', 'success');
  };

  const errorEntries = Object.entries(fluent.errorPatterns).sort(
    (a, b) => (b[1].frequency || 0) - (a[1].frequency || 0)
  );

  const buildWordCountHint = (answer: string) => {
    const words = answer.split(/\s+/).filter(Boolean);
    if (!words.length) return '';
    const firstTwo = words.slice(0, Math.min(2, words.length)).join(' ');
    return `총 ${words.length}단어 · 시작 표현: "${firstTwo} ..."`;
  };

  return (
    <section className="space-y-5 animate-fade-in">
      <div className="studio-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-extrabold text-espresso">
                🧠 Fluent 영어교육 하네스 — SM-2 간격 반복 & 6종 DB 센터
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${
                  fluent.bridgeMode === 'python-6db'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {fluent.bridgeMode === 'python-6db'
                  ? '🟢 Antigravity Python 6-DB 실시간 동기화됨'
                  : '📱 하이브리드 로컬 SM-2 엔진 활성'}
              </span>
            </div>
            <p className="text-xs text-cocoa mt-1">
              섀도잉·유튜브·롤플레잉에서 놓친 단어와 교정 표현이 이곳에 모이며, Antigravity 채팅의{' '}
              <code className="px-1.5 py-0.5 rounded bg-oat font-mono text-[11px]">
                /fluent-review
              </code>{' '}
              ·{' '}
              <code className="px-1.5 py-0.5 rounded bg-oat font-mono text-[11px]">
                /fluent-progress
              </code>
              와 동일한 6종 DB를 공유합니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAddCardOpen((v) => !v)}
              className="px-3 py-2 rounded-2xl bg-white hover:bg-orange-50 border border-orange-200 text-xs font-extrabold text-orange-700 transition"
            >
              ➕ 암기 카드 추가
            </button>
            <button
              type="button"
              onClick={() => setEditProfileOpen((v) => !v)}
              className="px-3.5 py-2 rounded-2xl bg-oat hover:bg-peach border border-orange-200 text-xs font-extrabold text-espresso transition"
            >
              👤 프로필 {editProfileOpen ? '접기' : '설정'}
            </button>
          </div>
        </div>

        {/* 오늘의 일일 학습 목표 달성 바 */}
        <div className="rounded-2xl bg-cream border border-orange-200/70 px-4 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-espresso">
              🌱 {fluent.learner.name}님의 오늘 학습 목표 달성률 ({todayMinutes}분 / 목표{' '}
              {fluent.learner.dailyGoalMinutes}분)
            </span>
            <span className="text-orange-700 font-extrabold">{goalPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-oat overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-orange-400 via-amber-400 to-emerald-500 transition-all duration-500"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>

        {addCardOpen && (
          <div className="rounded-2xl bg-cream border border-orange-200 p-4 space-y-2.5 animate-fade-in">
            <h3 className="text-xs font-extrabold text-espresso">
              ➕ 나만의 SM-2 영어 표현 카드 등록
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={newCardKo}
                onChange={(e) => setNewCardKo(e.target.value)}
                placeholder="한국어 뜻/상황 (예: 이 안건은 나중에 다시 논의하죠)"
                className="px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs text-espresso"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCardEn}
                  onChange={(e) => setNewCardEn(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleAddCustomSm2Card();
                  }}
                  placeholder="영어 정답 문장 (예: Let's circle back on this later.)"
                  className="flex-1 px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs text-espresso"
                />
                <button
                  type="button"
                  onClick={() => void handleAddCustomSm2Card()}
                  className="px-3.5 py-2 rounded-xl bg-espresso text-white text-xs font-extrabold whitespace-nowrap"
                >
                  등록 ✓
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
            <p className="text-[11px] font-bold text-cocoa">연속 학습 스트릭</p>
            <p className="text-2xl font-extrabold text-orange-600 mt-1">
              🔥 {fluent.streakDays}일
            </p>
          </div>
          <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
            <p className="text-[11px] font-bold text-cocoa">오늘 SM-2 복습 대기</p>
            <p className="text-2xl font-extrabold text-rose-600 mt-1">
              {fluent.dueReviewsCount}개
            </p>
          </div>
          <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
            <p className="text-[11px] font-bold text-cocoa">누적 정답률</p>
            <p className="text-2xl font-extrabold text-emerald-600 mt-1">
              {fluent.overallAccuracy}%
            </p>
          </div>
          <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
            <p className="text-[11px] font-bold text-cocoa">현재 → 목표 CEFR</p>
            <p className="text-2xl font-extrabold text-espresso mt-1">
              {fluent.learner.currentLevel} → {fluent.learner.targetLevel}
            </p>
          </div>
        </div>

        {editProfileOpen && (
          <div className="rounded-2xl bg-cream border border-orange-200 p-4 space-y-3 animate-fade-in">
            <h3 className="text-xs font-extrabold text-espresso">
              🎯 Fluent 개인 맞춤 학습 프로필 설정 (`learner-profile.json` 동기화)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-cocoa mb-1">이름</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs font-semibold text-espresso"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-cocoa mb-1">현재 레벨</label>
                <select
                  value={currentLevel}
                  onChange={(e) => setCurrentLevel(e.target.value as CefrLevel)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs font-bold text-espresso"
                >
                  {CEFR_LEVELS.map((lv) => (
                    <option key={lv} value={lv}>
                      {lv}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-cocoa mb-1">목표 레벨</label>
                <select
                  value={targetLevel}
                  onChange={(e) => setTargetLevel(e.target.value as CefrLevel)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs font-bold text-espresso"
                >
                  {CEFR_LEVELS.map((lv) => (
                    <option key={lv} value={lv}>
                      {lv}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-cocoa mb-1">일일 목표(분)</label>
                <select
                  value={dailyMinutes}
                  onChange={(e) => setDailyMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs font-bold text-espresso"
                >
                  {[10, 15, 20, 30, 60].map((m) => (
                    <option key={m} value={m}>
                      하루 {m}분
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-cocoa mb-1">핵심 목표</label>
                <select
                  value={motivation}
                  onChange={(e) => setMotivation(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-orange-200 text-xs font-bold text-espresso"
                >
                  <option value="speaking_fluency">일상·실전 회화 유창성</option>
                  <option value="business_english">비즈니스 미팅·이메일</option>
                  <option value="exam_opic_ielts">OPIc / TOEIC S&W / IELTS</option>
                  <option value="travel">해외여행·체류</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={async () => {
                  await onSaveProfile({
                    name: name.trim() || 'Learner',
                    currentLevel,
                    targetLevel,
                    dailyGoalMinutes: dailyMinutes,
                    motivation,
                  });
                  setEditProfileOpen(false);
                  onToast('✅ Fluent 6종 DB 학습 프로필이 저장되었어요!', 'success');
                }}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs font-extrabold shadow-sm transition"
              >
                💾 프로필 저장 & 6종 DB 반영
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* 좌측(7칸): SM-2 간격 반복 훈련 + 친절 힌트 */}
        <div className="lg:col-span-7 space-y-4">
          <div className="studio-card rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-extrabold text-espresso">
                🔄 오늘의 SM-2 액티브 리콜 훈련
              </h3>
              <span className="px-2.5 py-1 rounded-full bg-orange-100 text-orange-800 text-xs font-extrabold">
                남은 복습 {fluent.dueItems.length}개 / 총 {fluent.allSrItemsCount}개 추적
              </span>
            </div>

            {!dueItem ? (
              <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-6 text-center space-y-2">
                <p className="text-2xl">🎉</p>
                <p className="text-sm font-extrabold text-emerald-900">
                  오늘 복습할 SM-2 항목을 모두 마쳤어요!
                </p>
                <p className="text-xs text-emerald-800">
                  섀도잉·유튜브·롤플레잉 탭에서 새로운 문장을 연습하거나 위 [➕ 암기 카드 추가]로 나만의 표현을 등록해 보세요.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-2xl bg-gradient-to-br from-cream to-orange-50/70 border border-orange-200/80 p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="px-2 py-0.5 rounded-lg bg-white border border-orange-200 font-bold text-orange-700">
                      {dueItem.type} · {dueItem.difficulty || fluent.learner.currentLevel}
                    </span>
                    <span className="font-bold text-cocoa">
                      간격: {dueItem.interval_days}일 · EF {dueItem.easiness_factor} ·{' '}
                      {renderStars(dueItem.mastery_level)}
                    </span>
                  </div>

                  <p className="text-sm font-extrabold text-cocoa pt-1">
                    🔒 먼저 영어로 어떻게 말할지 떠올려 보세요:
                  </p>
                  <p className="text-xl sm:text-2xl font-extrabold text-espresso leading-relaxed">
                    {dueItem.content}
                  </p>

                  {/* 막힐 때 좌절하지 않도록 돕는 2단계 스캐폴딩 힌트! */}
                  {!isAnswerRevealed && (
                    <div className="flex flex-wrap items-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => setShowTextHint((v) => !v)}
                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-50 border border-orange-300 text-xs font-extrabold text-amber-900 transition"
                      >
                        💡 단어 수·첫 단어 힌트
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const firstChunk =
                            buildNaturalMeaningChunks(dueItem.answer)[0] || dueItem.answer;
                          void speakStudioText(firstChunk, {
                            voiceName: TUTORS[tutorId].voiceName,
                            rate: 0.9,
                            mode: ttsMode,
                          });
                        }}
                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-orange-50 border border-orange-300 text-xs font-extrabold text-orange-800 transition"
                      >
                        🔊 앞부분 발음 힌트 듣기
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLocalScore(2);
                          setRevealed(true);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-oat hover:bg-peach border border-orange-200 text-xs font-extrabold text-espresso transition"
                      >
                        👀 잘 모르겠어요 (정답 보기)
                      </button>
                    </div>
                  )}

                  {showTextHint && !isAnswerRevealed && (
                    <p className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 animate-fade-in">
                      💡 힌트: {buildWordCountHint(dueItem.answer)}
                    </p>
                  )}
                </div>

                {!isAnswerRevealed ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void stt.toggleRecording('sm2', dueItem.answer)}
                      className={`px-4 py-3 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 text-white text-xs font-extrabold shadow-warm inline-flex items-center justify-center gap-1.5 transition ${
                        isSm2Rec ? 'recording-ring' : ''
                      }`}
                    >
                      <span>🎙️</span>
                      <span>{isSm2Rec ? '듣는 중...' : '음성으로 인출하기'}</span>
                    </button>
                    <input
                      type="text"
                      value={answerInput}
                      onChange={(e) => setAnswerInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleCheckRecall();
                      }}
                      placeholder="영어로 직접 입력 후 엔터..."
                      className="flex-1 px-4 py-3 rounded-2xl bg-cream border border-orange-200 text-sm text-espresso focus:outline-none focus:ring-2 focus:ring-orange-300"
                    />
                    <button
                      type="button"
                      onClick={handleCheckRecall}
                      className="px-4 py-3 rounded-2xl bg-espresso hover:bg-cocoa text-white text-xs font-extrabold transition whitespace-nowrap"
                    >
                      정답 확인 ✓
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white border-2 border-orange-200 p-4 space-y-3 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-emerald-800">
                        ✅ 원어민 목표 문장 & 내 답변 비교
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void speakStudioText(dueItem.answer, {
                            voiceName: TUTORS[tutorId].voiceName,
                            rate: 1.0,
                            mode: ttsMode,
                          })
                        }
                        className="px-2.5 py-1 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-xs font-extrabold text-orange-700"
                      >
                        🔊 원어민 발음 듣기
                      </button>
                    </div>

                    <WordHighlightText
                      targetSentence={dueItem.answer}
                      spokenText={effectiveSpoken || answerInput}
                      className="text-base sm:text-lg font-extrabold text-espresso"
                    />

                    {(effectiveSpoken || answerInput) && (
                      <p className="text-xs text-cocoa">
                        내 답변:{' '}
                        <strong className="text-espresso">
                          &ldquo;{effectiveSpoken || answerInput}&rdquo;
                        </strong>{' '}
                        · 매칭 점수: <strong>{scoreOut10}/10</strong> (SM-2 Quality {sm2Quality})
                      </p>
                    )}

                    <div className="pt-2 border-t border-orange-100 space-y-2">
                      <p className="text-[11px] font-bold text-cocoa">
                        체감 난이도를 누르면 SM-2 알고리즘이 다음 복습일을 예약합니다:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <button
                          type="button"
                          onClick={() => void handleCommitSm2Review(1)}
                          className="py-3.5 px-3 rounded-xl bg-rose-50 hover:bg-rose-100 border-2 border-rose-200 text-sm font-extrabold text-rose-900 transition"
                        >
                          🔴 어려웠음 (내일 복습)
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCommitSm2Review(3)}
                          className="py-3.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 border-2 border-amber-200 text-sm font-extrabold text-amber-950 transition"
                        >
                          🟡 적당함 ({calculateSm2(dueItem, 3).interval_days}일 후)
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCommitSm2Review(5)}
                          className="py-3.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border-2 border-emerald-200 text-sm font-extrabold text-emerald-900 transition"
                        >
                          🟢 완벽 인출! ({calculateSm2(dueItem, 5).interval_days}일 후)
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* 우측(5칸): 영역별 별점 & 집중 교정 오답 노트 */}
        <div className="lg:col-span-5 space-y-4">
          <div className="studio-card rounded-3xl p-5 space-y-3.5">
            <h3 className="text-sm font-extrabold text-espresso">
              ⭐ 영역별 숙련도 (`mastery-db.json`)
            </h3>
            <div className="space-y-2.5">
              {[
                { key: 'speaking', label: '🗣️ Speaking · 섀도잉' },
                { key: 'listening', label: '🎧 Listening · 유튜브' },
                { key: 'vocabulary', label: '📚 Vocabulary · SM-2' },
                { key: 'writing', label: '✍️ Writing · 영작' },
              ].map(({ key, label }) => {
                const info = fluent.skillsMastery[key];
                const lv = info?.mastery_level || 0;
                const acc = Math.round((info?.avg_accuracy || 0) * 100);
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-2xl bg-cream border border-orange-100 px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-xs font-extrabold text-espresso">{label}</p>
                      <p className="text-[11px] text-cocoa">
                        {info?.practice_count
                          ? `${info.practice_count}문항 · 평균 ${acc}%`
                          : '아직 연습 기록 없음'}
                      </p>
                    </div>
                    <span className="text-xs font-bold">{renderStars(lv)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="studio-card rounded-3xl p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-espresso">
              🎯 집중 교정 오답 노트 (`mistakes-db.json`)
            </h3>
            {errorEntries.length === 0 ? (
              <p className="text-xs text-cocoa bg-cream rounded-2xl p-3.5 border border-orange-100">
                아직 누적된 오답 패턴이 없어요! 섀도잉이나 롤플레잉을 진행하면 취약한 발음·전치사·관사 패턴이 자동 정리됩니다.
              </p>
            ) : (
              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {errorEntries.slice(0, 6).map(([pid, pat]) => {
                  const lastEx = pat.examples?.[pat.examples.length - 1];
                  const emoji =
                    pat.severity === 'critical'
                      ? '🔴'
                      : pat.severity === 'moderate'
                      ? '🟡'
                      : '🟢';
                  return (
                    <div
                      key={pid}
                      className="rounded-2xl bg-cream border border-orange-200/70 p-3 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-espresso">
                          {emoji} {pat.category}
                        </span>
                        <span className="text-[11px] font-bold text-orange-700">
                          누적 {pat.frequency}회
                        </span>
                      </div>
                      {lastEx && (
                        <p className="text-cocoa">
                          <span className="line-through text-rose-700 mr-1">
                            {lastEx.incorrect}
                          </span>
                          → <strong className="text-emerald-800">{lastEx.correct}</strong>
                        </p>
                      )}
                      {pat.notes && <p className="text-[11px] text-cocoa/80">{pat.notes}</p>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
