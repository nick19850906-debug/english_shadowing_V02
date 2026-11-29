/**
 * Fluent 영어교육 하네스 하이브리드 6종 DB 연동 서비스 (src/services/fluentHarnessService.ts)
 *
 * [실생활 비유]
 * 어학원의 '온·오프라인 겸용 스마트 출석부 & SM-2 복습 스케줄러'입니다!
 * - PC 로컬(Vite 개발/프리뷰 서버)에서 실행 중일 때는 `/api/fluent/*` 브리지를 통해
 *   우리가 컨버전한 파이썬 Fluent 하네스(`read-db.py`, `update-db.py`)의 실제 6종 JSON 파일과
 *   실시간으로 동기화됩니다!
 * - 모바일 PWA나 Netlify 정적 클라우드 환경에서는 내장된 동일한 SM-2 엔진이
 *   `localStorage`에서 100% 끊김 없이 동작합니다.
 */
import { FLUENT_LOCAL_DB_KEY } from '../constants/studioData';
import type {
  CefrLevel,
  FluentMistakePattern,
  FluentSessionPayload,
  FluentSkillMastery,
  FluentSnapshot,
  FluentSrItem,
} from '../types/studio';

// [1구역: 순수 TypeScript SM-2(SuperMemo 2) 간격 반복 알고리즘 — Python update-db.py 와 100% 동일 수식]
export function calculateSm2(
  item: Pick<FluentSrItem, 'easiness_factor' | 'interval_days' | 'repetitions'>,
  quality: number
): { easiness_factor: number; interval_days: number; repetitions: number } {
  let ef = item.easiness_factor ?? 2.5;
  let interval = item.interval_days ?? 1;
  let reps = item.repetitions ?? 0;

  if (quality >= 3) {
    if (reps === 0) interval = 1;
    else if (reps === 1) interval = 6;
    else interval = Math.ceil(interval * ef);
    reps += 1;
  } else {
    reps = 0;
    interval = 1;
  }

  ef = ef + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  ef = Math.max(1.3, Math.round(ef * 100) / 100);

  return { easiness_factor: ef, interval_days: interval, repetitions: reps };
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDaysStr(baseDate: string, days: number): string {
  const d = new Date(`${baseDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// [2구역: 오프라인/클라우드 하이브리드 로컬 6-DB 스토어]
interface LocalFluentStore {
  learner: FluentSnapshot['learner'];
  lastUpdated: string;
  streakDays: number;
  totalSessions: number;
  totalStudyMinutes: number;
  totalExercises: number;
  totalCorrect: number;
  skillsMastery: Record<string, FluentSkillMastery>;
  errorPatterns: Record<string, FluentMistakePattern>;
  srItems: Record<string, FluentSrItem>;
  recentSessions: FluentSnapshot['recentSessions'];
}

function defaultLocalStore(): LocalFluentStore {
  const today = todayStr();
  return {
    learner: {
      name: 'Learner',
      nativeLanguage: 'Korean',
      targetLanguage: 'English',
      currentLevel: 'B1',
      targetLevel: 'C1',
      dailyGoalMinutes: 20,
      motivation: 'speaking_fluency',
    },
    lastUpdated: '',
    streakDays: 0,
    totalSessions: 0,
    totalStudyMinutes: 0,
    totalExercises: 0,
    totalCorrect: 0,
    skillsMastery: {
      speaking: { mastery_level: 0, confidence_score: 0, total_practice_time: 0, last_practiced: null, practice_count: 0, avg_accuracy: 0 },
      listening: { mastery_level: 0, confidence_score: 0, total_practice_time: 0, last_practiced: null, practice_count: 0, avg_accuracy: 0 },
      vocabulary: { mastery_level: 0, confidence_score: 0, total_practice_time: 0, last_practiced: null, practice_count: 0, avg_accuracy: 0 },
      writing: { mastery_level: 0, confidence_score: 0, total_practice_time: 0, last_practiced: null, practice_count: 0, avg_accuracy: 0 },
    },
    errorPatterns: {},
    srItems: {
      vocab_catch_up: {
        id: 'vocab_catch_up',
        type: 'vocabulary',
        content: '오래전부터 너랑 꼭 근황 토크하고 싶었어.',
        answer: "I've been meaning to catch up with you for ages.",
        category: 'daily_smalltalk',
        difficulty: 'B1',
        created_date: today,
        due_date: today,
        interval_days: 1,
        repetitions: 0,
        easiness_factor: 2.5,
        consecutive_correct: 0,
        consecutive_incorrect: 0,
        last_reviewed: today,
        last_quality: 3,
        mastery_level: 1,
        total_reviews: 0,
        priority: 'high',
      },
      vocab_same_page: {
        id: 'vocab_same_page',
        type: 'vocabulary',
        content: '다음 단계로 가기 전에 우리 모두 같은 방향을 보고 있는지 확인하죠.',
        answer: "Let's make sure we're all on the same page before moving forward.",
        category: 'business_meeting',
        difficulty: 'B2',
        created_date: today,
        due_date: today,
        interval_days: 1,
        repetitions: 0,
        easiness_factor: 2.5,
        consecutive_correct: 0,
        consecutive_incorrect: 0,
        last_reviewed: today,
        last_quality: 3,
        mastery_level: 1,
        total_reviews: 0,
        priority: 'medium',
      },
    },
    recentSessions: [],
  };
}

function loadLocalStore(): LocalFluentStore {
  try {
    const raw = localStorage.getItem(FLUENT_LOCAL_DB_KEY);
    if (!raw) return defaultLocalStore();
    return { ...defaultLocalStore(), ...JSON.parse(raw) };
  } catch {
    return defaultLocalStore();
  }
}

function saveLocalStore(store: LocalFluentStore): void {
  try {
    localStorage.setItem(FLUENT_LOCAL_DB_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

function snapshotFromLocalStore(store: LocalFluentStore): FluentSnapshot {
  const today = todayStr();
  const itemsList = Object.values(store.srItems);
  const dueItems = itemsList
    .filter((it) => !it.due_date || it.due_date <= today)
    .sort((a, b) => {
      const order = { critical: 0, high: 1, medium: 2, low: 3 };
      return (order[a.priority] ?? 2) - (order[b.priority] ?? 2);
    });

  const overallAccuracy =
    store.totalExercises > 0
      ? Math.round((store.totalCorrect / store.totalExercises) * 100)
      : 0;

  return {
    bridgeMode: 'hybrid-local',
    initialized: true,
    learner: store.learner,
    streakDays: store.streakDays,
    totalSessions: store.totalSessions,
    totalStudyMinutes: store.totalStudyMinutes,
    overallAccuracy,
    totalExercises: store.totalExercises,
    dueReviewsCount: dueItems.length,
    dueItems,
    allSrItemsCount: itemsList.length,
    skillsMastery: store.skillsMastery,
    errorPatterns: store.errorPatterns,
    recentSessions: store.recentSessions.slice(-8).reverse(),
    nextSessionId: `session-${String(store.totalSessions + 1).padStart(3, '0')}`,
  };
}

// [3구역: Python 6-DB 응답(read-db.py)을 프론트엔드 표준 스냅샷으로 매핑]
function mapPythonDbToSnapshot(apiData: Record<string, any>): FluentSnapshot {
  const dbs = apiData.databases || {};
  const computed = apiData.computed || {};
  const profile = dbs.learner_profile || {};
  const learner = profile.learner || {};
  const progress = dbs.progress_db || {};
  const stats = progress.overall_stats || {};
  const mastery = dbs.mastery_db || {};
  const mistakes = dbs.mistakes_db || {};
  const sr = dbs.spaced_repetition || {};
  const log = dbs.session_log || {};

  const itemsMap: Record<string, FluentSrItem> = sr.items || {};
  const today = computed.today || todayStr();
  const dueItems = Object.values(itemsMap)
    .filter((it) => it && (!it.due_date || it.due_date <= today))
    .sort((a, b) => {
      const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
      return (order[a.priority] ?? 2) - (order[b.priority] ?? 2);
    });

  return {
    bridgeMode: 'python-6db',
    initialized: Boolean(apiData.initialized),
    learner: {
      name: learner.name || 'Studio Learner',
      nativeLanguage: learner.native_language || 'Korean',
      targetLanguage: learner.target_language || 'English',
      currentLevel: (learner.current_level as CefrLevel) || 'B1',
      targetLevel: (learner.target_level as CefrLevel) || 'C1',
      dailyGoalMinutes: Number(learner.daily_goal_minutes) || 20,
      motivation: learner.motivation || 'speaking_fluency',
    },
    streakDays: Number(profile.current_streak_days) || 0,
    totalSessions: Number(stats.total_sessions ?? profile.total_sessions) || 0,
    totalStudyMinutes: Number(stats.total_study_minutes ?? profile.total_study_minutes) || 0,
    overallAccuracy: Math.round((Number(stats.accuracy_rate) || 0) * 100),
    totalExercises: Number(stats.total_exercises) || 0,
    dueReviewsCount: dueItems.length,
    dueItems,
    allSrItemsCount: Object.keys(itemsMap).length,
    skillsMastery: mastery.skills || {},
    errorPatterns: mistakes.error_patterns || {},
    recentSessions: Array.isArray(log.sessions) ? [...log.sessions].slice(-8).reverse() : [],
    nextSessionId: computed.next_session_id || 'session-001',
    dataDir: computed.data_dir,
  };
}

// [4구역: 공개 API — 조회 / 프로필 설정 / 세션 원자적 기록]
export async function loadFluentSnapshot(): Promise<FluentSnapshot> {
  try {
    const res = await fetch('/api/fluent/db', { method: 'GET' });
    if (res.ok) {
      const data = await res.json();
      if (data?.connected) {
        return mapPythonDbToSnapshot(data);
      }
    }
  } catch {
    // 정적 호스팅/오프라인 시 하이브리드 로컬 스토어 사용
  }
  return snapshotFromLocalStore(loadLocalStore());
}

export async function saveFluentProfileSetup(params: {
  name: string;
  currentLevel: CefrLevel;
  targetLevel: CefrLevel;
  dailyGoalMinutes: number;
  motivation: string;
}): Promise<FluentSnapshot> {
  try {
    const res = await fetch('/api/fluent/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...params,
        targetLanguage: 'English',
        nativeLanguage: 'Korean',
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.connected) return mapPythonDbToSnapshot(data);
    }
  } catch {
    // fallback below
  }

  const store = loadLocalStore();
  store.learner = {
    ...store.learner,
    ...params,
    targetLanguage: 'English',
    nativeLanguage: 'Korean',
  };
  saveLocalStore(store);
  return snapshotFromLocalStore(store);
}

export async function recordFluentSession(
  payload: FluentSessionPayload
): Promise<FluentSnapshot> {
  // 1) Python 6-DB 브리지가 연결되어 있으면 실제 update-db.py --file 실행!
  try {
    const res = await fetch('/api/fluent/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.connected) {
        return mapPythonDbToSnapshot(data);
      }
    }
  } catch {
    // 정적/오프라인 폴백으로 진행
  }

  // 2) 오프라인/클라우드 하이브리드 로컬 SM-2 반영
  const store = loadLocalStore();
  const today = payload.date || todayStr();
  const yesterday = addDaysStr(today, -1);

  if (store.lastUpdated === today) {
    // 같은 날 재학습 시 스트릭 유지
  } else if (store.lastUpdated === yesterday) {
    store.streakDays += 1;
  } else {
    store.streakDays = Math.max(1, store.streakDays);
  }
  store.lastUpdated = today;
  store.totalSessions += 1;
  store.totalStudyMinutes += payload.duration_minutes || 1;

  let sessionEx = 0;
  let sessionCor = 0;
  for (const [skill, sc] of Object.entries(payload.skill_scores || {})) {
    sessionEx += sc.exercises || 0;
    sessionCor += sc.correct || 0;
    const prev = store.skillsMastery[skill] || {
      mastery_level: 0,
      confidence_score: 0,
      total_practice_time: 0,
      last_practiced: null,
      practice_count: 0,
      avg_accuracy: 0,
    };
    const nextCount = prev.practice_count + (sc.exercises || 0);
    const prevCor = prev.avg_accuracy * prev.practice_count;
    const avgAcc = nextCount > 0 ? (prevCor + (sc.correct || 0)) / nextCount : prev.avg_accuracy;
    const level =
      avgAcc >= 0.9 && nextCount >= 12
        ? 5
        : avgAcc >= 0.8 && nextCount >= 6
        ? 4
        : avgAcc >= 0.65 && nextCount >= 3
        ? 3
        : avgAcc >= 0.45
        ? 2
        : 1;
    store.skillsMastery[skill] = {
      mastery_level: Math.max(prev.mastery_level, level),
      confidence_score: Math.round(avgAcc * 1000) / 1000,
      total_practice_time: prev.total_practice_time + (sc.time_minutes || 1),
      last_practiced: today,
      practice_count: nextCount,
      avg_accuracy: Math.round(avgAcc * 1000) / 1000,
    };
  }

  store.totalExercises += sessionEx;
  store.totalCorrect += sessionCor;

  // SM-2 기존 항목 복습 반영
  for (const rev of payload.review_results || []) {
    const existing = store.srItems[rev.item_id];
    if (existing) {
      const next = calculateSm2(existing, rev.quality);
      existing.easiness_factor = next.easiness_factor;
      existing.interval_days = next.interval_days;
      existing.repetitions = next.repetitions;
      existing.due_date = addDaysStr(today, next.interval_days);
      existing.last_reviewed = today;
      existing.last_quality = rev.quality;
      existing.total_reviews += 1;
      if (rev.quality >= 4) {
        existing.mastery_level = Math.min(5, existing.mastery_level + 1);
        existing.priority = existing.mastery_level >= 3 ? 'low' : 'medium';
      } else if (rev.quality < 3) {
        existing.priority = 'high';
      }
    }
  }

  // 신규 어휘/섀도잉 문장 SM-2 큐 추가
  for (const voc of payload.new_vocabulary || []) {
    if (!store.srItems[voc.item_id]) {
      store.srItems[voc.item_id] = {
        id: voc.item_id,
        type: 'vocabulary',
        content: voc.content,
        answer: voc.answer,
        category: voc.category,
        difficulty: voc.difficulty || store.learner.currentLevel,
        created_date: today,
        due_date: addDaysStr(today, 1),
        interval_days: 1,
        repetitions: 0,
        easiness_factor: 2.5,
        consecutive_correct: 0,
        consecutive_incorrect: 0,
        last_reviewed: today,
        last_quality: voc.initial_quality ?? 3,
        mastery_level: 0,
        total_reviews: 0,
        priority: voc.priority || 'medium',
      };
    }
  }

  // 오답 패턴 누적 및 SM-2 등록
  for (const err of payload.errors || []) {
    const prevPat = store.errorPatterns[err.pattern_id];
    if (prevPat) {
      prevPat.frequency += 1;
      prevPat.last_seen = today;
      prevPat.next_review = addDaysStr(today, 1);
      prevPat.examples = [
        ...prevPat.examples.slice(-4),
        {
          incorrect: err.your_answer,
          correct: err.correct_answer,
          context: err.context,
          date: today,
        },
      ];
    } else {
      store.errorPatterns[err.pattern_id] = {
        category: err.category,
        subcategory: err.subcategory,
        severity: err.severity,
        frequency: 1,
        mastery_level: 0,
        last_seen: today,
        next_review: addDaysStr(today, 1),
        examples: [
          {
            incorrect: err.your_answer,
            correct: err.correct_answer,
            context: err.context,
            date: today,
          },
        ],
        notes: err.notes,
      };
    }

    if (!store.srItems[err.pattern_id]) {
      store.srItems[err.pattern_id] = {
        id: err.pattern_id,
        type: 'error_pattern',
        content: `오답 교정 (${err.category}): "${err.your_answer}"`,
        answer: err.correct_answer,
        category: err.category,
        difficulty: store.learner.currentLevel,
        created_date: today,
        due_date: today, // 당일 즉시 복습 가능하도록 큐 배치!
        interval_days: 1,
        repetitions: 0,
        easiness_factor: 2.5,
        consecutive_correct: 0,
        consecutive_incorrect: 1,
        last_reviewed: today,
        last_quality: 2,
        mastery_level: 0,
        total_reviews: 0,
        priority: err.severity === 'critical' ? 'critical' : 'high',
      };
    }
  }

  const sid = payload.session_id || `session-${String(store.totalSessions).padStart(3, '0')}`;
  store.recentSessions.push({
    session_id: sid,
    date: today,
    command_used: payload.command_used,
    skills_practiced: payload.skills_practiced,
    exercises_completed: sessionEx,
    accuracy: sessionEx > 0 ? Math.round((sessionCor / sessionEx) * 1000) / 1000 : 0,
    duration_minutes: payload.duration_minutes || 1,
  });

  saveLocalStore(store);
  return snapshotFromLocalStore(store);
}
