/**
 * 영어 발음·연음 코칭 규칙 엔진 & 오프라인 롤플레이 문법 코치 (src/utils/englishCoachRules.ts)
 *
 * [실생활 비유]
 * API 키가 없거나 오프라인일 때도 문장 속 연음(Linking)·축약(Reduction)·억양 포인트를
 * 족집게처럼 찾아내고, 의미 단위(Breath Group)로 자연스럽게 끊어주는 '내장 발음·문법 사전'입니다.
 */
import type { ErrorCategory, ErrorSeverity } from '../types/studio';

// [1구역: 의미 단위 호흡 청크(Breath-Group Chunking) 분할기]
export function buildNaturalMeaningChunks(sentence: string): string[] {
  const clean = String(sentence || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];

  const words = clean.split(' ');
  if (words.length <= 5) return [clean];

  // 1차: 구두점(, ; — :) 및 자연스러운 접속사/관계사/전치사구 경계에서 분할
  const tokens = clean.split(' ');
  const chunks: string[] = [];
  let buf: string[] = [];

  const breakBefore = new Set([
    'because',
    'although',
    'though',
    'before',
    'after',
    'when',
    'while',
    'if',
    'unless',
    'until',
    'since',
    'so',
    'but',
    'and',
    'or',
    'that',
    'which',
    'who',
    'where',
    'how',
    'why',
    'whether',
  ]);

  const prepositions = new Set([
    'with',
    'without',
    'from',
    'into',
    'through',
    'toward',
    'towards',
    'during',
    'between',
    'against',
    'around',
    'under',
    'over',
    'about',
    'for',
  ]);

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const lower = tok.toLowerCase().replace(/[^a-z']/g, '');

    const shouldBreakBefore =
      (buf.length >= 3 && breakBefore.has(lower)) ||
      (buf.length >= 4 && prepositions.has(lower) && tokens.length - i >= 3) ||
      (buf.length >= 4 && lower === 'to' && tokens.length - i >= 3);

    if (shouldBreakBefore) {
      chunks.push(buf.join(' '));
      buf = [tok];
      continue;
    }

    buf.push(tok);

    const endsWithPunct = /[,;—:]$/.test(tok);
    if ((endsWithPunct && buf.length >= 2 && tokens.length - i - 1 >= 2) || buf.length >= 6) {
      if (tokens.length - i - 1 >= 2) {
        chunks.push(buf.join(' '));
        buf = [];
      }
    }
  }

  if (buf.length > 0) {
    if (buf.length === 1 && chunks.length > 0) {
      chunks[chunks.length - 1] += ` ${buf[0]}`;
    } else {
      chunks.push(buf.join(' '));
    }
  }

  return chunks.slice(0, 5);
}

// [2구역: 영어 문장 자동 연음·강세·억양 팁 생성기]
const LINKING_PATTERNS: Array<{ re: RegExp; tip: (match: string) => string }> = [
  {
    re: /\bwant to\b/i,
    tip: () => "'want to'는 일상 회화에서 [워너(wanna)]처럼 가볍게 이어 발음해 보세요.",
  },
  {
    re: /\bgoing to\b/i,
    tip: () => "'going to'는 뒤에 동사가 올 때 [고너(gonna)]로 부드럽게 축약하면 원어민 리듬이 살아납니다.",
  },
  {
    re: /\bgot to\b/i,
    tip: () => "'got to'는 [가러(gotta)]처럼 t를 탄설음(ㄹ)으로 부드럽게 굴려 보세요.",
  },
  {
    re: /\bhave to\b/i,
    tip: () => "'have to'의 v는 무성음화되어 [해프투(hafta)]로 가볍게 연결됩니다.",
  },
  {
    re: /\bused to\b/i,
    tip: () => "'used to'는 d 소리를 생략하고 한 단어처럼 [유스투]로 이어 발음하세요.",
  },
  {
    re: /\b(could you|would you|did you)\b/i,
    tip: (m) => `'${m}'에서 d와 y가 만나 [쥬] 소리로 자연스럽게 구개음화됩니다.`,
  },
  {
    re: /\b(don't you|won't you|can't you)\b/i,
    tip: (m) => `'${m}'에서 t와 y가 만나 [츄] 소리로 부드럽게 연결됩니다.`,
  },
  {
    re: /\b(kind of|sort of|a lot of|out of)\b/i,
    tip: (m) => `'${m}'의 'of'는 약하게 힘 빼서 [어]로 흘려 읽으면 리듬이 훨씬 자연스러워집니다.`,
  },
  {
    re: /\b([a-z]+[tdpkbg])\s+(it|in|on|up|out|off|away|over|at)\b/i,
    tip: (m) => `'${m}' 구간은 앞 단어 끝 자음을 뒤 모음에 붙여 한 단어처럼 매끄럽게 연음해 보세요.`,
  },
];

export function generatePronunciationTip(sentence: string): string {
  const s = String(sentence || '').trim();
  for (const rule of LINKING_PATTERNS) {
    const m = s.match(rule.re);
    if (m) return rule.tip(m[0]);
  }
  if (s.endsWith('?')) {
    const isWh = /^(what|where|when|why|who|how|which)\b/i.test(s);
    return isWh
      ? '의문사 의문문은 핵심 동사에 강세를 주고 문장 끝 억양을 부드럽게 내려주세요.'
      : 'Yes/No 의문문이므로 문장 마지막 단어의 끝 억양을 자연스럽게 살짝 올려보세요.';
  }
  return '기능어(전치사·관사)는 가볍게 흘리고, 명사·본동사 내용어에 또렷한 강세를 실어 말해 보세요.';
}

// [3구역: 오프라인/무키(No-API-Key) 환경용 스마트 롤플레이 교정 & 응답 엔진]
export function analyzeOfflineRoleplayTurn(
  scenarioId: string,
  userText: string,
  turnCount: number
): {
  reply: string;
  replyKo: string;
  betterExpression: string;
  correctionReasonKo: string;
  errorCategory: ErrorCategory;
  severity: ErrorSeverity;
  nextHints: string[];
} {
  const trimmed = userText.trim();
  let better = trimmed;
  let reason = '의미 전달이 명확해요! 강세와 억양을 살려 한 번 더 소리 내어 연습해 보세요.';
  let category: ErrorCategory = 'vocabulary';
  let severity: ErrorSeverity = 'minor';

  // 한국인 학습자 빈출 패턴 로컬 정밀 진단
  if (/\bdiscuss about\b/i.test(trimmed)) {
    better = trimmed.replace(/\bdiscuss about\b/gi, 'discuss');
    reason = "'discuss'는 타동사이므로 전치사 'about' 없이 바로 목적어를 써야 자연스럽습니다.";
    category = 'prepositions';
    severity = 'moderate';
  } else if (/\bi want\s+(a|an|to|some)?\s*/i.test(trimmed) && scenarioId === 'cafe') {
    better = trimmed.replace(/^i want\b/i, "Could I get") + (trimmed.endsWith('?') ? '' : ', please?');
    reason = "카페나 매장에서 'I want ~' 대신 'Could I get ~, please?'를 쓰면 훨씬 세련되고 정중한 원어민 표현이 됩니다.";
    category = 'formal_informal';
    severity = 'moderate';
  } else if (/\bmore better\b/i.test(trimmed)) {
    better = trimmed.replace(/\bmore better\b/gi, 'much better');
    reason = "비교급 'better' 앞에는 'more' 대신 강조 부사 'much' 또는 'way'를 사용합니다.";
    category = 'grammar';
    severity = 'critical';
  } else if (/\bexplain me\b/i.test(trimmed)) {
    better = trimmed.replace(/\bexplain me\b/gi, 'explain to me');
    reason = "'explain'은 사람 목적어 앞에 반드시 전치사 'to'(explain to me)가 필요합니다.";
    category = 'prepositions';
    severity = 'moderate';
  } else if (!/[.?!]$/.test(trimmed)) {
    better = `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}.`;
    reason = '문장 호흡이 자연스러워요! 원어민처럼 끝음 처리를 또렷하게 마무리해 보세요.';
  }

  const scenarioReplies: Record<
    string,
    Array<{ reply: string; ko: string; hints: string[] }>
  > = {
    cafe: [
      {
        reply: 'Sure thing! Would you like that for here or to go, and what size can I get you?',
        ko: '물론이죠! 매장에서 드시나요, 가져가시나요? 사이즈는 어떻게 해드릴까요?',
        hints: [
          'Medium size, to go, please.',
          "I'll have a regular size for here, thanks!",
          'Could you make it with oat milk, to go?',
        ],
      },
      {
        reply: 'Got it! Would you care for a warm croissant or muffin to go with your drink?',
        ko: '알겠습니다! 음료와 함께 드실 따뜻한 크루아상이나 머핀도 필요하신가요?',
        hints: [
          "That'll be all for today, thank you!",
          'Ooh, an almond croissant sounds amazing.',
          'Just the drink for me today, thanks!',
        ],
      },
    ],
    airport: [
      {
        reply: 'Thank you. How many days will you be staying, and do you have a return ticket?',
        ko: '감사합니다. 며칠간 체류하실 예정이며, 왕복 항공권을 소지하고 계신가요?',
        hints: [
          "I'm staying for a week, and here is my return ticket.",
          "I'll be here for five days and flying back next Friday.",
          'Yes, here is my itinerary and hotel confirmation.',
        ],
      },
      {
        reply: 'Everything looks good. Enjoy your stay in the United States!',
        ko: '모두 확인되었습니다. 미국에서 즐거운 시간 보내세요!',
        hints: [
          'Thank you so much! Have a great day.',
          'Thanks! Which way is baggage claim?',
          'Appreciate it, thank you!',
        ],
      },
    ],
    meeting: [
      {
        reply: 'Makes total sense. What is the biggest blocker we should tackle first today?',
        ko: '충분히 이해됩니다. 오늘 우리가 가장 먼저 해결해야 할 핵심 이슈는 무엇인가요?',
        hints: [
          'We need final sign-off on the design specs by tomorrow.',
          "Let's align on the API timeline first.",
          'Testing on mobile devices is our top priority right now.',
        ],
      },
      {
        reply: "Great call. Let's sync up again on Thursday morning to check our progress!",
        ko: '좋은 판단이네요. 목요일 오전에 다시 모여 진행 상황을 점검하죠!',
        hints: [
          "Sounds like a plan! I'll send a calendar invite.",
          'Perfect, talk to you on Thursday!',
          "Awesome, I'll share the meeting notes in Slack.",
        ],
      },
    ],
    friend: [
      {
        reply: 'No way, that sounds awesome! Have you tried any good spots around town lately?',
        ko: '와, 진짜 재밌겠다! 요즘 동네에 가본 괜찮은 맛집이나 핫플 있어?',
        hints: [
          'Actually, I found a super cozy brunch café last weekend!',
          "Not yet, I've mostly been staying in—any recommendations?",
          'Yeah! There is a great pasta place we should check out together.',
        ],
      },
      {
        reply: "Ooh, count me in! Let's definitely go together this Saturday afternoon.",
        ko: '오, 나도 껴줘! 이번 주 토요일 오후에 꼭 같이 가보자.',
        hints: [
          "Deal! Let's meet around 1 PM.",
          "Sounds great, I'll text you on Friday!",
          "Can't wait! See you this weekend.",
        ],
      },
    ],
  };

  const pool = scenarioReplies[scenarioId] || scenarioReplies.cafe;
  const picked = pool[turnCount % pool.length];

  return {
    reply: picked.reply,
    replyKo: picked.ko,
    betterExpression: better,
    correctionReasonKo: reason,
    errorCategory: category,
    severity,
    nextHints: picked.hints,
  };
}
