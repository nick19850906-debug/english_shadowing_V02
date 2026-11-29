/**
 * Warm Studio v4 기본 상수, 튜터 페르소나 3인, 내장 덱, 유튜브 프리셋, 롤플레이 시나리오 및 발음 사전
 *
 * [실생활 비유]
 * 어학원의 '전임 강사진 프로필 카드, 기본 교재 세트, 발음 교정 사전'을 모아둔 자료실입니다.
 */
import type {
  RoleplayScenario,
  ShadowDeck,
  TutorId,
  TutorPersona,
  YoutubePreset,
} from '../types/studio';

export const STORAGE_KEY = 'antigravity_warm_v4_state';
export const FLUENT_LOCAL_DB_KEY = 'antigravity_fluent_hybrid_6db_v1';

// [1구역: AI 튜터 페르소나 3인 (Maya / Liam / Victoria)]
export const TUTORS: Record<TutorId, TutorPersona> = {
  maya: {
    id: 'maya',
    name: 'Maya 튜터',
    styleBadge: '다정한 코칭',
    voiceName: 'Zephyr',
    greeting:
      '"천천히 한 번 들어보고, 리듬을 타듯 편하게 따라 말해 보세요! 틀려도 전혀 괜찮아요 ☀️"',
    desc: '따뜻하고 편안한 분위기에서 자신감을 키워주는 튜터',
    systemTone:
      'warm, encouraging, gentle, and cheerful English tutor who praises effort first before giving clear tips',
    avatarSvg: `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#FFE8D6"/><circle cx="40" cy="34" r="18" fill="#FDBA74"/><path d="M20 34c0-14 10-22 20-22s20 8 20 22c0-6-5-11-12-12-5 4-11 4-16 0-7 1-12 6-12 12Z" fill="#5C3A21"/><circle cx="33" cy="35" r="2.3" fill="#2C221E"/><circle cx="47" cy="35" r="2.3" fill="#2C221E"/><path d="M34 43c2.5 3 9.5 3 12 0" stroke="#9A3412" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="29" cy="40" r="3" fill="#FB7185" opacity="0.35"/><circle cx="51" cy="40" r="3" fill="#FB7185" opacity="0.35"/><path d="M18 76c3-14 12-20 22-20s19 6 22 20" fill="#FB923C"/></svg>`,
  },
  liam: {
    id: 'liam',
    name: 'Liam 튜터',
    styleBadge: '실전 균형',
    voiceName: 'Puck',
    greeting:
      '"핵심 강세와 연음 리듬을 딱 짚어드릴게요. 원어민처럼 자연스럽게 이어 말해 봅시다 ☕"',
    desc: '실전 비즈니스와 일상 리듬을 균형 있게 잡아주는 튜터',
    systemTone:
      'balanced, friendly, practical American English coach focusing on natural phrasing and rhythm',
    avatarSvg: `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#FEF3C7"/><circle cx="40" cy="34" r="17" fill="#FED7AA"/><path d="M23 30c1-12 10-18 18-18 9 0 16 6 16 17-4-4-10-6-17-5-7 1-13 2-17 6Z" fill="#43302B"/><circle cx="34" cy="35" r="2.2" fill="#2C221E"/><circle cx="46" cy="35" r="2.2" fill="#2C221E"/><path d="M35 43c2 2.2 8 2.2 10 0" stroke="#7C2D12" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M18 76c3-14 12-20 22-20s19 6 22 20" fill="#0D9488"/></svg>`,
  },
  victoria: {
    id: 'victoria',
    name: 'Victoria 튜터',
    styleBadge: '정교한 교정',
    voiceName: 'Kore',
    greeting:
      '"작은 전치사 하나, 끝음 처리 하나가 원어민 뉘앙스를 결정합니다. 정확하게 다듬어 드릴게요 🎓"',
    desc: '발음·억양·뉘앙스를 정밀하게 코칭하는 프리미엄 튜터',
    systemTone:
      'precise, polished, constructive yet warm British/international English pronunciation specialist',
    avatarSvg: `<svg viewBox="0 0 80 80" class="w-full h-full"><rect width="80" height="80" fill="#FCE7F3"/><circle cx="40" cy="34" r="17" fill="#FDE68A"/><path d="M21 37c0-16 9-25 19-25s19 9 19 25c-2-9-8-14-19-14s-17 5-19 14Z" fill="#3B2F2F"/><circle cx="34" cy="35" r="2.1" fill="#2C221E"/><circle cx="46" cy="35" r="2.1" fill="#2C221E"/><rect x="29" y="31" width="10" height="7" rx="3" fill="none" stroke="#9D174D" stroke-width="1.6"/><rect x="41" y="31" width="10" height="7" rx="3" fill="none" stroke="#9D174D" stroke-width="1.6"/><line x1="39" y1="34.5" x2="41" y2="34.5" stroke="#9D174D" stroke-width="1.6"/><path d="M36 43.5c2 1.8 6 1.8 8 0" stroke="#9D174D" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M18 76c3-14 12-20 22-20s19 6 22 20" fill="#E11D48"/></svg>`,
  },
};

// [2구역: 기본 내장 섀도잉 덱 (CEFR 레벨 및 마이크로 청크 포함)]
export const BUILTIN_DECKS: Record<string, ShadowDeck> = {
  daily: {
    id: 'daily',
    title: '☕ 일상 스몰토크',
    sentences: [
      {
        en: "I've been meaning to catch up with you for ages.",
        ko: '오래전부터 너랑 꼭 근황 토크하고 싶었어.',
        chunks: ["I've been meaning to", 'catch up with you', 'for ages.'],
        tip: "'catch up'은 [캐쳡], 'for ages'는 [퍼레이지즈]처럼 자연스럽게 이어 발음해 보세요.",
        cefr: 'B1',
      },
      {
        en: 'Could I grab an iced oat latte with a little less ice?',
        ko: '얼음 조금 적게 넣은 아이스 오트 라떼 한 잔 주실 수 있나요?',
        chunks: ['Could I grab', 'an iced oat latte', 'with a little less ice?'],
        tip: "'Could I'는 [쿠다이], 'grab an'은 [그래번]으로 부드럽게 연음됩니다.",
        cefr: 'A2',
      },
      {
        en: "To be honest, I'm still trying to wrap my head around it.",
        ko: '솔직히 말하면, 아직 그걸 완전히 이해하려고 애쓰는 중이야.',
        chunks: ['To be honest,', "I'm still trying to", 'wrap my head around it.'],
        tip: "'around it'은 [어라운딧]으로 끝소리를 자연스럽게 연결하세요.",
        cefr: 'B2',
      },
      {
        en: 'It totally slipped my mind, thanks for reminding me!',
        ko: '완전히 깜빡했네, 알려줘서 정말 고마워!',
        chunks: ['It totally slipped', 'my mind,', 'thanks for reminding me!'],
        tip: "'slipped my'에서 p/d 소리를 약하게 삼키고 리듬감 있게 넘어가세요.",
        cefr: 'B1',
      },
    ],
  },
  business: {
    id: 'business',
    title: '💼 비즈니스 미팅',
    sentences: [
      {
        en: "Let's make sure we're all on the same page before moving forward.",
        ko: '다음 단계로 넘어가기 전에 우리 모두 같은 방향을 보고 있는지 확인하죠.',
        chunks: ["Let's make sure", "we're all on the same page", 'before moving forward.'],
        tip: "'same page'에 확실한 강세를 두면 프로페셔널하게 들립니다.",
        cefr: 'B2',
      },
      {
        en: 'Could you walk us through the key takeaways from last quarter?',
        ko: '지난 분기의 핵심 요약 사항을 간단히 설명해 주실 수 있을까요?',
        chunks: ['Could you walk us through', 'the key takeaways', 'from last quarter?'],
        tip: "'walk us through'를 한 단어처럼 [워커스 쓰루]로 매끄럽게 이어보세요.",
        cefr: 'B2',
      },
      {
        en: "I'd love to circle back on this once we have the updated figures.",
        ko: '업데이트된 수치가 나오면 이 안건을 다시 논의하고 싶습니다.',
        chunks: ["I'd love to circle back", 'on this', 'once we have the updated figures.'],
        tip: "'circle back'은 회의에서 '나중에 다시 얘기하자'는 최고의 네이티브 표현입니다.",
        cefr: 'C1',
      },
    ],
  },
  travel: {
    id: 'travel',
    title: '✈️ 여행 · 공항',
    sentences: [
      {
        en: 'Is there any chance I could get a window seat for this flight?',
        ko: '혹시 이 항공편 창가 좌석으로 배정받을 수 있을까요?',
        chunks: ['Is there any chance', 'I could get a window seat', 'for this flight?'],
        tip: "'Is there any chance'는 정중하게 부탁할 때 만능으로 쓰이는 패턴입니다.",
        cefr: 'B1',
      },
      {
        en: "I'm here for a five-day sightseeing trip and staying near downtown.",
        ko: '5일간 관광하러 왔고 시내 근처에서 머물 예정입니다.',
        chunks: ["I'm here for", 'a five-day sightseeing trip', 'and staying near downtown.'],
        tip: "'five-day'와 'sightseeing'의 앞 음절에 또렷하게 강세를 주세요.",
        cefr: 'A2',
      },
      {
        en: 'Excuse me, could you point me toward the nearest subway station?',
        ko: '실례지만 가장 가까운 지하철역 방향을 알려주시겠어요?',
        chunks: ['Excuse me,', 'could you point me toward', 'the nearest subway station?'],
        tip: "'point me toward'의 t는 부드럽게 흘려 발음하면 자연스럽습니다.",
        cefr: 'A2',
      },
    ],
  },
};

// [3구역: 유튜브 추천 영상 프리셋 3종]
export const YT_PRESETS: Record<'friends' | 'simon' | 'steve', YoutubePreset> = {
  friends: {
    url: 'https://www.youtube.com/watch?v=kRYUkGXdYOg',
    videoId: 'kRYUkGXdYOg',
    title: 'The Irresistible Cheesecake | FRIENDS (Warner Bros. TV)',
    channel: 'Warner Bros. TV',
    segments: [
      {
        startSec: 4,
        endSec: 11,
        en: 'Oh my God, this is the best cheesecake I have ever had in my entire life.',
        ko: '세상에, 이건 내 평생 먹어본 치즈케이크 중에 최고야.',
        chunks: ['Oh my God,', 'this is the best cheesecake', 'I have ever had', 'in my entire life.'],
        tip: "'best cheesecake'과 'entire life'에 감정을 실어 강하게 강조해 보세요.",
      },
      {
        startSec: 12,
        endSec: 19,
        en: "Where did you get this? It wasn't even addressed to us!",
        ko: '이거 어디서 났어? 우리 앞으로 온 것도 아니었잖아!',
        chunks: ['Where did you get this?', "It wasn't even", 'addressed to us!'],
        tip: "'Where did you'는 [웨어디쥬]처럼 자연스럽게 축약됩니다.",
      },
      {
        startSec: 20,
        endSec: 27,
        en: "We should probably give it back before anyone notices it's missing.",
        ko: '누가 없어진 걸 눈치채기 전에 아마 돌려줘야 할 거야.',
        chunks: ['We should probably', 'give it back', "before anyone notices it's missing."],
        tip: "'give it back'을 [기빗백] 한 덩어리로 리듬감 있게 말해보세요.",
      },
      {
        startSec: 28,
        endSec: 36,
        en: "Just one more tiny bite, and then I promise we'll take it downstairs.",
        ko: '딱 한 입만 더 먹고, 그다음엔 진짜 아래층에 갖다 줄게 약속해.',
        chunks: ['Just one more tiny bite,', 'and then I promise', "we'll take it downstairs."],
        tip: "'take it'은 [테이킷]으로 연결하고 'tiny bite'를 귀엽게 살려보세요.",
      },
      {
        startSec: 37,
        endSec: 45,
        en: 'Are we really eating cheesecake off the hallway floor right now?',
        ko: '우리 지금 진짜로 복도 바닥에 떨어진 치즈케이크를 먹고 있는 거야?',
        chunks: ['Are we really', 'eating cheesecake', 'off the hallway floor right now?'],
        tip: "의문문 끝부분 'right now?'의 억양을 자연스럽게 올려보세요.",
      },
    ],
  },
  simon: {
    url: 'https://www.youtube.com/watch?v=qp0HIF3SfI4',
    videoId: 'qp0HIF3SfI4',
    title: 'How Great Leaders Inspire Action | Simon Sinek (TED)',
    channel: 'TED',
    segments: [
      {
        startSec: 120,
        endSec: 128,
        en: "People don't buy what you do; they buy why you do it.",
        ko: '사람들은 당신이 무엇을 하는지를 사지 않고, 왜 하는지를 삽니다.',
        chunks: ["People don't buy", 'what you do;', 'they buy why you do it.'],
        tip: "'what'과 'why'를 대비시켜 또렷하게 강세를 주는 것이 핵심입니다.",
      },
      {
        startSec: 129,
        endSec: 137,
        en: 'Every single organization on the planet knows what they do.',
        ko: '지구상의 모든 조직은 자신이 무엇을 하는지 알고 있습니다.',
        chunks: ['Every single organization', 'on the planet', 'knows what they do.'],
        tip: "'on the planet'을 하나의 리듬 덩어리로 부드럽게 넘어가세요.",
      },
      {
        startSec: 138,
        endSec: 147,
        en: 'Very few people or organizations know why they do what they do.',
        ko: '자신이 왜 그 일을 하는지 아는 사람이나 조직은 극소수입니다.',
        chunks: ['Very few people', 'or organizations', 'know why they do what they do.'],
        tip: "'Very few'를 천천히 힘주어 발음하면 설득력이 높아집니다.",
      },
      {
        startSec: 148,
        endSec: 157,
        en: 'The goal is not to do business with everybody who needs what you have.',
        ko: '목표는 당신이 가진 것을 필요로 하는 모든 사람과 거래하는 게 아닙니다.',
        chunks: ['The goal is not', 'to do business with everybody', 'who needs what you have.'],
        tip: "'not'에 확실히 힘을 주고 문장 끝을 차분하게 내려주세요.",
      },
      {
        startSec: 158,
        endSec: 167,
        en: 'The goal is to do business with people who believe what you believe.',
        ko: '목표는 당신이 믿는 것을 함께 믿는 사람들과 일하는 것입니다.',
        chunks: ['The goal is to do business', 'with people', 'who believe what you believe.'],
        tip: "'believe' 두 번을 리듬감 있게 강조하며 마무리해 보세요.",
      },
    ],
  },
  steve: {
    url: 'https://www.youtube.com/watch?v=UF8uR6Z6KLc',
    videoId: 'UF8uR6Z6KLc',
    title: "Steve Jobs' 2005 Stanford Commencement Address",
    channel: 'Stanford',
    segments: [
      {
        startSec: 270,
        endSec: 279,
        en: "You can't connect the dots looking forward; you can only connect them looking backwards.",
        ko: '앞을 내다보며 점들을 이을 수는 없고, 뒤를 돌아볼 때만 이을 수 있습니다.',
        chunks: [
          "You can't connect the dots",
          'looking forward;',
          'you can only connect them',
          'looking backwards.',
        ],
        tip: "'looking forward'와 'looking backwards'의 대조 억양을 살려보세요.",
      },
      {
        startSec: 280,
        endSec: 288,
        en: 'So you have to trust that the dots will somehow connect in your future.',
        ko: '그러니 그 점들이 미래에 어떻게든 이어질 거라고 믿어야 합니다.',
        chunks: ['So you have to trust', 'that the dots', 'will somehow connect in your future.'],
        tip: "'have to'는 [해프투]로 가볍게, 'trust'에 따뜻한 힘을 실으세요.",
      },
      {
        startSec: 540,
        endSec: 549,
        en: 'The only way to do great work is to love what you do.',
        ko: '위대한 일을 하는 유일한 방법은 당신이 하는 일을 사랑하는 것입니다.',
        chunks: ['The only way', 'to do great work', 'is to love what you do.'],
        tip: "'great work'와 'love'에 진심을 담아 또렷하게 발음하세요.",
      },
      {
        startSec: 550,
        endSec: 558,
        en: "If you haven't found it yet, keep looking and don't settle.",
        ko: '아직 찾지 못했다면, 계속 찾으세요. 그리고 안주하지 마세요.',
        chunks: ["If you haven't found it yet,", 'keep looking', "and don't settle."],
        tip: "'found it'은 [파운딧]으로 연음하고 'don't settle'을 힘있게 끊어주세요.",
      },
      {
        startSec: 845,
        endSec: 854,
        en: 'Stay hungry, stay foolish, and have the courage to follow your heart.',
        ko: '늘 갈망하고, 늘 우직하게, 자신의 마음을 따를 용기를 가지세요.',
        chunks: ['Stay hungry,', 'stay foolish,', 'and have the courage to follow your heart.'],
        tip: "짧은 휴지(Pause)를 두고 'Stay hungry, stay foolish'를 또박또박 말해보세요.",
      },
    ],
  },
};

// [4구역: 롤플레잉 실전 시나리오 4종]
export const RP_SCENARIOS: RoleplayScenario[] = [
  {
    id: 'cafe',
    badge: '☕ 뉴욕 카페 주문',
    title: '뉴욕 감성 카페에서 음료 커스텀 주문하기',
    cefr: 'A2',
    opening:
      'Hi there! Welcome to Sunny Roast Coffee. What can I get started for you today?',
    hints: [
      'Hi! Could I get an iced oat latte, please?',
      "What's your most popular seasonal drink?",
      "I'd like a cappuccino with a little less foam.",
    ],
  },
  {
    id: 'airport',
    badge: '✈️ 공항 입국 심사',
    title: '미국 공항 입국 심사관과 자연스럽게 대화하기',
    cefr: 'B1',
    opening:
      'Good afternoon. Passport, please. What is the purpose of your visit to the United States?',
    hints: [
      "I'm here for a five-day vacation.",
      "I'm visiting for a business conference downtown.",
      "I'll be staying at a hotel near Central Park.",
    ],
  },
  {
    id: 'meeting',
    badge: '💼 글로벌 팀 미팅',
    title: '해외 팀원과 프로젝트 일정 조율하기',
    cefr: 'B2',
    opening:
      "Hey! Thanks for hopping on the call. How are things looking on your end for next week's launch?",
    hints: [
      'Everything is mostly on track, just polishing a few details.',
      'We might need two extra days to finish testing.',
      'Could we quickly review the top priorities together?',
    ],
  },
  {
    id: 'friend',
    badge: '🌿 주말 수다 타임',
    title: '오랜만에 만난 원어민 친구와 근황 나누기',
    cefr: 'B1',
    opening: "Hey! It's been forever! How have you been? Got any fun plans for the weekend?",
    hints: [
      "I've been super busy lately, mostly working on a cool project!",
      'Nothing too crazy, probably just grabbing brunch and relaxing.',
      "I'm thinking of checking out that new bakery nearby.",
    ],
  },
];

// [5구역: 정밀 퍼지 매칭용 축약형 사전 & 동음이의어 그룹]
export const CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am',
  "i've": 'i have',
  "i'll": 'i will',
  "i'd": 'i would',
  "you're": 'you are',
  "you've": 'you have',
  "you'll": 'you will',
  "you'd": 'you would',
  "we're": 'we are',
  "we've": 'we have',
  "we'll": 'we will',
  "we'd": 'we would',
  "they're": 'they are',
  "they've": 'they have',
  "they'll": 'they will',
  "he's": 'he is',
  "she's": 'she is',
  "it's": 'it is',
  "that's": 'that is',
  "there's": 'there is',
  "what's": 'what is',
  "who's": 'who is',
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "can't": 'cannot',
  "cannot": 'can not',
  "won't": 'will not',
  "wouldn't": 'would not',
  "couldn't": 'could not',
  "shouldn't": 'should not',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "haven't": 'have not',
  "hasn't": 'has not',
  "let's": 'let us',
  gonna: 'going to',
  wanna: 'want to',
  gotta: 'got to',
};

export const HOMOPHONE_GROUPS: string[][] = [
  ['to', 'too', 'two'],
  ['for', 'four'],
  ['there', 'their', 'theyre'],
  ['your', 'youre'],
  ['its', 'itz'],
  ['hear', 'here'],
  ['know', 'no'],
  ['right', 'write'],
  ['sea', 'see'],
  ['buy', 'by', 'bye'],
  ['one', 'won'],
  ['hour', 'our'],
  ['wait', 'weight'],
  ['peace', 'piece'],
  ['meet', 'meat'],
  ['new', 'knew'],
  ['week', 'weak'],
  ['sun', 'son'],
  ['flower', 'flour'],
  ['wear', 'where'],
];
