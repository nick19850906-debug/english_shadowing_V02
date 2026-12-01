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
          let styleCls =
            'inline-block hover:bg-orange-100/90 rounded-lg px-1 py-0.5 transition cursor-pointer mr-1.5 mb-1';
          if (hasSpoken) {
            if (item.status === 'exact') {
              styleCls =
                'inline-block px-1.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-950 hover:bg-emerald-200 cursor-pointer mr-1.5 mb-1 transition';
            } else if (item.status === 'similar') {
              styleCls =
                'inline-block px-1.5 py-0.5 rounded-lg bg-amber-100 text-amber-950 underline decoration-amber-500 decoration-2 hover:bg-amber-200 cursor-pointer mr-1.5 mb-1 transition';
            } else {
              styleCls =
                'inline-block px-1.5 py-0.5 rounded-lg bg-rose-100 text-rose-900 line-through decoration-rose-500 hover:bg-rose-200 cursor-pointer mr-1.5 mb-1 transition';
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
        <div className="inline-flex flex-wrap items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-white border-2 border-orange-300 shadow-sm text-sm animate-fade-in">
          <span className="font-extrabold text-espresso">🔎 &ldquo;{selectedWord}&rdquo;</span>
          {onSpeakWord && (
            <button
              type="button"
              onClick={() => onSpeakWord(selectedWord)}
              className="px-3 py-1 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-800 font-extrabold transition"
            >
              🔊 단어 발음 듣기
            </button>
          )}
          {onSaveWordToSm2 && (
            <button
              type="button"
              onClick={() => {
                onSaveWordToSm2(selectedWord, targetSentence);
                setSelectedWord(null);
              }}
              className="px-3 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 font-extrabold transition"
            >
              + 단어장에 저장
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelectedWord(null)}
            className="text-espresso/70 hover:text-espresso font-extrabold px-1.5"
          >
            ✕ 닫기
          </button>
        </div>
      )}
    </div>
  );
};
