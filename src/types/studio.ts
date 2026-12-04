/**
 * Anti-Gravity Calm Editorial v5 × Fluent 통합 타입 정의 (src/types/studio.ts)
 *
 * [실생활 비유]
 * 앱 전체 부품들이 서로 데이터를 주고받을 때 아귀가 딱 맞도록 정해둔 '표준 규격 설계도'입니다.
 */

export type MainTabId = 'shadow' | 'youtube' | 'roleplay' | 'harness';
export type TutorId = 'maya' | 'liam' | 'victoria';
export type TtsMode = 'hd' | 'fast';
export type SttEngineMode = 'wav' | 'webspeech';
export type RecordingContext = 'shadow' | 'youtube' | 'roleplay' | 'sm2';
export type YoutubePlayerMode = 'nocookie' | 'standard' | 'popup' | 'local';
export type WordMatchStatus = 'exact' | 'similar' | 'missed';
export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type ErrorSeverity = 'critical' | 'moderate' | 'minor';
export type ErrorCategory =
  | 'grammar'
  | 'articles'
  | 'prepositions'
  | 'formal_informal'
  | 'vocabulary'
  | 'pronunciation'
  | 'spelling'
  | 'missing';

export interface TutorPersona {
  id: TutorId;
  name: string;
  shortName: string;
  styleBadge: string;
  voiceName: 'Zephyr' | 'Puck' | 'Kore';
  greeting: string;
  desc: string;
  systemTone: string;
  /** gemini-3.1-flash-lite-image 반실사 3D 에디토리얼 초상화 프롬프트 */
  portraitPrompt: string;
  /** 기본 번들 고해상도 반실사 초상화 경로 (/tutors/*.jpg) */
  defaultPortraitUrl: string;
  /** 오프라인/로딩 실패 시 노출되는 고품질 SVG 일러스트 폴백 */
  avatarSvg: string;
}

export interface ShadowSentence {
  en: string;
  ko: string;
  chunks: string[];
  tip: string;
  cefr?: CefrLevel;
}

export interface ShadowDeck {
  id: string;
  title: string;
  sentences: ShadowSentence[];
}

export interface WordMatchToken {
  raw: string;
  clean: string;
  status: WordMatchStatus;
}

export interface SentenceMatchResult {
  results: WordMatchToken[];
  accuracy: number;
  exactCount: number;
  similarCount: number;
  missedCount: number;
}

export interface ShadowEvaluation {
  transcript: string;
  accuracy: number;
  fluency: number;
  comment: string;
  tips: string[];
  matchTokens: WordMatchToken[];
}

export interface YoutubeSegment extends ShadowSentence {
  startSec: number;
  endSec: number;
}

export interface YoutubePreset {
  url: string;
  videoId: string;
  title: string;
  channel: string;
  segments: YoutubeSegment[];
}

export interface YoutubeSegmentResult {
  transcript: string;
  accuracy: number;
  fluency: number;
  comment: string;
  tips: string[];
}

export interface YoutubeComprehensiveReport {
  grade: 'S' | 'A+' | 'A' | 'B+' | 'B' | 'C+';
  avgAcc: number;
  avgFlu: number;
  completionRate: number;
  absorption: number;
  summary: string;
  weaknesses: string[];
  nextPlan: string[];
}

export interface RoleplayScenario {
  id: string;
  badge: string;
  title: string;
  cefr: CefrLevel;
  opening: string;
  hints: string[];
}

export interface RoleplayCorrection {
  better: string;
  reason: string;
  category: ErrorCategory;
  severity: ErrorSeverity;
}

export interface RoleplayMessage {
  id: string;
  role: 'ai' | 'user';
  text: string;
  ko?: string;
  correction?: RoleplayCorrection | null;
}

// --- Fluent 영어교육 하네스 6종 DB 연동 타입 ---
export interface FluentSrItem {
  id: string;
  type: 'vocabulary' | 'error_pattern' | 'grammar_rule' | 'shadowing_sentence';
  content: string;
  answer: string;
  category: string;
  difficulty: string;
  created_date: string;
  due_date: string;
  interval_days: number;
  repetitions: number;
  easiness_factor: number;
  consecutive_correct: number;
  consecutive_incorrect: number;
  last_reviewed: string;
  last_quality: number;
  mastery_level: number;
  total_reviews: number;
  priority: 'critical' | 'high' | 'medium' | 'low';
}

export interface FluentMistakePattern {
  category: string;
  subcategory?: string;
  description?: string;
  severity: ErrorSeverity;
  frequency: number;
  mastery_level: number;
  last_seen: string;
  next_review: string;
  examples: Array<{
    incorrect: string;
    correct: string;
    context: string;
    date: string;
  }>;
  notes?: string;
}

export interface FluentSkillMastery {
  mastery_level: number;
  confidence_score: number;
  total_practice_time: number;
  last_practiced: string | null;
  practice_count: number;
  avg_accuracy: number;
}

export interface FluentSnapshot {
  bridgeMode: 'python-6db' | 'hybrid-local';
  initialized: boolean;
  learner: {
    name: string;
    nativeLanguage: string;
    targetLanguage: string;
    currentLevel: CefrLevel;
    targetLevel: CefrLevel;
    dailyGoalMinutes: number;
    motivation: string;
  };
  streakDays: number;
  totalSessions: number;
  totalStudyMinutes: number;
  overallAccuracy: number;
  totalExercises: number;
  dueReviewsCount: number;
  dueItems: FluentSrItem[];
  allSrItemsCount: number;
  skillsMastery: Record<string, FluentSkillMastery>;
  errorPatterns: Record<string, FluentMistakePattern>;
  recentSessions: Array<{
    session_id: string;
    date: string;
    command_used: string;
    skills_practiced: string[];
    exercises_completed: number;
    accuracy: number;
    duration_minutes: number;
  }>;
  nextSessionId: string;
  dataDir?: string;
}

export interface FluentSessionPayload {
  session_id?: string;
  date?: string;
  duration_minutes: number;
  command_used: string;
  skills_practiced: string[];
  skill_scores: Record<string, { exercises: number; correct: number; time_minutes: number }>;
  errors?: Array<{
    pattern_id: string;
    category: string;
    subcategory?: string;
    your_answer: string;
    correct_answer: string;
    context: string;
    severity: ErrorSeverity;
    notes?: string;
  }>;
  new_vocabulary?: Array<{
    item_id: string;
    item_type?: string;
    content: string;
    answer: string;
    category: string;
    difficulty: string;
    initial_quality: number;
    priority?: 'high' | 'medium' | 'low';
  }>;
  review_results?: Array<{
    item_id: string;
    quality: number;
    score?: number;
  }>;
  topics_covered?: string[];
  breakthroughs?: string[];
  focus_next_session?: string[];
  session_notes?: string;
  milestones?: string[];
}
