import React, { useState } from 'react';
import { CoachAdvice, GuessRecord, TR_VOWELS } from '../utils/wordEngine';
import { Sparkles, Check, ChevronDown, ChevronUp } from 'lucide-react';

interface CoachPanelProps {
  advice: CoachAdvice | null;
  guesses: GuessRecord[];
  onApplySuggestedWord: (word: string) => void;
  canApply: boolean;
}

export const CoachPanel: React.FC<CoachPanelProps> = ({
  advice,
  guesses,
  onApplySuggestedWord,
  canApply,
}) => {
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [recMode, setRecMode] = useState<'disjoint' | 'vowels'>('disjoint');

  if (!advice) return null;

  const playedWords = new Set(guesses.map((g) => g.word));

  return (
    <div className="w-full max-w-2xl mx-auto bg-slate-900/95 border border-slate-700/90 rounded-xl px-3 py-2 space-y-2 shadow-md">
      {/* Row 1: Compact Header + Mode Switch + Openers Inline */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-amber-400 hover:text-amber-300 cursor-pointer whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Koç ({advice.firstLetter})</span>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Mode Toggle: Öğretici Kelimeler vs Bol Sesli */}
          {!collapsed && (
            <div className="inline-flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800">
              <button
                type="button"
                onClick={() => setRecMode('disjoint')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  recMode === 'disjoint'
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Öğretici Kelimeler
              </button>
              <button
                type="button"
                onClick={() => setRecMode('vowels')}
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  recMode === 'vowels'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Bol Sesli
              </button>
            </div>
          )}

          {/* MODE 1: 3 Non-overlapping Disjoint Openers */}
          {!collapsed && recMode === 'disjoint' && advice.top3Openers.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {advice.top3Openers.map((w, idx) => {
                const isPlayed = playedWords.has(w);
                const isNextRecommended = advice.recommendedNextOpener === w;
                return (
                  <button
                    key={w}
                    type="button"
                    disabled={!canApply || isPlayed}
                    onClick={() => onApplySuggestedWord(w)}
                    className={`px-2.5 py-1 rounded-lg border font-display font-extrabold text-xs tracking-wider inline-flex items-center gap-1 transition-all cursor-pointer disabled:cursor-default whitespace-nowrap ${
                      isPlayed
                        ? 'bg-emerald-950/40 border-emerald-600/40 text-emerald-400 opacity-70'
                        : isNextRecommended
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200 hover:bg-amber-500 hover:text-slate-950'
                        : 'bg-slate-950 border-slate-700 text-slate-200 hover:border-amber-400'
                    }`}
                  >
                    <span className="text-[10px] font-mono-num opacity-70">
                      {idx + 1}.
                    </span>
                    <span>{w}</span>
                    {isPlayed && <Check className="w-3 h-3 text-emerald-400" />}
                  </button>
                );
              })}
            </div>
          )}

          {/* MODE 2: Vowel-Rich Openers (e.g., EMTİA, KAKAO, NÜANS) */}
          {!collapsed && recMode === 'vowels' && advice.vowelOpeners.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {advice.vowelOpeners.slice(0, 4).map((item) => {
                const isPlayed = playedWords.has(item.word);
                return (
                  <button
                    key={item.word}
                    type="button"
                    disabled={!canApply || isPlayed}
                    onClick={() => onApplySuggestedWord(item.word)}
                    title={`${item.vowelCount} sesli harf (${item.vowels.join(', ')})`}
                    className={`px-2.5 py-1 rounded-lg border font-display font-extrabold text-xs tracking-wider inline-flex items-center gap-1.5 transition-all cursor-pointer disabled:cursor-default whitespace-nowrap ${
                      isPlayed
                        ? 'bg-emerald-950/40 border-emerald-600/40 text-emerald-400 opacity-70'
                        : 'bg-sky-950/40 border-sky-500/50 text-sky-100 hover:bg-sky-500 hover:text-slate-950'
                    }`}
                  >
                    <span>
                      {item.word.split('').map((ch, idx) => (
                        <span
                          key={idx}
                          className={
                            TR_VOWELS.has(ch)
                              ? 'underline decoration-sky-400/80 underline-offset-2'
                              : 'opacity-85'
                          }
                        >
                          {ch}
                        </span>
                      ))}
                    </span>
                    <span className="text-[10px] font-mono-num px-1 py-0.2 rounded bg-sky-500/20 text-sky-300">
                      {item.vowelCount}S
                    </span>
                    {isPlayed && <Check className="w-3 h-3 text-emerald-400" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Remaining Daily Corpus Candidates Count */}
        <div className="flex items-center gap-2 ml-auto">
          <span className="font-mono-num text-xs font-bold text-emerald-400 whitespace-nowrap">
            {advice.remainingCount} Günlük Kelime
          </span>
        </div>
      </div>

      {/* Row 2: Filtered Next Move Suggestions (shown right here without scrolling after 1st guess) */}
      {!collapsed && guesses.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap pt-1.5 border-t border-slate-800/90">
          <span className="text-[11px] text-slate-400 font-medium whitespace-nowrap">
            {recMode === 'vowels' ? 'Bol Sesli Adaylar:' : 'Önerilen Adaylar:'}
          </span>
          {recMode === 'vowels'
            ? advice.vowelNextMoves.map((item) => (
                <button
                  key={item.word}
                  type="button"
                  disabled={!canApply}
                  onClick={() => onApplySuggestedWord(item.word)}
                  className="px-2.5 py-0.5 rounded-lg bg-sky-950/70 hover:bg-sky-600 hover:text-white border border-sky-500/50 text-sky-200 font-display font-bold text-xs tracking-wider inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <span>{item.word}</span>
                  <span className="text-[10px] font-mono-num opacity-75">
                    ({item.vowelCount}S)
                  </span>
                </button>
              ))
            : advice.bestNextMoves.map((cand) => (
                <button
                  key={cand}
                  type="button"
                  disabled={!canApply}
                  onClick={() => onApplySuggestedWord(cand)}
                  className="px-2.5 py-0.5 rounded-lg bg-emerald-950/70 hover:bg-emerald-600 hover:text-white border border-emerald-500/50 text-emerald-200 font-display font-bold text-xs tracking-wider transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {cand}
                </button>
              ))}
        </div>
      )}
    </div>
  );
};
