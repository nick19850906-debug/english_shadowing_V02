/**
 * HD 원어민 TTS 캐싱 및 오디오 인코딩 서비스 (src/services/ttsService.ts)
 *
 * [실생활 비유]
 * 원어민 성우의 목소리를 미리 녹음해 서랍장(메모리 Map 캐시)에 넣어두는 '음성 도서관'입니다!
 * - gemini-2.5-flash-preview-tts로 현재 문장과 다음 문장을 선행 캐싱(Prefetch)해 대기 시간을 0초로 줄이고,
 * - 오프라인이거나 API 키가 없을 때는 브라우저 내장 음성(speechSynthesis)으로 끊김 없이 자동 폴백합니다.
 */
import { invokeGeminiModel } from './geminiService';
import type { TtsMode } from '../types/studio';

export type TtsCacheStatus = 'cached' | 'loading' | 'fallback';

const ttsCache = new Map<string, string>();
let currentAudioEl: HTMLAudioElement | null = null;

// [1구역: Base64 <-> ArrayBuffer 및 16-bit PCM -> RIFF WAV 변환기]
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

export function pcm16ToWavBlob(int16Array: Int16Array, sampleRate = 24000): Blob {
  const numChannels = 1;
  const byteRate = sampleRate * numChannels * 2;
  const blockAlign = numChannels * 2;
  const dataSize = int16Array.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // 표준 44바이트 RIFF WAVE 헤더 작성
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM format = 1
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16 bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < int16Array.length; i++, offset += 2) {
    view.setInt16(offset, int16Array[i], true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

// [2구역: Gemini 2.5 Flash Preview HD TTS 호출 및 메모리 캐싱]
export function isTtsCached(text: string, voiceName = 'Zephyr'): boolean {
  return ttsCache.has(`${voiceName}::${text}`);
}

export async function fetchGeminiHdTts(text: string, voiceName = 'Zephyr'): Promise<string> {
  const key = `${voiceName}::${text}`;
  const cached = ttsCache.get(key);
  if (cached) return cached;

  const payload = {
    contents: [
      {
        parts: [{ text: `Say naturally and clearly in English: ${text}` }],
      },
    ],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName } },
      },
    },
  };

  const data = await invokeGeminiModel('gemini-2.5-flash-preview-tts', payload, 1);
  const part = data?.candidates?.[0]?.content?.parts?.[0];
  const audioData: string | undefined = part?.inlineData?.data;
  const mimeType: string = part?.inlineData?.mimeType || '';
  if (!audioData) throw new Error('No HD TTS audio payload');

  const rawBuf = base64ToArrayBuffer(audioData);
  const lowerMime = mimeType.toLowerCase();
  let blob: Blob;
  if (
    lowerMime.includes('wav') ||
    lowerMime.includes('mpeg') ||
    lowerMime.includes('mp3') ||
    lowerMime.includes('ogg')
  ) {
    blob = new Blob([rawBuf], { type: mimeType });
  } else {
    const rateMatch = lowerMime.match(/rate=(\d+)/);
    const sampleRate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
    blob = pcm16ToWavBlob(new Int16Array(rawBuf), sampleRate);
  }

  const url = URL.createObjectURL(blob);

  // 메모리 과점유 방지: 80개 초과 시 가장 오래된 항목 정리
  if (ttsCache.size >= 80) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) {
      const oldUrl = ttsCache.get(oldestKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      ttsCache.delete(oldestKey);
    }
  }
  ttsCache.set(key, url);
  return url;
}

// [3구역: 브라우저 내장 TTS 폴백 및 통합 재생/선행 캐싱 제어]
export function stopAllTtsAudio(): void {
  if (currentAudioEl) {
    try {
      currentAudioEl.pause();
      currentAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

export function speakWithBrowserTts(
  text: string,
  rate = 1.0,
  onEnded?: () => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnded?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = Math.max(0.6, Math.min(1.5, Number(rate) || 1.0));
    const voices = window.speechSynthesis.getVoices();
    const preferred =
      voices.find(
        (v) =>
          /en-US/i.test(v.lang) &&
          /(Google|Samantha|Natural|Aria|Jenny|Microsoft|Alex)/i.test(v.name)
      ) || voices.find((v) => /^en/i.test(v.lang));
    if (preferred) utter.voice = preferred;
    if (onEnded) utter.onend = () => onEnded();
    utter.onerror = () => onEnded?.();
    window.speechSynthesis.speak(utter);
  } catch {
    onEnded?.();
  }
}

export async function speakStudioText(
  text: string,
  options: {
    voiceName?: string;
    rate?: number;
    mode?: TtsMode;
    onEnded?: () => void;
  } = {}
): Promise<void> {
  const { voiceName = 'Zephyr', rate = 1.0, mode = 'hd', onEnded } = options;
  stopAllTtsAudio();

  if (mode === 'fast') {
    speakWithBrowserTts(text, rate, onEnded);
    return;
  }

  try {
    const audioUrl = await fetchGeminiHdTts(text, voiceName);
    const audio = new Audio(audioUrl);
    audio.playbackRate = Math.max(0.6, Math.min(1.5, Number(rate) || 1.0));
    currentAudioEl = audio;
    audio.onended = () => {
      if (currentAudioEl === audio) currentAudioEl = null;
      onEnded?.();
    };
    audio.onerror = () => {
      if (currentAudioEl === audio) currentAudioEl = null;
      speakWithBrowserTts(text, rate, onEnded);
    };
    await audio.play();
  } catch {
    speakWithBrowserTts(text, rate, onEnded);
  }
}

export async function playBlobUrlAudio(url: string): Promise<void> {
  stopAllTtsAudio();
  const audio = new Audio(url);
  currentAudioEl = audio;
  await audio.play();
}

export function prefetchSentencePair(
  currentSentence: string,
  nextSentence: string | undefined,
  voiceName: string,
  mode: TtsMode,
  onStatus?: (status: TtsCacheStatus) => void
): void {
  if (!currentSentence) return;
  if (mode !== 'hd') {
    onStatus?.('fallback');
    return;
  }
  if (isTtsCached(currentSentence, voiceName)) {
    onStatus?.('cached');
  } else {
    onStatus?.('loading');
    fetchGeminiHdTts(currentSentence, voiceName)
      .then(() => onStatus?.('cached'))
      .catch(() => onStatus?.('fallback'));
  }

  // 다음 문장 선행 캐싱(Prefetch)
  if (nextSentence && nextSentence !== currentSentence && !isTtsCached(nextSentence, voiceName)) {
    fetchGeminiHdTts(nextSentence, voiceName).catch(() => {
      // 선행 캐싱 실패는 조용히 무시 (재생 시 브라우저 TTS가 자동 폴백)
    });
  }
}
