/**
 * 실제 유튜브 자막(Innertube XML/SRV3)·단어 단위 문장 정밀 복원·한국어 번역 엔진 (src/server/youtubeExtractor.ts)
 *
 * [실생활 비유]
 * 유튜브 자동자막(ASR)은 두 줄짜리 전광판(<p>)에 글자를 흘려보내느라
 * "I'm going to go with the one I picked" / "First. >> Oh, wake up, Chandler." 처럼
 * 문장 끝 단어를 다음 줄로 밀어내거나 허공에 가짜 마침표를 찍는 일이 흔합니다.
 * 이 파일은 <s t="..."> 밀리초(0.001초) 단어 타임스탬프와 화자 전환 기호(>>)를 낱낱이 읽어낸 뒤:
 * 1) 잘린 꼬리 단어("First.", "Too.", "Right now." 등)를 앞 문장 끝("...picked first.")으로 정교하게 봉합하고,
 * 2) 화자 전환(>>)과 실제 문장부호 기준으로 대사를 칼같이 분리하며,
 * 3) 문장 간 시간 겹침(Overlap)을 0.05초 단위로 제거해 플레이어 싱크가 반박자도 밀리지 않게 세팅하는 '수석 자막 편집국'입니다!
 */
import {
  buildNaturalMeaningChunks,
  generatePronunciationTip,
} from '../utils/englishCoachRules';
import type { YoutubeSegment } from '../types/studio';

const ANDROID_UA = 'com.google.android.youtube/20.10.38 (Linux; U; Android 14)';

export interface TimedWordToken {
  word: string;
  start: number;
  end: number;
  speakerChange: boolean;
}

export interface RawCue {
  start: number;
  end: number;
  text: string;
  speakerChange?: boolean;
  words?: TimedWordToken[];
}

export interface ExtractedYoutubeData {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
  playableInEmbed: boolean;
  captionSource: 'youtube-manual' | 'youtube-asr' | 'unavailable';
  segments: YoutubeSegment[];
}

// [1구역: HTML 엔티티 복원, 화자 전환(>>) 감지, 배경음([Music] 등) 노이즈 제거]
function decodeEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function stripNoiseKeepSpeakerMarker(raw: string): string {
  return decodeEntities(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ') // [Music], [Applause] 제거
    .replace(/\([^)]*(?:music|applause|laughter|cheering|sighs|laughs)[^)]*\)/gi, ' ')
    .replace(/[♪♫]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCaptionLine(raw: string): string {
  return stripNoiseKeepSpeakerMarker(raw)
    .replace(/(?:^|\s)(?:>>+|-\s+)(?=\S)/g, ' ')
    .replace(/^[>\-\s]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// 단어 발화 예상 길이(초): 마지막 단어 음성이 잘리지 않으면서도 늘어지지 않는 정밀 추정치
function estimateWordSpokenDuration(word: string): number {
  const alphaLen = word.replace(/[^a-zA-Z0-9]/g, '').length;
  return Math.min(0.78, Math.max(0.32, 0.22 + alphaLen * 0.052));
}

function roundTime(sec: number): number {
  return Math.max(0, Math.round(sec * 20) / 20); // 0.05초 해상도
}

// [2구역: YouTube timedtext XML 파서 — <s t="..."> 단어 단위 밀리초 타임스탬프 + 화자 전환 완벽 추출]
export function parseTimedTextXml(xml: string): RawCue[] {
  if (!xml || xml.includes('<html') || xml.includes('<!DOCTYPE html')) {
    return [];
  }

  const cues: RawCue[] = [];

  // 1) format="3" (<p t="12645" d="1370">...</p>) 파싱
  const pRegex = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  let match: RegExpExecArray | null;

  while ((match = pRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const inner = match[2];
    const tMatch = attrs.match(/\bt="(\d+)"/);
    const dMatch = attrs.match(/\bd="(\d+)"/);
    if (!tMatch) continue;

    const pStart = Number(tMatch[1]) / 1000;
    const pDur = dMatch ? Number(dMatch[1]) / 1000 : 2.4;
    const pEnd = pStart + Math.max(0.5, pDur);

    // 내부에 <s ...> 단어 태그가 있는지 확인 (YouTube ASR 자동자막 핵심 구조!)
    const sRegex = /<s\b([^>]*)>([\s\S]*?)<\/s>/gi;
    const sTokens: Array<{ start: number; text: string; speakerChange: boolean }> = [];
    let sMatch: RegExpExecArray | null;
    let carrySpeaker = false;

    while ((sMatch = sRegex.exec(inner)) !== null) {
      const sAttrs = sMatch[1];
      const sRaw = stripNoiseKeepSpeakerMarker(sMatch[2]);
      if (!sRaw) continue;

      const offsetMatch = sAttrs.match(/\bt="(\d+)"/);
      const wordStart = pStart + (offsetMatch ? Number(offsetMatch[1]) / 1000 : 0);

      const hasSpeaker = /(?:^|\s)>>+|^-\s+/.test(sRaw);
      const cleaned = sRaw
        .replace(/>>+/g, ' ')
        .replace(/^-\s+/, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleaned) {
        if (hasSpeaker) carrySpeaker = true;
        continue;
      }

      const subWords = cleaned.split(' ').filter(Boolean);
      subWords.forEach((w, idx) => {
        sTokens.push({
          start: wordStart + idx * 0.14,
          text: w,
          speakerChange: idx === 0 ? hasSpeaker || carrySpeaker : false,
        });
      });
      carrySpeaker = false;
    }

    if (sTokens.length > 0) {
      const fullText = sTokens.map((t) => t.text).join(' ').trim();
      if (!fullText || /^(번역|검토|자막)\s*:/i.test(fullText)) continue;

      const timedWords: TimedWordToken[] = sTokens.map((tok, i) => {
        const nextTok = sTokens[i + 1];
        const estEnd = tok.start + estimateWordSpokenDuration(tok.text);
        return {
          word: tok.text,
          start: tok.start,
          end: nextTok ? Math.min(estEnd, Math.max(tok.start + 0.08, nextTok.start)) : Math.min(pEnd, estEnd),
          speakerChange: tok.speakerChange,
        };
      });

      const actualStart = timedWords[0].start;
      const actualEnd = timedWords[timedWords.length - 1].end;
      cues.push({
        start: actualStart,
        end: Math.max(actualStart + 0.35, actualEnd),
        text: fullText,
        speakerChange: timedWords[0].speakerChange,
        words: timedWords,
      });
      continue;
    }

    // <s ...> 태그가 없는 일반 수동 자막 (<p t="..." d="...">문장</p>)
    const rawWithMarker = stripNoiseKeepSpeakerMarker(inner);
    const speakerChange = /^(?:>>+|-\s+)/.test(rawWithMarker);
    const text = cleanCaptionLine(inner);
    if (text && !/^(번역|검토|자막)\s*:/i.test(text)) {
      cues.push({
        start: pStart,
        end: pEnd,
        text,
        speakerChange,
      });
    }
  }

  if (cues.length > 0) return cues;

  // 2) 구형 <text start="12.64" dur="1.37">...</text> 파싱
  const textRegex = /<text\b([^>]*)>([\s\S]*?)<\/text>/gi;
  while ((match = textRegex.exec(xml)) !== null) {
    const attrs = match[1];
    const inner = match[2];
    const sMatch = attrs.match(/\bstart="([\d.]+)"/);
    const dMatch = attrs.match(/\bdur="([\d.]+)"/);
    if (!sMatch) continue;

    const start = Number(sMatch[1]);
    const dur = dMatch ? Number(dMatch[1]) : 2.4;
    const rawWithMarker = stripNoiseKeepSpeakerMarker(inner);
    const speakerChange = /^(?:>>+|-\s+)/.test(rawWithMarker);
    const text = cleanCaptionLine(inner);
    if (text && !/^(번역|검토|자막)\s*:/i.test(text)) {
      cues.push({
        start,
        end: start + Math.max(0.5, dur),
        text,
        speakerChange,
      });
    }
  }

  return cues;
}

// [2-B구역: 클라우드(Netlify/AWS) IP 차단 우회용 WebVTT (<00:00:04.880><c> 단어 타임스탬프) 정밀 파서]
function parseVttTimestamp(ts: string): number {
  const parts = ts.trim().split(':');
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return 0;
}

export function parseWebVttToCues(vtt: string): RawCue[] {
  if (!vtt || !vtt.includes('-->')) return [];

  const blocks = vtt.replace(/\r\n/g, '\n').split(/\n\n+/);
  const cues: RawCue[] = [];
  let lastPlainLine = '';

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) continue;

    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) continue;

    const timeMatch = lines[arrowIdx].match(
      /(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})/
    );
    if (!timeMatch) continue;

    const cueStart = parseVttTimestamp(timeMatch[1]);
    const cueEnd = parseVttTimestamp(timeMatch[2]);
    // 0.01초짜리 롤링 줄바꿈 전환 프레임은 무시
    if (cueEnd - cueStart < 0.04) continue;

    const textLines = lines.slice(arrowIdx + 1);
    for (const rawLine of textLines) {
      const plainCheck = cleanCaptionLine(rawLine.replace(/<\d{1,2}:\d{2}(?::\d{2})?\.\d{3}>/g, ' '));
      if (!plainCheck || /^(번역|검토|자막)\s*:/i.test(plainCheck)) continue;
      // 유튜브 2줄 롤링 VTT에서 윗줄에 반복 출력된 직전 대사는 중복이므로 건너뜀!
      if (plainCheck === lastPlainLine) continue;
      lastPlainLine = plainCheck;

      // 라인 내부에 <00:00:04.880><c> word</c> 형태의 밀리초 단어 태그가 있는 경우 정밀 추출!
      if (/<\d{1,2}:\d{2}(?::\d{2})?\.\d{3}>/.test(rawLine)) {
        const segments = rawLine.split(/(<\d{1,2}:\d{2}(?::\d{2})?\.\d{3}>)/);
        let curWordStart = cueStart;
        let carrySpeaker = false;
        const sTokens: Array<{ start: number; text: string; speakerChange: boolean }> = [];

        for (const seg of segments) {
          const tsTag = seg.match(/^<(\d{1,2}:\d{2}(?::\d{2})?\.\d{3})>$/);
          if (tsTag) {
            curWordStart = parseVttTimestamp(tsTag[1]);
            continue;
          }
          const withMarker = stripNoiseKeepSpeakerMarker(seg);
          if (!withMarker) continue;
          const hasSpeaker = /(?:^|\s)>>+|^-\s+/.test(withMarker);
          const cleaned = withMarker
            .replace(/>>+/g, ' ')
            .replace(/^-\s+/, '')
            .replace(/\s+/g, ' ')
            .trim();
          if (!cleaned) {
            if (hasSpeaker) carrySpeaker = true;
            continue;
          }
          const subWords = cleaned.split(' ').filter(Boolean);
          subWords.forEach((w, idx) => {
            sTokens.push({
              start: curWordStart + idx * 0.14,
              text: w,
              speakerChange: idx === 0 ? hasSpeaker || carrySpeaker : false,
            });
          });
          carrySpeaker = false;
        }

        if (sTokens.length > 0) {
          const timedWords: TimedWordToken[] = sTokens.map((tok, i) => {
            const nextTok = sTokens[i + 1];
            const estEnd = tok.start + estimateWordSpokenDuration(tok.text);
            return {
              word: tok.text,
              start: tok.start,
              end: nextTok
                ? Math.min(estEnd, Math.max(tok.start + 0.08, nextTok.start))
                : Math.min(cueEnd, estEnd),
              speakerChange: tok.speakerChange,
            };
          });
          cues.push({
            start: timedWords[0].start,
            end: Math.max(timedWords[0].start + 0.35, timedWords[timedWords.length - 1].end),
            text: timedWords.map((w) => w.word).join(' '),
            speakerChange: timedWords[0].speakerChange,
            words: timedWords,
          });
          continue;
        }
      }

      // 단어 타임스탬프가 없는 일반 문장 라인
      const rawWithMarker = stripNoiseKeepSpeakerMarker(rawLine);
      const speakerChange = /^(?:>>+|-\s+)/.test(rawWithMarker);
      cues.push({
        start: cueStart,
        end: Math.max(cueStart + 0.4, cueEnd),
        text: plainCheck,
        speakerChange,
      });
    }
  }

  return cues;
}

// 클라우드 서버(AWS Lambda 등)에서 유튜브 직접 요청이 봇 차단될 때 동작하는 Invidious 미러 풀 추출기
async function fetchCuesViaInvidiousMirrors(
  videoId: string
): Promise<{
  enCues: RawCue[];
  koCues: RawCue[];
  isManual: boolean;
  title?: string;
  channel?: string;
} | null> {
  const candidates = new Set<string>([
    'https://yt.chocolatemoo53.com',
    'https://inv.nadeko.net',
    'https://invidious.nerdvpn.de',
    'https://yewtu.be',
  ]);

  try {
    const dirRes = await fetch('https://api.invidious.io/instances.json?sort_by=type,users', {
      signal: AbortSignal.timeout(3000),
    });
    if (dirRes.ok) {
      const list = (await dirRes.json()) as any[];
      for (const entry of list) {
        if (entry?.[1]?.api === true && entry?.[1]?.type === 'https' && entry?.[1]?.uri) {
          candidates.add(String(entry[1].uri).replace(/\/+$/, ''));
          if (candidates.size >= 8) break;
        }
      }
    }
  } catch {
    // 기본 후보 목록으로 계속 진행
  }

  for (const base of candidates) {
    try {
      const capListRes = await fetch(`${base}/api/v1/captions/${encodeURIComponent(videoId)}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5500),
      });
      if (!capListRes.ok) continue;

      const capJson = (await capListRes.json()) as {
        captions?: Array<{ label?: string; languageCode?: string; language_code?: string; url?: string }>;
      };
      const tracks = capJson?.captions || [];
      if (!tracks.length) continue;

      const getLang = (t: any) => String(t.languageCode || t.language_code || '').toLowerCase();
      const isAuto = (t: any) => /auto-generated|자동/i.test(String(t.label || ''));

      const manualEn = tracks.find((t) => getLang(t).startsWith('en') && !isAuto(t));
      const anyEn = manualEn || tracks.find((t) => getLang(t).startsWith('en')) || tracks[0];
      if (!anyEn?.url) continue;

      const vttUrl = anyEn.url.startsWith('http') ? anyEn.url : `${base}${anyEn.url}`;
      const vttRes = await fetch(vttUrl, { signal: AbortSignal.timeout(6500) });
      if (!vttRes.ok) continue;

      const vttText = await vttRes.text();
      const enCues = parseWebVttToCues(vttText);
      if (enCues.length === 0) continue;

      let koCues: RawCue[] = [];
      const koTrack = tracks.find((t) => getLang(t) === 'ko' && !isAuto(t)) ||
        tracks.find((t) => getLang(t) === 'ko');
      if (koTrack?.url) {
        try {
          const koUrl = koTrack.url.startsWith('http') ? koTrack.url : `${base}${koTrack.url}`;
          const koRes = await fetch(koUrl, { signal: AbortSignal.timeout(5000) });
          if (koRes.ok) {
            koCues = parseWebVttToCues(await koRes.text());
          }
        } catch {
          // ignore
        }
      }

      return {
        enCues,
        koCues,
        isManual: Boolean(manualEn),
      };
    } catch {
      // 다음 미러 노드로 자동 전환
    }
  }

  return null;
}

// [3구역: 문장 경계 판별 사전 — 약어 오판 방지 & 꼬리 단어(Orphan Tail) 정밀 봉합 규칙]

// 마침표가 찍혀 있어도 문장 끝이 아닌 약어 목록 (예: Mrs. Braverman, Dr. Ross, U.S.)
const NON_TERMINAL_ABBREVIATIONS = new Set([
  'mr',
  'mrs',
  'ms',
  'dr',
  'prof',
  'sr',
  'jr',
  'st',
  'mt',
  'vs',
  'etc',
  'eg',
  'ie',
  'no',
  'fig',
  'inc',
  'ltd',
  'co',
  'corp',
  'jan',
  'feb',
  'mar',
  'apr',
  'jun',
  'jul',
  'aug',
  'sep',
  'sept',
  'oct',
  'nov',
  'dec',
]);

// 마침표가 찍혀 있어도 문법상 절대 문장 끝일 수 없는 순수 관사·전치사·접속사
const STRICT_INCOMPLETE_WORDS = new Set([
  'a',
  'an',
  'the',
  'my',
  'your',
  'our',
  'their',
  'its',
  'of',
  'from',
  'into',
  'onto',
  'and',
  'but',
  'or',
]);

// 문장부호 없는 자동자막(ASR)에서 침묵만으로 끊으면 안 되는 미완성 끝 단어
const DANGLING_END_WORDS = new Set([
  'a',
  'an',
  'the',
  'my',
  'your',
  'his',
  'her',
  'our',
  'their',
  'its',
  'this',
  'that',
  'these',
  'those',
  'to',
  'of',
  'for',
  'with',
  'without',
  'about',
  'from',
  'into',
  'onto',
  'upon',
  'between',
  'among',
  'through',
  'during',
  'before',
  'after',
  'under',
  'over',
  'at',
  'by',
  'in',
  'on',
  'and',
  'but',
  'or',
  'so',
  'because',
  'although',
  'though',
  'if',
  'when',
  'while',
  'unless',
  'until',
  'since',
  'whether',
  'who',
  'whom',
  'whose',
  'which',
  'am',
  'is',
  'are',
  'was',
  'were',
  'be',
  'been',
  'being',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'will',
  'would',
  'can',
  'could',
  'shall',
  'should',
  'may',
  'might',
  'must',
  "i'm",
  "you're",
  "we're",
  "they're",
  "he's",
  "she's",
  "it's",
  "i've",
  "i'll",
  "i'd",
  "don't",
  "didn't",
  "can't",
  "won't",
  "wouldn't",
  "couldn't",
  "shouldn't",
]);

// ASR이 잠깐의 호흡 때문에 앞 문장에서 떼어내 단독 마침표를 찍어버리는 대표 '문장 끝 꼬리 단어(1단어)'
// 예: "...the one I picked." + "First." -> "...the one I picked first."
const SINGLE_WORD_ORPHAN_TAILS = new Set([
  'first',
  'second',
  'third',
  'last',
  'too',
  'either',
  'though',
  'yet',
  'already',
  'again',
  'anymore',
  'instead',
  'anyway',
  'anyways',
  'today',
  'tonight',
  'tomorrow',
  'yesterday',
  'now',
  'then',
  'here',
  'there',
  'upstairs',
  'downstairs',
  'outside',
  'inside',
  'abroad',
  'home',
  'alone',
  'together',
  'forever',
  'before',
  'after',
  'earlier',
  'later',
  'soon',
  'recently',
  'lately',
  'seriously',
  'honestly',
  'literally',
  'actually',
  'probably',
  'definitely',
  'especially',
  'mostly',
  'barely',
  'hardly',
  'almost',
  'enough',
  'much',
  'more',
  'most',
  'less',
  'least',
  'well',
  'badly',
  'fast',
  'quick',
  'quickly',
  'slowly',
  'up',
  'down',
  'out',
  'in',
  'on',
  'off',
  'away',
  'back',
  'over',
  'through',
  'around',
  'along',
  'ahead',
  'apart',
  'aside',
]);

// 2~3단어 부사구/전치사구 꼬리 패턴 (예: "Right now.", "At all.", "For me.", "In the morning.")
const MULTI_WORD_TAIL_PATTERNS: RegExp[] = [
  /^(?:right|just)\s+(?:now|here|there|then|away|back)$/i,
  /^(?:at)\s+(?:all|first|last|least|most|once|home|work|school|night)$/i,
  /^(?:so|very|too|pretty)\s+(?:much|many|good|bad|well|fast|late|early|long|often|hard|soon)$/i,
  /^(?:a)\s+(?:lot|little|bit|few|while|second|minute|moment)$/i,
  /^(?:for|to|with|without|from|about|of|by|on|in|into|over|under|after|before)\s+(?:me|you|him|her|us|them|it|this|that|now|sure|real|good|example|instance|once|myself|yourself|ourselves)$/i,
  /^(?:in|on|at|by|for|with|from)\s+(?:the|a|an|my|your|his|her|our|their|this|that)\s+[a-z']+$/i,
  /^(?:this|next|last|every|each|one|all)\s+(?:time|day|week|month|year|morning|afternoon|evening|night|other)$/i,
  /^(?:as)\s+(?:well|usual|always)$/i,
  /^(?:of)\s+(?:course)$/i,
  /^(?:no)\s+(?:matter\s+what)$/i,
];

// 짧은 도입 추임새/호격 (뒤 문장이 같은 화자일 때 자연스럽게 앞머리에 결합)
const SHORT_LEAD_OPENERS = new Set([
  'oh',
  'ah',
  'uh',
  'um',
  'well',
  'hey',
  'hi',
  'yo',
  'look',
  'listen',
  'wait',
  'yeah',
  'yes',
  'yep',
  'nah',
  'no',
  'nope',
  'okay',
  'ok',
  'alright',
  'right',
  'so',
  'meanwhile',
  'plus',
]);

function cleanAlphaLower(word: string): string {
  return word.toLowerCase().replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, '');
}

function isSentenceTerminalWord(word: string): boolean {
  const trimmed = word.trim();
  if (!/[.?!]["')\]]*$/.test(trimmed)) return false;

  // 물음표(?)나 느낌표(!)는 항상 문장 종결
  if (/[?!]["')\]]*$/.test(trimmed)) return true;

  // 마침표(.)인 경우 약어(Mrs., Dr., U.S., J. 등)인지 검사
  const withoutTrailingQuotes = trimmed.replace(/["')\]]+$/, '');
  const core = withoutTrailingQuotes.slice(0, -1); // 마지막 '.' 제거
  const lowerCore = core.toLowerCase().replace(/^[^a-z0-9.]+/, '');

  if (!lowerCore) return false;
  if (NON_TERMINAL_ABBREVIATIONS.has(lowerCore)) return false;
  if (/^[a-z]$/i.test(lowerCore)) return false; // 단일 이니셜 (J. K.)
  if (/^(?:[a-z]\.)+[a-z]$/i.test(lowerCore)) return false; // U.S., Ph.D.
  if (/^\d+\.\d+$/.test(withoutTrailingQuotes)) return false;

  return true;
}

function isSyntacticOrphanTail(text: string): boolean {
  const stripped = text
    .trim()
    .replace(/[.?!,"')\]]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return false;

  const words = stripped.split(' ');
  if (words.length === 1) {
    return SINGLE_WORD_ORPHAN_TAILS.has(cleanAlphaLower(words[0]));
  }
  if (words.length <= 3) {
    return MULTI_WORD_TAIL_PATTERNS.some((re) => re.test(stripped));
  }
  return false;
}

function lowercaseUnlessPronounI(sentenceFragment: string): string {
  const trimmed = sentenceFragment.trim();
  if (!trimmed) return trimmed;
  // "I", "I'm", "I've", "I'll", "I'd" 는 대문자 유지!
  if (/^I(?:\b|')/.test(trimmed)) return trimmed;
  return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
}

// RawCue 배열을 정밀 단어 스트림(TimedWordToken[])으로 평탄화
function flattenCuesToWordStream(cues: RawCue[]): TimedWordToken[] {
  const stream: TimedWordToken[] = [];

  for (let cIdx = 0; cIdx < cues.length; cIdx++) {
    const cue = cues[cIdx];
    const nextCue = cues[cIdx + 1];

    if (cue.words && cue.words.length > 0) {
      for (const w of cue.words) {
        stream.push({ ...w });
      }
      continue;
    }

    // <s t="...">가 없는 수동 자막은 다음 큐 시작 시각을 침범하지 않도록 클램핑 후 글자 길이 비례 배분
    const words = cue.text.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    const clampedCueEnd = nextCue
      ? Math.max(cue.start + 0.25, Math.min(cue.end, nextCue.start))
      : cue.end;
    const totalSpan = Math.max(0.25, clampedCueEnd - cue.start);
    const charWeights = words.map((w) => Math.max(2, w.length));
    const weightSum = charWeights.reduce((a, b) => a + b, 0);

    let cursor = cue.start;
    words.forEach((w, wIdx) => {
      const share = (charWeights[wIdx] / weightSum) * totalSpan;
      const wStart = cursor;
      const wEnd = cursor + share;
      cursor = wEnd;
      stream.push({
        word: w,
        start: wStart,
        end: wEnd,
        speakerChange: wIdx === 0 ? Boolean(cue.speakerChange) : false,
      });
    });
  }

  // 인접 단어 간 역전/겹침 정리
  for (let i = 0; i < stream.length - 1; i++) {
    if (stream[i + 1].start < stream[i].start) {
      stream[i + 1].start = stream[i].start + 0.05;
    }
    if (stream[i].end > stream[i + 1].start) {
      stream[i].end = Math.max(stream[i].start + 0.05, stream[i + 1].start);
    }
  }

  return stream;
}

// [4구역: 2단계 정밀 문장 조립기 (1차 문장부호/화자 분리 -> 2차 꼬리단어 역방향 봉합 & 초단문 정돈)]
export function mergeCuesIntoSentences(
  enCues: RawCue[],
  koCues: RawCue[] = [],
  maxSegments = 180
): Array<{ startSec: number; endSec: number; en: string; ko: string }> {
  if (enCues.length === 0) return [];

  const tokens = flattenCuesToWordStream(enCues);
  if (tokens.length === 0) return [];

  interface DraftSentence {
    start: number;
    end: number;
    text: string;
    speakerChange: boolean;
    endedWithTerminalPunct: boolean;
  }

  const drafts: DraftSentence[] = [];
  let buf: TimedWordToken[] = [];

  const flushDraft = (endedWithTerminalPunct: boolean) => {
    if (buf.length === 0) return;
    const text = buf
      .map((t) => t.word)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (text) {
      drafts.push({
        start: buf[0].start,
        end: Math.max(buf[0].start + 0.3, buf[buf.length - 1].end),
        text,
        speakerChange: buf[0].speakerChange,
        endedWithTerminalPunct,
      });
    }
    buf = [];
  };

  const CLAUSE_STARTERS = new Set([
    'but',
    'so',
    'because',
    'although',
    'though',
    'while',
    'whereas',
    'however',
  ]);

  // === Pass 1: 단어 단위 문장 경계 1차 분할 ===
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const nextTok = tokens[i + 1];

    // 새 화자(>>)가 시작되면 이전 화자 문장을 즉시 마감!
    if (tok.speakerChange && buf.length > 0) {
      flushDraft(isSentenceTerminalWord(buf[buf.length - 1].word));
    }

    buf.push(tok);

    if (!nextTok) {
      flushDraft(isSentenceTerminalWord(tok.word));
      break;
    }

    const terminalNow = isSentenceTerminalWord(tok.word);
    if (terminalNow) {
      // ★ 핵심: 예전처럼 wordCount >= 4 조건을 두지 않고 1단어("First.")라도 일단 독립 분리!
      // 그래야 "First."가 절대 다음 문장("Oh, wake up, Chandler.") 앞머리에 들러붙지 않습니다!
      flushDraft(true);
      continue;
    }

    const lastClean = cleanAlphaLower(tok.word);
    const nextClean = cleanAlphaLower(nextTok.word);
    const endsCommaOrDash = /(?:[,;—:]|--)$/.test(tok.word);
    // 쉼표(,)나 대시(--)로 끝나는 어절(예: "later on,")은 전치사가 아니라 절 마감 부사이므로 미완성 단어에서 제외!
    const isDangling = !endsCommaOrDash && DANGLING_END_WORDS.has(lastClean);
    const gapToNext = nextTok.start - tok.end;

    // 무구두점 자동자막(ASR) 대응:
    // 1) 미완성 단어가 아니고, 짧은 도입 절의 쉼표("So in college,")가 아닐 때 1.15초 이상 침묵이면 문장 마감
    if (
      !isDangling &&
      !(endsCommaOrDash && buf.length < 14 && gapToNext < 2.2) &&
      gapToNext >= 1.15 &&
      buf.length >= 3
    ) {
      flushDraft(false);
      continue;
    }

    // 2) 문장부호 없는 긴 발화일 때: 절대 꼬리 단어나 주어-동사 사이를 자르지 않고 쉼표·접속사 절(Clause) 경계에서만 분할!
    const nextIsTailWord = SINGLE_WORD_ORPHAN_TAILS.has(nextClean);
    if (
      !isDangling &&
      !nextIsTailWord &&
      ((buf.length >= 16 && endsCommaOrDash && !nextTok.speakerChange) ||
        (buf.length >= 18 && CLAUSE_STARTERS.has(nextClean)) ||
        buf.length >= 42)
    ) {
      flushDraft(false);
    }
  }

  if (drafts.length === 0) return [];

  // === Pass 2-A: 문장 끝 꼬리 단어(Orphan Tail: "First.", "Too.", "Right now." 등) 및 미완성 문장 역방향 정밀 봉합! ===
  const tailMerged: DraftSentence[] = [];
  for (let i = 0; i < drafts.length; i++) {
    const cur = drafts[i];
    const prev = tailMerged[tailMerged.length - 1];

    if (prev) {
      const prevWords = prev.text.split(/\s+/);
      const prevLastClean = cleanAlphaLower(prevWords[prevWords.length - 1] || '');
      // 실제 마침표로 끝난 문장("...I've ever had.")은 순수 관사/접속사일 때만 미완성으로 간주!
      const prevWasDangling = prev.endedWithTerminalPunct
        ? STRICT_INCOMPLETE_WORDS.has(prevLastClean)
        : DANGLING_END_WORDS.has(prevLastClean);
      const gap = cur.start - prev.end;
      const curWordCount = cur.text.split(/\s+/).length;

      // 조건 A: 앞 문장이 미완성 단어로 끊겼고 화자가 바뀌지 않은 경우 -> 무조건 봉합!
      const shouldJoinDangling = !cur.speakerChange && prevWasDangling && gap <= 1.8;

      // 조건 B: 현재 조각이 1~3단어짜리 구문상 꼬리 어구("First.", "Too.", "Right now." 등)이고,
      // 새 화자(>>)가 아니며, 앞 문장과의 간격이 짧고 앞 문장이 의문문/감탄문이 아닌 경우 -> 앞 문장 마침표를 지우고 매끄럽게 봉합!
      const prevEndsQuestionOrExclaim = /[?!]["')\]]*$/.test(prev.text);
      const shouldAttachOrphanTail =
        !cur.speakerChange &&
        !prevEndsQuestionOrExclaim &&
        curWordCount <= 3 &&
        gap <= 1.0 &&
        prevWords.length + curWordCount <= 26 &&
        isSyntacticOrphanTail(cur.text);

      if (shouldJoinDangling || shouldAttachOrphanTail) {
        const strippedPrev = prev.text.replace(/[.]+(["')\]]*)$/, '$1').trim();
        const loweredCur = lowercaseUnlessPronounI(cur.text);
        prev.text = `${strippedPrev} ${loweredCur}`.replace(/\s+/g, ' ').trim();
        prev.end = Math.max(prev.end, cur.end);
        prev.endedWithTerminalPunct = cur.endedWithTerminalPunct;
        continue;
      }
    }

    tailMerged.push({ ...cur });
  }

  // === Pass 2-B: 짧은 도입 추임새("Hey.", "Oh,") 및 같은 화자의 초단문("It's over.") 자연스러운 호흡 병합 ===
  const refined: DraftSentence[] = [];
  for (let i = 0; i < tailMerged.length; i++) {
    const cur = tailMerged[i];
    const next = tailMerged[i + 1];
    const curWords = cur.text.split(/\s+/);
    const curFirstClean = cleanAlphaLower(curWords[0] || '');

    // 1~2단어 도입어("Hey.", "Well.", "Look.")이고 바로 뒤 문장이 같은 화자(speakerChange=false)로 이어질 때 앞머리에 병합
    if (
      next &&
      !next.speakerChange &&
      curWords.length <= 2 &&
      SHORT_LEAD_OPENERS.has(curFirstClean) &&
      next.start - cur.end <= 0.65 &&
      curWords.length + next.text.split(/\s+/).length <= 16
    ) {
      next.text = `${cur.text} ${next.text}`.replace(/\s+/g, ' ').trim();
      next.start = cur.start;
      next.speakerChange = cur.speakerChange;
      continue;
    }

    // 1~2단어 초단문 마감("It's over.", "So creamy.")이 같은 화자의 직전 문장 직후(<= 0.55초)에 붙어 나올 때 카드 하나로 깔끔히 묶기
    const prev = refined[refined.length - 1];
    if (
      prev &&
      !cur.speakerChange &&
      curWords.length <= 2 &&
      cur.start - prev.end <= 0.55 &&
      prev.text.split(/\s+/).length + curWords.length <= 14
    ) {
      if (!/[.?!]["')\]]*$/.test(prev.text)) {
        prev.text = prev.text.replace(/[,;:\-—]+\s*$/, '').trim() + '.';
      }
      prev.text = `${prev.text} ${cur.text}`.replace(/\s+/g, ' ').trim();
      prev.end = Math.max(prev.end, cur.end);
      continue;
    }

    refined.push(cur);
  }

  // === 최종 정규화: 끝 구두점 정리(쉼표·대시 중복 제거), 대문자화, 비겹침(Non-Overlapping) 타임스탬프 ===
  const limited = refined.slice(0, maxSegments);
  return limited.map((seg, idx) => {
    const nextSeg = limited[idx + 1];
    let normalized = seg.text
      .replace(/[,;:\-—]+\s*$/, '') // 쉼표(,)나 대시(--) 뒤에 마침표가 중복(,. / --.)되지 않도록 깔끔히 정리!
      .replace(/\s+/g, ' ')
      .trim();
    normalized = normalized.charAt(0).toUpperCase() + normalized.slice(1);
    if (!/[.?!]["')\]]*$/.test(normalized)) {
      normalized += '.';
    }

    const startSec = roundTime(seg.start);
    // 다음 문장 시작 시각을 절대 침범하지 않도록 엄격히 클램핑! (싱크 지연 원천 차단)
    const rawEnd = nextSeg
      ? Math.min(seg.end + 0.08, Math.max(seg.start + 0.45, nextSeg.start - 0.04))
      : seg.end + 0.15;
    const endSec = roundTime(Math.max(startSec + 0.5, rawEnd));

    const overlappingKo = koCues
      .filter((k) => k.end > startSec + 0.12 && k.start < endSec - 0.08)
      .map((k) => k.text);
    const koJoined = Array.from(new Set(overlappingKo)).join(' ').trim();

    return {
      startSec,
      endSec,
      en: normalized,
      ko: koJoined,
    };
  });
}

// [5구역: 한국어 자막 트랙이 없는 영상을 위한 초고속 병렬 배치 번역기 (무키 GTX 폴백)]
async function fillMissingKoreanTranslations(
  items: Array<{ startSec: number; endSec: number; en: string; ko: string }>
): Promise<void> {
  const missingIndices = items
    .map((it, idx) => (it.ko ? -1 : idx))
    .filter((idx) => idx >= 0);

  if (missingIndices.length === 0) return;

  const targetIndices = missingIndices.slice(0, 180);
  const batchSize = 18;
  const batches: number[][] = [];
  for (let offset = 0; offset < targetIndices.length; offset += batchSize) {
    batches.push(targetIndices.slice(offset, offset + batchSize));
  }

  // 최대 4개 배치를 병렬 호출하여 100문장 이상도 0.3초 내외로 초고속 번역
  const concurrency = 4;
  for (let b = 0; b < batches.length; b += concurrency) {
    const group = batches.slice(b, b + concurrency);
    await Promise.all(
      group.map(async (slice) => {
        const joinedQuery = slice.map((idx) => items[idx].en).join('\n');
        try {
          const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ko&dt=t&q=${encodeURIComponent(
            joinedQuery
          )}`;
          const res = await fetch(url);
          if (!res.ok) return;
          const data = (await res.json()) as any[];
          const fullTranslated = Array.isArray(data?.[0])
            ? data[0].map((seg: any) => seg?.[0] || '').join('')
            : '';
          const lines = fullTranslated.split('\n').map((l: string) => l.trim());
          slice.forEach((itemIdx, lineIdx) => {
            if (lines[lineIdx]) {
              items[itemIdx].ko = lines[lineIdx];
            }
          });
        } catch {
          // 네트워크 차단 시 기본 안내 문구 사용
        }
      })
    );
  }
}

// [6구역: 메인 추출 진입점 — Innertube Player API + 단어 단위 문장 복원 + 한국어 번역 + 청크/연음 팁 조립]
export async function extractYoutubeVideoData(videoId: string): Promise<ExtractedYoutubeData> {
  let title = `YouTube 영상 (${videoId})`;
  let channel = 'YouTube';
  let durationSec = 0;
  let playableInEmbed = true;
  let captionTracks: any[] = [];

  const innertubeClients = [
    {
      ua: ANDROID_UA,
      client: { clientName: 'ANDROID', clientVersion: '20.10.38', hl: 'ko', gl: 'KR' },
    },
    {
      ua: 'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_2 like Mac OS X)',
      client: {
        clientName: 'IOS',
        clientVersion: '20.10.4',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        hl: 'ko',
        gl: 'KR',
      },
    },
  ];

  // 클라우드(Netlify/AWS) 데이터센터 IP에서도 안정적으로 자막을 뽑도록 ANDROID -> IOS 순차 폴백!
  for (const profile of innertubeClients) {
    if (captionTracks.length > 0) break;
    try {
      const res = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': profile.ua,
        },
        body: JSON.stringify({
          context: { client: profile.client },
          videoId,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as Record<string, any>;
        const vd = data?.videoDetails || {};
        if (vd.title) title = vd.title;
        if (vd.author) channel = vd.author;
        if (vd.lengthSeconds) durationSec = Number(vd.lengthSeconds) || 0;

        const pStatus = data?.playabilityStatus;
        if (pStatus && pStatus.playableInEmbed === false) {
          playableInEmbed = false;
        }

        const tracks = data?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
        if (tracks.length > 0) {
          captionTracks = tracks;
        }
      }
    } catch {
      // 다음 클라이언트 프로필로 폴백
    }
  }

  // 3차 폴백: 웹페이지 HTML 내 ytInitialPlayerResponse 에서 captionTracks 추출
  if (captionTracks.length === 0) {
    try {
      const webRes = await fetch(
        `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&hl=en`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Cookie: 'CONSENT=YES+cb.20210328-17-p0.en+FX+471',
          },
        }
      );
      if (webRes.ok) {
        const html = await webRes.text();
        const match = html.match(/ytInitialPlayerResponse\s*=\s*(\{.+?\});\s*(?:var\s|<\/script>)/);
        if (match?.[1]) {
          const parsed = JSON.parse(match[1]) as Record<string, any>;
          const vd = parsed?.videoDetails || {};
          if (vd.title) title = vd.title;
          if (vd.author) channel = vd.author;
          captionTracks =
            parsed?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
        }
      }
    } catch {
      // ignore
    }
  }

  if (title.startsWith('YouTube 영상')) {
    try {
      const oRes = await fetch(
        `https://noembed.com/embed?url=https://www.youtube.com/watch?v=${encodeURIComponent(
          videoId
        )}`
      );
      if (oRes.ok) {
        const oData = (await oRes.json()) as Record<string, any>;
        if (oData.title) title = oData.title;
        if (oData.author_name) channel = oData.author_name;
      }
    } catch {
      // ignore
    }
  }

  let enCues: RawCue[] = [];
  let koCues: RawCue[] = [];
  let isManualCaption = false;

  if (captionTracks.length > 0) {
    // 최적 영어 트랙 선택: 수동 영어 -> 수동 영어 변종 -> 자동생성 영어(asr) -> 첫 트랙
    const manualEn =
      captionTracks.find((t) => t.languageCode === 'en' && t.kind !== 'asr') ||
      captionTracks.find((t) => String(t.languageCode || '').startsWith('en') && t.kind !== 'asr');
    const asrEn = captionTracks.find((t) => String(t.languageCode || '').startsWith('en'));
    const chosenEn = manualEn || asrEn || captionTracks[0];
    const nativeKo =
      captionTracks.find((t) => t.languageCode === 'ko' && t.kind !== 'asr') ||
      captionTracks.find((t) => t.languageCode === 'ko');

    isManualCaption = Boolean(manualEn);

    try {
      const enResp = await fetch(chosenEn.baseUrl, { headers: { 'User-Agent': ANDROID_UA } });
      if (enResp.ok) {
        enCues = parseTimedTextXml(await enResp.text());
      }
    } catch {
      // ignore
    }

    if (nativeKo?.baseUrl) {
      try {
        const koResp = await fetch(nativeKo.baseUrl, { headers: { 'User-Agent': ANDROID_UA } });
        if (koResp.ok) {
          koCues = parseTimedTextXml(await koResp.text());
        }
      } catch {
        // ignore
      }
    }
  }

  // ★ 핵심 클라우드 방어막: Netlify(AWS Lambda) 데이터센터 IP에서 유튜브 직접 요청이 차단되어
  // captionTracks 또는 enCues가 비어 있으면 즉시 Invidious WebVTT 단어 타임스탬프 미러 풀로 우회 추출!
  if (enCues.length === 0) {
    const mirrorData = await fetchCuesViaInvidiousMirrors(videoId);
    if (mirrorData && mirrorData.enCues.length > 0) {
      enCues = mirrorData.enCues;
      koCues = mirrorData.koCues;
      isManualCaption = mirrorData.isManual;
    }
  }

  if (enCues.length === 0) {
    return {
      videoId,
      title,
      channel,
      durationSec,
      playableInEmbed,
      captionSource: 'unavailable',
      segments: [],
    };
  }

  const merged = mergeCuesIntoSentences(enCues, koCues, 180);
  await fillMissingKoreanTranslations(merged);

  const segments: YoutubeSegment[] = merged.map((m) => ({
    startSec: m.startSec,
    endSec: m.endSec,
    en: m.en,
    ko: m.ko || '영문 대사를 듣고 의미 단위로 따라 말해 보세요.',
    chunks: buildNaturalMeaningChunks(m.en),
    tip: generatePronunciationTip(m.en),
  }));

  return {
    videoId,
    title,
    channel,
    durationSec,
    playableInEmbed,
    captionSource: isManualCaption
      ? 'youtube-manual'
      : segments.length
      ? 'youtube-asr'
      : 'unavailable',
    segments,
  };
}

/**
 * [7구역: 브라우저(사용자 가정용/모바일 IP) 직접 우회 추출 폴백]
 * 만약 클라우드 서버 전체가 일시적인 트래픽 제한을 받더라도,
 * 접속자 본인의 브라우저에서 CORS 허용 미러 및 번역기를 직접 호출해 100% 동일한 문장·싱크를 복원합니다!
 */
export async function extractYoutubeInBrowserFallback(
  videoId: string
): Promise<ExtractedYoutubeData | null> {
  const mirrorData = await fetchCuesViaInvidiousMirrors(videoId);
  if (!mirrorData || mirrorData.enCues.length === 0) return null;

  let title = `YouTube 영상 (${videoId})`;
  let channel = 'YouTube';
  try {
    const oRes = await fetch(
      `https://noembed.com/embed?url=https://www.youtube.com/watch?v=${encodeURIComponent(
        videoId
      )}`
    );
    if (oRes.ok) {
      const oData = (await oRes.json()) as Record<string, any>;
      if (oData.title) title = oData.title;
      if (oData.author_name) channel = oData.author_name;
    }
  } catch {
    // ignore
  }

  const merged = mergeCuesIntoSentences(mirrorData.enCues, mirrorData.koCues, 180);
  await fillMissingKoreanTranslations(merged);

  const segments: YoutubeSegment[] = merged.map((m) => ({
    startSec: m.startSec,
    endSec: m.endSec,
    en: m.en,
    ko: m.ko || '영문 대사를 듣고 의미 단위로 따라 말해 보세요.',
    chunks: buildNaturalMeaningChunks(m.en),
    tip: generatePronunciationTip(m.en),
  }));

  return {
    videoId,
    title,
    channel,
    durationSec: 0,
    playableInEmbed: true,
    captionSource: mirrorData.isManual ? 'youtube-manual' : 'youtube-asr',
    segments,
  };
}
