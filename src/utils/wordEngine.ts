export type TileColor = 'green' | 'yellow' | 'gray' | 'red';

export interface MatrixEntry {
  words: string[];
  unique_letters: number;
  max_possible: number;
  letters_covered: string[];
  overlaps: string[];
  word_count: number;
  score: number;
}

export interface VowelMatrixItem {
  word: string;
  vowelCount: number;
  uniqueVowelCount: number;
  vowels: string[];
  hasAdjacentVowels: boolean;
}

export interface LingoDataPayload {
  wordsByLen: Record<string, string[]>;
  allTdkByLen?: Record<string, string[]>;
  openerMatrix: Record<string, Record<string, MatrixEntry>>;
  vowelMatrix?: Record<string, Record<string, VowelMatrixItem[]>>;
}

export interface GuessRecord {
  word: string;
  colors: TileColor[];
  by: number;
  playerName?: string;
  isInvalid?: boolean;
  invalidReason?: string;
}

export interface CoachAdvice {
  length: number;
  firstLetter: string;
  top3Openers: string[];
  vowelOpeners: VowelMatrixItem[];
  openerCoverage: {
    uniqueLetters: number;
    maxPossible: number;
    lettersCovered: string[];
  };
  remainingCount: number;
  sampleCandidates: string[];
  bestNextMoves: string[];
  vowelNextMoves: VowelMatrixItem[];
  recommendedNextOpener: string | null;
}

export const TR_ALPHABET = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ'.split('');
export const TR_STARTING_LETTERS = 'ABCÇDEFGHIİJKLMNOÖPRSŞTUÜVYZ'.split('');
export const TR_VOWELS = new Set(['A', 'E', 'I', 'İ', 'O', 'Ö', 'U', 'Ü']);

const TR_CHAR_ORDER: Record<string, number> = {};
TR_ALPHABET.forEach((ch, idx) => {
  TR_CHAR_ORDER[ch] = idx;
});

export function compareTrWords(a: string, b: string): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const oa = TR_CHAR_ORDER[a[i]] ?? 999;
    const ob = TR_CHAR_ORDER[b[i]] ?? 999;
    if (oa !== ob) return oa - ob;
  }
  return a.length - b.length;
}

const CUSTOM_EXCLUDED_KEY = 'lingo_tr_excluded_corpus_words_v1';
const STRICT_CORPUS_ONLY_KEY = 'lingo_tr_strict_corpus_guesses_v1';

export function normalizeTr(text: string): string {
  const trimmed = text.trim();
  const hatMap: Record<string, string> = {
    'â': 'a', 'Â': 'A',
    'î': 'i', 'Î': 'İ',
    'û': 'u', 'Û': 'U',
  };
  let replaced = trimmed;
  for (const [k, v] of Object.entries(hatMap)) {
    replaced = replaced.split(k).join(v);
  }
  const trUpperMap: Record<string, string> = {
    'i': 'İ',
    'ı': 'I',
    'ğ': 'Ğ',
    'ü': 'Ü',
    'ş': 'Ş',
    'ö': 'Ö',
    'ç': 'Ç',
  };
  const out: string[] = [];
  for (const ch of replaced) {
    if (trUpperMap[ch]) {
      out.push(trUpperMap[ch]);
    } else {
      out.push(ch.toUpperCase());
    }
  }
  return out.join('');
}

export function extractVowelInfo(word: string): VowelMatrixItem {
  const vowels = word.split('').filter((c) => TR_VOWELS.has(c));
  let hasAdjacentVowels = false;
  for (let i = 0; i < word.length - 1; i++) {
    if (TR_VOWELS.has(word[i]) && TR_VOWELS.has(word[i + 1])) {
      hasAdjacentVowels = true;
      break;
    }
  }
  return {
    word,
    vowelCount: vowels.length,
    uniqueVowelCount: new Set(vowels).size,
    vowels,
    hasAdjacentVowels,
  };
}

export function evaluateGuess(secret: string, guess: string): TileColor[] {
  const length = secret.length;
  const result: TileColor[] = Array(length).fill('gray');
  const secretCounts: Record<string, number> = {};

  for (const ch of secret) {
    secretCounts[ch] = (secretCounts[ch] || 0) + 1;
  }

  for (let i = 0; i < length; i++) {
    if (guess[i] === secret[i]) {
      result[i] = 'green';
      secretCounts[guess[i]] -= 1;
    }
  }

  for (let i = 0; i < length; i++) {
    if (result[i] === 'gray') {
      const ch = guess[i];
      if ((secretCounts[ch] || 0) > 0) {
        result[i] = 'yellow';
        secretCounts[ch] -= 1;
      }
    }
  }

  return result;
}

export class WordEngine {
  private dailyWordsByLen: Map<number, Set<string>> = new Map();
  private dailyWordsByLenAndFirst: Map<string, string[]> = new Map();
  private allTdkByLen: Map<number, Set<string>> = new Map();
  private customExcluded: Set<string> = new Set();
  public strictDailyGuessValidation: boolean = false;

  private openerMatrix: Record<string, Record<string, MatrixEntry>> = {};
  private vowelMatrix: Record<string, Record<string, VowelMatrixItem[]>> = {};
  public isLoaded: boolean = false;

  constructor() {
    try {
      const savedEx = localStorage.getItem(CUSTOM_EXCLUDED_KEY);
      if (savedEx) {
        this.customExcluded = new Set(JSON.parse(savedEx));
      }
      const savedStrict = localStorage.getItem(STRICT_CORPUS_ONLY_KEY);
      if (savedStrict !== null) {
        this.strictDailyGuessValidation = savedStrict === 'true';
      }
    } catch {
      // Ignore storage errors
    }
  }

  public toggleStrictDailyValidation(): boolean {
    this.strictDailyGuessValidation = !this.strictDailyGuessValidation;
    localStorage.setItem(STRICT_CORPUS_ONLY_KEY, String(this.strictDailyGuessValidation));
    return this.strictDailyGuessValidation;
  }

  public toggleWordExclusion(word: string): boolean {
    const norm = normalizeTr(word);
    if (this.customExcluded.has(norm)) {
      this.customExcluded.delete(norm);
    } else {
      this.customExcluded.add(norm);
    }
    try {
      localStorage.setItem(
        CUSTOM_EXCLUDED_KEY,
        JSON.stringify(Array.from(this.customExcluded))
      );
    } catch {
      // Ignore
    }
    return this.customExcluded.has(norm);
  }

  public isWordExcluded(word: string): boolean {
    return this.customExcluded.has(normalizeTr(word));
  }

  public async init(): Promise<void> {
    if (this.isLoaded) return;
    try {
      const res = await fetch('/lingo_data.json');
      const data: LingoDataPayload = await res.json();
      this.openerMatrix = data.openerMatrix || {};
      this.vowelMatrix = data.vowelMatrix || {};

      for (const [lenStr, wordList] of Object.entries(data.wordsByLen)) {
        const len = Number(lenStr);
        const set = new Set<string>(wordList);
        this.dailyWordsByLen.set(len, set);
        for (const w of wordList) {
          const key = `${len}_${w[0]}`;
          const arr = this.dailyWordsByLenAndFirst.get(key);
          if (arr) {
            arr.push(w);
          } else {
            this.dailyWordsByLenAndFirst.set(key, [w]);
          }
        }
      }

      const fullSource = data.allTdkByLen || data.wordsByLen;
      for (const [lenStr, wordList] of Object.entries(fullSource)) {
        const len = Number(lenStr);
        this.allTdkByLen.set(len, new Set<string>(wordList));
      }

      this.isLoaded = true;
    } catch (err) {
      console.error('Sözlük verisi yüklenemedi:', err);
    }
  }

  public getCorpusStats(length: number) {
    const dailySet = this.dailyWordsByLen.get(length) || new Set<string>();
    const allSet = this.allTdkByLen.get(length) || dailySet;
    let activeDailyCount = 0;
    for (const w of dailySet) {
      if (!this.customExcluded.has(w)) activeDailyCount++;
    }
    return {
      activeDailyCount,
      rawTdkCount: allSet.size,
      filteredRareCount: Math.max(0, allSet.size - activeDailyCount),
    };
  }

  public getCorpusWordsForReview(length: number, firstLetter: string) {
    const dailyList = (
      this.dailyWordsByLenAndFirst.get(`${length}_${firstLetter}`) || []
    ).filter((w) => !this.customExcluded.has(w));

    const allSet = this.allTdkByLen.get(length) || new Set<string>();
    const dailySet = this.dailyWordsByLen.get(length) || new Set<string>();
    const rareFilteredList: string[] = [];
    for (const w of allSet) {
      if (w[0] === firstLetter && (!dailySet.has(w) || this.customExcluded.has(w))) {
        rareFilteredList.push(w);
      }
    }
    return {
      activeDailyWords: dailyList.sort(compareTrWords),
      excludedRareWords: rareFilteredList.sort(compareTrWords),
    };
  }

  public getDictionaryWordsByLengthAndLetter(length: number, firstLetter: string): {
    allWords: string[];
    dailyWords: string[];
    dailySet: Set<string>;
  } {
    const allSet = this.allTdkByLen.get(length) || this.dailyWordsByLen.get(length) || new Set<string>();
    const dailySet = this.dailyWordsByLen.get(length) || new Set<string>();
    const allWords: string[] = [];
    const dailyWords: string[] = [];

    const combined = new Set<string>([...allSet, ...dailySet]);
    for (const w of combined) {
      if (w[0] === firstLetter && !this.customExcluded.has(w)) {
        allWords.push(w);
        if (dailySet.has(w)) {
          dailyWords.push(w);
        }
      }
    }

    allWords.sort(compareTrWords);
    dailyWords.sort(compareTrWords);

    return {
      allWords,
      dailyWords,
      dailySet,
    };
  }

  public isInDictionary(word: string): boolean {
    const norm = normalizeTr(word);
    if (this.customExcluded.has(norm)) return false;
    if (this.strictDailyGuessValidation) {
      const dailySet = this.dailyWordsByLen.get(norm.length);
      return dailySet ? dailySet.has(norm) : false;
    }
    const allSet = this.allTdkByLen.get(norm.length) || this.dailyWordsByLen.get(norm.length);
    return allSet ? allSet.has(norm) : false;
  }

  public searchDictionaryWords(
    query: string,
    targetLen?: number,
    limit: number = 60
  ): { word: string; isDaily: boolean; length: number; firstLetter: string }[] {
    const normQuery = normalizeTr(query).replace(/[^A-ZÇĞİÖŞÜ]/g, '');
    if (!normQuery) return [];

    const results: {
      word: string;
      isDaily: boolean;
      length: number;
      firstLetter: string;
      exact: boolean;
      startsWith: boolean;
    }[] = [];

    const lengths = targetLen ? [targetLen] : [4, 5, 6, 7];
    for (const len of lengths) {
      const allSet =
        this.allTdkByLen.get(len) ||
        this.dailyWordsByLen.get(len) ||
        new Set<string>();
      const dailySet = this.dailyWordsByLen.get(len) || new Set<string>();
      const combined = new Set<string>([...allSet, ...dailySet]);

      for (const w of combined) {
        if (this.customExcluded.has(w)) continue;
        if (w.includes(normQuery)) {
          results.push({
            word: w,
            isDaily: dailySet.has(w),
            length: w.length,
            firstLetter: w[0] || '',
            exact: w === normQuery,
            startsWith: w.startsWith(normQuery),
          });
        }
      }
    }

    results.sort((a, b) => {
      if (a.exact !== b.exact) return a.exact ? -1 : 1;
      if (a.startsWith !== b.startsWith) return a.startsWith ? -1 : 1;
      if (a.isDaily !== b.isDaily) return a.isDaily ? -1 : 1;
      if (a.length !== b.length) return a.length - b.length;
      return compareTrWords(a.word, b.word);
    });

    return results.slice(0, limit).map(({ word, isDaily, length, firstLetter }) => ({
      word,
      isDaily,
      length,
      firstLetter,
    }));
  }

  public pickRandomWord(length: number, firstLetter?: string, exclude?: Set<string>): string {
    let pool: string[] = [];
    if (firstLetter && firstLetter !== 'ALL') {
      pool = (this.dailyWordsByLenAndFirst.get(`${length}_${firstLetter}`) || []).filter(
        (w) => !this.customExcluded.has(w)
      );
    } else {
      const set = this.dailyWordsByLen.get(length);
      pool = set ? Array.from(set).filter((w) => !this.customExcluded.has(w)) : [];
    }

    if (exclude && exclude.size > 0) {
      const filtered = pool.filter((w) => !exclude.has(w));
      if (filtered.length > 0) {
        pool = filtered;
      }
    }

    if (pool.length === 0) {
      return 'KALEM'.slice(0, length).padEnd(length, 'A');
    }
    const idx = Math.floor(Math.random() * pool.length);
    return pool[idx];
  }

  public getMatrixForLength(length: number): Record<string, MatrixEntry> {
    return this.openerMatrix[String(length)] || {};
  }

  public getMatrixEntry(length: number, firstLetter: string): MatrixEntry | null {
    return this.openerMatrix[String(length)]?.[firstLetter] || null;
  }

  public getVowelMatrixForLength(length: number): Record<string, VowelMatrixItem[]> {
    return this.vowelMatrix[String(length)] || {};
  }

  public getVowelOpeners(length: number, firstLetter: string): VowelMatrixItem[] {
    return this.vowelMatrix[String(length)]?.[firstLetter] || [];
  }

  public evaluateCustomCombo(length: number, firstLetter: string, words: string[]) {
    const normalizedWords = words.map((w) => normalizeTr(w)).filter(Boolean);
    const validations = normalizedWords.map((w) => ({
      word: w,
      validLength: w.length === length,
      validFirst: w[0] === firstLetter,
      inDict: this.isInDictionary(w),
    }));

    const allValid =
      normalizedWords.length === 3 &&
      new Set(normalizedWords).size === 3 &&
      validations.every((v) => v.validLength && v.validFirst && v.inDict);

    const remChars: string[] = [];
    for (const w of normalizedWords) {
      for (const ch of w.slice(1)) {
        if (ch !== firstLetter) {
          remChars.push(ch);
        }
      }
    }
    const uniqueCovered = Array.from(new Set(remChars)).sort();
    const counts: Record<string, number> = {};
    for (const ch of normalizedWords.flatMap((w) => w.slice(1).split(''))) {
      counts[ch] = (counts[ch] || 0) + 1;
    }
    const overlaps = Object.entries(counts)
      .filter(([ch, c]) => c > 1 || ch === firstLetter)
      .map(([ch]) => ch);

    const optimal = this.getMatrixEntry(length, firstLetter);

    return {
      allValid,
      validations,
      uniqueCount: uniqueCovered.length,
      maxPossible: 3 * (length - 1),
      uniqueCovered,
      overlaps,
      optimal,
    };
  }

  public getCoachAdvice(
    length: number,
    firstChar: string,
    guessHistory: GuessRecord[]
  ): CoachAdvice {
    const entry = this.getMatrixEntry(length, firstChar);
    const top3Openers = entry?.words || [];
    const vowelOpeners = this.getVowelOpeners(length, firstChar);

    let candidates = (
      this.dailyWordsByLenAndFirst.get(`${length}_${firstChar}`) || []
    ).filter((w) => !this.customExcluded.has(w));

    const validGuesses = guessHistory.filter(
      (g) => !g.isInvalid && !g.word.includes('-') && !g.word.includes('!') && g.word.length === length
    );

    for (const g of validGuesses) {
      candidates = candidates.filter((cand) => {
        const evalColors = evaluateGuess(cand, g.word);
        return evalColors.every((c, i) => c === g.colors[i]);
      });
    }

    const usedWords = new Set(validGuesses.map((g) => g.word));
    const recommendedNextOpener = top3Openers.find((w) => !usedWords.has(w)) || null;

    let bestNextMoves: string[] = [];
    if (validGuesses.length === 0) {
      bestNextMoves = top3Openers;
    } else if (candidates.length <= 4) {
      bestNextMoves = candidates;
    } else {
      const charFreq: Record<string, number> = {};
      for (const c of candidates) {
        for (const ch of new Set(c.slice(1))) {
          charFreq[ch] = (charFreq[ch] || 0) + 1;
        }
      }
      const scored = candidates.map((w) => {
        const uniq = new Set(w.slice(1));
        let score = 0;
        for (const ch of uniq) {
          score += charFreq[ch] || 0;
        }
        return { w, score: score * (new Set(w).size / length) };
      });
      scored.sort((a, b) => b.score - a.score);
      bestNextMoves = scored.slice(0, 5).map((x) => x.w);
    }

    // Also compute vowel-prioritized next moves from remaining candidates
    const vowelScored = candidates
      .map((w) => extractVowelInfo(w))
      .sort(
        (a, b) =>
          b.vowelCount - a.vowelCount ||
          b.uniqueVowelCount - a.uniqueVowelCount ||
          (b.hasAdjacentVowels ? 1 : 0) - (a.hasAdjacentVowels ? 1 : 0)
      )
      .slice(0, 4);

    return {
      length,
      firstLetter: firstChar,
      top3Openers,
      vowelOpeners,
      openerCoverage: {
        uniqueLetters: entry?.unique_letters || 0,
        maxPossible: entry?.max_possible || 3 * (length - 1),
        lettersCovered: entry?.letters_covered || [],
      },
      remainingCount: candidates.length,
      sampleCandidates: candidates.slice(0, 10),
      bestNextMoves,
      vowelNextMoves: vowelScored,
      recommendedNextOpener,
    };
  }
}

export const wordEngine = new WordEngine();
