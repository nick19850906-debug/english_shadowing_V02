/**
 * 스튜디오 핵심 엔진 자동화 단위 테스트 스위트 (tests/studioCore.test.ts)
 * - 축약형·동음이의어·Levenshtein 퍼지 매칭 검증
 * - 유튜브 5패턴 URL 파싱 및 자막 타임스탬프 분할 검증
 * - PCM16 -> WAV 헤더 및 16kHz 다운샘플링 인코더 검증
 * - SM-2 간격 반복 알고리즘 수식 일치 검증
 */
import { describe, expect, it } from 'vitest';
import {
  areHomophones,
  buildHarnessItemsFromShadowing,
  expandContractionsText,
  extractYoutubeStartTimeSec,
  extractYoutubeVideoId,
  matchSentenceWords,
  parseLocalTranscriptToSegments,
} from '../src/utils/fuzzyMatcher';
import { pcm16ToWavBlob } from '../src/services/ttsService';
import { encodeDownsampledWav16k } from '../src/hooks/useDualStt';
import { calculateSm2 } from '../src/services/fluentHarnessService';
import {
  mergeCuesIntoSentences,
  parseTimedTextXml,
  parseWebVttToCues,
} from '../src/server/youtubeExtractor';
import { findActiveSegmentIndex } from '../src/hooks/useYoutubePlayer';
import {
  analyzeOfflineRoleplayTurn,
  buildNaturalMeaningChunks,
  generatePronunciationTip,
} from '../src/utils/englishCoachRules';
import { SPEED_STEPS, TUTORS } from '../src/constants/studioData';
import { getBundledTutorPortraits } from '../src/services/tutorPortraitService';

describe('fuzzyMatcher — 축약형, 동음이의어, 3단계 단어 매칭', () => {
  it('축약형("I\'ve")을 풀어서("I have") 말해도 100% 정확(exact)으로 매칭한다', () => {
    const res = matchSentenceWords(
      "I've been meaning to catch up with you.",
      'I have been meaning to catch up with you'
    );
    expect(res.accuracy).toBe(100);
    expect(res.results[0].status).toBe('exact');
    expect(expandContractionsText("We're gonna")).toBe('we are going to');
  });

  it('동음이의어(buy/by, two/to)와 편집거리 1 오차는 similar(유사)로 분류하고 누락어는 missed로 분류한다', () => {
    expect(areHomophones('buy', 'by')).toBe(true);
    const res = matchSentenceWords(
      'This is the best cheesecake right now',
      'This is the best cheescake write'
    );
    const cheesecakeToken = res.results.find((t) => t.clean === 'cheesecake');
    const rightToken = res.results.find((t) => t.clean === 'right');
    const nowToken = res.results.find((t) => t.clean === 'now');

    expect(cheesecakeToken?.status).toBe('similar');
    expect(rightToken?.status).toBe('similar');
    expect(nowToken?.status).toBe('missed');

    const harnessPayload = buildHarnessItemsFromShadowing(
      'This is the best cheesecake right now',
      '최고의 치즈케이크야',
      'This is the best',
      matchSentenceWords('This is the best cheesecake right now', 'This is the best')
    );
    expect(harnessPayload.errors?.length).toBeGreaterThan(0);
    expect(harnessPayload.new_vocabulary?.length).toBe(1);
  });
});

describe('YouTube 유틸리티 — 링크 ID 추출 & 타임스탬프 자막 분할', () => {
  it('일반 watch, 단축 youtu.be, shorts, embed, 모바일 링크 모두에서 11자리 영상 ID를 추출한다', () => {
    expect(extractYoutubeVideoId('https://www.youtube.com/watch?v=qp0HIF3SfI4')).toBe('qp0HIF3SfI4');
    expect(extractYoutubeVideoId('https://youtu.be/kRYUkGXdYOg?t=12')).toBe('kRYUkGXdYOg');
    expect(extractYoutubeVideoId('https://www.youtube.com/shorts/UF8uR6Z6KLc')).toBe('UF8uR6Z6KLc');
    expect(extractYoutubeVideoId('https://www.youtube.com/embed/qp0HIF3SfI4')).toBe('qp0HIF3SfI4');
    expect(extractYoutubeVideoId('https://www.youtube.com/live/arj7oStGLkU?si=abc')).toBe('arj7oStGLkU');
    expect(extractYoutubeVideoId('qp0HIF3SfI4')).toBe('qp0HIF3SfI4');
    expect(extractYoutubeVideoId('https://example.com/not-a-youtube-link')).toBeNull();

    expect(extractYoutubeStartTimeSec('https://youtu.be/kRYUkGXdYOg?t=95')).toBe(95);
    expect(extractYoutubeStartTimeSec('https://www.youtube.com/watch?v=qp0HIF3SfI4&t=1m35s')).toBe(95);
    expect(extractYoutubeStartTimeSec('https://www.youtube.com/watch?v=qp0HIF3SfI4&start=42')).toBe(42);
  });

  it('YouTube Innertube timedtext XML(<p t="" d="">) 파싱, [Music] 제거, 문장 병합 및 한국어 큐 매칭을 수행한다', () => {
    const enXml = `<?xml version="1.0" encoding="utf-8" ?><timedtext format="3"><body>
      <p t="5000" d="1800">[Music] I want to</p>
      <p t="6900" d="2100">tell you a quick story.</p>
      <p t="11500" d="2800">Could you help me out?</p>
    </body></timedtext>`;
    const koXml = `<?xml version="1.0" encoding="utf-8" ?><timedtext format="3"><body>
      <p t="5100" d="3800">짧은 이야기 하나 해드릴게요.</p>
      <p t="11600" d="2600">저 좀 도와주실 수 있나요?</p>
    </body></timedtext>`;

    expect(parseTimedTextXml('<html><body>Sorry...</body></html>')).toEqual([]);

    const enCues = parseTimedTextXml(enXml);
    const koCues = parseTimedTextXml(koXml);
    expect(enCues).toHaveLength(3);
    expect(enCues[0].text).toBe('I want to');

    const merged = mergeCuesIntoSentences(enCues, koCues);
    expect(merged).toHaveLength(2);
    expect(merged[0].en).toBe('I want to tell you a quick story.');
    expect(merged[0].ko).toBe('짧은 이야기 하나 해드릴게요.');
    expect(merged[0].startSec).toBe(5);
    expect(merged[1].en).toBe('Could you help me out?');
    expect(merged[1].ko).toBe('저 좀 도와주실 수 있나요?');
  });

  it('유튜브 ASR에서 줄바꿈되거나 가짜 마침표로 잘린 꼬리 단어("First." 등)를 앞 문장 끝으로 정교하게 봉합하고 약어(Mrs.) 오분할을 막는다', () => {
    const friendsAsrXml = `<?xml version="1.0" encoding="utf-8" ?><timedtext format="3"><body>
      <p t="4100" d="4200"><s ac="0">&gt;&gt; Oh,</s><s t="240"> that&#39;s</s><s t="480"> uh</s><s t="720"> that&#39;s</s><s t="960"> pretty</s><s t="1200"> nice,</s><s t="1520"> but</s><s t="1680"> I&#39;m</s><s t="1840"> going</s><s t="2000"> to</s><s t="2160"> go</s><s t="2320"> with</s><s t="2480"> the</s><s t="2640"> one</s><s t="2800"> I</s><s t="2960"> picked.</s></p>
      <p t="7280" d="5100"><s ac="0">First.</s><s t="560"> &gt;&gt; Oh,</s><s t="800"> wake</s><s t="1040"> up,</s><s t="1280"> Chandler.</s><s t="1840"> The</s><s t="2000"> one</s><s t="2160"> you</s><s t="2320"> picked</s><s t="2560"> is</s><s t="2720"> gone.</s><s t="3200"> It&#39;s</s><s t="3440"> over.</s></p>
      <p t="12500" d="3600"><s ac="0">&gt;&gt; This</s><s t="200"> is</s><s t="400"> addressed</s><s t="700"> to</s><s t="900"> Mrs.</s><s t="1200"> Braverman</s><s t="1600"> downstairs.</s></p>
    </body></timedtext>`;

    const cues = parseTimedTextXml(friendsAsrXml);
    const merged = mergeCuesIntoSentences(cues);

    // 1) "First."가 절대 다음 문장 앞머리에 붙지 않고 1번 문장 끝 "...the one I picked first."로 완벽히 봉합됨!
    expect(merged[0].en).toBe(
      "Oh, that's uh that's pretty nice, but I'm going to go with the one I picked first."
    );
    // 2) 다음 화자 대사는 "Oh, wake up, Chandler."로 깔끔하게 시작!
    expect(merged[1].en.startsWith('Oh, wake up, Chandler.')).toBe(true);
    expect(merged[1].en.startsWith('First.')).toBe(false);
    // 3) 문장 간 시간 겹침(Overlap) 제로!
    expect(merged[0].endSec).toBeLessThanOrEqual(merged[1].startSec);
    // 4) 약어 "Mrs." 뒤에서 잘못 끊기지 않음!
    expect(merged[merged.length - 1].en).toBe('This is addressed to Mrs. Braverman downstairs.');
  });

  it('기본 +0.5초 반박자 선행 싱크(findActiveSegmentIndex)가 음성 시작 0.5초 전에 다음 자막을 즉시 활성화한다', () => {
    const segs = [
      { startSec: 4.1, endSec: 7.75, en: "Oh, that's pretty nice, but I'm going to go with the one I picked first.", ko: '', chunks: [], tip: '' },
      { startSec: 7.85, endSec: 9.1, en: 'Oh, wake up, Chandler.', ko: '', chunks: [], tip: '' },
      { startSec: 9.2, endSec: 11.2, en: "The one you picked is gone. It's over.", ko: '', chunks: [], tip: '' },
    ];

    // 영상이 아직 7.40초(다음 문장 7.85초보다 0.45초 전!)여도 +0.5초 선행 싱크 덕분에 이미 2번째 문장(index=1)이 빠릿하게 점등됨!
    expect(findActiveSegmentIndex(segs, 7.4, 0.5)).toBe(1);
    // 8.75초(세 번째 문장 9.20초보다 0.45초 전)에 이미 3번째 문장(index=2)으로 반박자 먼저 전환!
    expect(findActiveSegmentIndex(segs, 8.75, 0.5)).toBe(2);
  });

  it('클라우드 우회용 롤링 WebVTT(<00:00:04.880><c> 단어 태그)에서 중복 줄을 제거하고 정밀 문장으로 조립한다', () => {
    const rollingVtt = `WEBVTT\nKind: captions\nLanguage: en\n\n00:00:03.919 --> 00:00:04.390\nHi.\n\n00:00:04.390 --> 00:00:04.400\nHi.\n \n\n00:00:04.400 --> 00:00:06.630\nHi.\n&gt;&gt; Hey.<00:00:04.880><c> You</c><00:00:05.040><c> have</c><00:00:05.200><c> got</c><00:00:05.440><c> to</c><00:00:05.680><c> try</c><00:00:06.319><c> this</c>\n\n00:00:06.640 --> 00:00:07.349\n&gt;&gt; Hey. You have got to try this\ncheesecake.\n`;
    const vttCues = parseWebVttToCues(rollingVtt);
    const merged = mergeCuesIntoSentences(vttCues);
    expect(merged[0].en).toBe('Hi.');
    expect(merged[1].en).toBe('Hey. You have got to try this cheesecake.');
    expect(merged[1].startSec).toBe(4.4);
  });

  it('타임스탬프가 포함된 자막 텍스트를 시작/종료 초와 청크로 자동 분할한다', () => {
    const raw = `0:05 What are we having today?\n0:14 This is the best cheesecake I have ever had!`;
    const segs = parseLocalTranscriptToSegments(raw);
    expect(segs).toHaveLength(2);
    expect(segs[0].startSec).toBe(5);
    expect(segs[1].startSec).toBe(14);
    expect(segs[1].chunks.length).toBeGreaterThan(1);
  });
});

describe('영어 발음·연음 코칭 규칙 & 오프라인 롤플레이 문법 코치', () => {
  it('긴 문장을 의미 호흡 단위 청크로 나누고 연음 포인트를 자동 진단한다', () => {
    const chunks = buildNaturalMeaningChunks(
      'I want to finish this report before we jump into the client meeting.'
    );
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(generatePronunciationTip('I want to grab a coffee.')).toContain('워너');
    expect(generatePronunciationTip('Could you check this file?')).toContain('쥬');
  });

  it('오프라인 롤플레이에서 한국인 빈출 오류(discuss about 등)를 즉시 교정한다', () => {
    const res = analyzeOfflineRoleplayTurn('office', 'Let us discuss about the schedule.', 0);
    expect(res.betterExpression.toLowerCase()).toContain('discuss the schedule');
    expect(res.errorCategory).toBe('prepositions');
  });
});

describe('WAV 오디오 인코더 & SM-2 간격 반복 알고리즘', () => {
  it('PCM16 배열과 48kHz Float32 입력을 표준 44바이트 RIFF WAVE 헤더의 16kHz/24kHz WAV로 인코딩한다', async () => {
    const pcm = new Int16Array([0, 1200, -1200, 400]);
    const wav = pcm16ToWavBlob(pcm, 24000);
    expect(wav.type).toBe('audio/wav');
    expect(wav.size).toBe(44 + pcm.length * 2);

    const floatChunk = new Float32Array(4800).fill(0.25); // 48kHz 0.1초 -> 16kHz 1600샘플
    const downsampled = encodeDownsampledWav16k([floatChunk], 48000);
    expect(downsampled.size).toBe(44 + 1600 * 2);
  });

  it('SM-2 수식이 Python update-db.py 와 동일하게 간격을 늘리고 오답 시 1일로 리셋하며 EF 하한 1.3을 지킨다', () => {
    const s1 = calculateSm2({ easiness_factor: 2.5, interval_days: 1, repetitions: 0 }, 5);
    expect(s1).toEqual({ easiness_factor: 2.6, interval_days: 1, repetitions: 1 });

    const s2 = calculateSm2(s1, 4);
    expect(s2).toEqual({ easiness_factor: 2.6, interval_days: 6, repetitions: 2 });

    const s3 = calculateSm2(s2, 4);
    expect(s3.interval_days).toBe(16); // ceil(6 * 2.6) = 16
    expect(s3.repetitions).toBe(3);

    const fail = calculateSm2({ easiness_factor: 1.35, interval_days: 16, repetitions: 3 }, 0);
    expect(fail.interval_days).toBe(1);
    expect(fail.repetitions).toBe(0);
    expect(fail.easiness_factor).toBe(1.3);
  });
});

describe('Calm Editorial v5 — 반실사 AI 튜터 초상화 & 스튜디오 규격', () => {
  it('Maya / Liam / Victoria 3인의 초상화 프롬프트, 번들 이미지 경로, 고품질 120x120 SVG 폴백이 모두 구비되어 있다', () => {
    const bundled = getBundledTutorPortraits();
    (['maya', 'liam', 'victoria'] as const).forEach((id) => {
      expect(TUTORS[id].portraitPrompt).toContain('semi-realistic 3D editorial portrait');
      expect(TUTORS[id].defaultPortraitUrl).toBe(`/tutors/${id}.jpg`);
      expect(bundled[id]).toBe(`/tutors/${id}.jpg`);
      expect(TUTORS[id].avatarSvg).toContain('viewBox="0 0 120 120"');
    });
    expect(SPEED_STEPS.map((s) => s.value)).toEqual([0.8, 1.0, 1.15]);
  });
});
