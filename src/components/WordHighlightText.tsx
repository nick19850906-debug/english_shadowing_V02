/**
 * 단어별 3단계 퍼지 매칭 하이라이트 + 클릭 시 개별 단어 발음/저장 렌더러 (src/components/WordHighlightText.tsx)
 * - 아무 영단어나 클릭/터치하면 해당 단어 발음을 즉시 들어보고 SM-2 단어장에 원클릭 추가할 수 있습니다!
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

  const tokens = spokenText.trim()
    ? matchSentenceWords(targetSentence, spokenText).results
    : targetSentence
        .split(/\s+/)
        .filter(Boolean)
        .map((raw) => ({ raw, clean: normalizeWord(raw), status: 'exact' as const }));

  const hasSpoken = Boolean(spokenText.trim());

  const handleWordTap = (raw: string, clean: string) => {
    const wordToPlay = clean || raw;
    if (!wordToPlay) return;
    setSelectedWord(wordToPlay);
    onSpeakWord?.(wordToPlay);
  };

  return (
    <div className="space-y-2">
      <div
        className={`${className} transition duration-200 ${
          blurred && !hasSpoken ? 'blur-md select-none cursor-pointer' : ''
        }`}
        title={
          blurred && !hasSpoken
            ? '영문 블라인드 모드입니다. 녹음 평가를 마치거나 블라인드를 해제하면 문장이 공개됩니다.'
            : '단어를 클릭하면 개별 발음을 듣고 단어장에 추가할 수 있어요!'
        }
      >
        {tokens.map((item, idx) => {
          let styleCls = 'hover:bg-orange-100/80 rounded-lg px-0.5 transition cursor-pointer mr-1';
          if (hasSpoken) {
            if (item.status === 'exact') {
              styleCls =
                'inline-block px-1 py-0.5 rounded-lg bg-emerald-100/90 text-emerald-900 hover:bg-emerald-200/80 cursor-pointer mr-1 mb-0.5 transition';
            } else if (item.status === 'similar') {
              styleCls =
                'inline-block px-1 py-0.5 rounded-lg bg-amber-100 text-amber-900 underline decoration-amber-400 decoration-2 hover:bg-amber-200/80 cursor-pointer mr-1 mb-0.5 transition';
            } else {
              styleCls =
                'inline-block px-1 py-0.5 rounded-lg bg-rose-100/90 text-rose-800 line-through decoration-rose-400 hover:bg-rose-200/80 cursor-pointer mr-1 mb-0.5 transition';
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

      {/* 클릭한 단어 미니 발음·단어장 액션 바 */}
      {selectedWord && (onSpeakWord || onSaveWordToSm2) && (
        <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-white/95 border border-orange-200 shadow-sm text-xs animate-fade-in">
          <span className="font-extrabold text-espresso">🔎 &ldquo;{selectedWord}&rdquo;</span>
          {onSpeakWord && (
            <button
              type="button"
              onClick={() => onSpeakWord(selectedWord)}
              className="px-2 py-0.5 rounded-lg bg-orange-50 hover:bg-orange-100 text-orange-700 font-bold transition"
            >
              🔊 발음 다시 듣기
            </button>
          )}
          {onSaveWordToSm2 && (
            <button
              type="button"
              onClick={() => {
                onSaveWordToSm2(selectedWord, targetSentence);
                setSelectedWord(null);
              }}
              className="px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold transition"
            >
              + SM-2 단어장 담기
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelectedWord(null)}
            className="text-cocoa/60 hover:text-espresso font-bold px-1"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
};
