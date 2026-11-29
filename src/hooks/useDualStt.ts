/**
 * 듀얼 하이브리드 음성인식(STT) 커스텀 훅 (src/hooks/useDualStt.ts)
 *
 * [실생활 비유]
 * 어학실 책상에 설치된 '이중 안전 마이크 시스템'입니다!
 * - 기본 엔진 (Gemini WAV 정밀 모드): 내 목소리를 Web Audio API로 직접 받아 16kHz 모노 무손실 WAV로
 *   인코딩한 뒤, 실시간 파형·음량 게이지를 보여주고 말이 끝나면 자동으로 멈춰(Auto-VAD)
 *   Gemini 3 Flash가 실제 억양과 발음을 정밀 채점합니다. 내 목소리 A/B 비교 다시 듣기도 지원합니다!
 * - 보조 엔진 (Web Speech 실시간 모드): 크롬/엣지에서 0초 딜레이로 글자가 실시간 타이핑되며,
 *   만약 브라우저 제한으로 오류가 나면 즉시 WAV 정밀 모드로 자동 폴백합니다.
 * - 마이크 없는 환경 폴백: 텍스트 직접 평가 & 음성 파일 업로드 평가까지 한 훅에서 일괄 처리합니다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  arrayBufferToBase64,
  pcm16ToWavBlob,
  playBlobUrlAudio,
  stopAllTtsAudio,
} from '../services/ttsService';
import {
  callGeminiAudio,
  evaluateSpokenAudioWithGemini,
  evaluateTranscriptWithGemini,
} from '../services/geminiService';
import { matchSentenceWords } from '../utils/fuzzyMatcher';
import type {
  RecordingContext,
  ShadowEvaluation,
  SttEngineMode,
  TutorPersona,
} from '../types/studio';

interface UseDualSttOptions {
  sttMode: SttEngineMode;
  onChangeSttMode: (mode: SttEngineMode) => void;
  vadTimeoutMs: number;
  tutor: TutorPersona;
  onShadowResult?: (context: 'shadow' | 'youtube' | 'sm2', result: ShadowEvaluation) => void;
  onRoleplayTranscript?: (transcript: string) => void;
  onToast?: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

export function encodeDownsampledWav16k(floatChunks: Float32Array[], inputRate: number): Blob {
  let totalLen = 0;
  for (const c of floatChunks) totalLen += c.length;
  const merged = new Float32Array(totalLen);
  let offset = 0;
  for (const c of floatChunks) {
    merged.set(c, offset);
    offset += c.length;
  }

  const targetRate = 16000;
  const ratio = inputRate / targetRate;
  const newLen = Math.max(1, Math.floor(merged.length / ratio));
  const int16 = new Int16Array(newLen);
  for (let i = 0; i < newLen; i++) {
    const idx = Math.min(merged.length - 1, Math.floor(i * ratio));
    const s = Math.max(-1, Math.min(1, merged[idx]));
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return pcm16ToWavBlob(int16, targetRate);
}

export function useDualStt({
  sttMode,
  onChangeSttMode,
  vadTimeoutMs,
  tutor,
  onShadowResult,
  onRoleplayTranscript,
  onToast,
}: UseDualSttOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeContext, setActiveContext] = useState<RecordingContext | null>(null);
  const [volumePct, setVolumePct] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [statusMessage, setStatusMessage] = useState(
    '마이크 버튼을 누르고 문장을 자연스럽게 따라 말해 보세요'
  );
  const [diagMessage, setDiagMessage] = useState<string | null>(null);
  const [userAudioUrls, setUserAudioUrls] = useState<Partial<Record<RecordingContext, string>>>({});

  const waveCanvasRef = useRef<HTMLCanvasElement>(null);

  // 오디오 리소스 Ref
  const isRecordingRef = useRef(false);
  const activeContextRef = useRef<RecordingContext | null>(null);
  const targetSentenceRef = useRef<string>('');
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const floatChunksRef = useRef<Float32Array[]>([]);
  const sampleRateRef = useRef(44100);
  const rafIdRef = useRef<number | null>(null);
  const vadLastSoundRef = useRef(0);
  const hasSpokenRef = useRef(false);
  const startTimeRef = useRef(0);
  const webSpeechRef = useRef<any>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const webSpeechTranscriptRef = useRef('');
  const vadTimeoutRef = useRef(vadTimeoutMs);

  useEffect(() => {
    vadTimeoutRef.current = vadTimeoutMs;
  }, [vadTimeoutMs]);

  const cleanupResources = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {
        // ignore
      }
      analyserRef.current = null;
    }
    if (audioCtxRef.current) {
      try {
        audioCtxRef.current.close();
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      try {
        streamRef.current.getTracks().forEach((t) => t.stop());
      } catch {
        // ignore
      }
      streamRef.current = null;
    }
    setVolumePct(0);
  }, []);

  const saveUserAudioBlob = useCallback((ctx: RecordingContext, blob: Blob) => {
    const url = URL.createObjectURL(blob);
    setUserAudioUrls((prev) => {
      const old = prev[ctx];
      if (old) URL.revokeObjectURL(old);
      return { ...prev, [ctx]: url };
    });
  }, []);

  // 텍스트 기반 평가 (Web Speech API 완료 또는 수동 텍스트 입력 시 공통 사용)
  const evaluateTranscript = useCallback(
    async (ctx: RecordingContext, targetSentence: string, transcript: string) => {
      const clean = transcript.trim();
      if (!clean) return;

      if (ctx === 'roleplay') {
        onRoleplayTranscript?.(clean);
        setStatusMessage('대화가 전송되었어요!');
        return;
      }

      setIsAnalyzing(true);
      setStatusMessage('✨ AI 튜터가 발음과 리듬을 분석하고 있어요...');

      const match = matchSentenceWords(targetSentence, clean);
      try {
        const aiRes = await evaluateTranscriptWithGemini(
          targetSentence,
          clean,
          match.accuracy,
          tutor
        );
        if (aiRes) {
          const fluency = Math.max(0, Math.min(100, Number(aiRes.fluencyScore) || match.accuracy));
          onShadowResult?.(ctx, {
            transcript: clean,
            accuracy: match.accuracy,
            fluency,
            comment: aiRes.comment,
            tips: aiRes.tips || [],
            matchTokens: match.results,
          });
          setStatusMessage('✅ 분석 완료! 원어민 음성과 내 발음을 비교해 보세요.');
          setIsAnalyzing(false);
          return;
        }
      } catch {
        // API 키 미설정/오프라인 시 로컬 정밀 퍼지 매칭 폴백으로 즉시 채점
      }

      const fallbackFluency = Math.min(
        100,
        Math.max(42, match.accuracy + (match.accuracy > 80 ? 4 : -3))
      );
      const fallbackComment =
        match.accuracy >= 85
          ? '정말 자연스럽고 또렷하게 따라 말씀하셨어요! 강세와 리듬이 아주 훌륭합니다 ☀️'
          : match.accuracy >= 60
          ? '핵심 단어가 잘 잡혔어요! 노란색·빨간색으로 표시된 단어만 의미 단위 청크로 한 번 더 들어보고 이어 말해 보세요.'
          : '괜찮아요, 처음엔 천천히! 0.75x 속도로 의미 단위(청크)부터 한 덩어리씩 입에 붙여볼까요?';

      onShadowResult?.(ctx, {
        transcript: clean,
        accuracy: match.accuracy,
        fluency: fallbackFluency,
        comment: fallbackComment,
        tips: [
          '청크(의미 단위) 버튼을 눌러 짧은 호흡 덩어리부터 연습해 보세요.',
          '원어민 음성과 내 녹음을 번갈아 들으면 연음·강세 차이가 금방 느껴져요.',
        ],
        matchTokens: match.results,
      });
      setStatusMessage('✅ 분석 완료! 원어민 음성과 내 발음을 비교해 보세요.');
      setIsAnalyzing(false);
    },
    [onRoleplayTranscript, onShadowResult, tutor]
  );

  // WAV / 업로드 오디오 Blob 직접 평가
  const evaluateAudioBlob = useCallback(
    async (ctx: RecordingContext, targetSentence: string, blob: Blob) => {
      setIsAnalyzing(true);
      setStatusMessage('✨ Gemini가 16kHz 음성 파형과 억양을 정밀 분석하고 있어요...');
      try {
        const arrayBuf = await blob.arrayBuffer();
        const base64 = arrayBufferToBase64(arrayBuf);
        const mimeType = blob.type || 'audio/wav';

        if (ctx === 'roleplay') {
          const text = await callGeminiAudio(
            base64,
            mimeType,
            'Transcribe the spoken English accurately. Return ONLY the English transcription text without quotes or extra commentary. If silent or unclear, return empty string.'
          );
          const clean = (text || '').trim();
          setIsAnalyzing(false);
          if (!clean) {
            onToast?.('음성이 인식되지 않았어요. 다시 말씀해 주세요.', 'warning');
            return;
          }
          onRoleplayTranscript?.(clean);
          return;
        }

        const parsed = await evaluateSpokenAudioWithGemini(
          base64,
          mimeType,
          targetSentence,
          tutor
        );
        if (parsed && parsed.transcript) {
          const match = matchSentenceWords(targetSentence, parsed.transcript);
          const fluency = Math.max(
            0,
            Math.min(100, Number(parsed.fluencyScore) || match.accuracy)
          );
          setLiveTranscript(parsed.transcript);
          onShadowResult?.(ctx, {
            transcript: parsed.transcript,
            accuracy: match.accuracy,
            fluency,
            comment: parsed.comment,
            tips: parsed.tips || [],
            matchTokens: match.results,
          });
          setStatusMessage('✅ 분석 완료! 🎧 내 발음 듣기로 원어민과 A/B 비교해 보세요.');
          setIsAnalyzing(false);
          return;
        }

        const plain = await callGeminiAudio(
          base64,
          mimeType,
          'Transcribe the spoken English in this audio. Output ONLY the text.'
        );
        setIsAnalyzing(false);
        if (plain && plain.trim()) {
          setLiveTranscript(plain.trim());
          await evaluateTranscript(ctx, targetSentence, plain.trim());
        } else {
          setStatusMessage('음성을 인식하지 못했어요. 조금 더 또렷하게 말씀해 보세요.');
        }
      } catch {
        setIsAnalyzing(false);
        setStatusMessage('음성 API 연결을 확인해 주세요 (.env 또는 ⚙️ 설정의 Gemini API 키).');
        setDiagMessage(
          '💡 Gemini 오디오 평가를 사용하려면 .env의 VITE_GEMINI_API_KEY 또는 우측 상단 [⚙️ 설정]에 API 키를 입력하거나, [⚡ 브라우저 실시간] 모드 / 아래 [⌨️ 텍스트 평가]를 이용해 보세요!'
        );
      }
    },
    [evaluateTranscript, onRoleplayTranscript, onShadowResult, onToast, tutor]
  );

  // 녹음 중지
  const stopRecording = useCallback(
    async (aborted = false) => {
      if (!isRecordingRef.current) return;
      isRecordingRef.current = false;
      setIsRecording(false);
      const ctx = activeContextRef.current || 'shadow';
      const target = targetSentenceRef.current;

      if (webSpeechRef.current) {
        const rec = webSpeechRef.current;
        webSpeechRef.current = null;
        try {
          rec.stop();
        } catch {
          // ignore
        }
        cleanupResources();
        if (!aborted) {
          const finalTxt = webSpeechTranscriptRef.current.trim();
          if (finalTxt) {
            await evaluateTranscript(ctx, target, finalTxt);
          } else {
            setStatusMessage('음성이 감지되지 않았어요. 마이크에 가까이 대고 다시 말씀해 주세요.');
          }
        }
        return;
      }

      const chunks = floatChunksRef.current.slice();
      const rate = sampleRateRef.current;
      const spoke = hasSpokenRef.current;
      cleanupResources();

      if (aborted || chunks.length === 0) {
        setStatusMessage('녹음이 취소되었어요.');
        return;
      }

      const wavBlob = encodeDownsampledWav16k(chunks, rate);
      saveUserAudioBlob(ctx, wavBlob);

      if (!spoke && wavBlob.size < 8000) {
        setStatusMessage('마이크 입력 음량이 너무 작아요. 다시 말씀해 보세요.');
        setDiagMessage(
          '💡 녹음된 볼륨이 거의 0%였어요. 시스템 기본 마이크 입력 볼륨을 확인하거나 아래 텍스트 평가를 이용해 보세요.'
        );
        return;
      }

      await evaluateAudioBlob(ctx, target, wavBlob);
    },
    [cleanupResources, evaluateAudioBlob, evaluateTranscript, saveUserAudioBlob]
  );

  // 실시간 파형 캔버스 렌더링 + RMS 음량 게이지 + Auto-VAD 묵음 종료 루프
  const runVisualizerLoop = useCallback(() => {
    if (!isRecordingRef.current || !analyserRef.current) return;
    const analyser = analyserRef.current;
    const data = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteTimeDomainData(data);

    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / data.length);
    const pct = Math.min(100, Math.round(rms * 360));
    setVolumePct(pct);

    const canvas = waveCanvasRef.current;
    if (canvas) {
      const rect = canvas.getBoundingClientRect();
      if (
        rect.width > 0 &&
        (canvas.width !== Math.floor(rect.width) || canvas.height !== Math.floor(rect.height))
      ) {
        canvas.width = Math.max(100, Math.floor(rect.width));
        canvas.height = Math.max(36, Math.floor(rect.height));
      }
      const c2d = canvas.getContext('2d');
      if (c2d) {
        c2d.clearRect(0, 0, canvas.width, canvas.height);
        c2d.lineWidth = 2.4;
        c2d.strokeStyle = '#F97316';
        c2d.beginPath();
        const slice = canvas.width / data.length;
        let x = 0;
        for (let i = 0; i < data.length; i++) {
          const y = (data[i] / 255) * canvas.height;
          if (i === 0) c2d.moveTo(x, y);
          else c2d.lineTo(x, y);
          x += slice;
        }
        c2d.stroke();
      }
    }

    const now = Date.now();
    if (pct >= 7) {
      hasSpokenRef.current = true;
      vadLastSoundRef.current = now;
    }
    if (
      vadTimeoutRef.current > 0 &&
      hasSpokenRef.current &&
      now - vadLastSoundRef.current > vadTimeoutRef.current
    ) {
      void stopRecording(false);
      return;
    }
    if (now - startTimeRef.current > 18000) {
      void stopRecording(false);
      return;
    }

    rafIdRef.current = requestAnimationFrame(runVisualizerLoop);
  }, [stopRecording]);

  // 엔진 A: Direct Web Audio API 16kHz PCM WAV 녹음 시작
  const startWavRecording = useCallback(
    async (ctx: RecordingContext) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setDiagMessage(
          '⚠️ 현재 브라우저 환경에서 마이크 API를 지원하지 않아요. 아래 ⌨️ 텍스트 평가 또는 📁 음성파일로 바로 테스트해 보세요.'
        );
        return;
      }

      try {
        streamRef.current = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (err: any) {
        const reason =
          err?.name === 'NotAllowedError'
            ? '마이크 권한이 거부되었거나 브라우저 보안 설정으로 차단되었어요.'
            : '연결된 마이크 장치를 찾을 수 없어요.';
        setDiagMessage(
          `⚠️ 마이크 접근 불가: ${reason} 주소창 왼쪽 마이크 권한을 허용하거나, 아래 ⌨️ 텍스트 평가 / 📁 음성파일을 사용해 보세요!`
        );
        return;
      }

      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const audioCtx: AudioContext = new AudioCtx();
        audioCtxRef.current = audioCtx;
        if (audioCtx.state === 'suspended') await audioCtx.resume();
        sampleRateRef.current = audioCtx.sampleRate || 44100;

        const source = audioCtx.createMediaStreamSource(streamRef.current);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyserRef.current = analyser;

        floatChunksRef.current = [];
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;
        processor.onaudioprocess = (e) => {
          if (!isRecordingRef.current) return;
          const input = e.inputBuffer.getChannelData(0);
          floatChunksRef.current.push(new Float32Array(input));
        };

        source.connect(analyser);
        analyser.connect(processor);
        processor.connect(audioCtx.destination);

        isRecordingRef.current = true;
        hasSpokenRef.current = false;
        startTimeRef.current = Date.now();
        vadLastSoundRef.current = Date.now();
        setIsRecording(true);
        setStatusMessage('🔴 듣고 있어요... 편하게 말씀하세요 (말이 끝나면 자동 분석)');
        runVisualizerLoop();
      } catch {
        cleanupResources();
        setDiagMessage(
          '⚠️ 오디오 녹음 초기화 중 오류가 발생했어요. 텍스트 평가나 음성파일 업로드를 이용해 주세요.'
        );
      }
    },
    [cleanupResources, runVisualizerLoop]
  );

  // 엔진 B: Web Speech API 실시간 인식 (오류 시 WAV 모드 자동 폴백)
  const startWebSpeechRecording = useCallback(
    (ctx: RecordingContext) => {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SR) {
        onToast?.('이 브라우저는 Web Speech를 지원하지 않아 Gemini WAV 모드로 자동 전환해요.', 'warning');
        onChangeSttMode('wav');
        void startWavRecording(ctx);
        return;
      }

      try {
        webSpeechTranscriptRef.current = '';
        const rec = new SR();
        webSpeechRef.current = rec;
        rec.lang = 'en-US';
        rec.continuous = true;
        rec.interimResults = true;

        rec.onstart = () => {
          isRecordingRef.current = true;
          setIsRecording(true);
          setStatusMessage('⚡ 실시간으로 듣고 있어요...');
        };

        rec.onresult = (event: any) => {
          let full = '';
          for (let i = 0; i < event.results.length; i++) {
            full += event.results[i][0].transcript + ' ';
          }
          const trimmed = full.trim();
          webSpeechTranscriptRef.current = trimmed;
          setLiveTranscript(trimmed);

          if (silenceTimerRef.current !== null) window.clearTimeout(silenceTimerRef.current);
          if (vadTimeoutRef.current > 0) {
            silenceTimerRef.current = window.setTimeout(() => {
              void stopRecording(false);
            }, vadTimeoutRef.current);
          }
        };

        rec.onerror = (ev: any) => {
          const errCode = ev?.error || 'unknown';
          void stopRecording(true);
          setDiagMessage(
            `⚠️ 브라우저 실시간 STT 오류(${errCode})가 감지되어 🎙️ Gemini WAV 정밀 모드로 자동 전환했어요. 다시 마이크를 눌러보세요!`
          );
          onChangeSttMode('wav');
        };

        rec.onend = () => {
          if (isRecordingRef.current) {
            void stopRecording(false);
          }
        };

        rec.start();
      } catch {
        onChangeSttMode('wav');
        void startWavRecording(ctx);
      }
    },
    [onChangeSttMode, onToast, startWavRecording, stopRecording]
  );

  const toggleRecording = useCallback(
    async (ctx: RecordingContext, targetSentence = '') => {
      if (isRecordingRef.current) {
        await stopRecording(false);
        return;
      }
      stopAllTtsAudio();
      setDiagMessage(null);
      setLiveTranscript('');
      activeContextRef.current = ctx;
      targetSentenceRef.current = targetSentence;
      setActiveContext(ctx);

      if (sttMode === 'webspeech') {
        startWebSpeechRecording(ctx);
      } else {
        await startWavRecording(ctx);
      }
    },
    [startWavRecording, startWebSpeechRecording, stopRecording, sttMode]
  );

  const playMyRecording = useCallback(
    async (ctx: RecordingContext) => {
      const url = userAudioUrls[ctx];
      if (!url) {
        onToast?.('먼저 목소리를 녹음해 주세요!', 'warning');
        return;
      }
      try {
        await playBlobUrlAudio(url);
      } catch {
        onToast?.('녹음 재생에 실패했어요.', 'error');
      }
    },
    [onToast, userAudioUrls]
  );

  const evaluateManualInput = useCallback(
    async (ctx: RecordingContext, targetSentence: string, manualText: string) => {
      const clean = manualText.trim();
      if (!clean) {
        onToast?.('평가할 영어 문장을 입력해 주세요.', 'warning');
        return;
      }
      setLiveTranscript(clean);
      await evaluateTranscript(ctx, targetSentence, clean);
    },
    [evaluateTranscript, onToast]
  );

  const evaluateUploadedAudioFile = useCallback(
    async (ctx: RecordingContext, targetSentence: string, file: File) => {
      saveUserAudioBlob(ctx, file);
      await evaluateAudioBlob(ctx, targetSentence, file);
    },
    [evaluateAudioBlob, saveUserAudioBlob]
  );

  useEffect(() => {
    return () => {
      isRecordingRef.current = false;
      cleanupResources();
    };
  }, [cleanupResources]);

  return {
    isRecording,
    isAnalyzing,
    activeContext,
    volumePct,
    liveTranscript,
    statusMessage,
    diagMessage,
    userAudioUrls,
    waveCanvasRef,
    toggleRecording,
    stopRecording,
    playMyRecording,
    evaluateManualInput,
    evaluateUploadedAudioFile,
    resetTranscriptView: () => {
      setLiveTranscript('');
      setDiagMessage(null);
      setStatusMessage('마이크 버튼을 누르고 위 문장을 자연스럽게 따라 말해 보세요');
    },
  };
}
