/**
 * 반실사 AI 튜터 초상화 생성·캐싱 서비스 (src/services/tutorPortraitService.ts)
 *
 * [실생활 비유]
 * 세 튜터(Maya·Liam·Victoria)의 고화질 3D 에디토리얼 증명사진을 보관하는 '스튜디오 액자 보관함'입니다!
 * - 1순위: 사용자가 [✨ 반실사 프로필 새로 그리기]로 생성해 localStorage에 저장한 최신 AI 초상화
 * - 2순위: 프로젝트에 사전 생성·최적화해 담아둔 고화질 초상화(/tutors/maya.jpg 등) -> 접속 즉시 0초 로딩!
 * - 3순위: 이미지 로드 실패 시 각 튜터의 고품질 120x120 레이어드 SVG 일러스트로 자동 폴백
 */
import { PORTRAIT_STORAGE_KEY, TUTORS } from '../constants/studioData';
import { invokeGeminiModel } from './geminiService';
import type { TutorId } from '../types/studio';

export type TutorPortraitMap = Record<TutorId, string>;

// [1구역: 이미지 생성 모델 폴백 체인 (v5 표준 gemini-3.1-flash-lite-image 최우선)]
const PORTRAIT_IMAGE_MODELS = [
  'gemini-3.1-flash-lite-image',
  'gemini-3.1-flash-image',
  'gemini-2.5-flash-image-preview',
] as const;

export function getBundledTutorPortraits(): TutorPortraitMap {
  return {
    maya: TUTORS.maya.defaultPortraitUrl,
    liam: TUTORS.liam.defaultPortraitUrl,
    victoria: TUTORS.victoria.defaultPortraitUrl,
  };
}

// [2구역: localStorage 캐시 로드 / 저장 / 초기화]
export function loadInitialTutorPortraits(): TutorPortraitMap {
  const base = getBundledTutorPortraits();
  try {
    const raw = localStorage.getItem(PORTRAIT_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object') {
      (['maya', 'liam', 'victoria'] as TutorId[]).forEach((id) => {
        const val = parsed[id];
        if (typeof val === 'string' && val.startsWith('data:image/')) {
          base[id] = val;
        }
      });
    }
  } catch {
    // 저장소 접근 불가 시 기본 번들 초상화 유지
  }
  return base;
}

export function saveCustomTutorPortraits(portraits: Partial<Record<TutorId, string>>): void {
  try {
    const dataUrlsOnly: Partial<Record<TutorId, string>> = {};
    (['maya', 'liam', 'victoria'] as TutorId[]).forEach((id) => {
      const val = portraits[id];
      if (typeof val === 'string' && val.startsWith('data:image/')) {
        dataUrlsOnly[id] = val;
      }
    });
    localStorage.setItem(PORTRAIT_STORAGE_KEY, JSON.stringify(dataUrlsOnly));
  } catch {
    // localStorage 용량 초과 시 조용히 무시 (메모리 상태는 유지됨)
  }
}

export function clearCustomTutorPortraits(): void {
  try {
    localStorage.removeItem(PORTRAIT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

// [3구역: Gemini 이미지 모델을 통한 반실사 3D 에디토리얼 초상화 실시간 생성]
export async function generateSemiRealisticTutorPortrait(
  tutorId: TutorId
): Promise<string | null> {
  const tutor = TUTORS[tutorId];
  if (!tutor) return null;

  for (const modelName of PORTRAIT_IMAGE_MODELS) {
    try {
      const data = await invokeGeminiModel(
        modelName,
        {
          contents: [{ parts: [{ text: tutor.portraitPrompt }] }],
          generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
        },
        1
      );
      const parts: Array<{ inlineData?: { mimeType?: string; data?: string } }> =
        data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p) => p.inlineData?.data);
      if (imgPart?.inlineData?.data) {
        const mime = imgPart.inlineData.mimeType || 'image/png';
        return `data:${mime};base64,${imgPart.inlineData.data}`;
      }
    } catch {
      // 다음 폴백 모델 시도
    }
  }

  return null;
}
