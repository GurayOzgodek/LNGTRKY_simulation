export interface WordLogEntry {
  id: string;
  playerName: string;
  gameMode: 'competition' | 'training';
  stage: number;
  wordType: 'normal' | 'puzzle' | 'final';
  wordLength: number;
  firstLetter: string;
  secretWord: string;
  solved: boolean;
  attemptsUsed: number;
  invalidWordPenalty: boolean;
  invalidReason?: string;
  timeSpentSec: number;
  moneyEarned: number;
  createdAt: string;
}

const LOGS_STORAGE_KEY = 'lingo_tr_word_logs_v2';
const LEARNED_MATRIX_KEY = 'lingo_tr_learned_matrix_v2';
const SAVED_USERNAME_KEY = 'lingo_tr_saved_username_v1';
const SAVED_SEAT_KEY = 'lingo_tr_saved_seat_v1';
const KNOWN_USERNAMES_KEY = 'lingo_tr_known_usernames_v1';

export function getSavedUsername(): string {
  try {
    return localStorage.getItem(SAVED_USERNAME_KEY) || '';
  } catch {
    return '';
  }
}

export function saveDeviceUsername(name: string): void {
  const clean = name.trim();
  if (!clean) return;
  try {
    localStorage.setItem(SAVED_USERNAME_KEY, clean);
    const known = getKnownUsernames();
    if (!known.some((u) => u.toLowerCase() === clean.toLowerCase())) {
      known.push(clean);
      localStorage.setItem(KNOWN_USERNAMES_KEY, JSON.stringify(known));
    }
  } catch {
    // Ignore storage errors
  }
}

export function getSavedSeat(): 1 | 2 {
  try {
    const val = localStorage.getItem(SAVED_SEAT_KEY);
    return val === '2' ? 2 : 1;
  } catch {
    return 1;
  }
}

export function saveDeviceSeat(seat: 1 | 2): void {
  try {
    localStorage.setItem(SAVED_SEAT_KEY, String(seat));
  } catch {
    // Ignore
  }
}

const SAVED_MATCH_TYPE_KEY = 'lingo_tr_saved_match_type_v1';

export function getSavedMatchType(): 'solo' | 'duo' | null {
  try {
    const val = localStorage.getItem(SAVED_MATCH_TYPE_KEY);
    return val === 'solo' || val === 'duo' ? val : null;
  } catch {
    return null;
  }
}

export function saveDeviceMatchType(mode: 'solo' | 'duo'): void {
  try {
    localStorage.setItem(SAVED_MATCH_TYPE_KEY, mode);
  } catch {
    // Ignore
  }
}

export function getKnownUsernames(): string[] {
  const set = new Map<string, string>();
  try {
    const savedCurrent = getSavedUsername();
    if (savedCurrent) {
      set.set(savedCurrent.toLowerCase(), savedCurrent);
    }
    const rawKnown = localStorage.getItem(KNOWN_USERNAMES_KEY);
    if (rawKnown) {
      const arr: string[] = JSON.parse(rawKnown);
      for (const u of arr) {
        if (u && u.trim()) {
          set.set(u.trim().toLowerCase(), u.trim());
        }
      }
    }
  } catch {
    // Ignore
  }
  for (const log of getWordLogs()) {
    if (log.playerName && log.playerName.trim()) {
      const clean = log.playerName.trim();
      if (!set.has(clean.toLowerCase())) {
        set.set(clean.toLowerCase(), clean);
      }
    }
  }
  return Array.from(set.values());
}

export function getWordLogs(): WordLogEntry[] {
  try {
    const raw = localStorage.getItem(LOGS_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function mergeServerWordLogs(incomingLogs: WordLogEntry[]): void {
  if (!incomingLogs || incomingLogs.length === 0) return;
  const current = getWordLogs();
  const byId = new Map<string, WordLogEntry>();
  for (const item of current) {
    byId.set(item.id, item);
  }
  for (const inc of incomingLogs) {
    if (inc && inc.id && !byId.has(inc.id)) {
      byId.set(inc.id, inc);
    }
  }
  const merged = Array.from(byId.values())
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 1500);
  try {
    localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore quota errors
  }
}

export function logWordPerformance(
  entry: Omit<WordLogEntry, 'id' | 'createdAt'>
): WordLogEntry {
  const logs = getWordLogs();
  const fullEntry: WordLogEntry = {
    ...entry,
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timeSpentSec: Math.round(entry.timeSpentSec * 10) / 10,
    createdAt: new Date().toISOString(),
  };
  logs.unshift(fullEntry);
  const trimmed = logs.slice(0, 1500);
  try {
    localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore quota errors
  }
  return fullEntry;
}

export async function clearWordLogs(targetPlayerName?: string): Promise<void> {
  try {
    if (targetPlayerName && targetPlayerName !== 'ALL') {
      const remaining = getWordLogs().filter(
        (l) => l.playerName.toLowerCase() !== targetPlayerName.toLowerCase()
      );
      localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(remaining));
    } else {
      localStorage.removeItem(LOGS_STORAGE_KEY);
    }
    await fetch('/api/stats/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerName: targetPlayerName || 'ALL' }),
    });
  } catch {
    // Ignore network errors
  }
}

export function getUsersWithLogs(): {
  playerName: string;
  count: number;
  solved: number;
  lastActive: string;
}[] {
  const map = new Map<
    string,
    { playerName: string; count: number; solved: number; lastActive: string }
  >();
  for (const log of getWordLogs()) {
    const rawName = (log.playerName || 'Oyuncu').trim();
    if (!rawName) continue;
    const key = rawName.toLowerCase();
    const cur = map.get(key) || {
      playerName: rawName,
      count: 0,
      solved: 0,
      lastActive: log.createdAt || '',
    };
    cur.count += 1;
    if (log.solved) cur.solved += 1;
    if (log.createdAt && (!cur.lastActive || log.createdAt > cur.lastActive)) {
      cur.lastActive = log.createdAt;
    }
    map.set(key, cur);
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count);
}

export async function deleteWordLogsForUsers(
  usernames: string[],
  all: boolean = false
): Promise<void> {
  try {
    if (all) {
      localStorage.removeItem(LOGS_STORAGE_KEY);
      await fetch('/api/stats/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      });
      return;
    }

    if (!usernames || usernames.length === 0) return;
    const lowerSet = new Set(usernames.map((u) => u.trim().toLowerCase()));
    const remaining = getWordLogs().filter(
      (l) => !lowerSet.has((l.playerName || '').trim().toLowerCase())
    );
    localStorage.setItem(LOGS_STORAGE_KEY, JSON.stringify(remaining));

    // Also remove from known usernames if no logs remain and not current saved user
    const currentDevice = getSavedUsername().toLowerCase();
    const known = getKnownUsernames().filter((u) => {
      if (u.toLowerCase() === currentDevice) return true;
      return !lowerSet.has(u.toLowerCase());
    });
    localStorage.setItem(KNOWN_USERNAMES_KEY, JSON.stringify(known));

    await fetch('/api/stats/clear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playerNames: usernames }),
    });
  } catch {
    // Ignore network errors
  }
}

const FAVORITE_WORDS_KEY = 'lingo_tr_favorite_words_v1';

function normalizeFavoriteWord(raw: string): string {
  const trUpperMap: Record<string, string> = {
    i: 'İ',
    ı: 'I',
    ğ: 'Ğ',
    ü: 'Ü',
    ş: 'Ş',
    ö: 'Ö',
    ç: 'Ç',
    â: 'A',
    î: 'İ',
    û: 'U',
  };
  return raw
    .trim()
    .split('')
    .map((ch) => trUpperMap[ch] || ch.toUpperCase())
    .join('')
    .replace(/[^A-ZÇĞİÖŞÜ]/g, '');
}

export function getFavoriteWords(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_WORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .map((w) => (typeof w === 'string' ? normalizeFavoriteWord(w) : ''))
          .filter((w) => w.length >= 2)
      )
    );
  } catch {
    return [];
  }
}

export function toggleFavoriteWord(word: string): string[] {
  const clean = normalizeFavoriteWord(word);
  if (clean.length < 2) return getFavoriteWords();
  const current = new Set(getFavoriteWords());
  if (current.has(clean)) {
    current.delete(clean);
  } else {
    current.add(clean);
  }
  const next = Array.from(current);
  try {
    localStorage.setItem(FAVORITE_WORDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function addFavoriteWord(word: string): string[] {
  const clean = normalizeFavoriteWord(word);
  if (clean.length < 2) return getFavoriteWords();
  const current = new Set(getFavoriteWords());
  current.add(clean);
  const next = Array.from(current);
  try {
    localStorage.setItem(FAVORITE_WORDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function removeFavoriteWord(word: string): string[] {
  const clean = normalizeFavoriteWord(word);
  const current = new Set(getFavoriteWords());
  current.delete(clean);
  const next = Array.from(current);
  try {
    localStorage.setItem(FAVORITE_WORDS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function getLearnedMatrixKeys(): Set<string> {
  try {
    const raw = localStorage.getItem(LEARNED_MATRIX_KEY);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw));
  } catch {
    return new Set();
  }
}

export function toggleLearnedMatrixKey(
  length: number,
  letter: string
): Set<string> {
  const current = getLearnedMatrixKeys();
  const key = `${length}_${letter}`;
  if (current.has(key)) {
    current.delete(key);
  } else {
    current.add(key);
  }
  localStorage.setItem(LEARNED_MATRIX_KEY, JSON.stringify(Array.from(current)));
  return current;
}

export function computePlayerStats(
  filterMode: 'all' | 'competition' | 'training' = 'all',
  targetPlayerName: string = 'ALL'
) {
  const allLogs = getWordLogs();
  const modeFiltered =
    filterMode === 'all'
      ? allLogs
      : allLogs.filter((l) => l.gameMode === filterMode);

  // Compute per-player leaderboard across all known usernames
  const playerMap = new Map<
    string,
    {
      playerName: string;
      played: number;
      solved: number;
      money: number;
      invalidCount: number;
    }
  >();
  for (const u of getKnownUsernames()) {
    playerMap.set(u.toLowerCase(), {
      playerName: u,
      played: 0,
      solved: 0,
      money: 0,
      invalidCount: 0,
    });
  }
  for (const l of modeFiltered) {
    const key = (l.playerName || 'Oyuncu').trim().toLowerCase();
    const cur = playerMap.get(key) || {
      playerName: (l.playerName || 'Oyuncu').trim(),
      played: 0,
      solved: 0,
      money: 0,
      invalidCount: 0,
    };
    cur.played += 1;
    if (l.solved) cur.solved += 1;
    cur.money += l.moneyEarned;
    if (l.invalidWordPenalty) cur.invalidCount += 1;
    playerMap.set(key, cur);
  }

  const playerSummaries = Array.from(playerMap.values())
    .map((p) => ({
      ...p,
      winRate: p.played > 0 ? Math.round((p.solved / p.played) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.solved - a.solved || b.money - a.money);

  const logs =
    targetPlayerName && targetPlayerName !== 'ALL'
      ? modeFiltered.filter(
          (l) =>
            (l.playerName || '').trim().toLowerCase() ===
            targetPlayerName.trim().toLowerCase()
        )
      : modeFiltered;

  const totalWords = logs.length;
  const totalSolved = logs.filter((l) => l.solved).length;
  const solvedLogs = logs.filter((l) => l.solved);
  const avgAttempts =
    solvedLogs.length > 0
      ? Math.round(
          (solvedLogs.reduce((acc, l) => acc + l.attemptsUsed, 0) /
            solvedLogs.length) *
            100
        ) / 100
      : 0;
  const avgTime =
    totalWords > 0
      ? Math.round(
          (logs.reduce((acc, l) => acc + l.timeSpentSec, 0) / totalWords) * 10
        ) / 10
      : 0;
  const invalidPenalties = logs.filter((l) => l.invalidWordPenalty).length;
  const totalMoney = logs.reduce((acc, l) => acc + l.moneyEarned, 0);

  // Group by stage
  const stageMap = new Map<
    number,
    {
      stage: number;
      played: number;
      solved: number;
      attemptsSum: number;
      money: number;
    }
  >();
  for (const l of logs) {
    const cur = stageMap.get(l.stage) || {
      stage: l.stage,
      played: 0,
      solved: 0,
      attemptsSum: 0,
      money: 0,
    };
    cur.played += 1;
    if (l.solved) {
      cur.solved += 1;
      cur.attemptsSum += l.attemptsUsed;
    }
    cur.money += l.moneyEarned;
    stageMap.set(l.stage, cur);
  }
  const byStage = Array.from(stageMap.values())
    .sort((a, b) => a.stage - b.stage)
    .map((s) => ({
      stage: s.stage,
      played: s.played,
      solved: s.solved,
      winRate:
        s.played > 0 ? Math.round((s.solved / s.played) * 1000) / 10 : 0,
      avgAttempts:
        s.solved > 0
          ? Math.round((s.attemptsSum / s.solved) * 100) / 100
          : 0,
      money: s.money,
    }));

  // Group by length
  const lenMap = new Map<
    number,
    {
      wordLength: number;
      played: number;
      solved: number;
      timeSum: number;
      invalidCount: number;
    }
  >();
  for (const l of logs) {
    const cur = lenMap.get(l.wordLength) || {
      wordLength: l.wordLength,
      played: 0,
      solved: 0,
      timeSum: 0,
      invalidCount: 0,
    };
    cur.played += 1;
    if (l.solved) cur.solved += 1;
    cur.timeSum += l.timeSpentSec;
    if (l.invalidWordPenalty) cur.invalidCount += 1;
    lenMap.set(l.wordLength, cur);
  }
  const byLength = Array.from(lenMap.values())
    .sort((a, b) => a.wordLength - b.wordLength)
    .map((x) => ({
      wordLength: x.wordLength,
      played: x.played,
      solved: x.solved,
      winRate:
        x.played > 0 ? Math.round((x.solved / x.played) * 1000) / 10 : 0,
      avgTime:
        x.played > 0 ? Math.round((x.timeSum / x.played) * 10) / 10 : 0,
      invalidCount: x.invalidCount,
    }));

  // Weakest starting letters
  const letterMap = new Map<
    string,
    { firstLetter: string; played: number; solved: number }
  >();
  for (const l of logs) {
    if (l.wordType !== 'puzzle') {
      const cur = letterMap.get(l.firstLetter) || {
        firstLetter: l.firstLetter,
        played: 0,
        solved: 0,
      };
      cur.played += 1;
      if (l.solved) cur.solved += 1;
      letterMap.set(l.firstLetter, cur);
    }
  }
  const weakLetters = Array.from(letterMap.values())
    .map((x) => ({
      ...x,
      winRate:
        x.played > 0 ? Math.round((x.solved / x.played) * 1000) / 10 : 0,
    }))
    .sort((a, b) => a.winRate - b.winRate || b.played - a.played)
    .slice(0, 8);

  // Attempt Distribution (1, 2, 3, 4, 5, failed)
  const attemptCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, failed: 0 };
  for (const l of logs) {
    if (!l.solved) {
      attemptCounts.failed += 1;
    } else if (l.attemptsUsed >= 1 && l.attemptsUsed <= 5) {
      attemptCounts[l.attemptsUsed as 1 | 2 | 3 | 4 | 5] += 1;
    } else {
      attemptCounts[5] += 1;
    }
  }
  const attemptDistribution = [
    {
      attempts: '1. Tahmin',
      count: attemptCounts[1],
      pct: totalWords > 0 ? Math.round((attemptCounts[1] / totalWords) * 100) : 0,
      color: 'bg-emerald-500',
    },
    {
      attempts: '2. Tahmin',
      count: attemptCounts[2],
      pct: totalWords > 0 ? Math.round((attemptCounts[2] / totalWords) * 100) : 0,
      color: 'bg-teal-500',
    },
    {
      attempts: '3. Tahmin',
      count: attemptCounts[3],
      pct: totalWords > 0 ? Math.round((attemptCounts[3] / totalWords) * 100) : 0,
      color: 'bg-amber-500',
    },
    {
      attempts: '4. Tahmin',
      count: attemptCounts[4],
      pct: totalWords > 0 ? Math.round((attemptCounts[4] / totalWords) * 100) : 0,
      color: 'bg-orange-500',
    },
    {
      attempts: '5. Tahmin',
      count: attemptCounts[5],
      pct: totalWords > 0 ? Math.round((attemptCounts[5] / totalWords) * 100) : 0,
      color: 'bg-rose-500',
    },
    {
      attempts: 'Kaçırılan',
      count: attemptCounts.failed,
      pct: totalWords > 0 ? Math.round((attemptCounts.failed / totalWords) * 100) : 0,
      color: 'bg-red-600',
    },
  ];

  // 29 Turkish Letters Heatmap
  const ALL_TR_LETTERS = [
    'A', 'B', 'C', 'Ç', 'D', 'E', 'F', 'G', 'Ğ', 'H', 'I', 'İ', 'J', 'K',
    'L', 'M', 'N', 'O', 'Ö', 'P', 'R', 'S', 'Ş', 'T', 'U', 'Ü', 'V', 'Y', 'Z'
  ];
  const letterHeatmap = ALL_TR_LETTERS.map((char) => {
    const item = letterMap.get(char);
    if (!item || item.played === 0) {
      return {
        letter: char,
        played: 0,
        solved: 0,
        winRate: 0,
        status: 'unplayed' as const,
      };
    }
    const winRate = Math.round((item.solved / item.played) * 1000) / 10;
    const status =
      winRate >= 75
        ? ('mastered' as const)
        : winRate >= 50
        ? ('good' as const)
        : ('poor' as const);
    return {
      letter: char,
      played: item.played,
      solved: item.solved,
      winRate,
      status,
    };
  });

  // Calculate streaks (from chronological order)
  let bestStreak = 0;
  let curRunningStreak = 0;
  const chronoLogs = [...logs].reverse();
  for (const l of chronoLogs) {
    if (l.solved) {
      curRunningStreak += 1;
      if (curRunningStreak > bestStreak) bestStreak = curRunningStreak;
    } else {
      curRunningStreak = 0;
    }
  }
  const currentStreak = curRunningStreak;

  return {
    summary: {
      totalWords,
      totalSolved,
      winRate:
        totalWords > 0
          ? Math.round((totalSolved / totalWords) * 1000) / 10
          : 0,
      avgAttempts,
      avgTime,
      invalidPenalties,
      totalMoney,
      bestStreak,
      currentStreak,
    },
    playerSummaries,
    byStage,
    byLength,
    weakLetters,
    attemptDistribution,
    letterHeatmap,
    recentLogs: logs.slice(0, 40),
  };
}
