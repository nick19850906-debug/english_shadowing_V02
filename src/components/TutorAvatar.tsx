/**
 * 반실사 AI 튜터 초상화 렌더러 컴포넌트 (src/components/TutorAvatar.tsx)
 *
 * [실생활 비유]
 * 어설픈 이모티콘 대신, 세련된 반실사 3D 에디토리얼 인물화를 액자(.tutor-frame)에 담아 보여주는 컴포넌트입니다.
 * - 초상화가 새로 그려지는 동안에는 반짝이는 쉬머(.portrait-loading-shimmer)와 ✨ 배지를 표시하고,
 * - 네트워크 문제로 이미지가 깨지더라도 고품질 레이어드 SVG 일러스트로 빈틈없이 대체합니다.
 */
import React, { useEffect, useState } from 'react';
import { TUTORS } from '../constants/studioData';
import type { TutorId } from '../types/studio';

interface TutorAvatarProps {
  tutorId: TutorId;
  portraitUrl?: string;
  isLoading?: boolean;
  className?: string;
}

export const TutorAvatar: React.FC<TutorAvatarProps> = ({
  tutorId,
  portraitUrl,
  isLoading = false,
  className = '',
}) => {
  const tutor = TUTORS[tutorId] || TUTORS.maya;
  const resolvedSrc = portraitUrl || tutor.defaultPortraitUrl;
  const [imgFailed, setImgFailed] = useState(false);

  // 초상화 주소가 갱신되면 실패 플래그 초기화
  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  return (
    <div className={`relative w-full h-full overflow-hidden bg-sand ${className}`}>
      {resolvedSrc && !imgFailed ? (
        <img
          src={resolvedSrc}
          alt={tutor.name}
          onError={() => setImgFailed(true)}
          className="tutor-portrait-img"
          loading="eager"
          decoding="async"
        />
      ) : (
        <div
          className="w-full h-full"
          aria-label={tutor.name}
          dangerouslySetInnerHTML={{ __html: tutor.avatarSvg }}
        />
      )}

      {isLoading && (
        <div className="absolute inset-0 portrait-loading-shimmer pointer-events-none flex items-end justify-end p-1.5">
          <span className="px-1.5 py-0.5 rounded-full bg-white/85 text-[10px] font-extrabold text-clay shadow-sm">
            ✨
          </span>
        </div>
      )}
    </div>
  );
};
