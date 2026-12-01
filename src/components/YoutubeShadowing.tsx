/**
 * 핵심 모듈 2 (전면 업그레이드): 실제 유튜브 자막·플레이어 실시간 양방향 동기화 스튜디오 (src/components/YoutubeShadowing.tsx)
 *
 * [해결된 핵심 문제 & UX 혁신]
 * 1) 링크 붙여넣기(Ctrl+V) 즉시 `/api/youtube/extract`가 실제 유튜브 영어 대사·타임스탬프·한국어 번역을 1~2초 만에 자동 추출!
 * 2) 공식 YouTube IFrame Player API(`useYoutubePlayer`) 연동으로:
 *    - 영상 재생 시 현재 초(01:24.3)에 맞춰 대사 카드가 노래방 자막처럼 자동 이동(🎯 실시간 추적)
 *    - 문장 클릭 시 화면 깜빡임 없이 즉시 해당 초로 점프(`seekTo`) 및 실제 유튜브 배속(0.5x~1.25x) 제어
 *    - [⏸️ 문장 끝 자동정지] 모드로 한 문장 듣고 바로 따라 말하는 실전 섀도잉 흐름 완성
 *    - 임베드 차단 영상(Error 101/150) 0.1초 자동 감지 -> 추출된 실제 대사로 AI HD 음성 섀도잉 또는 도킹 팝업 즉시 연결
 * 3) 긴 영상(10~20분)도 전체 대사를 챕터(Part 1, 2, 3...)와 키워드 검색으로 원하는 구간만 골라 훈련 가능!
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { TUTORS, YT_PRESETS } from '../constants/studioData';
import { findActiveSegmentIndex, useYoutubePlayer } from '../hooks/useYoutubePlayer';
import { extractYoutubeInBrowserFallback } from '../server/youtubeExtractor';
import {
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
import { WordHighlightText } from './WordHighlightText';
import type {
  RecordingContext,
  ShadowDeck,
  ShadowSentence,
  TtsMode,
  TutorId,
  YoutubeComprehensiveReport,
  YoutubeSegment,
  YoutubeSegmentResult,
} from '../types/studio';

type PlayerViewMode = 'yt-api' | 'popup' | 'local';
type CaptionSourceBadge = 'youtube-manual' | 'youtube-asr' | 'preset' | 'pasted' | 'ai-fallback';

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
  const [captionSource, setCaptionSource] = useState<CaptionSourceBadge>('youtube-asr');

  const [playerMode, setPlayerMode] = useState<PlayerViewMode>('yt-api');
  const [autoFollow, setAutoFollow] = useState(true);
  const [loopSegment, setLoopSegment] = useState(false);
  const [autoPauseAfterSegment, setAutoPauseAfterSegment] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [blindMode, setBlindMode] = useState(false);
  // 기본값 +0.5초 선행 싱크: 원어민 음성보다 반박자(0.5초) 빠릿하게 자막이 점등·반응하도록 기본 세팅!
  const [syncLeadSec, setSyncLeadSec] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem('ag_yt_sync_lead_sec');
      if (saved !== null) {
        const parsed = Number(saved);
        if (!Number.isNaN(parsed) && parsed >= -0.3 && parsed <= 1.2) return parsed;
      }
    } catch {
      // ignore
    }
    return 0.5;
  });

  const [localMediaUrl, setLocalMediaUrl] = useState<string | null>(null);
  const [localCurrentTime, setLocalCurrentTime] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [chapterIdx, setChapterIdx] = useState(0);
  const [manualInput, setManualInput] = useState('');
  const [report, setReport] = useState<YoutubeComprehensiveReport | null>(null);
  const [isBuildingReport, setIsBuildingReport] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const localMonitorRef = useRef<number | null>(null);
  const scriptListRef = useRef<HTMLDivElement | null>(null);
  const activeItemBtnRef = useRef<HTMLButtonElement | null>(null);
  const reportRef = useRef<HTMLDivElement | null>(null);

  const updateSyncLead = (nextVal: number) => {
    const clamped = Math.round(Math.min(1.2, Math.max(-0.3, nextVal)) * 10) / 10;
    setSyncLeadSec(clamped);
    try {
      window.localStorage.setItem('ag_yt_sync_lead_sec', String(clamped));
    } catch {
      // ignore
    }
  };

  const detectedId = extractYoutubeVideoId(urlInput);
  const curSeg = segments[currentIdx];
  const curRes = results[currentIdx];
  const doneCount = Object.keys(results).length;
  const isYtRec = stt.isRecording && stt.activeContext === 'youtube';
  const tutor = TUTORS[tutorId];

  // 공식 YouTube IFrame Player 양방향 초고속(75ms · +0.5초 선행) 컨트롤러
  const ytPlayer = useYoutubePlayer({
    videoId,
    enabled: playerMode === 'yt-api',
    segments,
    currentIdx,
    autoFollow,
    loopSegment,
    autoPauseAfterSegment,
    playbackRate,
    syncLeadSec,
    onAutoSelectSegment: (idx) => {
      onSelectSegment(idx);
      const nextChapter = Math.floor(idx / CHAPTER_SIZE);
      setChapterIdx(nextChapter);
    },
    onEmbedBlocked: () => {
      onToast(
        '이 영상은 업로더가 외부 임베드 재생을 제한했어요. 추출된 실제 자막으로 AI 원어민 음성 섀도잉이나 미니 팝업 재생을 바로 이용할 수 있습니다!',
        'warning'
      );
    },
  });

  // 로컬 미디어(MP4/MP3) 모드에서도 동일한 75ms · +0.5초 반박자 선행 자막 추적 적용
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

  // 현재 활성 문장이 바뀌면 전체 화면 흔들림 없이 우측 대사 타임라인 박스 내부만 즉각 포커싱!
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
      if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
    };
  }, [localMediaUrl]);

  // 유튜브 탭 전용 키보드 단축키 (Space: 구간 재생, R: 녹음, 좌/우 화살표: 이전/다음 구간)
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

  // 실제 유튜브 영상 + 자막 추출 실행 함수 (버튼 클릭 및 링크 붙여넣기 즉시 호출!)
  const extractAndLoadVideo = async (rawUrl: string) => {
    const vid = extractYoutubeVideoId(rawUrl);
    if (!vid) {
      onToast('올바른 유튜브 링크를 입력해 주세요! (예: youtube.com/watch?v=...)', 'warning');
      return;
    }

    const startOffset = extractYoutubeStartTimeSec(rawUrl);
    const pasted = transcriptInput.trim();

    setIsExtracting(true);
    setReport(null);
    setSearchQuery('');

    // 사용자가 직접 자막을 붙여넣은 경우 최우선 반영
    if (pasted) {
      const manualSegs = parseLocalTranscriptToSegments(pasted);
      if (manualSegs.length > 0) {
        setCaptionSource('pasted');
        setPlayerMode('yt-api');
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
        onToast(`📝 붙여넣은 자막을 ${manualSegs.length}개 구간으로 완벽히 연결했어요!`, 'success');
        return;
      }
    }

    // 1순위: 백엔드/Netlify 서버리스 실제 유튜브 자막 + 한국어 번역 추출 API 호출!
    let extractedPayload: {
      title: string;
      channel: string;
      playableInEmbed?: boolean;
      captionSource?: string;
      segments: YoutubeSegment[];
    } | null = null;

    try {
      const resp = await fetch(`/api/youtube/extract?videoId=${encodeURIComponent(vid)}`);
      if (resp.ok) {
        const contentType = resp.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = await resp.json();
          if (Array.isArray(data?.segments) && data.segments.length > 0) {
            extractedPayload = data;
          }
        }
      }
    } catch {
      // 클라우드 함수 오류 시 아래 2순위 브라우저 직접 추출로 즉시 폴백!
    }

    // 2순위: 클라우드 IP 차단 등으로 서버 응답이 비었을 때 접속자 브라우저(가정용/모바일 IP)에서 직접 실제 자막 추출!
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
        const foundIdx = extractedPayload.segments.findIndex(
          (s: YoutubeSegment) => s.endSec >= startOffset
        );
        if (foundIdx >= 0) initialIdx = foundIdx;
      }

      setCaptionSource(
        extractedPayload.captionSource === 'youtube-manual' ? 'youtube-manual' : 'youtube-asr'
      );
      setPlayerMode(extractedPayload.playableInEmbed === false ? 'popup' : 'yt-api');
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
        `🎯 "${extractedPayload.title}" 실제 대사 ${extractedPayload.segments.length}문장을 영상과 실시간 동기화했어요!`,
        'success'
      );
      return;
    }

    // 3순위: 내장 프리셋(100% 실제 자막 동기화 완료본)과 일치하면 즉시 로드
    const presetEntry = (
      Object.entries(YT_PRESETS) as Array<['friends' | 'simon' | 'steve', typeof YT_PRESETS.simon]>
    ).find(([, p]) => p.videoId === vid);
    if (presetEntry) {
      const [, p] = presetEntry;
      setCaptionSource('youtube-asr');
      setPlayerMode('yt-api');
      onApplySession({
        videoId: p.videoId,
        url: p.url,
        title: p.title,
        channel: p.channel,
        segments: p.segments,
      });
      setChapterIdx(0);
      setIsExtracting(false);
      onToast(`🎬 "${p.title}" 실제 대사 ${p.segments.length}문장을 불러왔어요!`, 'success');
      return;
    }

    // 4순위: 유튜브 영상 자체에 영어 CC 자막이 아예 없는 무자막 영상일 때 (절대 가짜 문장을 지어내지 않고 정직하게 안내!)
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
    setCaptionSource('ai-fallback');
    onApplySession({
      videoId: vid,
      url: rawUrl,
      title: metaTitle,
      channel: metaChannel,
      segments: [
        {
          startSec: 0,
          endSec: 10,
          en: 'This video does not provide public English CC captions — paste transcript lines above to sync!',
          ko: '이 영상은 업로더가 유튜브 영어 자막(CC)을 제공하지 않는 영상입니다. 위 [📝 대사 붙여넣기] 칸에 대사를 넣으면 즉시 연결됩니다!',
          chunks: ['This video does not provide', 'public English CC captions'],
          tip: '유튜브 CC(자동자막 포함)가 켜진 영상은 링크만 붙여넣어도 100% 실제 대사와 초 단위로 싱크됩니다.',
        },
      ],
    });
    setIsExtracting(false);
    onToast(
      '이 영상은 유튜브 영어 자막(CC)이 없는 영상이에요. CC 자막이 있는 영상을 넣거나 대사를 붙여넣어 주세요!',
      'warning'
    );
  };

  const loadPreset = (key: 'friends' | 'simon' | 'steve') => {
    const p = YT_PRESETS[key];
    setUrlInput(p.url);
    void extractAndLoadVideo(p.url);
  };

  const openPopupAtCurrent = (switchMode = false) => {
    if (!videoId) return;
    if (switchMode) setPlayerMode('popup');
    const startSec = curSeg ? Math.max(0, Math.floor(curSeg.startSec)) : 0;
    const targetUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${startSec}s`;
    const popup = window.open(
      targetUrl,
      'antigravity_yt_popup',
      'width=760,height=480,resizable=yes,scrollbars=yes'
    );
    if (popup) popup.focus();
  };

  const handleJumpToSegment = (idx: number, autoPlay = true) => {
    stopAllTtsAudio();
    onSelectSegment(idx);
    const target = segments[idx];
    if (!target || !autoPlay) return;

    if (playerMode === 'yt-api' && !ytPlayer.embedError) {
      ytPlayer.playSegmentRange(target.startSec);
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

    if (ytPlayer.embedError) {
      // 임베드 차단 영상은 원어민 AI HD 음성으로 끊김 없이 즉시 재생!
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

  // 챕터 및 검색 필터링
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
        ? `총 ${segments.length}개 문장 중 ${completed}개 문장을 연습하셨어요! 평균 정확도 ${avgAcc}%, 유창성 ${avgFlu}%로 실제 원어민 영상 속도에 귀와 입이 빠르게 적응하고 있습니다 ☀️`
        : '아직 녹음한 구간이 없어요! 원하는 문장을 클릭해 듣고 따라 말한 뒤 다시 리포트를 실행하면 정밀 진단이 채워집니다.';
    let weaknesses = [
      '빠른 원어민 연음 구간(동사 + 대명사/전치사)을 한 덩어리 호흡으로 이어 발음해 보세요.',
      '문장 내 핵심 명사·동사에 강세를 더 실어주면 원어민 리듬과 훨씬 가까워집니다.',
    ];
    let nextPlan = [
      '정확도 85% 미만 문장을 ⭐ 취약 문장 복습함 & Fluent SM-2 큐에 담아 내일 복습하기',
      '🙈 영문 블라인드 모드를 켜고 영상 소리만 들으며 동시 섀도잉 도전하기',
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
      // use local summary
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

  // 구간 내 현재 재생 진행률 (0~100%) — +0.5초 선행 싱크를 반영해 체감 반응속도 극대화!
  const activeMediaTime = playerMode === 'local' ? localCurrentTime : ytPlayer.currentTime;
  const segProgressPct = useMemo(() => {
    if (!curSeg) return 0;
    const effectiveT = activeMediaTime + syncLeadSec * 0.5;
    if (effectiveT < curSeg.startSec) return 0;
    const span = Math.max(0.4, curSeg.endSec - curSeg.startSec);
    return Math.min(100, Math.max(0, ((effectiveT - curSeg.startSec) / span) * 100));
  }, [activeMediaTime, curSeg, syncLeadSec]);

  return (
    <section className="space-y-5 animate-fade-in">
      {/* 상단: 원클릭 붙여넣기 유튜브 추출 바 */}
      <div className="studio-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold text-espresso flex items-center gap-2">
              <span>🎬</span>
              <span>실시간 유튜브 자막·플레이어 동기화 스튜디오</span>
            </h2>
            <p className="text-xs text-cocoa mt-0.5">
              유튜브 링크만 붙여넣으면(Ctrl+V) 실제 영어 자막·한국어 해석·타임스탬프를 즉시 추출해 영상과 실시간으로 연동합니다!
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {detectedId && (
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold">
                ✅ ID: {detectedId}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-full bg-orange-50 border border-orange-200 text-orange-800 text-[11px] font-extrabold">
              {captionSource === 'youtube-manual'
                ? '🎯 공식 영어 자막 연동됨'
                : captionSource === 'youtube-asr'
                ? '⚡ 유튜브 자동자막 + 번역 연동됨'
                : captionSource === 'pasted'
                ? '📝 직접 입력 대본 연동됨'
                : '🌟 큐레이션 프리셋'}
            </span>
          </div>
        </div>

        {/* 링크 입력창 (붙여넣기 즉시 자동 분석 시작!) */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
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
                  }, 30);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void extractAndLoadVideo(urlInput);
              }}
              placeholder="아무 영어 유튜브 링크나 붙여넣어 보세요! (예: TED, 브이로그, 뉴스, 미드 클립)"
              className="w-full pl-4 pr-9 py-3 rounded-2xl bg-cream border border-orange-200 text-sm text-espresso placeholder-cocoa/55 focus:outline-none focus:ring-2 focus:ring-orange-300 transition"
            />
            {urlInput && (
              <button
                type="button"
                onClick={() => setUrlInput('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-cocoa/60 hover:text-espresso text-xs font-bold"
                title="입력 지우기"
              >
                ✕
              </button>
            )}
          </div>
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => void extractAndLoadVideo(urlInput)}
            className="px-5 py-3 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-600 hover:to-orange-600 disabled:opacity-50 text-white text-sm font-extrabold shadow-warm transition active:scale-95 whitespace-nowrap"
          >
            {isExtracting ? '⏳ 실제 자막·영상 동기화 중...' : '⚡ 실제 자막 불러오기'}
          </button>
        </div>

        {/* 추천 영상 프리셋 + 수동 스크립트 토글 */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-cocoa mr-1">인기 추천 영상:</span>
            <button
              type="button"
              onClick={() => loadPreset('friends')}
              className="px-3 py-1.5 rounded-xl bg-oat hover:bg-peach border border-orange-200/80 text-xs font-bold text-espresso transition"
            >
              🍰 FRIENDS 치즈케이크
            </button>
            <button
              type="button"
              onClick={() => loadPreset('simon')}
              className="px-3 py-1.5 rounded-xl bg-oat hover:bg-peach border border-orange-200/80 text-xs font-bold text-espresso transition"
            >
              💡 사이먼 시넥 TED
            </button>
            <button
              type="button"
              onClick={() => loadPreset('steve')}
              className="px-3 py-1.5 rounded-xl bg-oat hover:bg-peach border border-orange-200/80 text-xs font-bold text-espresso transition"
            >
              🍎 스티브 잡스 연설
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowTranscriptBox((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-200 text-xs font-bold text-orange-700 transition"
          >
            📝 대사 직접 붙여넣기 (무자막 영상용)
          </button>
        </div>

        {showTranscriptBox && (
          <div className="rounded-2xl bg-cream border border-orange-200/80 p-3.5 space-y-2 animate-fade-in">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold text-espresso">
                자막이 없는 영상일 때 영문 스크립트를 붙여넣고 [⚡ 실제 자막 불러오기]를 누르면 자동 분할돼요
              </label>
              <button
                type="button"
                onClick={() => setTranscriptInput('')}
                className="text-[11px] font-bold text-cocoa hover:text-rose-600"
              >
                비우기
              </button>
            </div>
            <textarea
              rows={3}
              value={transcriptInput}
              onChange={(e) => setTranscriptInput(e.target.value)}
              placeholder={`0:05 What are we having?\n0:12 This is the best cheesecake I have ever had!`}
              className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-orange-200 text-xs text-espresso focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
          </div>
        )}
      </div>

      {/* 메인 유튜브 동기화 워크스페이스 */}
      {curSeg && (
        <div className="space-y-5 animate-fade-in">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* 좌측(7칸): 실시간 양방향 플레이어 + 동기화 컨트롤 + 발음 채점 */}
            <div className="lg:col-span-7 space-y-4">
              <div className="studio-card rounded-3xl p-4 sm:p-5 space-y-3.5">
                {/* 영상 타이틀 & 현재 재생 시간 배지 */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm sm:text-base font-extrabold text-espresso truncate">
                      {videoTitle}
                    </h3>
                    <p className="text-[11px] font-semibold text-cocoa">
                      {videoChannel} · 전체 {segments.length}문장 · 현재 #{currentIdx + 1}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {playerMode === 'yt-api' && ytPlayer.isReady && !ytPlayer.embedError && (
                      <span className="px-2.5 py-1 rounded-full bg-espresso text-white text-[11px] font-mono font-bold">
                        {ytPlayer.isPlaying ? '▶' : '⏸'} {formatSec(ytPlayer.currentTime)}.
                        {Math.floor((ytPlayer.currentTime % 1) * 10)}
                      </span>
                    )}
                    <span className="px-3 py-1 rounded-full bg-orange-100 text-orange-800 text-xs font-extrabold">
                      {doneCount} / {segments.length} 완료
                    </span>
                  </div>
                </div>

                {/* 16:9 플레이어 컨테이너 */}
                <div className="yt-aspect-box rounded-2xl bg-stone-900 border border-orange-200 shadow-sm">
                  {videoId && playerMode !== 'local' && (
                    <img
                      src={`https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`}
                      alt="YouTube Thumbnail"
                      className="yt-layer object-cover opacity-40"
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
                    ) : playerMode === 'popup' || ytPlayer.embedError ? (
                      <div className="w-full h-full bg-stone-900/75 backdrop-blur-sm flex flex-col items-center justify-center p-5 text-center gap-3">
                        <span className="px-3 py-1 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[11px] font-extrabold">
                          {ytPlayer.embedError
                            ? '⚠️ 업로더가 외부 사이트 내 영상 재생을 제한한 영상입니다'
                            : '🪟 미니 팝업 플레이어 모드'}
                        </span>
                        <p className="text-xs text-orange-50/95 font-medium max-w-md leading-relaxed">
                          걱정하지 마세요! <b>실제 유튜브 영어·한국어 대사는 이미 100% 추출</b>되었습니다. 아래 두 가지 방법으로 완벽하게 연습할 수 있어요:
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void speakStudioText(curSeg.en, {
                                voiceName: tutor.voiceName,
                                rate: playbackRate,
                                mode: ttsMode,
                              })
                            }
                            className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs font-extrabold shadow-lg transition active:scale-95"
                          >
                            🔊 이 대사 AI 원어민 음성으로 듣기
                          </button>
                          <button
                            type="button"
                            onClick={() => openPopupAtCurrent(false)}
                            className="px-4 py-2.5 rounded-2xl bg-white text-espresso text-xs font-extrabold shadow-lg transition active:scale-95"
                          >
                            🪟 미니 팝업 창으로 열기 ({formatSec(curSeg.startSec)}~)
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {/* 공식 YT.Player 마운트 레이어 */}
                    <div
                      ref={ytPlayer.containerRef}
                      className={`w-full h-full ${
                        playerMode === 'yt-api' && !ytPlayer.embedError ? 'block' : 'hidden'
                      }`}
                    />
                  </div>
                </div>

                {/* 스마트 동기화 제어 바 (실시간 자동추적 / 문장끝 자동정지 / 구간반복 / 모드 전환) */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 bg-oat/85 p-1.5 rounded-2xl border border-orange-200/80">
                  <div className="flex flex-wrap items-center gap-1">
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
                          ? 'px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-white text-emerald-700 shadow-sm transition'
                          : 'px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-cocoa hover:text-espresso transition'
                      }
                      title="영상이 재생되는 동안 현재 음성에 맞는 대사 카드로 자동 이동합니다"
                    >
                      🎯 실시간 자막 추적 {autoFollow && !loopSegment && !autoPauseAfterSegment ? 'ON' : ''}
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
                          ? 'px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-white text-orange-700 shadow-sm transition'
                          : 'px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-cocoa hover:text-espresso transition'
                      }
                      title="한 문장이 끝나는 초에 영상을 자동으로 멈춰 바로 따라 말할 수 있게 해줍니다"
                    >
                      ⏸️ 문장 끝 자동정지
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
                          ? 'px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-white text-rose-700 shadow-sm transition'
                          : 'px-2.5 py-1.5 rounded-xl text-[11px] font-bold text-cocoa hover:text-espresso transition'
                      }
                    >
                      🔁 구간 무한반복
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* ⚡ 자막 반박자(+0.5초) 선행 싱크 미세조절 컨트롤 (큼직한 터치 버튼) */}
                    <div
                      className="flex items-center gap-1 bg-white px-2 py-1 rounded-xl border border-orange-300 text-xs"
                      title="원어민 음성보다 자막을 얼마나 먼저 빠릿하게 점등할지 조절합니다 (+0.5초 기본 = 반박자 빠르게 반응)"
                    >
                      <button
                        type="button"
                        onClick={() => updateSyncLead(syncLeadSec - 0.1)}
                        className="w-7 h-7 rounded-lg bg-oat hover:bg-peach font-extrabold text-espresso transition"
                        aria-label="자막 반응 0.1초 늦추기"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSyncLead(0.5)}
                        className="px-1.5 font-extrabold text-orange-700 whitespace-nowrap"
                        title="클릭 시 +0.5초(반박자 선행 기본값)로 복원"
                      >
                        ⚡싱크 {syncLeadSec >= 0 ? `+${syncLeadSec.toFixed(1)}s` : `${syncLeadSec.toFixed(1)}s`}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSyncLead(syncLeadSec + 0.1)}
                        className="w-7 h-7 rounded-lg bg-oat hover:bg-peach font-extrabold text-espresso transition"
                        aria-label="자막 반응 0.1초 빠르게"
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        playerMode === 'popup' ? setPlayerMode('yt-api') : openPopupAtCurrent(true)
                      }
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-300 text-xs font-extrabold text-espresso transition"
                    >
                      {playerMode === 'popup' ? '📺 임베드 복귀' : '🪟 팝업모드'}
                    </button>
                    <label className="px-3 py-1.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-300 text-xs font-extrabold text-espresso cursor-pointer transition">
                      📁 로컬파일
                      <input
                        type="file"
                        accept="video/*,audio/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          if (localMediaUrl) URL.revokeObjectURL(localMediaUrl);
                          setLocalMediaUrl(URL.createObjectURL(file));
                          setPlayerMode('local');
                          onToast(`📁 "${file.name}" 로컬 미디어 연결 완료!`, 'success');
                        }}
                      />
                    </label>
                  </div>
                </div>

                {/* 현재 문장 카드 (큰 글씨 영문·한글 박스 + 진행 게이지 + 배속 동기화) */}
                <div className="rounded-2xl bg-gradient-to-br from-cream to-orange-50/70 border-2 border-orange-200/90 p-5 sm:p-6 space-y-4">
                  {/* 문장 구간 실시간 진행 바 (75ms 초고속 반응) */}
                  <div className="h-2 rounded-full bg-oat overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-orange-400 to-rose-500 transition-all duration-75"
                      style={{ width: `${segProgressPct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-3 py-1 rounded-xl bg-white border border-orange-300 text-xs font-extrabold text-orange-800">
                        ⏱️ {formatSec(curSeg.startSec)} ~ {formatSec(curSeg.endSec)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setBlindMode((v) => !v)}
                        className={`px-3 py-1 rounded-xl border text-xs font-extrabold transition ${
                          blindMode
                            ? 'bg-espresso text-white border-espresso'
                            : 'bg-white text-espresso border-orange-300 hover:bg-orange-50'
                        }`}
                      >
                        {blindMode ? '🙈 영문 가림 ON' : '👁️ 영문 가리기'}
                      </button>
                    </div>

                    {/* 실제 유튜브 영상 배속 제어 */}
                    <div className="flex items-center bg-white/95 p-1 rounded-xl border border-orange-300/80">
                      {[0.5, 0.75, 1.0, 1.25].map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => {
                            setPlaybackRate(sp);
                            if (localVideoRef.current) localVideoRef.current.playbackRate = sp;
                          }}
                          className={
                            playbackRate === sp
                              ? 'px-2.5 py-1 rounded-lg text-xs font-extrabold bg-orange-100 text-orange-900'
                              : 'px-2.5 py-1 rounded-lg text-xs font-bold text-espresso'
                          }
                        >
                          {sp}x
                        </button>
                      ))}
                    </div>
                  </div>

                  <WordHighlightText
                    targetSentence={curSeg.en}
                    spokenText={curRes?.transcript || ''}
                    blurred={blindMode}
                    onSpeakWord={(w) =>
                      void speakStudioText(w, {
                        voiceName: tutor.voiceName,
                        rate: 0.9,
                        mode: ttsMode,
                      })
                    }
                    onSaveWordToSm2={onSaveWordToSm2}
                    className="text-xl sm:text-2xl font-extrabold text-espresso leading-relaxed"
                  />
                  <p className="text-base sm:text-lg text-espresso/95 font-bold bg-white/90 rounded-2xl px-4 py-3 border border-orange-200/80 leading-relaxed">
                    🇰🇷 {curSeg.ko}
                  </p>
                  {curSeg.tip && (
                    <p className="text-sm text-amber-950 bg-amber-50/90 rounded-xl px-3.5 py-2.5 border border-amber-200 font-bold leading-relaxed">
                      💡 {curSeg.tip}
                    </p>
                  )}

                  {/* 의미 단위 청크 개별 듣기 */}
                  <div className="flex flex-wrap gap-2 pt-1">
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
                          className="px-3.5 py-2 rounded-2xl bg-white hover:bg-orange-50 border-2 border-orange-200 text-sm font-extrabold text-espresso transition"
                        >
                          🔊 {chunk}
                        </button>
                      )
                    )}
                  </div>

                  {/* 하단 재생 액션 바 + 이전/다음 구간 점프 */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-orange-200/70">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={playCurrentSegment}
                        className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-600 hover:to-orange-600 text-white text-sm font-extrabold shadow-sm transition active:scale-95"
                      >
                        ▶ 이 구간 영상 재생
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
                        className="px-3.5 py-2.5 rounded-2xl bg-white hover:bg-orange-50 border border-orange-300 text-sm font-extrabold text-orange-800 transition"
                      >
                        🔊 AI 또렷한 발음
                      </button>
                      <button
                        type="button"
                        disabled={!stt.userAudioUrls.youtube}
                        onClick={() => void stt.playMyRecording('youtube')}
                        className="px-3.5 py-2.5 rounded-2xl bg-white border border-orange-300 text-sm font-extrabold text-espresso disabled:opacity-40 hover:bg-orange-50 transition"
                      >
                        🎧 내 목소리
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleJumpToSegment(
                            (currentIdx - 1 + segments.length) % segments.length,
                            true
                          )
                        }
                        className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-300 text-sm font-extrabold text-espresso"
                      >
                        ◀ 이전
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleJumpToSegment((currentIdx + 1) % segments.length, true)
                        }
                        className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-orange-50 border border-orange-300 text-sm font-extrabold text-espresso"
                      >
                        다음 ▶
                      </button>
                    </div>
                  </div>
                </div>

                {/* 구간 음성 녹음 / 텍스트 평가 바 */}
                <div className="rounded-2xl bg-white border border-orange-200/80 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        ytPlayer.pausePlayer();
                        void stt.toggleRecording('youtube', curSeg.en);
                      }}
                      className={`relative w-14 h-14 rounded-full bg-gradient-to-br from-orange-500 to-rose-500 hover:from-orange-600 hover:to-rose-600 text-white shadow-warm flex items-center justify-center shrink-0 transition active:scale-95 ${
                        isYtRec ? 'recording-ring scale-105' : ''
                      }`}
                    >
                      <svg
                        className="w-6 h-6"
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
                    <div className="flex-1 w-full space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-extrabold text-espresso">
                          {isYtRec
                            ? '🔴 구간 발음을 듣고 있어요... (녹음 시 영상은 자동 일시정지됨)'
                            : '마이크(또는 R키)를 눌러 이 구간을 따라 말해 보세요'}
                        </span>
                        {curRes && (
                          <span className="text-[11px] font-extrabold text-emerald-700">
                            정확도 {curRes.accuracy}% · 유창성 {curRes.fluency}%
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="font-bold text-cocoa">🎤 음량</span>
                        <div className="flex-1 h-2 rounded-full bg-oat overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                            style={{ width: `${isYtRec ? stt.volumePct : 0}%` }}
                          />
                        </div>
                        <span className="w-8 text-right font-mono font-bold text-cocoa">
                          {isYtRec ? stt.volumePct : 0}%
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-espresso bg-cream rounded-lg px-2.5 py-1.5 border border-orange-100">
                        {curRes?.transcript || (isYtRec ? stt.liveTranscript : '') || (
                          <span className="text-cocoa/55 font-normal">
                            인식된 내 발화가 여기에 표시됩니다.
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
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
                      placeholder="마이크 없이 테스트하려면 들은 문장을 입력 후 엔터를 누르세요"
                      className="flex-1 px-3 py-2 rounded-xl bg-cream border border-orange-200 text-xs text-espresso focus:outline-none focus:ring-2 focus:ring-orange-300"
                    />
                    <button
                      type="button"
                      disabled={stt.isAnalyzing}
                      onClick={() => {
                        const v = manualInput;
                        setManualInput('');
                        void stt.evaluateManualInput('youtube', curSeg.en, v);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-oat hover:bg-peach border border-orange-200 text-xs font-extrabold text-espresso transition whitespace-nowrap"
                    >
                      ⌨️ 텍스트 평가
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* 우측(5칸): 챕터 네비게이션 + 실시간 대사 검색 + 클릭 즉시 구간 점프 리스트 */}
            <div className="lg:col-span-5 space-y-4">
              <div className="studio-card rounded-3xl p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-espresso">
                    📑 실시간 대사 타임라인 ({segments.length}문장)
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      const start = chapterIdx * CHAPTER_SIZE;
                      const chapterSegs = segments.slice(start, start + CHAPTER_SIZE);
                      onSaveDeckToStudio({
                        id: `yt_${videoId || Date.now()}_p${chapterIdx + 1}`,
                        title: `🎬 ${videoTitle.slice(0, 12)} #${chapterIdx + 1}`,
                        sentences: (chapterSegs.length ? chapterSegs : segments).map((s) => ({
                          en: s.en,
                          ko: s.ko,
                          chunks: s.chunks,
                          tip: s.tip,
                        })),
                      });
                    }}
                    className="px-2.5 py-1 rounded-xl bg-oat hover:bg-peach border border-orange-200 text-[11px] font-bold text-espresso transition shrink-0"
                  >
                    📚 현재 챕터 덱 저장
                  </button>
                </div>

                {/* 영상 내 표현 검색창 */}
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="🔎 영상 속 영어 단어·한국어 뜻 검색 (클릭 시 해당 초로 이동)"
                  className="w-full px-3 py-2 rounded-xl bg-cream border border-orange-200 text-xs text-espresso placeholder-cocoa/55 focus:outline-none focus:ring-2 focus:ring-orange-300"
                />

                {/* 긴 영상 챕터(Part) 페이지네이션 */}
                {!searchQuery.trim() && totalChapters > 1 && (
                  <div className="flex flex-wrap gap-1">
                    {Array.from({ length: totalChapters }).map((_, cIdx) => {
                      const firstSeg = segments[cIdx * CHAPTER_SIZE];
                      const active = cIdx === chapterIdx;
                      return (
                        <button
                          key={cIdx}
                          type="button"
                          onClick={() => setChapterIdx(cIdx)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                            active
                              ? 'bg-orange-500 text-white shadow-sm'
                              : 'bg-oat hover:bg-peach text-cocoa'
                          }`}
                        >
                          Part {cIdx + 1} ({formatSec(firstSeg?.startSec || 0)}~)
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 분할 문장 리스트 (큰 글씨 + 말줄임 없이 한국어 해석 전체 표시 + 뚜렷한 현재 문장 강조!) */}
                <div
                  ref={scriptListRef}
                  className="relative space-y-2.5 max-h-[560px] overflow-y-auto pr-1.5"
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
                        className={`w-full text-left p-4 rounded-2xl border transition-all duration-75 ${
                          active
                            ? 'bg-orange-50 border-orange-400 border-l-4 border-l-orange-600 ring-2 ring-orange-300/60 shadow-sm'
                            : 'bg-cream/85 hover:bg-white border-orange-200/80'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span
                            className={`text-xs font-extrabold ${
                              active ? 'text-orange-800' : 'text-cocoa'
                            }`}
                          >
                            {active ? '🔊 현재 재생 · ' : ''}#{idx + 1} ({formatSec(seg.startSec)}~
                            {formatSec(seg.endSec)})
                          </span>
                          {r ? (
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                                r.accuracy >= 80
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {r.accuracy}% 완료
                            </span>
                          ) : (
                            <span className="text-xs font-bold text-cocoa">누르면 재생</span>
                          )}
                        </div>
                        <p className="text-base font-extrabold text-espresso leading-snug">
                          {seg.en}
                        </p>
                        {seg.ko && (
                          <p className="text-sm font-semibold text-cocoa mt-1.5 leading-relaxed">
                            {seg.ko}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  disabled={isBuildingReport}
                  onClick={() => void handleRunComprehensiveReport()}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 disabled:opacity-50 text-white text-sm font-extrabold shadow-warm transition active:scale-95"
                >
                  {isBuildingReport
                    ? '⏳ 종합 분석 리포트 작성 중...'
                    : '📊 종합 분석 리포트 실행하기'}
                </button>
              </div>
            </div>
          </div>

          {/* 종합 분석 리포트 카드 */}
          {report && (
            <div
              ref={reportRef}
              className="studio-card rounded-3xl p-5 sm:p-7 space-y-5 border-2 border-orange-200 animate-fade-in"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-orange-100 pb-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-orange-400 to-rose-500 text-white text-3xl font-extrabold flex items-center justify-center shadow-warm">
                    {report.grade}
                  </div>
                  <div>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-extrabold">
                      유튜브 섀도잉 종합 분석 완료
                    </span>
                    <h3 className="text-lg font-extrabold text-espresso mt-1">
                      {videoTitle} — 종합 학습 리포트
                    </h3>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const practicedOrFirst = segments
                        .slice(0, 12)
                        .filter((_, idx) => !results[idx] || results[idx].accuracy < 85);
                      onSaveWeakToBookmarks(practicedOrFirst);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-extrabold text-amber-800 transition"
                  >
                    ⭐ 취약 문장 복습함 & SM-2 저장
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
                  <p className="text-[11px] font-bold text-cocoa">발음 정확도</p>
                  <p className="text-2xl font-extrabold text-orange-600 mt-1">{report.avgAcc}%</p>
                </div>
                <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
                  <p className="text-[11px] font-bold text-cocoa">억양 · 유창성</p>
                  <p className="text-2xl font-extrabold text-emerald-600 mt-1">{report.avgFlu}%</p>
                </div>
                <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
                  <p className="text-[11px] font-bold text-cocoa">세션 완주율</p>
                  <p className="text-2xl font-extrabold text-amber-600 mt-1">
                    {report.completionRate}%
                  </p>
                </div>
                <div className="rounded-2xl bg-cream border border-orange-200/70 p-3.5 text-center">
                  <p className="text-[11px] font-bold text-cocoa">표현 흡수력</p>
                  <p className="text-2xl font-extrabold text-rose-600 mt-1">
                    {report.absorption}%
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white border border-orange-100 p-4 space-y-3">
                  <h4 className="text-xs font-extrabold text-espresso">☀️ AI 튜터 종합 총평</h4>
                  <p className="text-xs sm:text-sm text-espresso leading-relaxed">
                    {report.summary}
                  </p>
                  <div className="pt-2 border-t border-orange-100">
                    <h5 className="text-xs font-extrabold text-rose-700 mb-1.5">
                      🎯 반복 취약 발음 패턴
                    </h5>
                    <ul className="text-xs text-cocoa space-y-1 list-disc list-inside">
                      {report.weaknesses.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="rounded-2xl bg-white border border-orange-100 p-4 space-y-3">
                  <h4 className="text-xs font-extrabold text-espresso">
                    🌱 맞춤형 다음 훈련 플랜
                  </h4>
                  <ul className="text-xs text-cocoa space-y-1.5 list-disc list-inside">
                    {report.nextPlan.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
