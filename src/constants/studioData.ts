/**
 * Calm Editorial v5 기본 상수, 반실사 튜터 페르소나 3인, 내장 덱, 유튜브 프리셋, 롤플레이 시나리오 및 발음 사전
 * (src/constants/studioData.ts)
 *
 * [실생활 비유]
 * 스튜디오의 '전임 원어민 강사진 프로필 카드(초상화 프롬프트 + 고품질 SVG 폴백), 기본 교재 세트, 발음 교정 사전'을
 * 한곳에 깔끔하게 모아둔 자료실입니다.
 */
import type {
  RoleplayScenario,
  ShadowDeck,
  TutorId,
  TutorPersona,
} from '../types/studio';

export const STORAGE_KEY = 'antigravity_calm_v5_state';
export const LEGACY_STORAGE_KEY = 'antigravity_warm_v4_state';
export const PORTRAIT_STORAGE_KEY = 'antigravity_tutor_portraits_v1';
export const FLUENT_LOCAL_DB_KEY = 'antigravity_fluent_hybrid_6db_v1';

// [0구역: 재생 속도 순환 스텝 (Calm Editorial v5 표준)]
export const SPEED_STEPS = [
  { value: 0.8, label: '천천히 0.8x', shortLabel: '0.8x' },
  { value: 1.0, label: '보통 1.0x', shortLabel: '1.0x' },
  { value: 1.15, label: '빠르게 1.15x', shortLabel: '1.15x' },
] as const;

// [1구역: 반실사 AI 튜터 페르소나 3인 (Maya / Liam / Victoria)]
export const TUTORS: Record<TutorId, TutorPersona> = {
  maya: {
    id: 'maya',
    name: 'Maya 튜터',
    shortName: 'Maya',
    styleBadge: '다정한 코칭',
    voiceName: 'Zephyr',
    greeting:
      '"천천히 원어민 발음을 한 번 들어보고, 리듬을 타듯 편하게 따라 말해 보세요. 틀려도 전혀 괜찮아요 ☀️"',
    desc: '부담 없이 영어로 대화해 보세요. 더 자연스러운 표현도 알려드려요.',
    systemTone:
      'warm, encouraging, gentle, and cheerful English tutor who praises effort first before giving clear tips',
    portraitPrompt:
      'A refined, charming semi-realistic 3D editorial portrait of Maya, a friendly late-20s female English tutor. Pixar-meets-modern-editorial illustration style, soft wavy chestnut brown hair, sparkling warm hazel eyes, gentle welcoming smile, wearing a cozy cream knit cardigan over a soft terracotta top. Sunlit warm linen studio backdrop with soft bokeh, delicate golden rim lighting, natural skin texture, high aesthetic quality, centered head-and-shoulders portrait, no text, no watermark.',
    defaultPortraitUrl: '/tutors/maya.jpg',
    avatarSvg: `<svg viewBox="0 0 120 120" class="w-full h-full"><defs><radialGradient id="mBg" cx="35%" cy="25%" r="80%"><stop offset="0%" stop-color="#FFF5EB"/><stop offset="100%" stop-color="#F2D7C0"/></radialGradient><linearGradient id="mHair" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#6B442E"/><stop offset="55%" stop-color="#4A2C1D"/><stop offset="100%" stop-color="#361E13"/></linearGradient><radialGradient id="mSkin" cx="42%" cy="38%" r="65%"><stop offset="0%" stop-color="#FDE3CE"/><stop offset="72%" stop-color="#F1C3A2"/><stop offset="100%" stop-color="#DDA27C"/></radialGradient><linearGradient id="mCoat" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#E47B4A"/><stop offset="100%" stop-color="#BF582A"/></linearGradient></defs><rect width="120" height="120" fill="url(#mBg)"/><circle cx="96" cy="24" r="22" fill="#FFFFFF" opacity="0.35"/><path d="M26 62c0-25 14-44 34-44s34 19 34 44c0 16-5 27-11 33H37c-6-6-11-17-11-33Z" fill="url(#mHair)"/><path d="M24 120c4-22 18-32 36-32s32 10 36 32Z" fill="url(#mCoat)"/><path d="M46 88c4 9 10 13 14 13s10-4 14-13l-14 3-14-3Z" fill="#FAF2EA"/><rect x="52" y="72" width="16" height="19" rx="7" fill="#E6B28D"/><ellipse cx="60" cy="54" rx="23" ry="25" fill="url(#mSkin)"/><path d="M35 47c4-19 15-26 27-26 13 0 22 9 24 26-5-7-12-11-22-12-9 5-20 8-29 12Z" fill="url(#mHair)"/><path d="M45 30c6-5 15-7 23-5" stroke="#9B6E52" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.55"/><ellipse cx="46" cy="60" rx="5.5" ry="3.2" fill="#E5836B" opacity="0.28"/><ellipse cx="74" cy="60" rx="5.5" ry="3.2" fill="#E5836B" opacity="0.28"/><path d="M44 48c3-2 7-2 10 0" stroke="#533222" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M66 48c3-2 7-2 10 0" stroke="#533222" stroke-width="1.8" fill="none" stroke-linecap="round"/><ellipse cx="49" cy="54" rx="3.4" ry="3.8" fill="#2A1D17"/><ellipse cx="71" cy="54" rx="3.4" ry="3.8" fill="#2A1D17"/><circle cx="50.3" cy="52.6" r="1.2" fill="#FFFFFF"/><circle cx="72.3" cy="52.6" r="1.2" fill="#FFFFFF"/><path d="M58.5 59.5c1 1.2 2 1.2 3 0" stroke="#C98A68" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="M53 65.5c4 3.5 10 3.5 14 0" stroke="#B24E3B" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>`,
  },
  liam: {
    id: 'liam',
    name: 'Liam 튜터',
    shortName: 'Liam',
    styleBadge: '실전 균형',
    voiceName: 'Puck',
    greeting:
      '"핵심 강세와 연음 리듬을 딱 짚어드릴게요. 원어민처럼 자연스럽게 이어 말해 봅시다 ☕"',
    desc: '실전 비즈니스와 일상 리듬을 균형 있게 잡아주는 튜터',
    systemTone:
      'balanced, friendly, practical American English coach focusing on natural phrasing and rhythm',
    portraitPrompt:
      'A refined, approachable semi-realistic 3D editorial portrait of Liam, a friendly early-30s male American English tutor. Pixar-meets-editorial illustration aesthetic, neatly tousled dark espresso hair, bright warm eyes, confident relaxed smile, wearing a stylish sage-green overshirt layered over a clean ivory crew-neck tee. Warm sunlit cozy cafe studio backdrop with creamy bokeh, soft golden lighting, crisp details, centered head-and-shoulders portrait, no text, no watermark.',
    defaultPortraitUrl: '/tutors/liam.jpg',
    avatarSvg: `<svg viewBox="0 0 120 120" class="w-full h-full"><defs><radialGradient id="lBg" cx="30%" cy="25%" r="80%"><stop offset="0%" stop-color="#F4F7F4"/><stop offset="100%" stop-color="#D7E5DC"/></radialGradient><linearGradient id="lHair" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#4A3A30"/><stop offset="100%" stop-color="#271E19"/></linearGradient><radialGradient id="lSkin" cx="44%" cy="38%" r="65%"><stop offset="0%" stop-color="#FCE0C8"/><stop offset="75%" stop-color="#EBBF9B"/><stop offset="100%" stop-color="#D49E77"/></radialGradient><linearGradient id="lShirt" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#4A8B77"/><stop offset="100%" stop-color="#2F6252"/></linearGradient></defs><rect width="120" height="120" fill="url(#lBg)"/><circle cx="24" cy="26" r="20" fill="#FFFFFF" opacity="0.4"/><path d="M22 120c5-23 18-32 38-32s33 9 38 32Z" fill="url(#lShirt)"/><path d="M47 88l13 15 13-15Z" fill="#FAF7F2"/><rect x="51" y="71" width="18" height="20" rx="8" fill="#DFAB84"/><ellipse cx="60" cy="53" rx="22" ry="25" fill="url(#lSkin)"/><path d="M36 47c0-18 11-29 26-29 14 0 23 10 23 26-4-7-10-10-19-9-11 1-21 4-30 12Z" fill="url(#lHair)"/><path d="M44 26c8-5 19-6 27-2" stroke="#7A6557" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.45"/><path d="M43 47c3.5-1.8 8-1.8 11 0" stroke="#3B2C24" stroke-width="2.1" fill="none" stroke-linecap="round"/><path d="M66 47c3.5-1.8 8-1.8 11 0" stroke="#3B2C24" stroke-width="2.1" fill="none" stroke-linecap="round"/><ellipse cx="49" cy="53.5" rx="3.2" ry="3.5" fill="#231A15"/><ellipse cx="71" cy="53.5" rx="3.2" ry="3.5" fill="#231A15"/><circle cx="50.2" cy="52.3" r="1.15" fill="#FFFFFF"/><circle cx="72.2" cy="52.3" r="1.15" fill="#FFFFFF"/><path d="M58.5 59.5c1 1.2 2 1.2 3 0" stroke="#C28460" stroke-width="1.5" fill="none" stroke-linecap="round"/><path d="M53.5 65.5c4 3 9 3 13 0" stroke="#8C4A32" stroke-width="2.2" fill="none" stroke-linecap="round"/></svg>`,
  },
  victoria: {
    id: 'victoria',
    name: 'Victoria 튜터',
    shortName: 'Victoria',
    styleBadge: '정교한 교정',
    voiceName: 'Kore',
    greeting:
      '"작은 전치사 하나, 끝음 처리 하나가 원어민 뉘앙스를 결정합니다. 정확하게 다듬어 드릴게요 🎓"',
    desc: '발음·억양·뉘앙스를 정밀하게 코칭하는 프리미엄 튜터',
    systemTone:
      'precise, polished, constructive yet warm British/international English pronunciation specialist',
    portraitPrompt:
      'A refined, charming semi-realistic 3D editorial portrait of Victoria, a warm and poised early-30s British female English tutor. Pixar-meets-luxury-editorial illustration style, glossy dark auburn hair styled in a chic soft low bun with loose framing strands, delicate minimalist thin gold-rimmed glasses, intelligent warm smile, wearing a tailored warm caramel blazer over an ivory silk blouse. Sunlit warm boutique library backdrop with soft bokeh, studio lighting, centered head-and-shoulders portrait, no text, no watermark.',
    defaultPortraitUrl: '/tutors/victoria.jpg',
    avatarSvg: `<svg viewBox="0 0 120 120" class="w-full h-full"><defs><radialGradient id="vBg" cx="35%" cy="25%" r="80%"><stop offset="0%" stop-color="#FDF4F0"/><stop offset="100%" stop-color="#EAD4CB"/></radialGradient><linearGradient id="vHair" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#6E352B"/><stop offset="100%" stop-color="#3B1A16"/></linearGradient><radialGradient id="vSkin" cx="44%" cy="38%" r="65%"><stop offset="0%" stop-color="#FFE9DA"/><stop offset="74%" stop-color="#F3C9B0"/><stop offset="100%" stop-color="#DEA588"/></radialGradient><linearGradient id="vJacket" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#A8574C"/><stop offset="100%" stop-color="#7D3B32"/></linearGradient></defs><rect width="120" height="120" fill="url(#vBg)"/><circle cx="60" cy="22" r="14" fill="url(#vHair)"/><path d="M23 120c5-22 18-32 37-32s32 10 37 32Z" fill="url(#vJacket)"/><path d="M47 88l13 18 13-18Z" fill="#FFF8F2"/><rect x="52" y="71" width="16" height="19" rx="7" fill="#E6B69A"/><ellipse cx="60" cy="54" rx="22" ry="24.5" fill="url(#vSkin)"/><path d="M36 51c0-20 10-31 24-31s24 11 24 31c-4-11-11-17-24-17s-20 6-24 17Z" fill="url(#vHair)"/><ellipse cx="47" cy="60" rx="5" ry="2.8" fill="#DF7A72" opacity="0.25"/><ellipse cx="73" cy="60" rx="5" ry="2.8" fill="#DF7A72" opacity="0.25"/><ellipse cx="49" cy="54" rx="3.2" ry="3.5" fill="#2A1B18"/><ellipse cx="71" cy="54" rx="3.2" ry="3.5" fill="#2A1B18"/><circle cx="50.2" cy="52.8" r="1.15" fill="#FFFFFF"/><circle cx="72.2" cy="52.8" r="1.15" fill="#FFFFFF"/><rect x="41" y="48.5" width="16" height="11" rx="5.5" fill="#FFFFFF" fill-opacity="0.14" stroke="#B68B4C" stroke-width="1.6"/><rect x="63" y="48.5" width="16" height="11" rx="5.5" fill="#FFFFFF" fill-opacity="0.14" stroke="#B68B4C" stroke-width="1.6"/><line x1="57" y1="53.5" x2="63" y2="53.5" stroke="#B68B4C" stroke-width="1.6"/><path d="M54 65.5c3.5 2.8 8.5 2.8 12 0" stroke="#A64842" stroke-width="2.1" fill="none" stroke-linecap="round"/></svg>`,
  },
};

// [2구역: 기본 내장 섀도잉 덱 (Calm Editorial v5 표준)]
export const BUILTIN_DECKS: Record<string, ShadowDeck> = {
  daily: {
    id: 'daily',
    title: '☕ 일상 회화',
    sentences: [
      {
        en: "I've been meaning to catch up with you for ages.",
        ko: '오래전부터 너랑 꼭 근황 토크하고 싶었어.',
        chunks: ["I've been meaning to", 'catch up with you', 'for ages.'],
        tip: "'catch up'은 [캐쳡], 'for ages'는 [퍼레이지즈]처럼 부드럽게 이어 발음해 보세요.",
        cefr: 'B1',
      },
      {
        en: 'Could I grab an iced oat latte with a little less ice?',
        ko: '얼음 조금 적게 넣은 아이스 오트 라떼 한 잔 주실 수 있나요?',
        chunks: ['Could I grab', 'an iced oat latte', 'with a little less ice?'],
        tip: "'Could I'는 [쿠다이], 'grab an'은 [그래번]으로 자연스럽게 연음됩니다.",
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
        tip: "'slipped my'에서 t 소리를 약하게 삼키고 리듬감 있게 넘어가세요.",
        cefr: 'B1',
      },
    ],
  },
  business: {
    id: 'business',
    title: '💼 비즈니스',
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
        tip: "'circle back'은 회의에서 '나중에 다시 얘기하자'는 대표적인 네이티브 표현입니다.",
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

// [3구역: 유튜브 추천 영상 프리셋 3종 — 100% 실제 유튜브 타임스탬프 대본 연동]
export { REAL_YT_PRESETS as YT_PRESETS } from './realYoutubePresets';

// [4구역: 롤플레잉 실전 시나리오 4종]
export const RP_SCENARIOS: RoleplayScenario[] = [
  {
    id: 'cafe',
    badge: '☕ 뉴욕 카페',
    title: '뉴욕 카페에서 음료 주문하기',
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
    badge: '✈️ 공항 입국',
    title: '미국 공항 입국 심사 대화하기',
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
    badge: '💼 팀 미팅',
    title: '해외 팀원과 일정 조율하기',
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
    badge: '🌿 친구 수다',
    title: '원어민 친구와 주말 근황 나누기',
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
  cannot: 'can not',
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
