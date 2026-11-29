/**
 * 공식 YouTube IFrame Player API 양방향 초고속(75ms · +0.5초 반박자 선행) 동기화 훅 (src/hooks/useYoutubePlayer.ts)
 *
 * [실생활 비유]
 * 원어민 배우가 입을 떼고 난 뒤에야 자막이 뒤늦게 따라오면 눈과 입이 반박자씩 밀려 답답합니다.
 * 이 훅은 0.075초(초당 13회) 고속 타이머와 기본 +0.5초 선행 예측(syncLeadSec = 0.5)을 결합해:
 * 1) 원어민 음성이 터지기 '반박자(0.5초) 전'에 다음 자막 카드를 노래방 프롬프터처럼 빠릿하게 먼저 밝혀주고,
 * 2) [⏸️ 문장 끝 자동정지]와 [🔁 구간 무한반복]은 마지막 단어 끝소리(endSec)까지 또렷이 들려준 뒤 정지/루프하며,
 * 3) 구간 점프 시 첫 자음이 잘리지 않도록 0.08초 호흡 여유(Pre-roll)를 두어 이질감 없는 싱크를 완성합니다!
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { YoutubeSegment } from '../types/studio';

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<any> | null = null;

function loadYouTubeIframeApi(): Promise<any> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise((resolve) => {
    const existingScript = document.querySelector(
      'script[src="https://www.youtube.com/iframe_api"]'
    );
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      resolve(window.YT);
    };

    if (!existingScript) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

/**
 * 현재 영상 시각(t)과 선행 싱크 오프셋(syncLeadSec, 기본 +0.5초)을 기준으로
 * 가장 빠릿하게 활성화되어야 할 문장 인덱스를 계산합니다.
 * - 역순 탐색을 사용하여 앞 문장의 endSec 때문에 다음 문장 전환이 늦어지는 현상을 원천 차단합니다!
 */
export function findActiveSegmentIndex(
  segments: YoutubeSegment[],
  currentTimeSec: number,
  syncLeadSec = 0.5
): number {
  if (segments.length === 0) return -1;
  const syncTime = currentTimeSec + syncLeadSec;

  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i];
    if (syncTime >= seg.startSec) {
      const nextStart = segments[i + 1]?.startSec ?? Infinity;
      if (syncTime < nextStart && currentTimeSec <= seg.endSec + 3.0) {
        return i;
      }
      break;
    }
  }
  return -1;
}

interface UseYoutubePlayerOptions {
  videoId: string;
  enabled: boolean;
  segments: YoutubeSegment[];
  currentIdx: number;
  autoFollow: boolean;
  loopSegment: boolean;
  autoPauseAfterSegment: boolean;
  playbackRate: number;
  /** 자막 선행 활성화 시간(초). 기본값 0.5초 = 음성보다 반박자 빠르게 자막 점등! */
  syncLeadSec?: number;
  onAutoSelectSegment: (idx: number) => void;
  onEmbedBlocked?: (errorCode: number) => void;
}

export function useYoutubePlayer({
  videoId,
  enabled,
  segments,
  currentIdx,
  autoFollow,
  loopSegment,
  autoPauseAfterSegment,
  playbackRate,
  syncLeadSec = 0.5,
  onAutoSelectSegment,
  onEmbedBlocked,
}: UseYoutubePlayerOptions) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<any>(null);
  const readyRef = useRef(false);

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [embedError, setEmbedError] = useState<number | null>(null);

  const stateRef = useRef({
    segments,
    currentIdx,
    autoFollow,
    loopSegment,
    autoPauseAfterSegment,
    syncLeadSec,
    onAutoSelectSegment,
  });
  useEffect(() => {
    stateRef.current = {
      segments,
      currentIdx,
      autoFollow,
      loopSegment,
      autoPauseAfterSegment,
      syncLeadSec,
      onAutoSelectSegment,
    };
  }, [
    autoFollow,
    autoPauseAfterSegment,
    currentIdx,
    loopSegment,
    onAutoSelectSegment,
    segments,
    syncLeadSec,
  ]);

  // 플레이어 마운트 및 videoId 교체 제어
  useEffect(() => {
    if (!enabled || !videoId) return;
    let cancelled = false;
    setEmbedError(null);

    void loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT || !containerRef.current) return;

      if (
        playerRef.current &&
        readyRef.current &&
        typeof playerRef.current.cueVideoById === 'function'
      ) {
        try {
          playerRef.current.cueVideoById({
            videoId,
            startSeconds: Math.max(0, (stateRef.current.segments[0]?.startSec || 0) - 0.08),
          });
          return;
        } catch {
          // 재생성으로 폴백
        }
      }

      containerRef.current.innerHTML = '';
      const mountNode = document.createElement('div');
      containerRef.current.appendChild(mountNode);

      readyRef.current = false;
      setIsReady(false);

      playerRef.current = new YT.Player(mountNode, {
        width: '100%',
        height: '100%',
        videoId,
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          cc_load_policy: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev: any) => {
            if (cancelled) return;
            readyRef.current = true;
            setIsReady(true);
            try {
              setDuration(ev.target.getDuration() || 0);
              ev.target.setPlaybackRate(playbackRate);
            } catch {
              // ignore
            }
          },
          onStateChange: (ev: any) => {
            if (cancelled) return;
            const playing = ev.data === 1;
            setIsPlaying(playing);
            try {
              const d = ev.target.getDuration();
              if (d > 0) setDuration(d);
            } catch {
              // ignore
            }
          },
          onError: (ev: any) => {
            if (cancelled) return;
            const code = Number(ev?.data) || 150;
            setEmbedError(code);
            setIsPlaying(false);
            onEmbedBlocked?.(code);
          },
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [enabled, videoId]);

  useEffect(() => {
    return () => {
      if (playerRef.current && typeof playerRef.current.destroy === 'function') {
        try {
          playerRef.current.destroy();
        } catch {
          // ignore
        }
      }
      playerRef.current = null;
      readyRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (readyRef.current && playerRef.current?.setPlaybackRate) {
      try {
        playerRef.current.setPlaybackRate(playbackRate);
      } catch {
        // ignore
      }
    }
  }, [playbackRate]);

  // ★ 75ms 초고속 싱크 타이머 (기존 180ms 대비 2.4배 빠른 반응성 + 0.5초 선행 활성화)
  useEffect(() => {
    if (!enabled || !isReady) return;
    const timer = window.setInterval(() => {
      const p = playerRef.current;
      if (!p || !readyRef.current || typeof p.getCurrentTime !== 'function') return;

      let t = 0;
      let stateCode = -1;
      try {
        t = Number(p.getCurrentTime()) || 0;
        stateCode = p.getPlayerState?.() ?? -1;
      } catch {
        return;
      }

      setCurrentTime(t);
      if (stateCode !== 1) return;

      const {
        segments: segs,
        currentIdx: idx,
        autoFollow: follow,
        loopSegment: loop,
        autoPauseAfterSegment: autoPause,
        syncLeadSec: leadSec,
        onAutoSelectSegment: selectSeg,
      } = stateRef.current;

      const cur = segs[idx];
      if (cur) {
        // 구간 반복과 문장 끝 자동정지는 마지막 단어 끝소리(cur.endSec)를 온전히 들려준 뒤 작동!
        if (loop && t >= cur.endSec) {
          p.seekTo(Math.max(0, cur.startSec - 0.08), true);
          return;
        }
        if (autoPause && !loop && t >= cur.endSec && t <= cur.endSec + 0.55) {
          p.pauseVideo();
          return;
        }
      }

      // ★ 실시간 자막 반박자(+0.5초) 선행 추적
      if (follow && !loop && !autoPause && segs.length > 0) {
        const matchedIdx = findActiveSegmentIndex(segs, t, leadSec);
        if (matchedIdx !== -1 && matchedIdx !== idx) {
          selectSeg(matchedIdx);
        }
      }
    }, 75);

    return () => window.clearInterval(timer);
  }, [enabled, isReady]);

  const playSegmentRange = useCallback((startSec: number) => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return false;
    try {
      // 첫 음절 자음이 디코더 버퍼에 잘리지 않도록 0.08초 호흡 여유(Pre-roll) 확보
      p.seekTo(Math.max(0, startSec - 0.08), true);
      p.playVideo();
      return true;
    } catch {
      return false;
    }
  }, []);

  const togglePlayPause = useCallback(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    try {
      const st = p.getPlayerState?.();
      if (st === 1) p.pauseVideo();
      else p.playVideo();
    } catch {
      // ignore
    }
  }, []);

  const pausePlayer = useCallback(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    try {
      p.pauseVideo();
    } catch {
      // ignore
    }
  }, []);

  return {
    containerRef,
    isReady,
    isPlaying,
    currentTime,
    duration,
    embedError,
    playSegmentRange,
    togglePlayPause,
    pausePlayer,
  };
}
