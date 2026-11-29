/**
 * 정밀 단어 퍼지 매칭 및 텍스트 분할 유틸리티 (src/utils/fuzzyMatcher.ts)
 *
 * [실생활 비유]
 * 원어민 대본과 내 발음을 단어 하나하나 나란히 대조해 보는 '친절한 발음 채점표'입니다.
 * 1) "I've"를 "I have"라고 풀어서 말해도 정답으로 인정해 주고 (축약형 확장),
 * 2) 음성인식기가 "two"를 "to"로 적어도 발음이 같으니 인정해 주며 (동음이의어 사전),
 * 3) 철자 1글자 정도 미세하게 빗나간 발음은 노란색 밑줄(유사), 아예 빠진 단어는 빨간 취소선(누락)으로 표시합니다.
 */
import { CONTRACTIONS, HOMOPHONE_GROUPS } from '../constants/studioData';
import {
  buildNaturalMeaningChunks,
  generatePronunciationTip,
} from './englishCoachRules';
import type {
  FluentSessionPayload,
  SentenceMatchResult,
  WordMatchToken,
  YoutubeSegment,
} from '../types/studio';

// [1구역: 단어 정규화 및 축약형 확장]
export function normalizeWord(w: string): string {
  return String(w || '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9']/g, '')
    .replace(/^'+|'+$/g, '');
}

export function expandContractionsText(str: string): string {
  return String(str || '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .split(/\s+/)
    .map((tok) => {
      const clean = normalizeWord(tok);
      return CONTRACTIONS[clean] || clean;
    })
    .filter(Boolean)
    .join(' ')
    .trim();
}

// [2구역: Levenshtein 편집거리 & 동음이의어 판별]
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function areHomophones(a: string, b: string): boolean {
  const ca = a.replace(/'/g, '');
  const cb = b.replace(/'/g, '');
  if (!ca || !cb) return false;
  return HOMOPHONE_GROUPS.some((group) => group.includes(ca) && group.includes(cb));
}

// [3구역: 문장 단위 3단계 퍼지 매칭 (exact / similar / missed)]
export function matchSentenceWords(targetSentence: string, spokenText: string): SentenceMatchResult {
  const rawTargetTokens = String(targetSentence || '')
    .split(/\s+/)
    .filter(Boolean);
  const spokenExpanded = expandContractionsText(spokenText)
    .split(/\s+/)
    .filter(Boolean);
  const spokenUsed = new Array<boolean>(spokenExpanded.length).fill(false);

  let exactCount = 0;
  let similarCount = 0;
  let missedCount = 0;

  const results: WordMatchToken[] = rawTargetTokens.map((raw) => {
    const clean = normalizeWord(raw);
    if (!clean) {
      exactCount++;
      return { raw, clean, status: 'exact' };
    }

    const expandedParts = (CONTRACTIONS[clean] || clean).split(/\s+/);

    // 1단계: 정확 매칭 (축약형 확장 포함)
    let allExact = true;
    const matchedIndices: number[] = [];
    for (const part of expandedParts) {
      const idx = spokenExpanded.findIndex((sw, i) => !spokenUsed[i] && sw === part);
      if (idx !== -1) {
        matchedIndices.push(idx);
      } else {
        allExact = false;
        break;
      }
    }
    if (allExact && matchedIndices.length > 0) {
      matchedIndices.forEach((i) => {
        spokenUsed[i] = true;
      });
      exactCount++;
      return { raw, clean, status: 'exact' };
    }

    // 2단계: 동음이의어 또는 편집거리 1 이내 유사 매칭
    const mainPart = expandedParts[0];
    const fuzzyIdx = spokenExpanded.findIndex((sw, i) => {
      if (spokenUsed[i]) return false;
      if (areHomophones(sw, mainPart)) return true;
      const dist = levenshtein(sw, mainPart);
      const maxLen = Math.max(sw.length, mainPart.length);
      return maxLen >= 4 ? dist <= 1 : maxLen >= 3 && dist <= 1 && sw[0] === mainPart[0];
    });
    if (fuzzyIdx !== -1) {
      spokenUsed[fuzzyIdx] = true;
      similarCount++;
      return { raw, clean, status: 'similar' };
    }

    // 3단계: 누락 단어
    missedCount++;
    return { raw, clean, status: 'missed' };
  });

  const total = Math.max(1, results.length);
  const accuracy = Math.min(100, Math.round(((exactCount + similarCount * 0.72) / total) * 100));

  return { results, accuracy, exactCount, similarCount, missedCount };
}

// [4구역: 유튜브 링크 파싱, 초 단위 포맷팅, 자막 청크 분할, Fluent 오답 추출기]
export function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export function splitSimpleChunks(sentence: string): string[] {
  const words = String(sentence || '')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length <= 5) return [sentence];
  const size = Math.ceil(words.length / 3);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += size) {
    out.push(words.slice(i, i + size).join(' '));
  }
  return out;
}

export function extractYoutubeVideoId(input: string): string | null {
  if (!input) return null;
  const trimmed = String(input).trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/,
    /(?:m\.youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m && m[1]) return m[1];
  }
  return null;
}

/**
 * 유튜브 링크 안에 포함된 시작 시간(?t=90, &t=1m30s, &start=45)을 초 단위로 추출합니다.
 */
export function extractYoutubeStartTimeSec(input: string): number {
  if (!input) return 0;
  const m = String(input).match(/[?&](?:t|start)=([0-9hms]+)/i);
  if (!m) return 0;
  const raw = m[1];
  if (/^\d+$/.test(raw)) return Number(raw);
  let total = 0;
  const h = raw.match(/(\d+)h/i);
  const min = raw.match(/(\d+)m/i);
  const s = raw.match(/(\d+)s/i);
  if (h) total += Number(h[1]) * 3600;
  if (min) total += Number(min[1]) * 60;
  if (s) total += Number(s[1]);
  return total;
}

export function parseLocalTranscriptToSegments(rawText: string): YoutubeSegment[] {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const segments: YoutubeSegment[] = [];
  let curTime = 0;

  for (let i = 0; i < lines.length && segments.length < 120; i++) {
    const line = lines[i];
    const tsMatch = line.match(/^(\d{1,2}):(\d{2})(?:\s+(.*))?$/);
    if (tsMatch) {
      curTime = parseInt(tsMatch[1], 10) * 60 + parseInt(tsMatch[2], 10);
      const rest = (tsMatch[3] || '').trim();
      if (rest && rest.length > 3) {
        segments.push({
          startSec: curTime,
          endSec: curTime + 6,
          en: rest,
          ko: '직접 붙여넣은 자막 구간',
          chunks: buildNaturalMeaningChunks(rest),
          tip: generatePronunciationTip(rest),
        });
      } else if (i + 1 < lines.length && !/^\d{1,2}:\d{2}/.test(lines[i + 1])) {
        const nextLine = lines[++i];
        segments.push({
          startSec: curTime,
          endSec: curTime + 6,
          en: nextLine,
          ko: '직접 붙여넣은 자막 구간',
          chunks: buildNaturalMeaningChunks(nextLine),
          tip: generatePronunciationTip(nextLine),
        });
      }
    } else if (line.length > 4) {
      segments.push({
        startSec: curTime,
        endSec: curTime + 6,
        en: line,
        ko: '직접 붙여넣은 자막 구간',
        chunks: buildNaturalMeaningChunks(line),
        tip: generatePronunciationTip(line),
      });
      curTime += 6;
    }
  }

  // 인접 구간 시간 겹침 제거 (싱크 지연 방지)
  for (let i = 0; i < segments.length - 1; i++) {
    if (segments[i + 1].startSec > segments[i].startSec) {
      segments[i].endSec = Math.max(
        segments[i].startSec + 0.8,
        Math.min(segments[i].endSec, segments[i + 1].startSec - 0.05)
      );
    }
  }

  return segments;
}

/**
 * 섀도잉 발화 결과에서 누락된 핵심 내용어(길이 4자 이상)나 낮은 정확도 문장을
 * Fluent 하네스 6종 DB의 오답 패턴(errors) 및 SM-2 카드(new_vocabulary)로 변환합니다.
 */
export function buildHarnessItemsFromShadowing(
  targetEn: string,
  targetKo: string,
  spokenText: string,
  match: SentenceMatchResult,
  cefr = 'B1'
): Pick<FluentSessionPayload, 'errors' | 'new_vocabulary'> {
  const errors: NonNullable<FluentSessionPayload['errors']> = [];
  const new_vocabulary: NonNullable<FluentSessionPayload['new_vocabulary']> = [];

  const missedContentWords = match.results.filter(
    (t) => t.status === 'missed' && t.clean.length >= 4
  );

  if (match.accuracy < 85) {
    const slug = targetEn
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 32);

    new_vocabulary.push({
      item_id: `shadow_${slug}`,
      item_type: 'vocabulary',
      content: targetKo || targetEn,
      answer: targetEn,
      category: 'shadowing_expression',
      difficulty: cefr,
      initial_quality: Math.max(1, Math.min(5, Math.floor(match.accuracy / 20))),
      priority: match.accuracy < 65 ? 'high' : 'medium',
    });
  }

  if (missedContentWords.length > 0) {
    const topWord = missedContentWords[0].clean;
    errors.push({
      pattern_id: `pronunciation_linking_${topWord}`,
      category: 'vocabulary',
      subcategory: 'spoken_shadowing',
      your_answer: spokenText || '(누락)',
      correct_answer: targetEn,
      context: targetKo || 'Shadowing practice',
      severity: match.accuracy < 60 ? 'critical' : 'moderate',
      notes: `발화 중 누락된 핵심 단어: ${missedContentWords.map((w) => w.clean).join(', ')}`,
    });
  }

  return { errors, new_vocabulary };
}
