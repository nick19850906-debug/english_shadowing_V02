/**
 * Gemini API 통합 서비스 (src/services/geminiService.ts)
 *
 * [실생활 비유]
 * 원어민 AI 선생님과 안전하게 통화하는 '보안 직통 전화기'입니다.
 * 1순위: 사용자가 설정 창에 입력한 개인 키 또는 .env의 import.meta.env.VITE_GEMINI_API_KEY 사용
 * 2순위: 클라이언트 키가 비어 있으면 /api/gemini 프록시(Vite 로컬 서버 또는 Netlify Functions)로 자동 중계!
 * 또한 통화가 일시적으로 혼잡할 때(429/5xx) 1초→2초→4초 간격으로 자동 재시도(Exponential Backoff)합니다.
 */
import type {
  ErrorCategory,
  ErrorSeverity,
  ShadowSentence,
  TutorPersona,
  YoutubeSegment,
} from '../types/studio';

let runtimeCustomApiKey = '';

export function setRuntimeCustomApiKey(key: string): void {
  runtimeCustomApiKey = (key || '').trim();
}

export function getEffectiveClientApiKey(): string {
  const envKey = (import.meta.env.VITE_GEMINI_API_KEY || '').trim();
  return runtimeCustomApiKey || envKey;
}

export function hasConfiguredEnvKey(): boolean {
  return Boolean((import.meta.env.VITE_GEMINI_API_KEY || '').trim());
}

// [1구역: 지수 백오프 재시도 및 안전 JSON 파서]
export async function fetchWithBackoff(
  url: string,
  options: RequestInit,
  maxRetries = 2
): Promise<Response> {
  let delay = 900;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, options);
      if (res.ok) return res;
      if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, delay));
        delay *= 2;
        continue;
      }
      return res;
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, delay));
        delay *= 2;
        continue;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Network request failed');
}

export function safeParseJson<T = unknown>(text: string): T | null {
  if (!text) return null;
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        // ignore
      }
    }
    const aStart = cleaned.indexOf('[');
    const aEnd = cleaned.lastIndexOf(']');
    if (aStart !== -1 && aEnd > aStart) {
      try {
        return JSON.parse(cleaned.slice(aStart, aEnd + 1)) as T;
      } catch {
        // ignore
      }
    }
    return null;
  }
}

// [2구역: 저수준 Gemini 모델 호출기 (직접 호출 + /api/gemini 프록시 자동 지원)]
export async function invokeGeminiModel(
  model: string,
  payload: Record<string, unknown>,
  maxRetries = 2
): Promise<Record<string, any>> {
  const clientKey = getEffectiveClientApiKey();

  if (clientKey) {
    const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(clientKey)}`;
    const res = await fetchWithBackoff(
      directUrl,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      maxRetries
    );
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    return (await res.json()) as Record<string, any>;
  }

  // 클라이언트 키가 없을 때는 Vite 미들웨어 또는 Netlify Functions 프록시(/api/gemini) 호출
  const proxyRes = await fetchWithBackoff(
    '/api/gemini',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, payload }),
    },
    1
  );
  if (!proxyRes.ok) throw new Error(`Gemini Proxy HTTP ${proxyRes.status}`);
  return (await proxyRes.json()) as Record<string, any>;
}

export async function callGeminiText(
  prompt: string,
  systemInstruction = '',
  schema: Record<string, unknown> | null = null,
  useSearch = false
): Promise<string> {
  const payload: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
  };
  if (systemInstruction) {
    payload.systemInstruction = { parts: [{ text: systemInstruction }] };
  }
  if (useSearch) {
    payload.tools = [{ google_search: {} }];
  }
  if (schema) {
    payload.generationConfig = {
      responseMimeType: 'application/json',
      responseSchema: schema,
    };
  }
  const data = await invokeGeminiModel('gemini-3-flash-preview', payload);
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

export async function callGeminiAudio(
  base64Audio: string,
  mimeType: string,
  prompt: string,
  schema: Record<string, unknown> | null = null
): Promise<string> {
  const payload: Record<string, unknown> = {
    contents: [
      {
        role: 'user',
        parts: [{ text: prompt }, { inlineData: { mimeType, data: base64Audio } }],
      },
    ],
  };
  if (schema) {
    payload.generationConfig = {
      responseMimeType: 'application/json',
      responseSchema: schema,
    };
  }
  const data = await invokeGeminiModel('gemini-3-flash-preview', payload);
  return data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
}

// [3구역: 고수준 학습 도메인별 AI 호출 함수들]
export async function evaluateSpokenAudioWithGemini(
  base64Audio: string,
  mimeType: string,
  targetSentence: string,
  tutor: TutorPersona
): Promise<{ transcript: string; fluencyScore: number; comment: string; tips: string[] } | null> {
  const schema = {
    type: 'OBJECT',
    properties: {
      transcript: { type: 'STRING' },
      fluencyScore: { type: 'INTEGER' },
      comment: { type: 'STRING' },
      tips: { type: 'ARRAY', items: { type: 'STRING' } },
    },
    required: ['transcript', 'fluencyScore', 'comment', 'tips'],
  };

  const prompt = `You are ${tutor.name} (${tutor.systemTone}).
Listen carefully to this English learner shadowing the target sentence: "${targetSentence}".
1. Transcribe EXACTLY what the learner actually pronounced (do NOT auto-correct missed words).
2. Rate their intonation, stress, linking, and fluency from 0 to 100 (fluencyScore).
3. Write a warm, encouraging 2-sentence feedback in Korean (comment).
4. Give 2 specific, practical pronunciation/linking tips in Korean (tips).`;

  const raw = await callGeminiAudio(base64Audio, mimeType, prompt, schema);
  return safeParseJson(raw);
}

export async function evaluateTranscriptWithGemini(
  targetSentence: string,
  transcript: string,
  accuracy: number,
  tutor: TutorPersona
): Promise<{ fluencyScore: number; comment: string; tips: string[] } | null> {
  const schema = {
    type: 'OBJECT',
    properties: {
      fluencyScore: { type: 'INTEGER' },
      comment: { type: 'STRING' },
      tips: { type: 'ARRAY', items: { type: 'STRING' } },
    },
    required: ['fluencyScore', 'comment', 'tips'],
  };

  const prompt = `You are ${tutor.name} (${tutor.systemTone}).
Target English sentence: "${targetSentence}"
Learner's recognized speech (STT): "${transcript}"
Word accuracy: ${accuracy}%.
Provide:
- fluencyScore (0-100)
- warm Korean feedback (comment, 2 sentences)
- 2 specific Korean pronunciation/linking tips (tips).`;

  const raw = await callGeminiText(prompt, '', schema);
  return safeParseJson(raw);
}

export async function generateCustomDeckWithGemini(
  topic: string,
  cefrLevel = 'B1'
): Promise<{ deckTitle: string; sentences: ShadowSentence[] } | null> {
  const schema = {
    type: 'OBJECT',
    properties: {
      deckTitle: { type: 'STRING' },
      sentences: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            en: { type: 'STRING' },
            ko: { type: 'STRING' },
            chunks: { type: 'ARRAY', items: { type: 'STRING' } },
            tip: { type: 'STRING' },
          },
          required: ['en', 'ko', 'chunks', 'tip'],
        },
      },
    },
    required: ['deckTitle', 'sentences'],
  };

  const prompt = `Create a natural, practical 4-sentence English shadowing deck for the situation: "${topic}" tailored to CEFR ${cefrLevel} (i+1 comprehensible input).
Each sentence should sound like a real native speaker (10-16 words). Provide Korean translation (ko), 3-4 meaning chunks (chunks), and a concise Korean pronunciation/linking tip (tip).`;

  const raw = await callGeminiText(prompt, '', schema);
  return safeParseJson(raw);
}

export async function analyzeYoutubeWithGemini(
  videoId: string,
  metaTitle: string,
  metaChannel: string,
  pastedTranscript: string
): Promise<{ title: string; segments: YoutubeSegment[] } | null> {
  const schema = {
    type: 'OBJECT',
    properties: {
      title: { type: 'STRING' },
      segments: {
        type: 'ARRAY',
        items: {
          type: 'OBJECT',
          properties: {
            startSec: { type: 'INTEGER' },
            endSec: { type: 'INTEGER' },
            en: { type: 'STRING' },
            ko: { type: 'STRING' },
            chunks: { type: 'ARRAY', items: { type: 'STRING' } },
            tip: { type: 'STRING' },
          },
          required: ['startSec', 'endSec', 'en', 'ko', 'chunks', 'tip'],
        },
      },
    },
    required: ['title', 'segments'],
  };

  const prompt = pastedTranscript
    ? `Split this YouTube transcript for "${metaTitle}" into 5-6 natural English shadowing sentences with startSec, endSec, Korean translation (ko), 3-4 meaning chunks (chunks), and concise Korean pronunciation tip (tip).\n\nTranscript:\n${pastedTranscript}`
    : `Analyze the YouTube video "${metaTitle}" by "${metaChannel}" (URL: https://www.youtube.com/watch?v=${videoId}).
Extract or reconstruct 5 key spoken English sentences from this video ideal for shadowing practice.
Provide realistic startSec & endSec timestamps, natural Korean translations (ko), 3-4 meaning chunks (chunks), and concise Korean pronunciation/linking tips (tip).`;

  const raw = await callGeminiText(prompt, '', schema, !pastedTranscript);
  return safeParseJson(raw);
}

export async function generateYoutubeSummaryWithGemini(
  title: string,
  doneCount: number,
  total: number,
  avgAcc: number,
  avgFlu: number,
  attempts: Array<{ target: string; spoken: string; acc: number }>
): Promise<{ summary: string; weaknesses: string[]; nextPlan: string[] } | null> {
  const schema = {
    type: 'OBJECT',
    properties: {
      summary: { type: 'STRING' },
      weaknesses: { type: 'ARRAY', items: { type: 'STRING' } },
      nextPlan: { type: 'ARRAY', items: { type: 'STRING' } },
    },
    required: ['summary', 'weaknesses', 'nextPlan'],
  };

  const prompt = `Write a warm Korean comprehensive shadowing report for the YouTube video "${title}".
Completed ${doneCount}/${total} segments. Avg Accuracy: ${avgAcc}%, Avg Fluency: ${avgFlu}%.
Attempts: ${JSON.stringify(attempts)}
Return:
- summary: 3 encouraging & insightful sentences in Korean
- weaknesses: 2-3 specific recurring pronunciation/linking weak points in Korean
- nextPlan: 3 actionable next training tips & key native expressions from this video in Korean`;

  const raw = await callGeminiText(prompt, '', schema);
  return safeParseJson(raw);
}

export async function sendRoleplayTurnWithGemini(
  scenarioTitle: string,
  historyText: string,
  tutor: TutorPersona,
  cefrLevel = 'B1'
): Promise<{
  reply: string;
  replyKo: string;
  betterExpression: string;
  correctionReasonKo: string;
  errorCategory: ErrorCategory;
  severity: ErrorSeverity;
  nextHints: string[];
} | null> {
  const schema = {
    type: 'OBJECT',
    properties: {
      reply: { type: 'STRING' },
      replyKo: { type: 'STRING' },
      betterExpression: { type: 'STRING' },
      correctionReasonKo: { type: 'STRING' },
      errorCategory: {
        type: 'STRING',
        enum: ['grammar', 'articles', 'prepositions', 'formal_informal', 'vocabulary', 'missing'],
      },
      severity: {
        type: 'STRING',
        enum: ['critical', 'moderate', 'minor'],
      },
      nextHints: { type: 'ARRAY', items: { type: 'STRING' } },
    },
    required: [
      'reply',
      'replyKo',
      'betterExpression',
      'correctionReasonKo',
      'errorCategory',
      'severity',
      'nextHints',
    ],
  };

  const prompt = `You are ${tutor.name} (${tutor.systemTone}) roleplaying the scenario: "${scenarioTitle}" with a CEFR ${cefrLevel} Korean learner of English.
Recent conversation:
${historyText}

1. Reply naturally in 1-2 short spoken English sentences to keep the conversation flowing (reply).
2. Provide a brief Korean translation of your reply (replyKo).
3. Suggest a more natural native-speaker phrasing for the learner's latest message (betterExpression) and explain briefly in Korean why it's great (correctionReasonKo).
4. Classify the improvement using Fluent's taxonomy: errorCategory (grammar/articles/prepositions/formal_informal/vocabulary/missing) and severity (critical/moderate/minor).
5. Provide 2-3 short suggested English replies the learner could say next (nextHints).`;

  const raw = await callGeminiText(prompt, '', schema);
  return safeParseJson(raw);
}
