import React, { useState, useMemo } from 'react';
import {
  wordEngine,
  TR_STARTING_LETTERS,
  TR_VOWELS,
  normalizeTr,
} from '../utils/wordEngine';
import {
  getLearnedMatrixKeys,
  toggleLearnedMatrixKey,
} from '../utils/statsStorage';
import {
  CheckCircle2,
  BookOpen,
  Sparkles,
  Play,
  RotateCcw,
  Eye,
  Check,
  Filter,
  Ban,
  PlusCircle,
  ListOrdered,
  X,
  Search,
  Star,
} from 'lucide-react';

interface MatrixTabProps {
  onStartTrainingWithLetter: (length: number, letter: string) => void;
  favoriteWords?: string[];
  onToggleFavorite?: (word: string) => void;
}

export const MatrixTab: React.FC<MatrixTabProps> = ({
  onStartTrainingWithLetter,
  favoriteWords = [],
  onToggleFavorite,
}) => {
  const favSet = useMemo(() => new Set(favoriteWords), [favoriteWords]);
  const [selectedLen, setSelectedLen] = useState<number>(5);
  const [subMode, setSubMode] = useState<
    'table' | 'vowels' | 'flashcard' | 'quiz' | 'corpus'
  >('table');
  const [searchLetter, setSearchLetter] = useState<string>('ALL');
  const [onlyUnlearned, setOnlyUnlearned] = useState<boolean>(false);
  const [learnedSet, setLearnedSet] = useState<Set<string>>(() =>
    getLearnedMatrixKeys()
  );

  // Alphabetical Dictionary Modal State for a specific letter & selectedLen
  const [dictModalLetter, setDictModalLetter] = useState<string | null>(null);
  const [dictModalScope, setDictModalScope] = useState<'all' | 'daily'>('all');
  const [dictModalSearch, setDictModalSearch] = useState<string>('');

  // Corpus Review State
  const [corpusLen, setCorpusLen] = useState<number>(5);
  const [corpusLetter, setCorpusLetter] = useState<string>('A');
  const [corpusSearch, setCorpusSearch] = useState<string>('');
  const [corpusRefresh, setCorpusRefresh] = useState<number>(0);

  // Flashcard state
  const [flashIdx, setFlashIdx] = useState<number>(0);
  const [flashRevealed, setFlashRevealed] = useState<boolean>(false);

  // Quiz state
  const [quizLetter, setQuizLetter] = useState<string>('K');
  const [quizInputs, setQuizInputs] = useState<[string, string, string]>([
    '',
    '',
    '',
  ]);
  const [quizSubmitted, setQuizSubmitted] = useState<boolean>(false);

  const matrixForLen = useMemo(
    () => wordEngine.getMatrixForLength(selectedLen),
    [selectedLen]
  );

  const vowelMatrixForLen = useMemo(
    () => wordEngine.getVowelMatrixForLength(selectedLen),
    [selectedLen]
  );

  const dictModalData = useMemo(() => {
    if (!dictModalLetter) return null;
    const raw = wordEngine.getDictionaryWordsByLengthAndLetter(
      selectedLen,
      dictModalLetter
    );
    const q = normalizeTr(dictModalSearch);
    const sourceList = dictModalScope === 'all' ? raw.allWords : raw.dailyWords;
    const filtered = q ? sourceList.filter((w) => w.includes(q)) : sourceList;
    return {
      allCount: raw.allWords.length,
      dailyCount: raw.dailyWords.length,
      dailySet: raw.dailySet,
      words: filtered,
    };
  }, [dictModalLetter, selectedLen, dictModalScope, dictModalSearch, corpusRefresh]);

  const filteredLetters = useMemo(() => {
    return TR_STARTING_LETTERS.filter((ch) => {
      const entry = matrixForLen[ch];
      if (!entry || entry.words.length === 0) return false;
      if (searchLetter !== 'ALL' && ch !== searchLetter) return false;
      if (onlyUnlearned && learnedSet.has(`${selectedLen}_${ch}`)) return false;
      return true;
    });
  }, [matrixForLen, searchLetter, onlyUnlearned, learnedSet, selectedLen]);

  const handleToggleLearned = (letter: string) => {
    const next = toggleLearnedMatrixKey(selectedLen, letter);
    setLearnedSet(new Set(next));
  };

  const learnedCountForLen = useMemo(() => {
    return TR_STARTING_LETTERS.filter((ch) =>
      learnedSet.has(`${selectedLen}_${ch}`)
    ).length;
  }, [learnedSet, selectedLen]);

  const startNewQuizLetter = (specificLetter?: string) => {
    const validLetters = TR_STARTING_LETTERS.filter(
      (ch) => (matrixForLen[ch]?.words.length || 0) >= 3
    );
    const chosen =
      specificLetter ||
      validLetters[Math.floor(Math.random() * validLetters.length)] ||
      'K';
    setQuizLetter(chosen);
    setQuizInputs([chosen, chosen, chosen]);
    setQuizSubmitted(false);
  };

  const quizEvaluation = useMemo(() => {
    if (!quizSubmitted) return null;
    return wordEngine.evaluateCustomCombo(selectedLen, quizLetter, quizInputs);
  }, [quizSubmitted, selectedLen, quizLetter, quizInputs]);

  const corpusStats = useMemo(
    () => wordEngine.getCorpusStats(corpusLen),
    [corpusLen, corpusRefresh]
  );

  const corpusLists = useMemo(() => {
    const raw = wordEngine.getCorpusWordsForReview(corpusLen, corpusLetter);
    const q = normalizeTr(corpusSearch);
    if (!q) return raw;
    return {
      activeDailyWords: raw.activeDailyWords.filter((w) => w.includes(q)),
      excludedRareWords: raw.excludedRareWords.filter((w) => w.includes(q)),
    };
  }, [corpusLen, corpusLetter, corpusSearch, corpusRefresh]);

  const currentFlashLetter =
    filteredLetters[flashIdx % Math.max(1, filteredLetters.length)] || 'A';
  const currentFlashEntry = matrixForLen[currentFlashLetter];

  return (
    <div className="space-y-6">
      {/* Alphabetical Dictionary Words Modal */}
      {dictModalLetter && dictModalData && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDictModalLetter(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-950/60">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center font-display text-2xl font-extrabold text-amber-400">
                  {dictModalLetter}
                </div>
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-white">
                    &ldquo;{dictModalLetter}&rdquo; Harfi ile Başlayan {selectedLen} Harfli Kelimeler
                  </h3>
                  <p className="text-xs text-slate-400">
                    Alfabetik sıra (A&rarr;Z) · Toplam{' '}
                    <span className="text-amber-300 font-mono-num font-semibold">
                      {dictModalData.allCount}
                    </span>{' '}
                    sözlük kelimesi ({dictModalData.dailyCount} günlük yaygın)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDictModalLetter(null)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Filter & Search Bar */}
            <div className="p-3 sm:p-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3 bg-slate-900/90">
              <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setDictModalScope('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    dictModalScope === 'all'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Tüm Sözlük ({dictModalData.allCount})
                </button>
                <button
                  type="button"
                  onClick={() => setDictModalScope('daily')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    dictModalScope === 'daily'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Günlük Yaygın ({dictModalData.dailyCount})
                </button>
              </div>

              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={dictModalSearch}
                  onChange={(e) => setDictModalSearch(e.target.value)}
                  placeholder={`${dictModalLetter} ile başlayanlarda ara...`}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>

            {/* Alphabetical Word Grid */}
            <div className="p-4 overflow-y-auto flex-1">
              {dictModalData.words.length === 0 ? (
                <div className="text-center py-10 text-sm text-slate-400">
                  Arama kriterine uygun kelime bulunamadı.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
                  {dictModalData.words.map((w, idx) => {
                    const isDaily = dictModalData.dailySet.has(w);
                    const isFav = favSet.has(w);
                    return (
                      <div
                        key={w}
                        className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 font-mono-num text-xs sm:text-sm font-bold tracking-wider ${
                          isFav
                            ? 'bg-amber-500/15 border-amber-400/50 text-white'
                            : isDaily
                            ? 'bg-slate-950/90 border-emerald-500/30 text-white'
                            : 'bg-slate-950/50 border-slate-800 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-[10px] text-slate-500 font-normal w-5">
                            {idx + 1}.
                          </span>
                          <span>
                            {w.split('').map((ch, cIdx) => (
                              <span
                                key={cIdx}
                                className={
                                  TR_VOWELS.has(ch)
                                    ? 'text-amber-300'
                                    : 'text-slate-100'
                                }
                              >
                                {ch}
                              </span>
                            ))}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isDaily && (
                            <span
                              title="Günlük Yaygın Kelime"
                              className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
                            />
                          )}
                          {onToggleFavorite && (
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(w)}
                              title={isFav ? 'Favorilerden çıkar' : 'Favorilere ekle'}
                              className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                isFav
                                  ? 'text-amber-400 hover:text-amber-300'
                                  : 'text-slate-500 hover:text-amber-400'
                              }`}
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isFav ? 'fill-amber-400' : ''
                                }`}
                              />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Günlük Yaygın
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-amber-300 font-bold">AEIİOÖUÜ</span>
                  Sesli Harfler
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const targetLetter = dictModalLetter;
                  setDictModalLetter(null);
                  onStartTrainingWithLetter(selectedLen, targetLetter);
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {dictModalLetter} Harfi ile Antrenman Yap
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Header & Explanation */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
              Öğretici Kelimeler, Bol Sesli Kelimeler &amp; Günlük Türkçe Corpus
            </h2>
            <p className="text-sm text-slate-400 max-w-3xl">
              TDK sözlüğünden günlük yaygın kelimeler seçildi. İster{' '}
              <strong className="text-amber-300 font-semibold">
                öğretici 3&apos;lü açılış kelimelerini
              </strong>
              , ister{' '}
              <strong className="text-sky-400 font-semibold">
                en çok sesli harf barındıran kelimeleri (EMTİA, KAKAO, NÜANS vb.)
              </strong>{' '}
              inceleyebilirsiniz.
            </p>
          </div>

          {/* Learned Progress Counter */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-3 shrink-0 flex items-center gap-4">
            <div>
              <div className="text-xs text-slate-400">
                {selectedLen} Harfli Ezber Durumu
              </div>
              <div className="font-mono-num text-lg font-bold text-emerald-400">
                {learnedCountForLen} / {TR_STARTING_LETTERS.length} Harf Öğrenildi
              </div>
            </div>
          </div>
        </div>

        {/* Controls Bar: Word Length + Sub-Mode */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          {subMode !== 'corpus' ? (
            <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
              {[4, 5, 6, 7].map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => {
                    setSelectedLen(len);
                    setFlashIdx(0);
                    setFlashRevealed(false);
                    setQuizSubmitted(false);
                    setQuizInputs([quizLetter, quizLetter, quizLetter]);
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    selectedLen === len
                      ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  {len} Harfli
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 overflow-x-auto">
              {[4, 5, 6, 7].map((len) => (
                <button
                  key={len}
                  type="button"
                  onClick={() => setCorpusLen(len)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    corpusLen === len
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {len} Harf
                </button>
              ))}
            </div>
          )}

          {/* Learning & Corpus Mode Selector */}
          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 flex-wrap">
            <button
              type="button"
              onClick={() => setSubMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subMode === 'table'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              Öğretici Kelimeler
            </button>
            <button
              type="button"
              onClick={() => setSubMode('vowels')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subMode === 'vowels'
                  ? 'bg-sky-600 text-white shadow-sm'
                  : 'text-sky-400 hover:text-sky-300'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              Bol Sesli Kelimeler
            </button>
            <button
              type="button"
              onClick={() => {
                setSubMode('flashcard');
                setFlashRevealed(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subMode === 'flashcard'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Eye className="w-4 h-4" />
              Kartlarla Öğren
            </button>
            <button
              type="button"
              onClick={() => {
                setSubMode('quiz');
                startNewQuizLetter(quizLetter);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subMode === 'quiz'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              Kombinasyon Testi
            </button>
            <button
              type="button"
              onClick={() => setSubMode('corpus')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                subMode === 'corpus'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-emerald-400 hover:text-emerald-300'
              }`}
            >
              <Filter className="w-4 h-4" />
              Günlük Corpus Filtresi
            </button>
          </div>
        </div>
      </div>

      {/* SUB-MODE 4: DAILY CORPUS INSPECTOR & FILTER BY LENGTH */}
      {subMode === 'corpus' && (
        <div className="space-y-4">
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-display text-lg font-bold text-white">
                  {corpusLen} Harfli Kelime Corpusu (Günlük Kullanım Filtresi)
                </h3>
                <p className="text-xs text-slate-400">
                  Ham TDK sözlüğündeki{' '}
                  <strong className="font-mono-num text-slate-200">
                    {corpusStats.rawTdkCount}
                  </strong>{' '}
                  kelimeden çok nadir kullanılan{' '}
                  <strong className="font-mono-num text-red-400">
                    {corpusStats.filteredRareCount}
                  </strong>{' '}
                  kelime oyun dışı bırakıldı; günlük hayatta bilinen{' '}
                  <strong className="font-mono-num text-emerald-400">
                    {corpusStats.activeDailyCount}
                  </strong>{' '}
                  kelime aktif. İsterseniz listeden kelime çıkarıp ekleyebilirsiniz.
                </p>
              </div>

              <input
                type="text"
                value={corpusSearch}
                onChange={(e) => setCorpusSearch(e.target.value)}
                placeholder="Kelime ara..."
                className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* Letter Filter Strip */}
            <div className="flex flex-wrap gap-1">
              {TR_STARTING_LETTERS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setCorpusLetter(ch)}
                  className={`w-8 h-8 rounded-lg text-xs font-display font-bold transition-colors cursor-pointer ${
                    corpusLetter === ch
                      ? 'bg-amber-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>

            {/* Two Columns: Active Daily Corpus vs Filtered Out Rare Words */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
              {/* Active Daily Words */}
              <div className="bg-slate-950/90 border border-emerald-500/30 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-sm text-emerald-400">
                    Aktif Günlük Corpus ({corpusLetter} · {corpusLists.activeDailyWords.length} Kelime)
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Tıklayarak oyun dışı bırakabilirsiniz
                  </span>
                </div>
                <div className="max-h-80 overflow-y-auto flex flex-wrap gap-1.5 pr-1">
                  {corpusLists.activeDailyWords.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => {
                        wordEngine.toggleWordExclusion(w);
                        setCorpusRefresh((r) => r + 1);
                      }}
                      title="Oyun dışı bırakmak için tıklayın"
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-red-950/80 border border-slate-800 hover:border-red-500/60 text-slate-200 hover:text-red-200 font-mono-num text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <span>{w}</span>
                      <Ban className="w-3 h-3 opacity-40" />
                    </button>
                  ))}
                </div>
              </div>

              {/* Excluded Rare TDK Words */}
              <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-display font-bold text-sm text-slate-400">
                    Oyun Dışı Bırakılan Nadir Kelimeler ({corpusLists.excludedRareWords.length})
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Tıklayarak corpusa geri ekleyebilirsiniz
                  </span>
                </div>
                <div className="max-h-80 overflow-y-auto flex flex-wrap gap-1.5 pr-1">
                  {corpusLists.excludedRareWords.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => {
                        if (wordEngine.isWordExcluded(w)) {
                          wordEngine.toggleWordExclusion(w);
                          setCorpusRefresh((r) => r + 1);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-slate-900/50 border border-slate-800/80 text-slate-500 font-mono-num text-xs inline-flex items-center gap-1"
                    >
                      <span>{w}</span>
                      {wordEngine.isWordExcluded(w) && (
                        <PlusCircle className="w-3 h-3 text-emerald-400" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUB-MODE: VOWEL-RICH WORDS ("İÇİNDE EN ÇOK SESLİ HARF BARINDIRAN KELİMELER") */}
      {subMode === 'vowels' && (
        <div className="space-y-4">
          <div className="bg-slate-900/80 border border-sky-500/30 rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-sky-300">
                  İçinde En Çok Sesli Harf Barındıran {selectedLen} Harfli Kelimeler
                </h3>
                <p className="text-xs text-slate-400">
                  İlk tahminde kelimenin sesli iskeletini (A, E, I, İ, O, Ö, U, Ü) tek seferde çözmek için{' '}
                  <strong className="text-sky-300">EMTİA, KAKAO, NÜANS, KAİDE, DAİRE, TEORİ, VİDEO</strong> gibi bol sesli kelimeler:
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 flex-wrap pt-1">
              <button
                type="button"
                onClick={() => setSearchLetter('ALL')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  searchLetter === 'ALL'
                    ? 'bg-sky-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                TÜMÜ
              </button>
              {TR_STARTING_LETTERS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() =>
                    setSearchLetter(searchLetter === ch ? 'ALL' : ch)
                  }
                  className={`w-7 h-7 rounded-lg text-xs font-display font-bold transition-colors cursor-pointer ${
                    searchLetter === ch
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {TR_STARTING_LETTERS.filter(
              (ch) =>
                (vowelMatrixForLen[ch]?.length || 0) > 0 &&
                (searchLetter === 'ALL' || searchLetter === ch)
            ).map((ch) => {
              const items = vowelMatrixForLen[ch] || [];
              const dictCount = wordEngine.getDictionaryWordsByLengthAndLetter(
                selectedLen,
                ch
              ).allWords.length;
              return (
                <div
                  key={ch}
                  className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 flex flex-col justify-between gap-4 hover:border-sky-500/40 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/40 flex items-center justify-center font-display text-xl font-extrabold text-sky-300">
                          {ch}
                        </div>
                        <div>
                          <div className="font-display font-bold text-white text-sm sm:text-base">
                            {ch} Harfi · Bol Sesli ({selectedLen} Harf)
                          </div>
                          <div className="text-xs text-slate-400 font-mono-num">
                            En yüksek: {items[0]?.vowelCount || 0} Sesli Harf
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      {items.map((item, idx) => (
                        <div
                          key={item.word}
                          className="flex items-center justify-between bg-slate-950/80 border border-slate-800/90 rounded-xl px-3 py-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono-num text-slate-500">
                              #{idx + 1}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 font-mono-num text-[11px] font-bold">
                              {item.vowelCount} Sesli ({item.uniqueVowelCount} Farklı)
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            {item.word.split('').map((letter, lIdx) => {
                              const isVowel = TR_VOWELS.has(letter);
                              return (
                                <span
                                  key={lIdx}
                                  className={`w-7 h-7 rounded-md flex items-center justify-center font-display font-bold text-sm ${
                                    isVowel
                                      ? 'bg-sky-500/25 border border-sky-400 text-sky-200'
                                      : 'bg-slate-800/80 border border-slate-700 text-slate-300'
                                  }`}
                                >
                                  {letter}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDictModalLetter(ch);
                        setDictModalScope('all');
                        setDictModalSearch('');
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-800 hover:border-sky-400/50 text-sky-300 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      {ch} İle Başlayan {selectedLen} Harfli Kelimeler ({dictCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartTrainingWithLetter(selectedLen, ch)}
                      className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-sky-500 hover:text-slate-950 text-slate-200 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {ch} Harfi ile Antrenman Yap
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-MODE 1: FULL MATRIX TABLE */}
      {subMode === 'table' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 border border-slate-800/80 rounded-xl p-3">
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => setSearchLetter('ALL')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  searchLetter === 'ALL'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                TÜMÜ
              </button>
              {TR_STARTING_LETTERS.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() =>
                    setSearchLetter(searchLetter === ch ? 'ALL' : ch)
                  }
                  className={`w-7 h-7 rounded-lg text-xs font-display font-bold transition-colors cursor-pointer ${
                    searchLetter === ch
                      ? 'bg-amber-500 text-slate-950'
                      : learnedSet.has(`${selectedLen}_${ch}`)
                      ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-600/50'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {ch}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setOnlyUnlearned(!onlyUnlearned)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                onlyUnlearned
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
              }`}
            >
              {onlyUnlearned ? 'Tüm Harfleri Göster' : 'Sadece Öğrenilmeyenler'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredLetters.map((ch) => {
              const entry = matrixForLen[ch];
              if (!entry) return null;
              const isLearned = learnedSet.has(`${selectedLen}_${ch}`);
              const isPerfectDisjoint =
                entry.unique_letters === entry.max_possible;
              const dictCount = wordEngine.getDictionaryWordsByLengthAndLetter(
                selectedLen,
                ch
              ).allWords.length;

              return (
                <div
                  key={ch}
                  className={`rounded-2xl border p-4 transition-colors flex flex-col justify-between gap-4 ${
                    isLearned
                      ? 'bg-emerald-950/20 border-emerald-600/50'
                      : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center font-display text-2xl font-extrabold text-amber-400">
                          {ch}
                        </div>
                        <div>
                          <div className="font-display font-bold text-white text-base">
                            {ch} Harfi · {selectedLen} Harfli
                          </div>
                          <div className="text-xs text-slate-400 font-mono-num">
                            {entry.word_count} Günlük Kelime ·{' '}
                            <span
                              className={
                                isPerfectDisjoint
                                  ? 'text-emerald-400 font-semibold'
                                  : 'text-amber-300 font-semibold'
                              }
                            >
                              {entry.unique_letters}/{entry.max_possible} Ayrık Harf
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleLearned(ch)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 border transition-colors cursor-pointer whitespace-nowrap ${
                          isLearned
                            ? 'bg-emerald-600 border-emerald-500 text-white'
                            : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        {isLearned ? 'Öğrenildi' : 'Ezberledim'}
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      {entry.words.map((word, wIdx) => {
                        const isFav = favSet.has(word);
                        return (
                          <div
                            key={word}
                            className="flex items-center justify-between bg-slate-950/80 border border-slate-800/90 rounded-xl px-3 py-2"
                          >
                            <span className="text-xs font-mono-num text-slate-400">
                              {wIdx + 1}. Hamle
                            </span>
                            <div className="flex items-center gap-1.5">
                              <div className="flex items-center gap-1">
                                {word.split('').map((letter, lIdx) => (
                                  <span
                                    key={lIdx}
                                    className={`w-7 h-7 rounded-md flex items-center justify-center font-display font-bold text-sm ${
                                      lIdx === 0
                                        ? 'bg-emerald-600/30 border border-emerald-500/60 text-emerald-300'
                                        : entry.overlaps.includes(letter)
                                        ? 'bg-amber-500/20 border border-amber-500/50 text-amber-300'
                                        : TR_VOWELS.has(letter)
                                        ? 'bg-sky-500/20 border border-sky-400/50 text-sky-200'
                                        : 'bg-slate-800 border border-slate-700 text-white'
                                    }`}
                                  >
                                    {letter}
                                  </span>
                                ))}
                              </div>
                              {onToggleFavorite && (
                                <button
                                  type="button"
                                  onClick={() => onToggleFavorite(word)}
                                  title={
                                    isFav
                                      ? 'Favorilerden çıkar'
                                      : 'Favorilere ekle'
                                  }
                                  className={`p-1 rounded-lg transition-colors cursor-pointer ${
                                    isFav
                                      ? 'text-amber-400 hover:text-amber-300'
                                      : 'text-slate-500 hover:text-amber-400'
                                  }`}
                                >
                                  <Star
                                    className={`w-4 h-4 ${
                                      isFav ? 'fill-amber-400' : ''
                                    }`}
                                  />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDictModalLetter(ch);
                        setDictModalScope('all');
                        setDictModalSearch('');
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-800 hover:border-amber-400/50 text-amber-300 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ListOrdered className="w-3.5 h-3.5" />
                      {ch} İle Başlayan {selectedLen} Harfli Kelimeler ({dictCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartTrainingWithLetter(selectedLen, ch)}
                      className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-slate-200 font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {ch} Harfi ile Antrenman Yap
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-MODE 2: FLASHCARD TRAINER */}
      {subMode === 'flashcard' && currentFlashEntry && (
        <div className="max-w-xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-6 sm:p-8 text-center space-y-6">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>
              Kart {(flashIdx % Math.max(1, filteredLetters.length)) + 1} /{' '}
              {filteredLetters.length}
            </span>
            <span>
              {selectedLen} Harfli · {currentFlashEntry.unique_letters}/
              {currentFlashEntry.max_possible} Ayrık Harf
            </span>
          </div>

          <div className="py-4 space-y-3">
            <div className="w-20 h-20 mx-auto rounded-2xl bg-amber-500/15 border-2 border-amber-400 flex items-center justify-center font-display text-5xl font-extrabold text-amber-400">
              {currentFlashLetter}
            </div>
            <h3 className="font-display text-xl font-bold text-white">
              &ldquo;{currentFlashLetter}&rdquo; ile Başlayan {selectedLen} Harfli
              3&apos;lü Açılış Kombinasyonu Nedir?
            </h3>
            <p className="text-xs text-slate-400">
              Önce zihninizden 3 örtüşmeyen günlük kelimeyi hatırlamaya çalışın, ardından kartı çevirin.
            </p>
          </div>

          {flashRevealed ? (
            <div className="space-y-3 bg-slate-950 border border-slate-800 rounded-2xl p-5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {currentFlashEntry.words.map((w, idx) => (
                  <div
                    key={w}
                    className="bg-slate-900 border border-emerald-500/40 rounded-xl p-3"
                  >
                    <div className="text-[11px] text-slate-400 mb-1">
                      {idx + 1}. Kelime
                    </div>
                    <div className="font-display text-xl font-extrabold text-emerald-400 tracking-wider">
                      {w}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setFlashRevealed(true)}
              className="w-full py-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Eye className="w-5 h-5" />
              Kombinasyonu Göster
            </button>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setFlashIdx((prev) =>
                  prev > 0 ? prev - 1 : filteredLetters.length - 1
                );
                setFlashRevealed(false);
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Önceki Harf
            </button>

            <button
              type="button"
              onClick={() => {
                handleToggleLearned(currentFlashLetter);
                setFlashIdx((prev) => (prev + 1) % filteredLetters.length);
                setFlashRevealed(false);
              }}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <CheckCircle2 className="w-4 h-4" />
              {learnedSet.has(`${selectedLen}_${currentFlashLetter}`)
                ? 'Öğrenildi İşaretini Kaldır'
                : 'Öğrendim ve Sonrakine Geç'}
            </button>

            <button
              type="button"
              onClick={() => {
                setFlashIdx((prev) => (prev + 1) % filteredLetters.length);
                setFlashRevealed(false);
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Sonraki Harf
            </button>
          </div>
        </div>
      )}

      {/* SUB-MODE 3: INTERACTIVE MATRIX COMBINATION QUIZ */}
      {subMode === 'quiz' && (
        <div className="max-w-2xl mx-auto bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-white">
                Öğretici Kelimeler Kombinasyon Testi ({selectedLen} Harf)
              </h3>
              <p className="text-xs text-slate-400">
                Seçili harf ile başlayan ve en çok harf tarayan 3 öğretici kelime yazın.
              </p>
            </div>
            <button
              type="button"
              onClick={() => startNewQuizLetter()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Rastgele Harf Seç
            </button>
          </div>

          <div className="flex flex-wrap gap-1">
            {TR_STARTING_LETTERS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => startNewQuizLetter(ch)}
                className={`w-7 h-7 rounded-lg text-xs font-display font-bold cursor-pointer ${
                  quizLetter === ch
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="space-y-1">
                <label className="text-xs font-medium text-slate-400">
                  {idx + 1}. Açılış Kelimesi ({selectedLen} Harf)
                </label>
                <input
                  type="text"
                  maxLength={selectedLen}
                  value={quizInputs[idx]}
                  onChange={(e) => {
                    const next = [...quizInputs] as [string, string, string];
                    next[idx] = normalizeTr(e.target.value);
                    setQuizInputs(next);
                    setQuizSubmitted(false);
                  }}
                  placeholder={`${quizLetter}...`}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:outline-none font-display font-bold text-lg tracking-wider text-white uppercase"
                />
              </div>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setQuizSubmitted(true)}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer whitespace-nowrap"
            >
              Dağılımı Hesapla ve Karşılaştır
            </button>
            <button
              type="button"
              onClick={() => {
                const opt = matrixForLen[quizLetter]?.words || [];
                if (opt.length === 3) {
                  setQuizInputs([opt[0], opt[1], opt[2]]);
                  setQuizSubmitted(true);
                }
              }}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs cursor-pointer whitespace-nowrap"
            >
              Optimal Matris Cevabını Doldur
            </button>
          </div>

          {quizEvaluation && (
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-display font-bold text-base text-white">
                  Sizin Dağılımınız:{' '}
                  <span className="text-amber-400 font-mono-num">
                    {quizEvaluation.uniqueCount} / {quizEvaluation.maxPossible} Yeni Harf
                  </span>
                </div>
                <div className="text-xs text-slate-400">
                  Matris Rekoru:{' '}
                  <span className="text-emerald-400 font-mono-num font-bold">
                    {quizEvaluation.optimal?.unique_letters} /{' '}
                    {quizEvaluation.maxPossible} Harf (
                    {quizEvaluation.optimal?.words.join(' • ')})
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
