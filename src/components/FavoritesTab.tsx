import React, { useState, useMemo } from 'react';
import {
  wordEngine,
  TR_STARTING_LETTERS,
  TR_VOWELS,
  normalizeTr,
  compareTrWords,
} from '../utils/wordEngine';
import {
  Star,
  Search,
  Plus,
  Trash2,
  Check,
  Play,
  BookOpen,
  X,
  Sparkles,
} from 'lucide-react';

interface FavoritesTabProps {
  favoriteWords: string[];
  onToggleFavorite: (word: string) => void;
  onAddFavorite: (word: string) => void;
  onRemoveFavorite: (word: string) => void;
  onStartTrainingWithLetter: (length: number, letter: string) => void;
}

export const FavoritesTab: React.FC<FavoritesTabProps> = ({
  favoriteWords,
  onToggleFavorite,
  onAddFavorite,
  onRemoveFavorite,
  onStartTrainingWithLetter,
}) => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchLenFilter, setSearchLenFilter] = useState<number | undefined>(
    undefined
  );
  const [selectedLenTab, setSelectedLenTab] = useState<number | 'ALL'>('ALL');
  const [selectedLetterFilter, setSelectedLetterFilter] =
    useState<string>('ALL');
  const [feedbackMsg, setFeedbackMsg] = useState<string>('');

  const favSet = useMemo(() => new Set(favoriteWords), [favoriteWords]);

  const cleanTypedWord = useMemo(
    () => normalizeTr(searchQuery).replace(/[^A-ZÇĞİÖŞÜ]/g, ''),
    [searchQuery]
  );

  // Live dictionary search results as the user types in the search bar
  const searchResults = useMemo(() => {
    if (!cleanTypedWord) return [];
    return wordEngine.searchDictionaryWords(cleanTypedWord, searchLenFilter, 48);
  }, [cleanTypedWord, searchLenFilter]);

  const handleDirectAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cleanTypedWord.length < 2) return;
    const alreadyExists = favSet.has(cleanTypedWord);
    onAddFavorite(cleanTypedWord);
    setFeedbackMsg(
      alreadyExists
        ? `"${cleanTypedWord}" zaten favorilerinizde yer alıyor.`
        : `"${cleanTypedWord}" (${cleanTypedWord.length} Harf, ${cleanTypedWord[0]} Grubu) favorilere eklendi!`
    );
    setSearchQuery('');
    setTimeout(() => setFeedbackMsg(''), 3000);
  };

  // Counts by word length
  const countsByLen = useMemo(() => {
    const map: Record<number, number> = { 4: 0, 5: 0, 6: 0, 7: 0 };
    for (const w of favoriteWords) {
      map[w.length] = (map[w.length] || 0) + 1;
    }
    return map;
  }, [favoriteWords]);

  // Available lengths across favorites (always show 4, 5, 6, 7 plus any other custom lengths)
  const lengthTabs = useMemo(() => {
    const base = new Set<number>([4, 5, 6, 7]);
    for (const w of favoriteWords) {
      base.add(w.length);
    }
    return Array.from(base).sort((a, b) => a - b);
  }, [favoriteWords]);

  // Filtered favorites according to selectedLenTab and selectedLetterFilter
  const filteredFavorites = useMemo(() => {
    return favoriteWords
      .filter((w) => {
        if (selectedLenTab !== 'ALL' && w.length !== selectedLenTab) {
          return false;
        }
        if (selectedLetterFilter !== 'ALL' && w[0] !== selectedLetterFilter) {
          return false;
        }
        return true;
      })
      .sort(compareTrWords);
  }, [favoriteWords, selectedLenTab, selectedLetterFilter]);

  // Group filtered favorites by Starting Letter -> Word Length
  const groupedByLetterAndLength = useMemo(() => {
    const letterMap = new Map<string, Map<number, string[]>>();

    for (const w of filteredFavorites) {
      const firstChar = w[0] || '?';
      if (!letterMap.has(firstChar)) {
        letterMap.set(firstChar, new Map<number, string[]>());
      }
      const lenMap = letterMap.get(firstChar)!;
      const len = w.length;
      if (!lenMap.has(len)) {
        lenMap.set(len, []);
      }
      lenMap.get(len)!.push(w);
    }

    // Sort letters in Turkish alphabetical order
    const orderedLetters = Array.from(letterMap.keys()).sort(compareTrWords);

    return orderedLetters.map((letter) => {
      const lenMap = letterMap.get(letter)!;
      const lengthGroups = Array.from(lenMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([length, words]) => ({
          length,
          words: words.sort(compareTrWords),
        }));
      const totalForLetter = lengthGroups.reduce(
        (acc, g) => acc + g.words.length,
        0
      );
      return {
        letter,
        totalForLetter,
        lengthGroups,
      };
    });
  }, [filteredFavorites]);

  // Count how many favorites start with each letter (under current length tab)
  const letterCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const w of favoriteWords) {
      if (selectedLenTab !== 'ALL' && w.length !== selectedLenTab) continue;
      const ch = w[0] || '';
      counts[ch] = (counts[ch] || 0) + 1;
    }
    return counts;
  }, [favoriteWords, selectedLenTab]);

  return (
    <div className="space-y-6">
      {/* HEADER & SEARCH / ADD BAR */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2.5">
              <Star className="w-6 h-6 text-amber-400 fill-amber-400" />
              <span>Favori Kelimelerim</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
              İstediğiniz kelimeyi arama barından aratarak veya doğrudan yazarak favorilerinize ekleyin. Eklediğiniz tüm kelimeler{' '}
              <strong className="text-amber-300 font-semibold">
                başlangıç harflerine (A&rarr;Z)
              </strong>{' '}
              ve{' '}
              <strong className="text-emerald-300 font-semibold">
                harf sayılarına (4, 5, 6, 7 Harf)
              </strong>{' '}
              göre otomatik gruplanır.
            </p>
          </div>

          <div className="bg-slate-950/90 border border-slate-800 rounded-xl px-4 py-3 shrink-0 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-500/15 text-amber-400">
              <Star className="w-5 h-5 fill-amber-400" />
            </div>
            <div>
              <div className="text-xs text-slate-400">Toplam Favori</div>
              <div className="font-mono-num text-lg font-extrabold text-amber-400">
                {favoriteWords.length} Kelime
              </div>
            </div>
          </div>
        </div>

        {/* SEARCH & DIRECT ADD BAR */}
        <form onSubmit={handleDirectAddSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Sözlükte kelime arayın veya eklenecek kelimeyi yazın (Örn: KALEM, EMTİA, NÜANS)..."
                className="w-full pl-10 pr-9 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-white font-display font-semibold tracking-wide"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {cleanTypedWord.length >= 2 && (
              <button
                type="submit"
                className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-lg shadow-amber-500/15"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>
                  &ldquo;{cleanTypedWord}&rdquo; ({cleanTypedWord.length} Harf) Favorilere Ekle
                </span>
              </button>
            )}
          </div>

          {/* Search Length Filter Pills (shown when searching) */}
          {cleanTypedWord.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] text-slate-400 mr-1">
                  Arama Harf Sayısı Filtresi:
                </span>
                {[
                  { label: 'Tümü', val: undefined },
                  { label: '4 Harf', val: 4 },
                  { label: '5 Harf', val: 5 },
                  { label: '6 Harf', val: 6 },
                  { label: '7 Harf', val: 7 },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setSearchLenFilter(opt.val)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      searchLenFilter === opt.val
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-950 border border-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-slate-400">
                {searchResults.length} sözlük sonucu bulundu
              </span>
            </div>
          )}
        </form>

        {feedbackMsg && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 text-xs font-semibold flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedbackMsg}</span>
          </div>
        )}

        {/* LIVE DICTIONARY SEARCH RESULTS */}
        {cleanTypedWord.length > 0 && (
          <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-display font-bold text-amber-300 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-amber-400" />
                <span>
                  Arama Sonuçları (&ldquo;{cleanTypedWord}&rdquo; içeren kelimeler)
                </span>
              </div>
              <span className="text-[11px] text-slate-400">
                Kelimeye tıklayarak favorilere ekleyebilir veya çıkarabilirsiniz
              </span>
            </div>

            {searchResults.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <div className="text-xs text-slate-400">
                  Sözlükte &ldquo;{cleanTypedWord}&rdquo; ile eşleşen kelime bulunamadı.
                </div>
                {cleanTypedWord.length >= 2 && (
                  <button
                    type="button"
                    onClick={() => {
                      onAddFavorite(cleanTypedWord);
                      setSearchQuery('');
                    }}
                    className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500 hover:text-slate-950 border border-amber-400/60 text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      Yine de &ldquo;{cleanTypedWord}&rdquo; Kelimesini Favorilere Ekle
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 max-h-72 overflow-y-auto pr-1">
                {searchResults.map((item) => {
                  const isFav = favSet.has(item.word);
                  return (
                    <div
                      key={item.word}
                      className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2 transition-colors ${
                        isFav
                          ? 'bg-amber-500/15 border-amber-400/60 text-white'
                          : 'bg-slate-900/90 border-slate-800 text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-mono-num font-bold text-sm tracking-wider truncate">
                          {item.word.split('').map((ch, idx) => (
                            <span
                              key={idx}
                              className={
                                TR_VOWELS.has(ch)
                                  ? 'text-amber-300'
                                  : 'text-white'
                              }
                            >
                              {ch}
                            </span>
                          ))}
                        </div>
                        <div className="text-[10px] text-slate-400 flex items-center gap-1.5">
                          <span>{item.length} Harf</span>
                          <span>·</span>
                          <span>{item.firstLetter} Grubu</span>
                          {item.isDaily && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-400 font-semibold">
                                Günlük
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onToggleFavorite(item.word)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                          isFav
                            ? 'bg-amber-500 text-slate-950 shadow-sm'
                            : 'bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-amber-300 border border-slate-700'
                        }`}
                      >
                        <Star
                          className={`w-3.5 h-3.5 ${
                            isFav ? 'fill-slate-950' : ''
                          }`}
                        />
                        <span>{isFav ? 'Favoride' : 'Ekle'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* GROUPING FILTERS: BY WORD LENGTH & STARTING LETTER */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 space-y-4">
        {/* Word Length Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedLenTab('ALL')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                selectedLenTab === 'ALL'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Tümü ({favoriteWords.length})
            </button>
            {lengthTabs.map((len) => {
              const count = countsByLen[len] || 0;
              return (
                <button
                  key={len}
                  type="button"
                  onClick={() => setSelectedLenTab(len)}
                  className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    selectedLenTab === len
                      ? 'bg-amber-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {len} Harfli ({count})
                </button>
              );
            })}
          </div>

          <div className="text-xs text-slate-400 flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-sky-500/30 border border-sky-400" />
              Sesli Harfler
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/30 border border-emerald-400" />
              Başlangıç Harfi
            </span>
          </div>
        </div>

        {/* Alphabetical Letter Filter Strip */}
        <div className="flex items-center gap-1 flex-wrap pt-2 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => setSelectedLetterFilter('ALL')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              selectedLetterFilter === 'ALL'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            TÜM HARFLER
          </button>
          {TR_STARTING_LETTERS.map((ch) => {
            const count = letterCounts[ch] || 0;
            const isSelected = selectedLetterFilter === ch;
            return (
              <button
                key={ch}
                type="button"
                onClick={() =>
                  setSelectedLetterFilter(isSelected ? 'ALL' : ch)
                }
                className={`px-2 py-1 rounded-lg text-xs font-display font-bold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                  isSelected
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : count > 0
                    ? 'bg-emerald-950/80 border border-emerald-500/50 text-emerald-300 hover:bg-emerald-900/80'
                    : 'bg-slate-800/60 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span>{ch}</span>
                {count > 0 && (
                  <span
                    className={`text-[10px] font-mono-num px-1 rounded ${
                      isSelected
                        ? 'bg-slate-950/20 text-slate-950'
                        : 'bg-emerald-500/20 text-emerald-300'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* GROUPED FAVORITE WORDS DISPLAY */}
      {favoriteWords.length === 0 ? (
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-10 text-center space-y-3">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-400">
            <Star className="w-7 h-7" />
          </div>
          <h3 className="font-display text-lg font-bold text-white">
            Henüz Favori Kelime Eklemediniz
          </h3>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
            Yukarıdaki arama çubuğundan istediğiniz kelimeyi aratıp{' '}
            <strong className="text-amber-300">&ldquo;Ekle&rdquo;</strong>{' '}
            butonuna basabilir veya yarışma/antrenman sırasında çıkan kelimeleri tek tıkla favorilerinize kaydedebilirsiniz.
          </p>
        </div>
      ) : groupedByLetterAndLength.length === 0 ? (
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-300">
            Seçili filtre kriterlerine uygun favori kelime bulunamadı.
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedLenTab('ALL');
              setSelectedLetterFilter('ALL');
            }}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold cursor-pointer"
          >
            Filtreleri Temizle
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groupedByLetterAndLength.map((group) => (
            <div
              key={group.letter}
              className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-amber-500/40 transition-colors"
            >
              <div className="space-y-4">
                {/* Letter Group Header */}
                <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-center font-display text-2xl font-extrabold text-amber-400">
                      {group.letter}
                    </div>
                    <div>
                      <h3 className="font-display font-bold text-base sm:text-lg text-white">
                        {group.letter} Harfi Grubu
                      </h3>
                      <div className="text-xs text-slate-400 font-mono-num">
                        Toplam {group.totalForLetter} Favori Kelime ·{' '}
                        {group.lengthGroups.map((lg) => `${lg.length}H (${lg.words.length})`).join(', ')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Sub-groups by Word Length (4 Harfli, 5 Harfli, 6 Harfli, 7 Harfli) */}
                <div className="space-y-3.5">
                  {group.lengthGroups.map((lenGroup) => (
                    <div
                      key={lenGroup.length}
                      className="bg-slate-950/70 border border-slate-800/90 rounded-xl p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-amber-500/15 border border-amber-400/30 text-amber-300 font-display font-bold text-xs">
                          <Sparkles className="w-3 h-3" />
                          {lenGroup.length} Harfli Kelimeler ({lenGroup.words.length})
                        </span>

                        {lenGroup.length >= 4 && lenGroup.length <= 7 && (
                          <button
                            type="button"
                            onClick={() =>
                              onStartTrainingWithLetter(
                                lenGroup.length,
                                group.letter
                              )
                            }
                            className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>
                              {group.letter} ({lenGroup.length}H) Antrenman
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        {lenGroup.words.map((word) => {
                          const vowelCount = word
                            .split('')
                            .filter((c) => TR_VOWELS.has(c)).length;
                          return (
                            <div
                              key={word}
                              className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2"
                            >
                              {/* Word Letter Tiles */}
                              <div className="flex items-center gap-1 flex-wrap">
                                {word.split('').map((ch, idx) => {
                                  const isFirst = idx === 0;
                                  const isVowel = TR_VOWELS.has(ch);
                                  return (
                                    <span
                                      key={idx}
                                      className={`w-7 h-7 rounded-md flex items-center justify-center font-display font-bold text-sm ${
                                        isFirst
                                          ? 'bg-emerald-600/30 border border-emerald-500/60 text-emerald-300'
                                          : isVowel
                                          ? 'bg-sky-500/25 border border-sky-400/60 text-sky-200'
                                          : 'bg-slate-800 border border-slate-700 text-white'
                                      }`}
                                    >
                                      {ch}
                                    </span>
                                  );
                                })}
                              </div>

                              {/* Meta & Remove Button */}
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300">
                                  {vowelCount} Sesli
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onRemoveFavorite(word)}
                                  title="Favorilerden Çıkar"
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-950 border border-slate-700 hover:border-red-500/50 text-slate-400 hover:text-red-300 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
