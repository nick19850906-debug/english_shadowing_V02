/**
 * 탭 2: Calm Editorial v5 유튜브 4모드 플레이어 · 실시간 자막 싱크 & 종합 리포트
 * (src/components/YoutubeShadowing.tsx)
 *
 * [실생활 비유]
 * 원하는 유튜브 링크를 넣으면 실제 영어 대사와 한국어 해석을 초 단위로 뽑아주고,
 * 4가지 재생 방식(화면 내 재생[YT.Player +0.5초 선행 싱크] / 표준 임베드 / 팝업 보기 / 내 영상 열기)과
 * 문장별 성취도 막대그래프가 담긴 종합 리포트까지 한 번에 제공하는 '유튜브 어학 섀도잉실'입니다.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { SPEED_STEPS, TUTORS, YT_PRESETS } from '../constants/studioData';
import { findActiveSegmentIndex, useYoutubePlayer } from '../hooks/useYoutubePlayer';
import { extractYoutubeInBrowserFallback } from '../server/youtubeExtractor';
import {
  analyzeYoutubeWithGemini,
  generateYoutubeSummaryWithGemini,
} from '../services/geminiService';
import { speakStudioText, stopAllTtsAudio } from '../services/ttsService';
import {
  extractYoutubeStartTimeSec,
  extractYoutubeVideoId,
  formatSec,
  parseLocalTranscriptToSegments,
  splitSimpleChunks,
} from '../utils/fuzzyMatcher';
import type {
  RecordingContext,
  ShadowDeck,
  ShadowSentence,
  TtsMode,
  TutorId,
  YoutubeComprehensiveReport,
  YoutubePlayerMode,
  YoutubeSegment,
  YoutubeSegmentResult,
} from '../types/studio';
import { WordHighlightText } from './WordHighlightText';

interface YoutubeShadowingProps {
  isActive: boolean;
  tutorId: TutorId;
  ttsMode: TtsMode;
  segments: YoutubeSegment[];
  videoId: string;
  videoTitle: string;
  videoChannel: string;
  currentIdx: number;
  results: Record<number, YoutubeSegmentResult>;
  onSelectSegment: (idx: number) => void;
  onApplySession: (session: {
    videoId: string;
    url: string;
    title: string;
    channel: string;
    segments: YoutubeSegment[];
    initialIdx?: number;
  }) => void;
  onSaveWeakToBookmarks: (weakSentences: ShadowSentence[]) => void;
  onSaveDeckToStudio: (deck: ShadowDeck) => void;
  onSaveWordToSm2: (word: string, contextSentence: string) => void;
  stt: {
    isRecording: boolean;
    isAnalyzing: boolean;
    activeContext: RecordingContext | null;
    volumePct: number;
    liveTranscript: string;
    statusMessage: string;
    userAudioUrls: Partial<Record<RecordingContext, string>>;
    toggleRecording: (ctx: RecordingContext, targetSentence?: string) => Promise<void>;
    playMyRecording: (ctx: RecordingContext) => Promise<void>;
    evaluateManualInput: (
      ctx: RecordingContext,
      targetSentence: string,
      manualText: string
    ) => Promise<void>;
  };
  onToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const CHAPTER_SIZE = 10;

export const YoutubeShadowing: React.FC<YoutubeShadowingProps> = ({
  isActive,
  tutorId,
  ttsMode,
  segments,
  videoId,
  videoTitle,
  videoChannel,
  currentIdx,
  results,
  onSelectSegment,
  onApplySession,
  onSaveWeakToBookmarks,
  onSaveDeckToStudio,
  onSaveWordToSm2,
  stt,
  onToast,
}) => {
  const [urlInput, setUrlInput] = useState(YT_PRESETS.friends.url);
  const [showTranscriptBox, setShowTranscriptBox] = useState(false);
  const [transcriptInput, setTranscriptInput] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);

  // [1구역: 4모드 플레이어 상태 — nocookie(화면 내 YT.Player API) / standard(표준 임베드) / popup / local]
  const [playerMode, setPlayerMode] = useState<YoutubePlayerMode>('nocookie');
  const [standardIframeSrc, setStandardIframeSrc] = useState('');
  const [autoFollow, setAutoFollow] = useState(true);
  const [loopSegment, setLoopSegment] = useState(false);
  const [autoPauseAfterSegment, setAutoPauseAfterSegment] = useState(false);
  const [speedIdx, setSpeedIdx] = useState<number>(1);
  const [syncLeadSec] = useState<number>(0.5);

  const [localMediaUrl, setLocalMediaUrl] = useState<string | null>(null);
  const [localCurrentTime, setLocalCurrentTime] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [chapterIdx, setChapterIdx] = useState(0);
  const [showManualDrawer, setShowManualDrawer] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [report, setReport] = useState<YoutubeComprehensiveReport | null>(null);
  const [isBuildingReport, setIsBuildingReport] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localMonitorRef = useRef<number | null>(null);
  const standardLoopTimerRef = useRef<number | null>(null);
  const scriptListRef = useRef<HTMLDivElement | null>(null);
  const activeItemBtnRef = useRef<HTMLButtonElement | null>(null);
  const reportRef = useRef<HTMLDivElement | null>(null);

  const speedStep = SPEED_STEPS[speedIdx] || SPEED_STEPS[1];
  const playbackRate = speedStep.value;
  const curSeg = segments[currentIdx];
  const curRes = results[currentIdx];
  const doneCount = Object.keys(results).length;
  const isYtRec = stt.isRecording && stt.activeContext === 'youtube';
  const tutor = TUTORS[tutorId];

  // [2구역: 공식 YouTube IFrame Player API (+0.5초 반박자 선행 싱크 & 75ms 폴링)]
  const ytPlayer = useYoutubePlayer({
    videoId,
    enabled: playerMode === 'nocookie',
    segments,
    currentIdx,
    autoFollow,
    loopSegment,
    autoPauseAfterSegment,
    playbackRate,
    syncLeadSec,
    onAutoSelectSegment: (idx) => {
      onSelectSegment(idx);
      setChapterIdx(Math.floor(idx / CHAPTER_SIZE));
    },
    onEmbedBlocked: () => {
      onToast(
        '방송사·저작권 영상으로 화면 내 재생이 제한되었어요. [🪟 팝업으로 보기]나 [🔊 AI 발음]으로 바로 연습할 수 있어요!',
        'warning'
      );
    },
  });

  // 표준 임베드 URL 생성 헬퍼
  const buildStandardEmbedUrl = (vid: string, startSec = 0, endSec = 0, autoplay = false) => {
    const params = new URLSearchParams({
      rel: '0',
      modestbranding: '1',
      playsinline: '1',
      cc_load_policy: '1',
    });
    if (startSec > 0) params.set('start', String(Math.floor(startSec)));
    if (endSec > startSec) params.set('end', String(Math.ceil(endSec)));
    if (autoplay) params.set('autoplay', '1');
    return `https://www.youtube.com/embed/${encodeURIComponent(vid)}?${params.toString()}`;
  };

  useEffect(() => {
    if (playerMode === 'standard' && videoId) {
      setStandardIframeSrc(buildStandardEmbedUrl(videoId, curSeg?.startSec || 0, 0, false));
    }
  }, [playerMode, videoId]);

  // 로컬 미디어(MP4/MP3) 모드에서도 동일한 75ms · +0.5초 선행 자막 추적 적용
  useEffect(() => {
    if (playerMode !== 'local' || !localMediaUrl) return;
    const timer = window.setInterval(() => {
      const v = localVideoRef.current;
      if (!v) return;
      const t = v.currentTime || 0;
      setLocalCurrentTime(t);
      if (v.paused) return;

      if (autoFollow && !loopSegment && !autoPauseAfterSegment && segments.length > 0) {
        const matchedIdx = findActiveSegmentIndex(segments, t, syncLeadSec);
        if (matchedIdx !== -1 && matchedIdx !== currentIdx) {
          onSelectSegment(matchedIdx);
          setChapterIdx(Math.floor(matchedIdx / CHAPTER_SIZE));
        }
      }
    }, 75);
    return () => window.clearInterval(timer);
  }, [
    autoFollow,
    autoPauseAfterSegment,
    currentIdx,
    localMediaUrl,
    loopSegment,
    onSelectSegment,
    playerMode,
    segments,
    syncLeadSec,
  ]);

  // 활성 대사 리스트 내부 스크롤만 부드럽게 이동 (플레이어 화면 흔들림 방지)
  useEffect(() => {
    const targetChapter = Math.floor(currentIdx / CHAPTER_SIZE);
    if (!searchQuery.trim() && targetChapter !== chapterIdx) {
      setChapterIdx(targetChapter);
    }
    const container = scriptListRef.current;
    const item = activeItemBtnRef.current;
    if (container && item) {
      const targetTop = Math.max(
        0,
        item.offsetTop - container.offsetTop - container.clientHeight * 0.28
      );
      container.scrollTo({ top: targetTop, behavior: 'smooth' });
    }
  }, [currentIdx]);

  useEffect(() => {
    return () => {
      if (localMonitorRef.current) window.clearInterval(localMonitorRef.current);
      if (standardLoopTimerRef.current) window.clearTimeout(standardLoopTimerRef.current);
      if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
    };
  }, [localMediaUrl]);

  // [3구역: 단축키 (Space: 구간 재생, R: 녹음, ←/→: 이전/다음 문장)]
  useEffect(() => {
    if (!isActive) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase() || '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.code === 'Space') {
        e.preventDefault();
        playCurrentSegment();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        if (curSeg) {
          ytPlayer.pausePlayer();
          void stt.toggleRecording('youtube', curSeg.en);
        }
      } else if (e.key === 'ArrowRight' && segments.length > 0) {
        e.preventDefault();
        handleJumpToSegment((currentIdx + 1) % segments.length, true);
      } else if (e.key === 'ArrowLeft' && segments.length > 0) {
        e.preventDefault();
        handleJumpToSegment((currentIdx - 1 + segments.length) % segments.length, true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // [4구역: 실제 유튜브 자막 추출 파이프라인 (서버 API -> 브라우저 직접 추출 -> 프리셋 -> 붙여넣기/AI)]
  const extractAndLoadVideo = async (rawUrl: string) => {
    const vid = extractYoutubeVideoId(rawUrl);
    if (!vid) {
      onToast('유튜브 링크를 정확히 입력해 주세요.', 'warning');
      return;
    }

    const startOffset = extractYoutubeStartTimeSec(rawUrl);
    const pasted = transcriptInput.trim();
    setIsExtracting(true);
    setReport(null);
    setSearchQuery('');

    // 1) 사용자가 자막을 직접 붙여넣은 경우 최우선 반영 (Gemini 정제 시도 -> 로컬 파서 폴백)
    if (pasted) {
      try {
        const aiParsed = await analyzeYoutubeWithGemini(
          vid,
          `YouTube 영상 (${vid})`,
          'YouTube',
          pasted
        );
        if (aiParsed && Array.isArray(aiParsed.segments) && aiParsed.segments.length > 0) {
          setPlayerMode('nocookie');
          onApplySession({
            videoId: vid,
            url: rawUrl,
            title: aiParsed.title || `직접 입력 자막 (${vid})`,
            channel: 'Custom Script',
            segments: aiParsed.segments,
            initialIdx: 0,
          });
          setChapterIdx(0);
          setIsExtracting(false);
          onToast(`🎬 붙여넣은 자막을 ${aiParsed.segments.length}문장으로 나누어 드렸어요!`, 'success');
          return;
        }
      } catch {
        // API 미설정 시 로컬 타임스탬프 파서 즉시 실행
      }

      const manualSegs = parseLocalTranscriptToSegments(pasted);
      if (manualSegs.length > 0) {
        setPlayerMode('nocookie');
        onApplySession({
          videoId: vid,
          url: rawUrl,
          title: `직접 입력 자막 세션 (${vid})`,
          channel: 'Custom Script',
          segments: manualSegs,
          initialIdx: 0,
        });
        setChapterIdx(0);
        setIsExtracting(false);
        onToast(`📝 붙여넣은 자막 ${manualSegs.length}문장을 연결했어요!`, 'success');
        return;
      }
    }

    // 2) 백엔드/Netlify 서버리스 실제 유튜브 자막 + 한국어 번역 추출 API 호출
    let extractedPayload: {
      title: string;
      channel: string;
      playableInEmbed?: boolean;
      segments: YoutubeSegment[];
    } | null = null;

    try {
      const resp = await fetch(`/api/youtube/extract?videoId=${encodeURIComponent(vid)}`);
      if (resp.ok && (resp.headers.get('content-type') || '').includes('application/json')) {
        const data = await resp.json();
        if (Array.isArray(data?.segments) && data.segments.length > 0) {
          extractedPayload = data;
        }
      }
    } catch {
      // 서버리스 추출 실패 시 브라우저 폴백으로 이어감
    }

    // 3) 접속자 브라우저 직접 추출 폴백
    if (!extractedPayload) {
      try {
        const browserExtracted = await extractYoutubeInBrowserFallback(vid);
        if (browserExtracted && browserExtracted.segments.length > 0) {
          extractedPayload = browserExtracted;
        }
      } catch {
        // ignore
      }
    }

    if (extractedPayload && extractedPayload.segments.length > 0) {
      let initialIdx = 0;
      if (startOffset > 0) {
        const foundIdx = extractedPayload.segments.findIndex((s) => s.endSec >= startOffset);
        if (foundIdx >= 0) initialIdx = foundIdx;
      }

      setPlayerMode(extractedPayload.playableInEmbed === false ? 'popup' : 'nocookie');
      onApplySession({
        videoId: vid,
        url: rawUrl,
        title: extractedPayload.title,
        channel: extractedPayload.channel,
        segments: extractedPayload.segments,
        initialIdx,
      });
      setChapterIdx(Math.floor(initialIdx / CHAPTER_SIZE));
      setIsExtracting(false);
      onToast(
        `🎬 "${extractedPayload.title}" 실제 대사 ${extractedPayload.segments.length}문장을 연결했어요!`,
        'success'
      );
      return;
    }

    // 4) 내장 프리셋 일치 시 즉시 로드
    const presetEntry = (
      Object.entries(YT_PRESETS) as Array<['friends' | 'simon' | 'steve', typeof YT_PRESETS.simon]>
    ).find(([, p]) => p.videoId === vid);
    if (presetEntry) {
      const [, p] = presetEntry;
      setPlayerMode('nocookie');
      onApplySession({
        videoId: p.videoId,
        url: p.url,
        title: p.title,
        channel: p.channel,
        segments: p.segments,
      });
      setChapterIdx(0);
      setIsExtracting(false);
      onToast(`🎬 "${p.title}" 준비 완료!`, 'success');
      return;
    }

    // 5) 메타데이터 조회 + 무자막 안내
    let metaTitle = `YouTube 영상 (${vid})`;
    let metaChannel = 'YouTube';
    try {
      const oRes = await fetch(
        `https://noembed.com/embed?url=https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`
      );
      if (oRes.ok) {
        const oData = await oRes.json();
        if (oData.title) metaTitle = oData.title;
        if (oData.author_name) metaChannel = oData.author_name;
      }
    } catch {
      // ignore
    }

    setShowTranscriptBox(true);
    setPlayerMode('nocookie');
    onApplySession({
      videoId: vid,
      url: rawUrl,
      title: metaTitle,
      channel: metaChannel,
      segments: [
        {
          startSec: 0,
          endSec: 9,
          en: "Thanks for watching this clip — paste the video's transcript above to sync every line!",
          ko: '이 영상은 공개 영어 자막(CC)이 비활성화되어 있어요. 위 [📝 자막 직접 붙여넣기]에 대사를 넣으면 바로 연습할 수 있습니다.',
          chunks: ['Thanks for watching this clip', "paste the video's transcript above", 'to sync every line!'],
          tip: '영어 CC 자막이 있는 유튜브 영상은 링크만 넣어도 실제 대사가 자동으로 추출됩니다.',
        },
      ],
    });
    setIsExtracting(false);
    onToast('영어 CC 자막이 없는 영상이에요. 위 자막 입력칸에 대사를 붙여넣어 보세요!', 'warning');
  };

  const loadPreset = (key: 'friends' | 'simon' | 'steve') => {
    const p = YT_PRESETS[key];
    setUrlInput(p.url);
    setPlayerMode('nocookie');
    setReport(null);
    setSearchQuery('');
    setChapterIdx(0);
    onApplySession({
      videoId: p.videoId,
      url: p.url,
      title: p.title,
      channel: p.channel,
      segments: p.segments,
    });
    onToast(`🎬 "${p.title}" 준비 완료!`, 'success');
  };

  const openPopupAtCurrent = (switchMode = false) => {
    if (!videoId) return;
    if (switchMode) setPlayerMode('popup');
    const startSec = curSeg ? Math.max(0, Math.floor(curSeg.startSec)) : 0;
    const targetUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${startSec}s`;
    try {
      const popup = window.open(
        targetUrl,
        'antigravity_yt_popup',
        'width=800,height=500,resizable=yes,scrollbars=yes'
      );
      if (popup) popup.focus();
      else window.open(targetUrl, '_blank', 'noopener,noreferrer');
    } catch {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleJumpToSegment = (idx: number, autoPlay = true) => {
    stopAllTtsAudio();
    if (standardLoopTimerRef.current) window.clearTimeout(standardLoopTimerRef.current);
    onSelectSegment(idx);
    const target = segments[idx];
    if (!target || !autoPlay) return;

    if (playerMode === 'nocookie' && !ytPlayer.embedError) {
      ytPlayer.playSegmentRange(target.startSec);
    } else if (playerMode === 'standard' && videoId) {
      setStandardIframeSrc(buildStandardEmbedUrl(videoId, target.startSec, target.endSec, true));
    } else if (playerMode === 'local' && localVideoRef.current) {
      localVideoRef.current.currentTime = target.startSec;
      localVideoRef.current.playbackRate = playbackRate;
      void localVideoRef.current.play();
    }
  };

  const playCurrentSegment = () => {
    if (!curSeg) return;
    stopAllTtsAudio();
    if (localMonitorRef.current) window.clearInterval(localMonitorRef.current);
    if (standardLoopTimerRef.current) window.clearTimeout(standardLoopTimerRef.current);

    if (playerMode === 'local' && localVideoRef.current) {
      const v = localVideoRef.current;
      v.playbackRate = playbackRate;
      v.currentTime = curSeg.startSec;
      void v.play();
      localMonitorRef.current = window.setInterval(() => {
        if (!localVideoRef.current) return;
        if (localVideoRef.current.currentTime >= curSeg.endSec) {
          if (loopSegment) {
            localVideoRef.current.currentTime = curSeg.startSec;
          } else {
            localVideoRef.current.pause();
            if (localMonitorRef.current) window.clearInterval(localMonitorRef.current);
          }
        }
      }, 180);
      return;
    }

    if (playerMode === 'popup') {
      openPopupAtCurrent(false);
      return;
    }

    if (playerMode === 'standard' && videoId) {
      setStandardIframeSrc(buildStandardEmbedUrl(videoId, curSeg.startSec, curSeg.endSec, true));
      if (loopSegment) {
        const spanMs = Math.max(3000, (curSeg.endSec - curSeg.startSec) * 1000 + 800);
        standardLoopTimerRef.current = window.setTimeout(playCurrentSegment, spanMs);
      }
      return;
    }

    if (ytPlayer.embedError) {
      void speakStudioText(curSeg.en, {
        voiceName: tutor.voiceName,
        rate: playbackRate,
        mode: ttsMode,
      });
      return;
    }

    const ok = ytPlayer.playSegmentRange(curSeg.startSec);
    if (!ok) {
      void speakStudioText(curSeg.en, {
        voiceName: tutor.voiceName,
        rate: playbackRate,
        mode: ttsMode,
      });
    }
  };

  // [5구역: 긴 영상 챕터 분할 및 검색]
  const totalChapters = Math.max(1, Math.ceil(segments.length / CHAPTER_SIZE));
  const visibleSegments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return segments
        .map((seg, idx) => ({ seg, idx }))
        .filter(
          ({ seg }) =>
            seg.en.toLowerCase().includes(q) || (seg.ko && seg.ko.toLowerCase().includes(q))
        );
    }
    const start = chapterIdx * CHAPTER_SIZE;
    return segments
      .slice(start, start + CHAPTER_SIZE)
      .map((seg, offset) => ({ seg, idx: start + offset }));
  }, [chapterIdx, searchQuery, segments]);

  // [6구역: 종합 학습 리포트 & 문장별 성취도 차트 생성]
  const handleRunComprehensiveReport = async () => {
    if (!segments.length) return;
    setIsBuildingReport(true);

    const resultsArr = Object.entries(results).map(([idx, r]) => ({
      idx: Number(idx),
      en: segments[Number(idx)]?.en || '',
      ...r,
    }));

    const completed = resultsArr.length;
    const completionRate = Math.round((completed / segments.length) * 100);
    const avgAcc = completed
      ? Math.round(resultsArr.reduce((acc, r) => acc + r.accuracy, 0) / completed)
      : 0;
    const avgFlu = completed
      ? Math.round(resultsArr.reduce((acc, r) => acc + r.fluency, 0) / completed)
      : 0;
    const absorption = Math.round(avgAcc * 0.45 + avgFlu * 0.35 + completionRate * 0.2);
    const overall = Math.round((avgAcc + avgFlu + absorption) / 3);
    const grade: YoutubeComprehensiveReport['grade'] =
      completed === 0
        ? 'B'
        : overall >= 92
        ? 'S'
        : overall >= 85
        ? 'A+'
        : overall >= 76
        ? 'A'
        : overall >= 65
        ? 'B+'
        : 'C+';

    let summary =
      completed > 0
        ? `총 ${segments.length}개 문장 중 ${completed}개 문장을 완주하셨어요! 평균 정확도 ${avgAcc}%, 유창성 ${avgFlu}%로 아주 차분하고 안정적으로 따라오고 계십니다. 점수가 낮았던 문장만 복습함에 담아 한 번 더 반복해 보세요 ☀️`
        : '각 문장을 따라 말씀하신 뒤 종합 분석을 누르시면 맞춤형 발음 리포트가 채워집니다.';
    let weaknesses = [
      '빠른 연음 구간에서 끝소리 연결 연습이 도움이 돼요.',
      '핵심 단어에 살짝 더 강세를 주면 전달력이 살아납니다.',
    ];
    let nextPlan = [
      '취약 문장만 0.8x → 1.0x 순으로 2회 반복하기',
      '자막을 보지 않고 귀로만 들으며 따라 말하기',
    ];

    try {
      const aiRep = await generateYoutubeSummaryWithGemini(
        videoTitle,
        completed,
        segments.length,
        avgAcc,
        avgFlu,
        resultsArr.map((r) => ({ target: r.en, spoken: r.transcript, acc: r.accuracy }))
      );
      if (aiRep?.summary) {
        summary = aiRep.summary;
        if (aiRep.weaknesses?.length) weaknesses = aiRep.weaknesses;
        if (aiRep.nextPlan?.length) nextPlan = aiRep.nextPlan;
      }
    } catch {
      // 오프라인/키 미연결 시 로컬 요약 유지
    }

    setReport({
      grade,
      avgAcc,
      avgFlu,
      completionRate,
      absorption,
      summary,
      weaknesses,
      nextPlan,
    });
    setIsBuildingReport(false);
    window.setTimeout(() => {
      reportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 100);
  };

  // 현재 챕터 또는 전체(10문장 이하) 기준으로 리포트 문장별 차트 표시 대상 산출
  const reportChartSegments = useMemo(() => {
    const practicedEntries = Object.keys(results)
      .map(Number)
      .sort((a, b) => a - b);
    if (segments.length <= 10) {
      return segments.map((seg, i) => ({ seg, idx: i }));
    }
    if (practicedEntries.length > 0) {
      return practicedEntries.slice(0, 12).map((idx) => ({ seg: segments[idx], idx }));
    }
    return visibleSegments.slice(0, 8);
  }, [results, segments, visibleSegments]);

  const activeMediaTime = playerMode === 'local' ? localCurrentTime : ytPlayer.currentTime;
  const segProgressPct = useMemo(() => {
    if (!curSeg) return 0;
    const effectiveT = activeMediaTime + syncLeadSec * 0.5;
    if (effectiveT < curSeg.startSec) return 0;
    const span = Math.max(0.4, curSeg.endSec - curSeg.startSec);
    return Math.min(100, Math.max(0, ((effectiveT - curSeg.startSec) / span) * 100));
  }, [activeMediaTime, curSeg, syncLeadSec]);

  return (
    <section className="space-y-6 anim-enter">
      {/* [상단: 유튜브 링크 분석 & 프리셋 카드] */}
      <div className="calm-card rounded-[32px] p-6 sm:p-8 space-y-5">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-ink">
            유튜브 영상으로 배우는 섀도잉
          </h2>
          <p className="text-sm sm:text-base text-muted mt-1">
            원하는 영상 링크를 넣으면 실제 영어 대사·한국어 뜻으로 나누어 연습하고, 끝나면 종합 분석을 해드려요.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onPaste={(e) => {
              const pastedText = e.clipboardData.getData('text');
              if (extractYoutubeVideoId(pastedText)) {
                setUrlInput(pastedText);
                window.setTimeout(() => {
                  void extractAndLoadVideo(pastedText);
                }, 40);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void extractAndLoadVideo(urlInput);
            }}
            placeholder="유튜브 링크를 붙여넣어 주세요 (예: youtube.com/watch?v=...)"
            className="flex-1 h-14 px-5 rounded-2xl bg-linen border border-stone-300/90 text-base text-ink placeholder-muted/65 focus:outline-none focus:ring-2 focus:ring-clay/40"
          />
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => void extractAndLoadVideo(urlInput)}
            className="btn-lift h-14 px-7 rounded-2xl bg-clay hover:bg-clay-deep disabled:opacity-55 text-white text-base font-extrabold shadow-glow whitespace-nowrap"
          >
            {isExtracting ? '분석 중...' : '🔍 영상 분석하기'}
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadPreset('friends')}
              className="btn-lift px-4 py-2.5 rounded-2xl bg-sand/90 hover:bg-sand text-sm font-bold text-ink"
            >
              🍰 프렌즈 치즈케이크
            </button>
            <button
              type="button"
              onClick={() => loadPreset('simon')}
              className="btn-lift px-4 py-2.5 rounded-2xl bg-sand/90 hover:bg-sand text-sm font-bold text-ink"
            >
              💡 사이먼 시넥 TED
            </button>
            <button
              type="button"
              onClick={() => loadPreset('steve')}
              className="btn-lift px-4 py-2.5 rounded-2xl bg-sand/90 hover:bg-sand text-sm font-bold text-ink"
            >
              🍎 스티브 잡스 연설
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowTranscriptBox((v) => !v)}
            className="text-sm font-bold text-clay hover:underline underline-offset-4"
          >
            📝 자막 직접 붙여넣기
          </button>
        </div>

        {showTranscriptBox && (
          <div className="rounded-2xl bg-linen border border-stone-200 p-4 space-y-2.5 anim-enter">
            <div className="flex items-center justify-between">
              <label htmlFor="yt-transcript-input" className="text-sm font-bold text-ink">
                유튜브 자막을 붙여넣으면 실제 대사 그대로 나누어 드려요
              </label>
              <button
                type="button"
                onClick={() => setTranscriptInput('')}
                className="text-xs font-bold text-muted hover:text-clay"
              >
                비우기
              </button>
            </div>
            <textarea
              id="yt-transcript-input"
              rows={4}
              value={transcriptInput}
              onChange={(e) => setTranscriptInput(e.target.value)}
              placeholder={`0:05 What are we having?\n0:12 This is the best cheesecake I have ever had!`}
              className="w-full p-4 rounded-xl bg-white border border-stone-200 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-clay/40"
            />
          </div>
        )}
      </div>

      {/* [중앙: 유튜브 4모드 플레이어 & 현재 구간 섀도잉 워크스페이스] */}
      {curSeg && (
        <div className="space-y-6 anim-enter">
          <div className="calm-card rounded-[32px] p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="text-lg sm:text-xl font-extrabold text-ink truncate">
                  {videoTitle}
                </h3>
                <p className="text-sm text-muted">
                  {videoChannel} · 총 {segments.length}문장
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {playerMode === 'nocookie' && ytPlayer.isReady && !ytPlayer.embedError && (
                  <span className="px-3 py-1.5 rounded-full bg-linen border border-stone-200 text-xs font-mono font-bold text-muted">
                    {ytPlayer.isPlaying ? '▶' : '⏸'} {formatSec(ytPlayer.currentTime)}
                  </span>
                )}
                <span className="px-4 py-1.5 rounded-full bg-orange-50 border border-orange-200 text-sm font-bold text-clay">
                  {doneCount} / {segments.length} 완료
                </span>
              </div>
            </div>

            {/* 16:9 유튜브 플레이어 */}
            <div className="yt-aspect-box rounded-3xl bg-stone-900 border border-stone-200 shadow-soft">
              {videoId && playerMode !== 'local' && (
                <img
                  src={`https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`}
                  alt="YouTube Thumbnail"
                  className="yt-layer object-cover opacity-85"
                />
              )}

              <div className="yt-layer z-10">
                {playerMode === 'local' && localMediaUrl ? (
                  <video
                    ref={localVideoRef}
                    src={localMediaUrl}
                    controls
                    playsInline
                    className="w-full h-full bg-black"
                  />
                ) : playerMode === 'popup' || (playerMode === 'nocookie' && ytPlayer.embedError) ? (
                  <div className="w-full h-full bg-stone-900/55 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center gap-3">
                    <button
                      type="button"
                      onClick={() => openPopupAtCurrent(false)}
                      className="btn-lift px-6 py-3.5 rounded-2xl bg-clay hover:bg-clay-deep text-white text-base font-extrabold shadow-glow inline-flex items-center gap-2"
                    >
                      <span>▶</span>
                      <span>팝업 창으로 재생 ({formatSec(curSeg.startSec)}부터)</span>
                    </button>
                    <p className="text-sm text-stone-100/90 max-w-sm">
                      임베드가 제한된 영상도 팝업으로 편안하게 보거나 AI 발음으로 따라 말할 수 있어요.
                    </p>
                  </div>
                ) : playerMode === 'standard' && standardIframeSrc ? (
                  <iframe
                    title="YouTube Standard Embed Player"
                    src={standardIframeSrc}
                    referrerPolicy="strict-origin-when-cross-origin"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                    allowFullScreen
                  />
                ) : null}

                {/* 공식 YT.Player API 마운트 레이어 (화면 내 재생 모드) */}
                <div
                  ref={ytPlayer.containerRef}
                  className={`w-full h-full ${
                    playerMode === 'nocookie' && !ytPlayer.embedError ? 'block' : 'hidden'
                  }`}
                />
              </div>
            </div>

            {/* 4모드 플레이어 선택 바 + 실시간 자막 추적 옵션 */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-linen p-2 rounded-2xl border border-stone-200/80">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlayerMode('nocookie')}
                  className={
                    playerMode === 'nocookie'
                      ? 'px-3.5 py-2 rounded-xl text-sm font-bold bg-white text-clay shadow-sm transition'
                      : 'px-3.5 py-2 rounded-xl text-sm font-semibold text-muted hover:text-ink transition'
                  }
                >
                  화면 내 재생
                </button>
                <button
                  type="button"
                  onClick={() => setPlayerMode('standard')}
                  className={
                    playerMode === 'standard'
                      ? 'px-3.5 py-2 rounded-xl text-sm font-bold bg-white text-clay shadow-sm transition'
                      : 'px-3.5 py-2 rounded-xl text-sm font-semibold text-muted hover:text-ink transition'
                  }
                >
                  표준 임베드
                </button>
                <button
                  type="button"
                  onClick={() => openPopupAtCurrent(true)}
                  className={
                    playerMode === 'popup'
                      ? 'px-3.5 py-2 rounded-xl text-sm font-bold bg-white text-clay shadow-sm transition'
                      : 'px-3.5 py-2 rounded-xl text-sm font-bold text-clay hover:bg-orange-50 transition'
                  }
                  title="저작권으로 화면 내 재생이 막힌 영상도 현재 구간부터 바로 열립니다"
                >
                  🪟 팝업으로 보기
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {playerMode === 'nocookie' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoFollow((v) => !v);
                        if (!autoFollow) {
                          setLoopSegment(false);
                          setAutoPauseAfterSegment(false);
                        }
                      }}
                      className={
                        autoFollow && !loopSegment && !autoPauseAfterSegment
                          ? 'px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-sage transition'
                          : 'px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs font-semibold text-muted hover:text-ink transition'
                      }
                      title="영상 음성에 맞춰 +0.5초 반박자 빠르게 자막 카드가 자동 이동합니다"
                    >
                      🎯 실시간 싱크
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAutoPauseAfterSegment((v) => {
                          const next = !v;
                          if (next) setLoopSegment(false);
                          return next;
                        });
                      }}
                      className={
                        autoPauseAfterSegment
                          ? 'px-3 py-2 rounded-xl bg-orange-50 border border-clay/40 text-xs font-bold text-clay transition'
                          : 'px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs font-semibold text-muted hover:text-ink transition'
                      }
                      title="한 문장이 끝나면 영상을 자동 일시정지합니다"
                    >
                      ⏸️ 문장 끝 멈춤
                    </button>
                  </>
                )}

                <label
                  className={`px-3.5 py-2 rounded-xl border text-sm font-semibold cursor-pointer transition ${
                    playerMode === 'local'
                      ? 'bg-white border-clay/50 text-clay font-bold shadow-sm'
                      : 'bg-white hover:bg-sand border-stone-200 text-muted hover:text-ink'
                  }`}
                >
                  📁 내 영상 열기
                  <input
                    type="file"
                    accept="video/*,audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      stopAllTtsAudio();
                      if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
                      setLocalMediaUrl(URL.createObjectURL(file));
                      setPlayerMode('local');
                      onToast(`📁 "${file.name}" 내 영상이 연결되었어요!`, 'success');
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="rounded-2xl bg-amber-50/90 border border-amber-200/80 px-4 py-3 text-sm text-amber-950 font-medium">
              {playerMode === 'local'
                ? '📁 내 영상이 연결되었어요! 구간 재생과 반복, 실시간 싱크가 정확히 연동됩니다.'
                : '💡 방송사 영상 등 외부 재생이 막힌 클립이라면 위 [🪟 팝업으로 보기]나 [🔊 AI 발음]으로 현재 구간을 바로 연습하실 수 있어요.'}
            </div>

            {/* 현재 구간 섀도잉 박스 */}
            <div className="rounded-3xl bg-linen border border-stone-200/85 p-6 sm:p-7 space-y-5">
              {/* 구간 진행 게이지 */}
              <div className="h-1.5 rounded-full bg-sand overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-clay to-amber-400 transition-all duration-75"
                  style={{ width: `${segProgressPct}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="px-3.5 py-1.5 rounded-xl bg-white border border-stone-200 text-sm font-bold text-clay">
                  ⏱️ {formatSec(curSeg.startSec)} ~ {formatSec(curSeg.endSec)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = (speedIdx + 1) % SPEED_STEPS.length;
                      setSpeedIdx(nextIdx);
                      if (localVideoRef.current) {
                        localVideoRef.current.playbackRate = SPEED_STEPS[nextIdx].value;
                      }
                    }}
                    className="btn-lift px-3.5 py-1.5 rounded-xl bg-white border border-stone-200 text-sm font-bold text-ink"
                  >
                    ⏱️ {speedStep.shortLabel}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoopSegment((v) => {
                        const next = !v;
                        if (next) setAutoPauseAfterSegment(false);
                        return next;
                      });
                    }}
                    className={
                      loopSegment
                        ? 'btn-lift px-3.5 py-1.5 rounded-xl bg-orange-50 border border-clay/40 text-sm font-bold text-clay'
                        : 'btn-lift px-3.5 py-1.5 rounded-xl bg-white border border-stone-200 text-sm font-bold text-muted'
                    }
                  >
                    {loopSegment ? '🔁 반복 중' : '🔁 반복'}
                  </button>
                </div>
              </div>

              <WordHighlightText
                targetSentence={curSeg.en}
                spokenText={curRes?.transcript || ''}
                onSpeakWord={(w) =>
                  void speakStudioText(w, {
                    voiceName: tutor.voiceName,
                    rate: 0.9,
                    mode: ttsMode,
                  })
                }
                onSaveWordToSm2={onSaveWordToSm2}
                className="text-xl sm:text-2xl font-extrabold text-ink leading-relaxed"
              />

              {curSeg.ko && <p className="text-base text-muted font-medium">{curSeg.ko}</p>}

              <div className="flex flex-wrap gap-2">
                {(curSeg.chunks?.length ? curSeg.chunks : splitSimpleChunks(curSeg.en)).map(
                  (chunk, i) => (
                    <button
                      key={`${i}-${chunk}`}
                      type="button"
                      onClick={() => {
                        ytPlayer.pausePlayer();
                        void speakStudioText(chunk, {
                          voiceName: tutor.voiceName,
                          rate: playbackRate,
                          mode: ttsMode,
                        });
                      }}
                      className="btn-lift px-3.5 py-2 rounded-xl bg-white hover:bg-sand border border-stone-200 text-sm font-semibold text-ink"
                    >
                      ▶ {chunk}
                    </button>
                  )
                )}
              </div>

              {/* 대형 컨트롤 버튼 행 */}
              <div className="pt-4 border-t border-stone-200/80 flex flex-wrap items-center justify-center gap-3 sm:gap-4">
                <button
                  type="button"
                  onClick={playCurrentSegment}
                  className="btn-lift h-14 px-6 rounded-2xl bg-white hover:bg-sand border-2 border-stone-300 text-ink text-base font-extrabold inline-flex items-center gap-2"
                >
                  <span className="text-clay">▶</span>
                  <span>구간 재생</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    ytPlayer.pausePlayer();
                    void speakStudioText(curSeg.en, {
                      voiceName: tutor.voiceName,
                      rate: playbackRate,
                      mode: ttsMode,
                    });
                  }}
                  className="btn-lift h-14 px-5 rounded-2xl bg-white hover:bg-sand border border-stone-300 text-ink text-base font-bold inline-flex items-center gap-2"
                >
                  <span>🔊</span>
                  <span>AI 발음</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    ytPlayer.pausePlayer();
                    void stt.toggleRecording('youtube', curSeg.en);
                  }}
                  className={`btn-lift relative w-16 h-16 rounded-full bg-gradient-to-br from-clay to-amber-500 text-white shadow-glow flex items-center justify-center shrink-0 ${
                    isYtRec ? 'mic-recording scale-105' : ''
                  }`}
                  title="이 문장 따라 말하기 (단축키 R)"
                  aria-label="유튜브 문장 따라 말하기"
                >
                  <svg
                    className="w-7 h-7"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="22" />
                  </svg>
                </button>

                <button
                  type="button"
                  disabled={!stt.userAudioUrls.youtube}
                  onClick={() => void stt.playMyRecording('youtube')}
                  className="btn-lift h-14 px-5 rounded-2xl bg-white border border-stone-200 text-ink text-base font-bold disabled:opacity-40 hover:bg-sand"
                >
                  🎧 내 발음
                </button>
              </div>

              {/* 상태 · 음량 · 키보드 테스트 */}
              <div className="text-center space-y-2.5">
                <p className="text-sm font-semibold text-muted">
                  {isYtRec
                    ? '듣고 있어요... 말씀이 끝나면 자동으로 분석해요'
                    : curRes
                    ? '이 구간 연습을 마쳤어요!'
                    : '마이크를 눌러 이 구간을 따라 말해 보세요'}
                </p>

                {isYtRec && (
                  <div className="max-w-md mx-auto flex items-center gap-3 text-xs font-bold text-muted anim-enter">
                    <span>음량</span>
                    <div className="flex-1 h-2.5 rounded-full bg-sand overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-sage via-amber-400 to-clay transition-all duration-75"
                        style={{ width: `${stt.volumePct}%` }}
                      />
                    </div>
                    <span className="w-9 text-right font-mono">{stt.volumePct}%</span>
                  </div>
                )}

                {curRes && (
                  <p className="max-w-xl mx-auto text-sm font-bold text-ink bg-white rounded-xl px-4 py-2.5 border border-stone-200">
                    내 발화: {curRes.transcript}
                  </p>
                )}

                {curRes && (
                  <p className="text-sm font-extrabold text-sage">
                    정확도 {curRes.accuracy}% · 유창성 {curRes.fluency}%
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => setShowManualDrawer((v) => !v)}
                  className="text-xs font-semibold text-muted hover:text-ink underline underline-offset-4"
                >
                  키보드로 테스트하기
                </button>

                {showManualDrawer && (
                  <div className="max-w-xl mx-auto flex gap-2 pt-1 anim-enter">
                    <input
                      type="text"
                      value={manualInput}
                      onChange={(e) => setManualInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const v = manualInput;
                          setManualInput('');
                          void stt.evaluateManualInput('youtube', curSeg.en, v);
                        }
                      }}
                      placeholder="들은 영어 문장을 입력해 보세요"
                      className="flex-1 px-4 py-2.5 rounded-xl bg-white border border-stone-300 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-clay/40"
                    />
                    <button
                      type="button"
                      disabled={stt.isAnalyzing}
                      onClick={() => {
                        const v = manualInput;
                        setManualInput('');
                        void stt.evaluateManualInput('youtube', curSeg.en, v);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-ink text-white text-sm font-bold"
                    >
                      평가
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* [하단 1: 분할된 문장 목록 & 종합 리포트 실행] */}
          <div className="calm-card rounded-[32px] p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-extrabold text-ink">
                분할된 문장 목록 ({segments.length}문장)
              </h3>
              <button
                type="button"
                onClick={() => {
                  const start = chapterIdx * CHAPTER_SIZE;
                  const targetSegs =
                    segments.length > CHAPTER_SIZE
                      ? segments.slice(start, start + CHAPTER_SIZE)
                      : segments;
                  onSaveDeckToStudio({
                    id: `yt_${videoId || Date.now()}`,
                    title: `🎬 ${videoTitle.slice(0, 12)}`,
                    sentences: targetSegs.map((s) => ({
                      en: s.en,
                      ko: s.ko || '',
                      chunks: s.chunks?.length ? s.chunks : splitSimpleChunks(s.en),
                      tip: s.tip || '유튜브 분할 문장',
                    })),
                  });
                }}
                className="btn-lift px-4 py-2 rounded-xl bg-sand hover:bg-stone-200/80 text-sm font-bold text-ink"
              >
                📚 섀도잉 탭에 저장
              </button>
            </div>

            {segments.length > CHAPTER_SIZE && (
              <div className="space-y-2.5">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="🔎 대사 속 영어 단어나 한국어 뜻 검색"
                  className="w-full px-4 py-2.5 rounded-xl bg-linen border border-stone-200 text-sm text-ink placeholder-muted/65 focus:outline-none focus:ring-2 focus:ring-clay/40"
                />
                {!searchQuery.trim() && totalChapters > 1 && (
                  <div className="flex flex-wrap gap-1.5">
                    {Array.from({ length: totalChapters }).map((_, cIdx) => {
                      const firstSeg = segments[cIdx * CHAPTER_SIZE];
                      const active = cIdx === chapterIdx;
                      return (
                        <button
                          key={cIdx}
                          type="button"
                          onClick={() => setChapterIdx(cIdx)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                            active
                              ? 'bg-ink text-white shadow-sm'
                              : 'bg-sand/80 hover:bg-sand text-muted hover:text-ink'
                          }`}
                        >
                          Part {cIdx + 1} ({formatSec(firstSeg?.startSec || 0)}~)
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div
              ref={scriptListRef}
              className="grid grid-cols-1 gap-3 max-h-[460px] overflow-y-auto pr-1"
            >
              {visibleSegments.map(({ seg, idx }) => {
                const active = idx === currentIdx;
                const r = results[idx];
                return (
                  <button
                    key={`${idx}-${seg.startSec}`}
                    ref={active ? activeItemBtnRef : undefined}
                    type="button"
                    onClick={() => handleJumpToSegment(idx, true)}
                    className={`btn-lift w-full text-left p-4 sm:p-5 rounded-2xl border-2 transition ${
                      active
                        ? 'bg-orange-50/60 border-clay/60'
                        : 'bg-linen hover:bg-white border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span
                        className={`text-xs font-extrabold ${
                          active ? 'text-clay' : 'text-muted'
                        }`}
                      >
                        문장 {idx + 1} · {formatSec(seg.startSec)} ~ {formatSec(seg.endSec)}
                      </span>
                      {r ? (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-emerald-100 text-sage">
                          ✓ {r.accuracy}%
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-muted/65">연습 전</span>
                      )}
                    </div>
                    <p className="text-base font-bold text-ink leading-snug">{seg.en}</p>
                    {seg.ko && <p className="text-sm text-muted mt-1 leading-relaxed">{seg.ko}</p>}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isBuildingReport}
              onClick={() => void handleRunComprehensiveReport()}
              className="btn-lift w-full h-14 rounded-2xl bg-sage hover:bg-emerald-800 disabled:opacity-55 text-white text-base sm:text-lg font-extrabold shadow-soft flex items-center justify-center gap-2"
            >
              <span>📊</span>
              <span>
                {isBuildingReport ? '종합 분석 리포트 작성 중...' : '종합 분석 리포트 보기'}
              </span>
            </button>
          </div>

          {/* [하단 2: 종합 분석 리포트 카드 (등급 + 4대 KPI + 문장별 성취도 막대 차트 + AI 총평)] */}
          {report && (
            <div
              ref={reportRef}
              className="calm-card rounded-[32px] p-6 sm:p-9 space-y-6 border-2 border-sage/30 anim-enter"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-stone-200/80">
                <div className="flex items-center gap-4">
                  <div className="w-[72px] h-[72px] sm:w-20 sm:h-20 rounded-3xl bg-gradient-to-br from-clay to-amber-500 text-white text-3xl sm:text-4xl font-extrabold flex items-center justify-center shadow-glow shrink-0">
                    {report.grade}
                  </div>
                  <div>
                    <span className="px-3 py-1 rounded-full bg-emerald-50 text-sage text-xs font-extrabold">
                      종합 분석 완료
                    </span>
                    <h3 className="text-lg sm:text-xl font-extrabold text-ink mt-1">
                      {videoTitle} 리포트
                    </h3>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const weak = segments
                        .slice(0, 12)
                        .filter((_, idx) => !results[idx] || results[idx].accuracy < 85);
                      onSaveWeakToBookmarks(weak);
                    }}
                    className="btn-lift px-4 py-2.5 rounded-2xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-sm font-bold text-amber-900"
                  >
                    ⭐ 취약 문장 저장
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const targetSegs = segments.slice(0, 12);
                      onSaveDeckToStudio({
                        id: `yt_${videoId || Date.now()}`,
                        title: `🎬 ${videoTitle.slice(0, 12)}`,
                        sentences: targetSegs.map((s) => ({
                          en: s.en,
                          ko: s.ko || '',
                          chunks: s.chunks?.length ? s.chunks : splitSimpleChunks(s.en),
                          tip: s.tip || '유튜브 분할 문장',
                        })),
                      });
                    }}
                    className="btn-lift px-4 py-2.5 rounded-2xl bg-sand hover:bg-stone-200 text-sm font-bold text-ink"
                  >
                    📚 섀도잉으로 옮기기
                  </button>
                </div>
              </div>

              {/* 4대 핵심 성취 KPI */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="rounded-2xl bg-linen border border-stone-200/80 p-4 text-center">
                  <p className="text-xs font-bold text-muted">발음 정확도</p>
                  <p className="text-2xl sm:text-3xl font-extrabold text-clay mt-1">
                    {report.avgAcc}%
                  </p>
                </div>
                <div className="rounded-2xl bg-linen border border-stone-200/80 p-4 text-center">
                  <p className="text-xs font-bold text-muted">억양 · 유창성</p>
                  <p className="text-2xl sm:text-3xl font-extrabold text-sage mt-1">
                    {report.avgFlu}%
                  </p>
                </div>
                <div className="rounded-2xl bg-linen border border-stone-200/80 p-4 text-center">
                  <p className="text-xs font-bold text-muted">완주율</p>
                  <p className="text-2xl sm:text-3xl font-extrabold text-amber-600 mt-1">
                    {report.completionRate}%
                  </p>
                </div>
                <div className="rounded-2xl bg-linen border border-stone-200/80 p-4 text-center">
                  <p className="text-xs font-bold text-muted">표현 흡수력</p>
                  <p className="text-2xl sm:text-3xl font-extrabold text-ink mt-1">
                    {report.absorption}%
                  </p>
                </div>
              </div>

              {/* AI 총평 + 문장별 성취도 막대그래프 */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="rounded-3xl bg-linen border border-stone-200/80 p-5 space-y-4">
                  <div>
                    <h4 className="text-sm font-extrabold text-ink mb-1.5">☀️ AI 튜터 종합 총평</h4>
                    <p className="text-sm sm:text-base text-ink/90 leading-relaxed">
                      {report.summary}
                    </p>
                  </div>
                  <div className="pt-3 border-t border-stone-200/80">
                    <h5 className="text-sm font-extrabold text-clay mb-2">🎯 집중 보완 포인트</h5>
                    <ul className="text-sm text-muted space-y-1.5 list-disc list-inside leading-relaxed">
                      {report.weaknesses.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-3xl bg-linen border border-stone-200/80 p-5 space-y-4">
                  <div>
                    <h4 className="text-sm font-extrabold text-ink mb-2.5">📈 문장별 성취도</h4>
                    <div className="space-y-2.5">
                      {reportChartSegments.map(({ seg, idx }) => {
                        const r = results[idx];
                        const score = r ? r.accuracy : 0;
                        return (
                          <div key={idx} className="space-y-1">
                            <div className="flex justify-between text-xs font-bold gap-2">
                              <span className="text-ink truncate">
                                문장 {idx + 1}. {seg.en}
                              </span>
                              <span
                                className={`${
                                  score >= 80 ? 'text-sage' : 'text-clay'
                                } shrink-0`}
                              >
                                {r ? `${score}%` : '미실시'}
                              </span>
                            </div>
                            <div className="h-2.5 rounded-full bg-sand overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  score >= 80 ? 'bg-sage' : 'bg-clay'
                                }`}
                                style={{ width: `${score}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-stone-200/80">
                    <h5 className="text-sm font-extrabold text-sage mb-2">🌱 다음 연습 추천</h5>
                    <ul className="text-sm text-muted space-y-1.5 list-disc list-inside leading-relaxed">
                      {report.nextPlan.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
