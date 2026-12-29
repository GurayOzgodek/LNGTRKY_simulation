import React from 'react';
import { GuessRecord, TileColor } from '../utils/wordEngine';
import { Play, RotateCcw } from 'lucide-react';

interface LingoBoardProps {
  wordLen: number;
  wordType: 'normal' | 'puzzle' | 'final';
  firstLetter: string;
  guesses: GuessRecord[];
  maxAttempts: number;
  currentInput: string;
  typingPlayerName?: string;
  canType: boolean;
  puzzleDisplay: string[];
  puzzlePaused: boolean;
  isPaused: boolean;
  revealSecretWord?: string | null;
  onResumeGame?: () => void;
  onRestartGame?: () => void;
}

export const LingoBoard: React.FC<LingoBoardProps> = ({
  wordLen,
  wordType,
  firstLetter,
  guesses,
  maxAttempts,
  currentInput,
  typingPlayerName,
  puzzleDisplay,
  puzzlePaused,
  isPaused,
  revealSecretWord,
  onResumeGame,
  onRestartGame,
}) => {
  // Compute which positions have already been found GREEN in previous valid guesses
  const knownGreenLetters = React.useMemo(() => {
    const known: string[] = Array(wordLen).fill('');
    known[0] = firstLetter;
    for (const g of guesses) {
      if (!g.isInvalid) {
        g.colors.forEach((col, idx) => {
          if (col === 'green' && g.word[idx]) {
            known[idx] = g.word[idx];
          }
        });
      }
    }
    return known;
  }, [guesses, wordLen, firstLetter]);

  const getTileStyle = (color?: TileColor | 'active' | 'empty' | 'ghost') => {
    switch (color) {
      case 'green':
        return 'bg-emerald-600 border-emerald-400 text-white shadow-md shadow-emerald-950/60';
      case 'yellow':
        return 'bg-amber-500 border-amber-300 text-slate-950 shadow-md shadow-amber-950/50';
      case 'red':
        return 'bg-red-600 border-red-300 text-white shadow-lg shadow-red-950/80 ring-2 ring-red-400/60';
      case 'gray':
        return 'bg-slate-700/90 border-slate-500 text-slate-200';
      case 'active':
        return 'bg-slate-800/90 border-amber-400/80 text-white ring-1 ring-amber-400/30';
      case 'ghost':
        return 'bg-slate-900/80 border-slate-700 text-emerald-400/45';
      default:
        return 'bg-slate-900/75 border-slate-800 text-slate-400';
    }
  };

  // Responsive tile sizing based on word length (4..10)
  const tileSizeClass =
    wordLen >= 9
      ? 'w-9 h-11 sm:w-12 sm:h-14 text-base sm:text-xl'
      : wordLen === 8
      ? 'w-10 h-12 sm:w-13 sm:h-15 text-lg sm:text-2xl'
      : wordLen === 7
      ? 'w-11 h-12 sm:w-14 sm:h-15 text-xl sm:text-2xl'
      : wordLen === 6
      ? 'w-12 h-13 sm:w-15 sm:h-16 text-xl sm:text-2xl'
      : 'w-13 h-14 sm:w-16 sm:h-16 text-2xl sm:text-3xl';

  return (
    <div className="relative w-full flex flex-col items-center justify-center py-2">
      {/* Paused Overlay */}
      {isPaused && (
        <div className="absolute inset-0 z-20 bg-slate-950/90 backdrop-blur-md rounded-2xl border border-slate-800 flex flex-col items-center justify-center p-6 text-center gap-4">
          <div className="space-y-1">
            <h3 className="font-display text-2xl font-bold text-white">
              Oyun Duraklatıldı
            </h3>
            <p className="text-sm text-slate-400 max-w-xs">
              Süre donduruldu. Hazır olduğunuzda kaldığınız yerden devam edebilir veya baştan başlayabilirsiniz.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {onResumeGame && (
              <button
                type="button"
                onClick={onResumeGame}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4" />
                Devam Et
              </button>
            )}
            {onRestartGame && (
              <button
                type="button"
                onClick={onRestartGame}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Yeniden Başlat
              </button>
            )}
          </div>
        </div>
      )}

      {/* Puzzle Mode (8, 9, 10 Letter Single Row) */}
      {wordType === 'puzzle' ? (
        <div className="space-y-3 w-full flex flex-col items-center">
          <div className="text-xs font-medium text-amber-300/90">
            {puzzlePaused
              ? 'Süre durduruldu! Cevabınızı yazıp GÖNDER tuşuna basın.'
              : 'Harfler tek tek açılıyor — bildiğiniz anda "Süreyi Durdur ve Tahmin Et" butonuna basın!'}
          </div>
          <div
            className={`flex gap-1.5 sm:gap-2 justify-center flex-wrap ${
              guesses.length > 0 && guesses[guesses.length - 1].isInvalid
                ? 'animate-row-shake'
                : ''
            }`}
          >
            {Array.from({ length: wordLen }).map((_, i) => {
              const lastGuess = guesses[guesses.length - 1];
              const isRedRow = lastGuess?.isInvalid;
              const isSolvedRow =
                lastGuess &&
                !lastGuess.isInvalid &&
                lastGuess.colors.every((c) => c === 'green');

              let displayChar = '';
              let tileState: TileColor | 'active' | 'empty' = 'green';

              if (isRedRow && lastGuess) {
                displayChar = lastGuess.word[i] || '!';
                tileState = 'red';
              } else if (isSolvedRow && lastGuess) {
                displayChar = lastGuess.word[i] || '';
                tileState = 'green';
              } else if (puzzlePaused) {
                displayChar = currentInput[i] || puzzleDisplay[i] || '';
                tileState = currentInput[i] ? 'active' : puzzleDisplay[i] ? 'green' : 'empty';
              } else {
                displayChar = puzzleDisplay[i] || '';
                tileState = puzzleDisplay[i] ? 'green' : 'empty';
              }

              return (
                <div
                  key={i}
                  className={`${tileSizeClass} rounded-xl border-2 flex items-center justify-center font-display font-extrabold select-none transition-transform duration-150 ${getTileStyle(
                    tileState
                  )} ${isSolvedRow ? 'animate-tile-victory' : ''}`}
                >
                  {displayChar}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Standard 5-Row Lingo Grid (Shared across all players at the table) */
        <div className="flex flex-col gap-2 items-center w-full">
          {Array.from({ length: maxAttempts }).map((_, r) => {
            const pastGuess = guesses[r];
            const isCurrentRow = r === guesses.length && !isPaused;
            const isRedPenaltyRow = Boolean(pastGuess?.isInvalid);
            const isSolvedRow =
              Boolean(pastGuess) &&
              !pastGuess.isInvalid &&
              pastGuess.colors.every((c) => c === 'green');

            return (
              <div
                key={r}
                className={`relative flex items-center justify-center gap-1.5 sm:gap-2 ${
                  isRedPenaltyRow ? 'animate-row-shake' : ''
                }`}
              >
                {Array.from({ length: wordLen }).map((__, c) => {
                  let ch = '';
                  let state: TileColor | 'active' | 'empty' | 'ghost' = 'empty';

                  if (pastGuess) {
                    ch = pastGuess.word[c] || '';
                    state = pastGuess.colors[c] || 'gray';
                  } else if (isCurrentRow) {
                    if (currentInput[c]) {
                      ch = currentInput[c];
                      state = 'active';
                    } else if (knownGreenLetters[c]) {
                      ch = knownGreenLetters[c];
                      state = 'ghost';
                    }
                  } else if (r === guesses.length && c === 0) {
                    ch = firstLetter;
                    state = 'ghost';
                  }

                  return (
                    <div
                      key={c}
                      className={`${tileSizeClass} rounded-xl border-2 flex items-center justify-center font-display font-extrabold select-none transition-all duration-150 ${getTileStyle(
                        state
                      )} ${
                        pastGuess && !isRedPenaltyRow && !isSolvedRow
                          ? 'animate-tile-pop'
                          : ''
                      } ${isSolvedRow ? 'animate-tile-victory' : ''}`}
                    >
                      {ch}
                    </div>
                  );
                })}

                {/* Badge showing who submitted this row or who is typing */}
                {pastGuess?.playerName && (
                  <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-700 text-[10px] font-semibold text-slate-300 whitespace-nowrap ml-1">
                    {pastGuess.playerName}
                  </span>
                )}
                {isCurrentRow && typingPlayerName && currentInput.length > 1 && (
                  <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/40 text-[10px] font-bold text-amber-300 whitespace-nowrap ml-1">
                    {typingPlayerName} yazıyor...
                  </span>
                )}
              </div>
            );
          })}

          {/* Reveal Correct Word Row When Missed or Invalid */}
          {revealSecretWord && (
            <div className="mt-2 pt-2.5 border-t border-emerald-500/40 flex flex-col items-center gap-1.5 w-full animate-in fade-in duration-200">
              <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-xs font-display font-extrabold tracking-wide uppercase">
                Doğru Cevap (Doğrusu): {revealSecretWord}
              </div>
              <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                {revealSecretWord.split('').map((ch, idx) => (
                  <div
                    key={idx}
                    className={`${tileSizeClass} rounded-xl border-2 flex items-center justify-center font-display font-extrabold select-none bg-emerald-600 border-emerald-300 text-white shadow-lg shadow-emerald-950/80 ring-2 ring-emerald-400/40`}
                  >
                    {ch}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
