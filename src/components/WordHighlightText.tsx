/**
 * 단어별 3단계 퍼지 매칭 하이라이트 & 탭-발음 듣기 렌더러 (src/components/WordHighlightText.tsx)
 *
 * [실생활 비유]
 * 내 발음을 단어 하나하나 채점해 초록(정확)·노랑(유사/축약)·빨강(누락) 형광펜으로 칠해 주고,
 * 아무 단어나 가볍게 누르면 해당 단어 원어민 발음만 바로 들려주는 '스마트 형광펜 문장판'입니다.
 */
import React, { useState } from 'react';
import { matchSentenceWords, normalizeWord } from '../utils/fuzzyMatcher';

interface WordHighlightTextProps {
  targetSentence: string;
  spokenText?: string;
  blurred?: boolean;
  className?: string;
  onSpeakWord?: (word: string) => void;
  onSaveWordToSm2?: (word: string, contextSentence: string) => void;
}

export const WordHighlightText: React.FC<WordHighlightTextProps> = ({
  targetSentence,
  spokenText = '',
  blurred = false,
  className = '',
  onSpeakWord,
  onSaveWordToSm2,
}) => {
  const [selectedWord, setSelectedWord] = useState<string | null>(null);

  const hasSpoken = Boolean(spokenText.trim());
  const tokens = hasSpoken
    ? matchSentenceWords(targetSentence, spokenText).results
    : targetSentence
        .split(/\s+/)
        .filter(Boolean)
        .map((raw) => ({ raw, clean: normalizeWord(raw), status: 'exact' as const }));

  const handleWordTap = (raw: string, clean: string) => {
    const wordToPlay = clean || raw;
    if (!wordToPlay) return;
    setSelectedWord(wordToPlay);
    onSpeakWord?.(wordToPlay);
  };

  return (
    <div className="space-y-2.5">
      <div
        className={`${className} transition duration-200 ${
          blurred && !hasSpoken ? 'blur-md select-none cursor-pointer' : ''
        }`}
        title="단어를 클릭하면 개별 원어민 발음을 바로 들을 수 있어요"
      >
        {tokens.map((item, idx) => {
          let styleCls =
            'inline-block rounded-xl px-1 py-0.5 hover:bg-sand/85 transition cursor-pointer mr-1 mb-0.5';
          if (hasSpoken) {
            if (item.status === 'exact') {
              styleCls =
                'inline-block px-1.5 py-0.5 rounded-xl bg-emerald-100/85 text-emerald-950 hover:bg-emerald-200/80 cursor-pointer mr-1.5 mb-1 transition';
            } else if (item.status === 'similar') {
              styleCls =
                'inline-block px-1.5 py-0.5 rounded-xl bg-amber-100/90 text-amber-950 underline decoration-amber-400 decoration-2 hover:bg-amber-200/80 cursor-pointer mr-1.5 mb-1 transition';
            } else {
              styleCls =
                'inline-block px-1.5 py-0.5 rounded-xl bg-rose-100/85 text-rose-900 line-through decoration-rose-400 hover:bg-rose-200/80 cursor-pointer mr-1.5 mb-1 transition';
            }
          }

          return (
            <button
              key={`${idx}-${item.raw}`}
              type="button"
              onClick={() => handleWordTap(item.raw, item.clean)}
              className={styleCls}
            >
              {item.raw}
            </button>
          );
        })}
      </div>

      {/* 단어 탭 시 나타나는 차분한 미니 발음·복습 저장 바 */}
      {selectedWord && (onSpeakWord || onSaveWordToSm2) && (
        <div className="inline-flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-2xl bg-linen border border-stone-200/90 shadow-sm text-sm anim-enter">
          <span className="font-extrabold text-ink">&ldquo;{selectedWord}&rdquo;</span>
          {onSpeakWord && (
            <button
              type="button"
              onClick={() => onSpeakWord(selectedWord)}
              className="px-3 py-1 rounded-xl bg-white hover:bg-sand border border-stone-200 text-clay font-bold text-xs transition"
            >
              🔊 발음 듣기
            </button>
          )}
          {onSaveWordToSm2 && (
            <button
              type="button"
              onClick={() => {
                onSaveWordToSm2(selectedWord, targetSentence);
                setSelectedWord(null);
              }}
              className="px-3 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-sage font-bold text-xs transition"
            >
              + 복습 큐 저장
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelectedWord(null)}
            className="text-muted hover:text-ink font-bold px-1.5 text-xs"
            aria-label="단어 바 닫기"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
};
