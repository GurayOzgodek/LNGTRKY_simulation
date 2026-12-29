import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type TileColor = 'green' | 'yellow' | 'gray' | 'red';

interface GuessRecord {
  word: string;
  colors: TileColor[];
  by: number;
  playerName?: string;
  isInvalid?: boolean;
  invalidReason?: string;
}

interface WordLogEntry {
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

interface StageConfig {
  stepIdx: number;
  stage: number;
  mode: 'coop' | 'versus' | 'final';
  type: 'normal' | 'final';
  len: number;
  count: number;
  baseVal: number;
  dropWrong?: number;
  firstBonus?: number;
  desc: string;
  shortLabel: string;
}

const STAGE_SEQUENCE: StageConfig[] = [
  {
    stepIdx: 0,
    stage: 1,
    mode: 'coop',
    type: 'normal',
    len: 4,
    count: 3,
    baseVal: 1000,
    desc: '1. Etap: 4 Harfli Kelimeler (Ortak Masa)',
    shortLabel: '1. Etap (4 Harf)',
  },
  {
    stepIdx: 1,
    stage: 2,
    mode: 'coop',
    type: 'normal',
    len: 5,
    count: 3,
    baseVal: 2000,
    firstBonus: 1000,
    desc: '2. Etap: 5 Harfli Kelimeler (Ortak Masa)',
    shortLabel: '2. Etap (5 Harf)',
  },
  {
    stepIdx: 2,
    stage: 3,
    mode: 'versus',
    type: 'normal',
    len: 5,
    count: 4,
    baseVal: 3000,
    dropWrong: 500,
    desc: '3. Etap Düello: 5 Harfli Kelimeler (1v1 Ayrı Kasa)',
    shortLabel: '3. Etap (5 Harf)',
  },
  {
    stepIdx: 3,
    stage: 3,
    mode: 'versus',
    type: 'normal',
    len: 6,
    count: 4,
    baseVal: 3000,
    dropWrong: 500,
    desc: '3. Etap Düello: 6 Harfli Kelimeler (1v1 Ayrı Kasa)',
    shortLabel: '3. Etap (6 Harf)',
  },
  {
    stepIdx: 4,
    stage: 4,
    mode: 'final',
    type: 'final',
    len: 4,
    count: 1,
    baseVal: 0,
    desc: '4. Etap: Büyük Final (120 Saniye · Ortak Masa)',
    shortLabel: '4. Etap Final',
  },
];

function normalizeTr(text: string): string {
  const trimmed = text.trim();
  const hatMap: Record<string, string> = {
    'â': 'a',
    'Â': 'A',
    'î': 'i',
    'Î': 'İ',
    'û': 'u',
    'Û': 'U',
  };
  let replaced = trimmed;
  for (const [k, v] of Object.entries(hatMap)) {
    replaced = replaced.split(k).join(v);
  }
  const trUpperMap: Record<string, string> = {
    i: 'İ',
    ı: 'I',
    ğ: 'Ğ',
    ü: 'Ü',
    ş: 'Ş',
    ö: 'Ö',
    ç: 'Ç',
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

function evaluateGuess(secret: string, guess: string): TileColor[] {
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

// Load Dictionary & Daily Corpus on Server
const dailyWordsByLen = new Map<number, string[]>();
const allTdkByLen = new Map<number, Set<string>>();

function loadServerDictionary() {
  try {
    const jsonPath = path.join(__dirname, 'public', 'lingo_data.json');
    const raw = fs.readFileSync(jsonPath, 'utf-8');
    const data = JSON.parse(raw);
    for (const [lenStr, words] of Object.entries(data.wordsByLen || {})) {
      const len = Number(lenStr);
      dailyWordsByLen.set(len, words as string[]);
    }
    const allSrc = data.allTdkByLen || data.wordsByLen || {};
    for (const [lenStr, words] of Object.entries(allSrc)) {
      const len = Number(lenStr);
      allTdkByLen.set(len, new Set(words as string[]));
    }
    console.log('Server dictionary loaded successfully.');
  } catch (err) {
    console.error('Failed to load server dictionary:', err);
  }
}

loadServerDictionary();

// Server-side persistent stats per username
const STATS_FILE_PATH = path.join(__dirname, 'server_stats.json');
let serverLogs: WordLogEntry[] = [];

function loadServerStats() {
  try {
    if (fs.existsSync(STATS_FILE_PATH)) {
      const raw = fs.readFileSync(STATS_FILE_PATH, 'utf-8');
      serverLogs = JSON.parse(raw);
    }
  } catch {
    serverLogs = [];
  }
}

function saveServerStats() {
  try {
    fs.writeFileSync(
      STATS_FILE_PATH,
      JSON.stringify(serverLogs.slice(0, 2000)),
      'utf-8'
    );
  } catch {
    // Ignore write errors
  }
}

loadServerStats();

function recordServerWordLog(
  entry: Omit<WordLogEntry, 'id' | 'createdAt'>
): WordLogEntry {
  const full: WordLogEntry = {
    ...entry,
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timeSpentSec: Math.round(entry.timeSpentSec * 10) / 10,
    createdAt: new Date().toISOString(),
  };
  serverLogs.unshift(full);
  if (serverLogs.length > 2000) {
    serverLogs = serverLogs.slice(0, 2000);
  }
  saveServerStats();
  return full;
}

const usedWords = new Set<string>();

function pickServerWord(length: number, firstLetter: string = 'ALL'): string {
  let pool = dailyWordsByLen.get(length) || [];
  if (firstLetter && firstLetter !== 'ALL') {
    pool = pool.filter((w) => w[0] === firstLetter);
  }
  const unused = pool.filter((w) => !usedWords.has(w));
  if (unused.length > 0) {
    pool = unused;
  }
  if (pool.length === 0) {
    return 'KALEM'.slice(0, length).padEnd(length, 'A');
  }
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  usedWords.add(chosen);
  return chosen;
}

function isServerValidWord(word: string): boolean {
  const norm = normalizeTr(word);
  const set = allTdkByLen.get(norm.length);
  return set ? set.has(norm) : false;
}

// Connected Players Registry
interface ConnectedPlayer {
  clientId: string;
  playerName: string;
  seat: 1 | 2;
  joined: boolean;
  ws: WebSocket;
}

const clients = new Map<string, ConnectedPlayer>();
const seatNames: { 1: string | null; 2: string | null } = {
  1: null,
  2: null,
};

// Authoritative Shared Table State
interface SharedTableState {
  playMode: 'competition' | 'training';
  matchType: 'solo' | 'duo';
  inLobby: boolean;
  seatReady: { 1: boolean; 2: boolean };
  compStepIdx: number;
  compWordInStep: number;
  compStage1Streak: number;
  teamBank: number;
  player1Bank: number;
  player2Bank: number;
  activeTurn: 1 | 2;
  starterPlayer: 1 | 2;
  duelStarter: 1 | 2;
  eliminatedSeats: (1 | 2)[];

  trainLen: number;
  trainLetter: string;
  trainTimerMode: number;
  trainStreak: number;
  trainSolvedCount: number;

  secretWord: string;
  wordLen: number;
  wordType: 'normal' | 'final';
  guesses: GuessRecord[];
  currentInput: string;
  typingPlayerName: string;
  maxAttempts: number;
  currentValue: number;
  turnTimeLeft: number;
  finalTimeLeft: number;
  finalBasePot: number;
  finalAwait7Decision: boolean;
  final7Active: boolean;

  isPaused: boolean;
  isStopped: boolean;
  gameOver: boolean;
  statusMessage: string;

  transition: {
    active: boolean;
    outcome: 'solved' | 'invalid_red' | 'failed';
    title: string;
    subtitle: string;
    secretWord: string;
    earnedMoney: number;
    countdown: number;
  };
}

let wordStartTime = Date.now();
let afterTransitionCallback: (() => void) | null = null;

const initialPicked = pickServerWord(4, 'ALL');

const tableState: SharedTableState = {
  playMode: 'competition',
  matchType: 'solo',
  inLobby: true,
  seatReady: { 1: false, 2: false },
  compStepIdx: 0,
  compWordInStep: 0,
  compStage1Streak: 0,
  teamBank: 0,
  player1Bank: 0,
  player2Bank: 0,
  activeTurn: 1,
  starterPlayer: 1,
  duelStarter: 1,
  eliminatedSeats: [],

  trainLen: 5,
  trainLetter: 'ALL',
  trainTimerMode: 0,
  trainStreak: 0,
  trainSolvedCount: 0,

  secretWord: initialPicked,
  wordLen: 4,
  wordType: 'normal',
  guesses: [],
  currentInput: initialPicked[0] || '',
  typingPlayerName: '',
  maxAttempts: 5,
  currentValue: 1000,
  turnTimeLeft: 10,
  finalTimeLeft: 120,
  finalBasePot: 0,
  finalAwait7Decision: false,
  final7Active: false,

  isPaused: false,
  isStopped: false,
  gameOver: false,
  statusMessage: 'Lobi: Yarışmaya başlamak için hazır olun.',

  transition: {
    active: false,
    outcome: 'solved',
    title: '',
    subtitle: '',
    secretWord: '',
    earnedMoney: 0,
    countdown: 3,
  },
};

function syncSeatOccupants() {
  for (const s of [1, 2] as const) {
    const joinedOnSeat = Array.from(clients.values()).filter(
      (c) => c.joined && c.seat === s && c.ws.readyState === WebSocket.OPEN
    );
    if (joinedOnSeat.length === 0) {
      seatNames[s] = null;
    } else if (!seatNames[s]) {
      seatNames[s] = joinedOnSeat[0].playerName;
    }
  }
}

function getSeatPlayerName(seat: 1 | 2): string {
  syncSeatOccupants();
  return seatNames[seat] || `${seat}. Oyuncu`;
}

function getActivePlayersList() {
  syncSeatOccupants();
  const list: { clientId: string; playerName: string; seat: 1 | 2 }[] = [];
  if (seatNames[1]) {
    list.push({
      clientId: 'seat_1',
      playerName: seatNames[1],
      seat: 1,
    });
  }
  if (seatNames[2]) {
    list.push({
      clientId: 'seat_2',
      playerName: seatNames[2],
      seat: 2,
    });
  }
  return list;
}

function broadcastTableState(extraLog?: WordLogEntry) {
  for (const [cid, client] of clients.entries()) {
    if (client.ws.readyState !== WebSocket.OPEN) {
      clients.delete(cid);
    }
  }
  const payload = JSON.stringify({
    type: 'table_state',
    state: tableState,
    players: getActivePlayersList(),
    newLog: extraLog || null,
  });
  for (const client of clients.values()) {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function setupCompetitionWord(
  overrideStepIdx?: number,
  overrideWordInStep?: number,
  overrideFinalLen?: number,
  keepCurrentTurn: boolean = false
) {
  const sIdx =
    overrideStepIdx !== undefined ? overrideStepIdx : tableState.compStepIdx;
  const wIdx =
    overrideWordInStep !== undefined
      ? overrideWordInStep
      : tableState.compWordInStep;

  tableState.transition.active = false;
  afterTransitionCallback = null;

  if (sIdx >= STAGE_SEQUENCE.length) {
    tableState.gameOver = true;
    tableState.statusMessage = `Yarışma tamamlandı! Toplam Kasa: ${tableState.teamBank.toLocaleString(
      'tr-TR'
    )} TL`;
    broadcastTableState();
    return;
  }

  const cfg = STAGE_SEQUENCE[sIdx];
  const targetLen = cfg.mode === 'final' ? overrideFinalLen || 4 : cfg.len;
  const picked = pickServerWord(targetLen, 'ALL');

  tableState.secretWord = picked;
  tableState.wordLen = targetLen;
  tableState.wordType = cfg.type;
  tableState.guesses = [];
  tableState.eliminatedSeats = [];
  tableState.currentInput = picked[0] || '';
  tableState.typingPlayerName = '';
  tableState.maxAttempts = 5;
  tableState.currentValue = cfg.baseVal;
  wordStartTime = Date.now();

  if (cfg.mode === 'versus') {
    if (tableState.matchType === 'solo') {
      tableState.activeTurn = 1;
    } else {
      if (sIdx === 2 && wIdx === 0) {
        // Düelloda ilk kelimede kasası düşük olan başlar (eşitlikte 1. koltuk)
        const starter: 1 | 2 =
          tableState.player1Bank < tableState.player2Bank
            ? 1
            : tableState.player2Bank < tableState.player1Bank
            ? 2
            : 1;
        tableState.duelStarter = starter;
        tableState.activeTurn = starter;
      } else {
        // Sonraki her kelimede başlama sırası diğer yarışmacıya geçer
        tableState.duelStarter = tableState.duelStarter === 1 ? 2 : 1;
        tableState.activeTurn = tableState.duelStarter;
      }
    }
    tableState.turnTimeLeft = 10;
  } else {
    tableState.activeTurn = 1;
    tableState.turnTimeLeft = 10;
  }

  if (cfg.mode === 'versus') {
    const duelQuestionNum = (sIdx === 3 ? 4 : 0) + wIdx + 1;
    if (tableState.matchType === 'solo') {
      tableState.statusMessage = `${cfg.desc} (Tek Kişilik) · Soru ${duelQuestionNum}/8 · 5 Tahmin Hakkı`;
    } else {
      const turnName = getSeatPlayerName(tableState.activeTurn);
      tableState.statusMessage = `${cfg.desc} · Soru ${duelQuestionNum}/8 · Sıra: ${turnName}`;
    }
  } else {
    tableState.statusMessage = `${cfg.desc} · Kelime ${wIdx + 1}/${
      cfg.count
    } · İlk harf: ${picked[0]}`;
  }
  broadcastTableState();
}

function setupTrainingWord(overrideLen?: number, overrideLetter?: string) {
  const targetLen =
    overrideLen !== undefined ? overrideLen : tableState.trainLen;
  const targetLetter =
    overrideLetter !== undefined ? overrideLetter : tableState.trainLetter;

  tableState.transition.active = false;
  afterTransitionCallback = null;

  const picked = pickServerWord(targetLen, targetLetter);
  tableState.secretWord = picked;
  tableState.wordLen = targetLen;
  tableState.wordType = 'normal';
  tableState.guesses = [];
  tableState.eliminatedSeats = [];
  tableState.currentInput = picked[0] || '';
  tableState.typingPlayerName = '';
  tableState.maxAttempts = 5;
  tableState.currentValue = targetLen * 500;
  tableState.turnTimeLeft =
    tableState.trainTimerMode > 0 ? tableState.trainTimerMode : 10;
  wordStartTime = Date.now();

  tableState.statusMessage = `Antrenman (${targetLen} Harf) · İlk harf: ${picked[0]}`;
  broadcastTableState();
}

function triggerServerTransition(
  outcome: 'solved' | 'invalid_red' | 'failed',
  title: string,
  subtitle: string,
  earnedMoney: number,
  onComplete: () => void,
  newLog?: WordLogEntry
) {
  afterTransitionCallback = onComplete;
  tableState.transition = {
    active: true,
    outcome,
    title,
    subtitle,
    secretWord: tableState.secretWord,
    earnedMoney,
    countdown: 3,
  };
  broadcastTableState(newLog);
}

function finishServerWord(
  solved: boolean,
  invalidPenalty: boolean,
  actorPlayerName: string,
  actorSeat: 1 | 2,
  invalidReason?: string,
  attemptsOverride?: number
) {
  const elapsedSec = (Date.now() - wordStartTime) / 1000;
  const attemptsUsed =
    attemptsOverride !== undefined
      ? attemptsOverride
      : tableState.guesses.length;

  // TRAINING MODE
  if (tableState.playMode === 'training') {
    const earned = solved ? tableState.currentValue : 0;
    const logEntry = recordServerWordLog({
      playerName: actorPlayerName,
      gameMode: 'training',
      stage: 0,
      wordType: tableState.wordType,
      wordLength: tableState.wordLen,
      firstLetter: tableState.secretWord[0] || '',
      secretWord: tableState.secretWord,
      solved,
      attemptsUsed,
      invalidWordPenalty: invalidPenalty,
      invalidReason,
      timeSpentSec: elapsedSec,
      moneyEarned: earned,
    });

    if (solved) {
      tableState.trainStreak += 1;
      tableState.trainSolvedCount += 1;
      triggerServerTransition(
        'solved',
        `DOĞRU BİLİNDİ! (${actorPlayerName})`,
        `${attemptsUsed}. tahminde doğru kelimeyi buldunuz.`,
        earned,
        () => setupTrainingWord(),
        logEntry
      );
    } else if (invalidPenalty) {
      tableState.trainStreak = 0;
      triggerServerTransition(
        'invalid_red',
        `KURAL İHLALİ (${actorPlayerName}): ${invalidReason?.toUpperCase()}!`,
        `Doğru Kelime: "${tableState.secretWord}" · Sözlükte olmayan veya boyu uyuşmayan cevap yazıldığı için sıradaki kelimeye geçiliyor.`,
        0,
        () => setupTrainingWord(),
        logEntry
      );
    } else {
      tableState.trainStreak = 0;
      triggerServerTransition(
        'failed',
        `KELİME BİLİNEMEDİ! · Doğru Cevap: ${tableState.secretWord}`,
        `Aranan kelime "${tableState.secretWord}" idi. Sıradaki kelimeye geçiliyor.`,
        0,
        () => setupTrainingWord(),
        logEntry
      );
    }
    return;
  }

  // COMPETITION MODE
  const cfg = STAGE_SEQUENCE[tableState.compStepIdx];
  if (!cfg) return;

  let earned = 0;
  let nextStepIdx = tableState.compStepIdx;
  let nextWordInStep = tableState.compWordInStep + 1;
  const nextFinalLen = tableState.wordLen;
  let nextStreak = tableState.compStage1Streak;

  // Stage 4 Grand Finale (Co-op Shared Bank)
  if (cfg.mode === 'final') {
    if (tableState.finalBasePot <= 0) {
      tableState.finalBasePot = Math.max(
        10000,
        tableState.player1Bank,
        tableState.player2Bank,
        tableState.teamBank
      );
    }

    if (solved) {
      if (tableState.wordLen === 4) {
        tableState.teamBank = Math.floor(tableState.finalBasePot / 2);
        earned = tableState.teamBank;
        const logEntry = recordServerWordLog({
          playerName: actorPlayerName,
          gameMode: 'competition',
          stage: 4,
          wordType: 'final',
          wordLength: 4,
          firstLetter: tableState.secretWord[0],
          secretWord: tableState.secretWord,
          solved: true,
          attemptsUsed,
          invalidWordPenalty: false,
          timeSpentSec: elapsedSec,
          moneyEarned: earned,
        });
        triggerServerTransition(
          'solved',
          `4 HARFLİ FİNAL KELİMESİ BİLİNDİ! (${actorPlayerName})`,
          `Kasa: ${tableState.teamBank.toLocaleString('tr-TR')} TL (1/2 Hedef Kasa)! Şimdi 5 harfli final kelimesine geçiliyor.`,
          earned,
          () => setupCompetitionWord(tableState.compStepIdx, 0, 5),
          logEntry
        );
        return;
      } else if (tableState.wordLen === 5) {
        const prev = tableState.teamBank;
        tableState.teamBank = tableState.finalBasePot;
        earned = tableState.teamBank - prev;
        const logEntry = recordServerWordLog({
          playerName: actorPlayerName,
          gameMode: 'competition',
          stage: 4,
          wordType: 'final',
          wordLength: 5,
          firstLetter: tableState.secretWord[0],
          secretWord: tableState.secretWord,
          solved: true,
          attemptsUsed,
          invalidWordPenalty: false,
          timeSpentSec: elapsedSec,
          moneyEarned: earned,
        });
        triggerServerTransition(
          'solved',
          `5 HARFLİ FİNAL KELİMESİ BİLİNDİ! (${actorPlayerName})`,
          `Kasa: ${tableState.teamBank.toLocaleString('tr-TR')} TL (1x Tam Hedef Kasa)! Şimdi 6 harfli final kelimesine geçiliyor.`,
          earned,
          () => setupCompetitionWord(tableState.compStepIdx, 0, 6),
          logEntry
        );
        return;
      } else if (tableState.wordLen === 6) {
        const prev = tableState.teamBank;
        tableState.teamBank = tableState.finalBasePot * 2;
        earned = tableState.teamBank - prev;
        const logEntry = recordServerWordLog({
          playerName: actorPlayerName,
          gameMode: 'competition',
          stage: 4,
          wordType: 'final',
          wordLength: 6,
          firstLetter: tableState.secretWord[0],
          secretWord: tableState.secretWord,
          solved: true,
          attemptsUsed,
          invalidWordPenalty: false,
          timeSpentSec: elapsedSec,
          moneyEarned: earned,
        });
        triggerServerTransition(
          'solved',
          `6 HARFLİ FİNAL KELİMESİ BİLİNDİ! (${actorPlayerName})`,
          `Kasa ikiye katlandı: ${tableState.teamBank.toLocaleString('tr-TR')} TL (2x Kasa)! Şimdi +250.000 TL değerindeki 7 Harfli Büyük Ödül sorusu için karar zamanı!`,
          earned,
          () => {
            tableState.finalAwait7Decision = true;
            tableState.statusMessage = `6 Harfli Kelime Bilindi! Kasa: ${tableState.teamBank.toLocaleString('tr-TR')} TL · 250.000 TL'lik 7 Harfli Soru İçin Karar Bekleniyor...`;
            broadcastTableState();
          },
          logEntry
        );
        return;
      } else if (tableState.wordLen === 7) {
        earned = 250000;
        tableState.teamBank += earned;
        const logEntry = recordServerWordLog({
          playerName: actorPlayerName,
          gameMode: 'competition',
          stage: 4,
          wordType: 'final',
          wordLength: 7,
          firstLetter: tableState.secretWord[0],
          secretWord: tableState.secretWord,
          solved: true,
          attemptsUsed,
          invalidWordPenalty: false,
          timeSpentSec: elapsedSec,
          moneyEarned: earned,
        });
        triggerServerTransition(
          'solved',
          `MUHTEŞEM ZAFER! 7 HARFLİ KELİME BİLİNDİ! (${actorPlayerName})`,
          `+250.000 TL Büyük Ödül Kasaya Eklendi! Toplam Kasa: ${tableState.teamBank.toLocaleString('tr-TR')} TL`,
          earned,
          () => {
            tableState.gameOver = true;
            tableState.statusMessage = `BÜYÜK ZAFER! Toplam Kasa: ${tableState.teamBank.toLocaleString(
              'tr-TR'
            )} TL`;
            broadcastTableState();
          },
          logEntry
        );
        return;
      }
    } else {
      const logEntry = recordServerWordLog({
        playerName: actorPlayerName,
        gameMode: 'competition',
        stage: 4,
        wordType: 'final',
        wordLength: tableState.wordLen,
        firstLetter: tableState.secretWord[0] || '',
        secretWord: tableState.secretWord,
        solved: false,
        attemptsUsed,
        invalidWordPenalty: invalidPenalty,
        invalidReason,
        timeSpentSec: elapsedSec,
        moneyEarned: 0,
      });

      // IN FINAL STAGE: A wrong guess or timeout on ANY word (including 7-letter words) DOES NOT end the game!
      // A new word of the same length comes in, allowing the team to keep playing while 120s timer runs!
      triggerServerTransition(
        invalidPenalty ? 'invalid_red' : 'failed',
        invalidPenalty
          ? `KURAL İHLALİ (${actorPlayerName}): ${invalidReason?.toUpperCase()}!`
          : `${tableState.wordLen} HARFLİ KELİME KAÇTI! · Doğru Cevap: ${tableState.secretWord}`,
        `Doğru Kelime: "${tableState.secretWord}" idi. Aynı uzunlukta (${tableState.wordLen} harf) yeni final kelimesine geçiliyor!`,
        0,
        () => setupCompetitionWord(tableState.compStepIdx, 0, nextFinalLen),
        logEntry
      );
      return;
    }
  }

  // Stages 1, 2 (Co-op) & Stage 3 (1v1 Versus)
  let bonusNote = '';
  if (solved) {
    earned = tableState.currentValue;
    if (cfg.stage === 2 && attemptsUsed === 1) {
      earned += cfg.firstBonus || 1000;
      bonusNote = ' (İlk Tahmin Bonusu +1.000 TL Dahil!)';
    }
    if (cfg.stage === 1) {
      nextStreak += 1;
      if (nextStreak === 3) {
        earned += 1000;
        bonusNote = ' (3/3 Seri Bonusu +1.000 TL Dahil!)';
      }
    }
    tableState.compStage1Streak = nextStreak;

    if (cfg.mode === 'versus') {
      if (tableState.matchType === 'solo') {
        tableState.teamBank += earned;
        tableState.player1Bank = tableState.teamBank;
        tableState.player2Bank = tableState.teamBank;
        tableState.activeTurn = 1;
      } else {
        // In Stage 3 (1v1 Duel), add earned money ONLY to the solver's individual bank!
        if (actorSeat === 1) {
          tableState.player1Bank += earned;
        } else {
          tableState.player2Bank += earned;
        }
        tableState.teamBank = Math.max(
          tableState.player1Bank,
          tableState.player2Bank
        );
        // Correct guess keeps the turn on the solver!
        tableState.activeTurn = actorSeat;
      }
    } else {
      tableState.teamBank += earned;
      tableState.player1Bank = tableState.teamBank;
      tableState.player2Bank = tableState.teamBank;
    }
  } else {
    // If word failed without a correct guess in Stage 3, pass the turn to the other player (only in duo mode)
    if (cfg.mode === 'versus') {
      if (tableState.matchType === 'duo') {
        tableState.activeTurn = tableState.activeTurn === 1 ? 2 : 1;
      } else {
        tableState.activeTurn = 1;
      }
    }
  }

  const logEntry = recordServerWordLog({
    playerName: actorPlayerName,
    gameMode: 'competition',
    stage: cfg.stage,
    wordType: cfg.type,
    wordLength: tableState.wordLen,
    firstLetter: tableState.secretWord[0] || '',
    secretWord: tableState.secretWord,
    solved,
    attemptsUsed,
    invalidWordPenalty: invalidPenalty,
    invalidReason,
    timeSpentSec: elapsedSec,
    moneyEarned: earned,
  });

  if (nextWordInStep >= cfg.count) {
    nextStepIdx += 1;
    nextWordInStep = 0;
  }

  const prevStage = cfg.stage;
  const nextStage = STAGE_SEQUENCE[nextStepIdx]?.stage;

  // Transitioning from Stage 2 -> Stage 3: Both players start Stage 3 with the accumulated teamBank!
  if (prevStage === 2 && nextStage === 3) {
    tableState.player1Bank = tableState.teamBank;
    tableState.player2Bank = tableState.teamBank;
    tableState.activeTurn = 1;
  }

  // Transitioning from Stage 3 -> Stage 4 (Final):
  let stage3MergeNote = '';
  if (prevStage === 3 && nextStage === 4) {
    if (tableState.matchType === 'solo') {
      tableState.finalBasePot = tableState.teamBank > 0 ? tableState.teamBank : 30000;
      tableState.teamBank = 0; // Finalde kasa sıfırlanır, bildikçe 1/2, 1, 2 katına çıkar!
      tableState.finalTimeLeft = 120;
      stage3MergeNote = ` 3. Etap Tamamlandı! Hedef Kasa: ${tableState.finalBasePot.toLocaleString(
        'tr-TR'
      )} TL. Finalde kasa 0 TL'den başlar; 4, 5 ve 6 harfli kelimeler bildikçe 1/2, 1 ve 2 katına çıkar!`;
    } else {
      const p1Name = getSeatPlayerName(1);
      const p2Name = getSeatPlayerName(2);
      const maxBank = Math.max(tableState.player1Bank, tableState.player2Bank);
      tableState.finalBasePot = maxBank > 0 ? maxBank : 30000;
      tableState.teamBank = 0; // Finalde kasa sıfırlanır, bildikçe 1/2, 1, 2 katına çıkar!
      tableState.finalTimeLeft = 120;
      const winnerLabel =
        tableState.player1Bank > tableState.player2Bank
          ? p1Name
          : tableState.player2Bank > tableState.player1Bank
          ? p2Name
          : 'Eşitlik';
      stage3MergeNote = ` 3. Etap Bitti! Hedef Kasa (${winnerLabel}: ${tableState.finalBasePot.toLocaleString(
        'tr-TR'
      )} TL) olarak belirlendi. Finalde kasa 0 TL'den başlar; 4, 5 ve 6 harfli kelimeler bildikçe 1/2, 1 ve 2 katına çıkar!`;
    }
  }

  tableState.compStepIdx = nextStepIdx;
  tableState.compWordInStep = nextWordInStep;

  const outcomeType = solved
    ? 'solved'
    : invalidPenalty
    ? 'invalid_red'
    : 'failed';
  const titleText = solved
    ? `DOĞRU TAHMİN! (${actorPlayerName})${bonusNote}`
    : invalidPenalty
    ? `KURAL İHLALİ (${actorPlayerName}): ${invalidReason?.toUpperCase()} — Doğru Cevap: ${tableState.secretWord}`
    : `KELİME BİLİNEMEDİ! · Doğru Cevap: ${tableState.secretWord}`;
  const subText =
    (solved
      ? `${attemptsUsed}. denemede doğru cevap bulundu.${
          cfg.mode === 'versus' && tableState.matchType === 'duo'
            ? ` Sıra ${actorPlayerName} oyuncusunda kalmaya devam ediyor.`
            : ''
        }`
      : cfg.mode === 'versus'
      ? tableState.matchType === 'solo'
        ? `Doğru Kelime: "${tableState.secretWord}" idi. 5 tahmin hakkı veya süre sona erdiği için sıradaki kelimeye geçiliyor.`
        : `Doğru Kelime: "${tableState.secretWord}" idi. Her iki yarışmacı da bu kelime için tahmin hakkını kaybettiği için sıradaki kelimeye geçiliyor.`
      : invalidPenalty
      ? `Doğru Kelime: "${tableState.secretWord}" idi. Sözlükte olmayan veya boyu uyuşmayan cevap nedeniyle tüm harfler kırmızı yandı.`
      : `Doğru Kelime: "${tableState.secretWord}" idi. Tahmin hakkı dolduğu için sıradaki kelimeye geçiliyor.`) +
    stage3MergeNote;

  triggerServerTransition(
    outcomeType,
    titleText,
    subText,
    earned,
    () => {
      setupCompetitionWord(
        nextStepIdx,
        nextWordInStep,
        4,
        cfg.mode === 'versus'
      );
    },
    logEntry
  );
}

// 1-Second Authoritative Game Loop
setInterval(() => {
  if (clients.size === 0) return;
  if (tableState.playMode === 'competition' && tableState.inLobby) return;
  if (tableState.isPaused || tableState.isStopped || tableState.gameOver) return;

  // Handle 3-Second Transition Countdown
  if (tableState.transition.active) {
    if (tableState.transition.countdown <= 1) {
      tableState.transition.active = false;
      tableState.transition.countdown = 0;
      const cb = afterTransitionCallback;
      afterTransitionCallback = null;
      if (cb) {
        cb();
      } else {
        broadcastTableState();
      }
    } else {
      tableState.transition.countdown -= 1;
      broadcastTableState();
    }
    return;
  }

  if (tableState.finalAwait7Decision) return;

  if (
    tableState.playMode === 'training' &&
    tableState.trainTimerMode === 0
  ) {
    return;
  }

  // Timer Freeze While Typing: "Klavye inputu aldığı an süreyi durdursun. Yani kutulardan birisi bile doluysa süre akmasın."
  if (tableState.currentInput.length > 1) {
    return;
  }

  const cfg = STAGE_SEQUENCE[tableState.compStepIdx];
  if (tableState.playMode === 'competition' && cfg?.mode === 'final') {
    if (tableState.finalTimeLeft <= 1) {
      tableState.finalTimeLeft = 0;
      if (tableState.final7Active || tableState.wordLen < 7) {
        tableState.teamBank = 0;
      }
      const revealedSecret = tableState.secretWord;
      triggerServerTransition(
        'failed',
        '120 SANİYE BÜYÜK FİNAL SÜRESİ DOLDU!',
        `Son kelimenin doğrusu: "${revealedSecret}"`,
        4500,
        () => {
          tableState.gameOver = true;
          tableState.statusMessage = `120 Saniye Büyük Final Süresi Doldu! Son Kelimenin Doğrusu: "${revealedSecret}" · Toplam Kasa: ${tableState.teamBank.toLocaleString(
            'tr-TR'
          )} TL`;
          broadcastTableState();
        }
      );
    } else {
      tableState.finalTimeLeft -= 1;
      broadcastTableState();
    }
    return;
  }

  // Normal Turn Timer
  if (tableState.turnTimeLeft <= 1) {
    const activeSeat = tableState.activeTurn;
    const activePlayerName = getSeatPlayerName(activeSeat);
    const timeoutRecord: GuessRecord = {
      word: '-'.repeat(tableState.wordLen),
      colors: Array(tableState.wordLen).fill('red'),
      by: activeSeat,
      playerName: activePlayerName,
      isInvalid: true,
      invalidReason: 'Süre Doldu',
    };
    tableState.guesses.push(timeoutRecord);
    tableState.currentInput = tableState.secretWord[0] || '';
    tableState.typingPlayerName = '';

    // In Training Mode:
    if (tableState.playMode === 'training') {
      if (tableState.guesses.length < tableState.maxAttempts) {
        tableState.turnTimeLeft =
          tableState.trainTimerMode > 0 ? tableState.trainTimerMode : 10;
        tableState.statusMessage = `Antrenman (${tableState.wordLen} Harf) · Süre Doldu! Kalan Hak: ${
          tableState.maxAttempts - tableState.guesses.length
        }`;
        broadcastTableState();
        return;
      }

      tableState.turnTimeLeft =
        tableState.trainTimerMode > 0 ? tableState.trainTimerMode : 10;
      finishServerWord(
        false,
        false,
        activePlayerName,
        activeSeat,
        'Süre Doldu',
        tableState.guesses.length
      );
      return;
    }

    // In Stage 3 (1v1 Duel or Solo)
    if (tableState.playMode === 'competition' && cfg?.mode === 'versus') {
      if (tableState.matchType === 'solo') {
        // Tek kişilik oyunda ihlal yapıldığında kelime hemen kırmızı yanıp geçilir
        tableState.turnTimeLeft = 10;
        finishServerWord(
          false,
          true,
          activePlayerName,
          activeSeat,
          'Süre Doldu (Kural İhlali)',
          tableState.guesses.length
        );
        return;
      }

      // DUO MODE: İhlal yapan bu kelime için elenir, kalan tüm tahmin hakları rakibe geçer
      if (!tableState.eliminatedSeats.includes(activeSeat)) {
        tableState.eliminatedSeats.push(activeSeat);
      }
      const otherSeat: 1 | 2 = activeSeat === 1 ? 2 : 1;
      if (
        !tableState.eliminatedSeats.includes(otherSeat) &&
        tableState.guesses.length < tableState.maxAttempts
      ) {
        const drop = cfg.dropWrong || 500;
        tableState.currentValue = Math.max(500, tableState.currentValue - drop);
        tableState.activeTurn = otherSeat;
        tableState.turnTimeLeft = 10;
        const nextTurnName = getSeatPlayerName(otherSeat);
        tableState.statusMessage = `${activePlayerName} süreyi kaçırdı (ihlal)! Kalan tüm tahmin hakları ${nextTurnName} oyuncusuna geçti.`;
        broadcastTableState();
        return;
      }
    }

    tableState.turnTimeLeft = 10;
    finishServerWord(
      false,
      true,
      activePlayerName,
      activeSeat,
      'Süre Doldu',
      tableState.guesses.length
    );
  } else {
    tableState.turnTimeLeft -= 1;
    broadcastTableState();
  }
}, 1000);

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  app.use(express.json());

  // API: Get all server word logs (for per-username stats)
  app.get('/api/stats', (_req, res) => {
    res.json({ logs: serverLogs });
  });

  // API: Clear stats for specific playerNames, a specific playerName, or all
  app.post('/api/stats/clear', (req, res) => {
    const playerNames: string[] = req.body?.playerNames;
    const playerName = req.body?.playerName;
    const all = req.body?.all;

    if (all) {
      serverLogs = [];
    } else if (Array.isArray(playerNames) && playerNames.length > 0) {
      const lowerSet = new Set(
        playerNames.map((n) => String(n).trim().toLowerCase())
      );
      serverLogs = serverLogs.filter(
        (l) => !lowerSet.has(l.playerName.toLowerCase())
      );
    } else if (playerName && playerName !== 'ALL') {
      serverLogs = serverLogs.filter(
        (l) => l.playerName.toLowerCase() !== String(playerName).toLowerCase()
      );
    } else {
      serverLogs = [];
    }
    saveServerStats();
    res.json({ ok: true, logs: serverLogs });
  });

  // WebSocket Server for Live Table Synchronization
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    clients.set(clientId, {
      clientId,
      playerName: 'Oyuncu',
      seat: 1,
      joined: false,
      ws,
    });

    // Send initial state immediately (client is in lobby until join_table is sent)
    ws.send(
      JSON.stringify({
        type: 'table_state',
        state: tableState,
        players: getActivePlayersList(),
        newLog: null,
      })
    );

    ws.on('message', (rawMsg) => {
      try {
        const msg = JSON.parse(String(rawMsg));
        const client = clients.get(clientId);
        if (!client) return;

        switch (msg.action) {
          case 'join_table': {
            const cleanName =
              String(msg.playerName || 'Oyuncu').trim() || 'Oyuncu';
            const seat: 1 | 2 = msg.seat === 2 ? 2 : 1;
            const prevSeat = client.seat;
            client.joined = true;
            client.seat = seat;
            client.playerName = cleanName;
            seatNames[seat] = cleanName;

            // Keep all devices sharing this seat synced to the same player name
            for (const c of clients.values()) {
              if (c.joined && c.seat === seat) {
                c.playerName = cleanName;
              }
            }
            if (prevSeat !== seat) {
              syncSeatOccupants();
            }
            broadcastTableState();
            break;
          }

          case 'input_change': {
            if (
              tableState.isPaused ||
              tableState.isStopped ||
              tableState.gameOver ||
              tableState.transition.active ||
              tableState.finalAwait7Decision
            ) {
              break;
            }
            const cfg = STAGE_SEQUENCE[tableState.compStepIdx];
            // STRICT TURN LOCK & PER-WORD ELIMINATION LOCK IN STAGE 3 (ONLY IN DUO MODE)
            if (
              tableState.playMode === 'competition' &&
              tableState.matchType === 'duo' &&
              cfg?.mode === 'versus' &&
              (client.seat !== tableState.activeTurn ||
                tableState.eliminatedSeats.includes(client.seat))
            ) {
              break;
            }
            const nextInput = normalizeTr(String(msg.input || '')).slice(
              0,
              tableState.wordLen
            );
            tableState.currentInput =
              nextInput.length > 0
                ? nextInput
                : tableState.secretWord[0] || '';
            tableState.typingPlayerName = client.playerName;
            broadcastTableState();
            break;
          }

          case 'submit_guess': {
            if (
              tableState.isPaused ||
              tableState.isStopped ||
              tableState.gameOver ||
              tableState.transition.active ||
              tableState.finalAwait7Decision
            ) {
              break;
            }
            const cfg = STAGE_SEQUENCE[tableState.compStepIdx];
            // STRICT TURN LOCK & PER-WORD ELIMINATION LOCK IN STAGE 3 (ONLY IN DUO MODE)
            if (
              tableState.playMode === 'competition' &&
              tableState.matchType === 'duo' &&
              cfg?.mode === 'versus' &&
              (client.seat !== tableState.activeTurn ||
                tableState.eliminatedSeats.includes(client.seat))
            ) {
              break;
            }

            const guess = normalizeTr(String(msg.word || ''));
            const actorName =
              client.playerName || getSeatPlayerName(client.seat);
            const isLengthMismatch = guess.length !== tableState.wordLen;
            const isNotInDict =
              !isLengthMismatch && !isServerValidWord(guess);

            if (isLengthMismatch || isNotInDict) {
              const paddedRedWord = guess
                .padEnd(tableState.wordLen, '!')
                .slice(0, tableState.wordLen);
              const redColors = Array(tableState.wordLen).fill(
                'red'
              ) as TileColor[];
              const reason = isLengthMismatch
                ? `Boyut Uyuşmuyor (${guess.length}/${tableState.wordLen} Harf)`
                : `"${guess}" Sözlükte Yok`;

              const redRecord: GuessRecord = {
                word: paddedRedWord,
                colors: redColors,
                by: client.seat,
                playerName: actorName,
                isInvalid: true,
                invalidReason: reason,
              };
              tableState.guesses.push(redRecord);
              tableState.currentInput = tableState.secretWord[0] || '';
              tableState.typingPlayerName = '';

              // In Stage 3 (1v1 Duel or Solo)
              if (tableState.playMode === 'competition' && cfg?.mode === 'versus') {
                if (tableState.matchType === 'solo') {
                  // Tek kişilik oyunda ihlal yapıldığında kelime hemen kırmızı yanıp geçilir
                  finishServerWord(
                    false,
                    true,
                    actorName,
                    client.seat,
                    reason,
                    tableState.guesses.length
                  );
                  break;
                }

                // DUO MODE: İhlal yapan elenir, kalan tüm tahmin hakları diğer yarışmacıya geçer
                if (!tableState.eliminatedSeats.includes(client.seat)) {
                  tableState.eliminatedSeats.push(client.seat);
                }
                const otherSeat: 1 | 2 = client.seat === 1 ? 2 : 1;
                if (
                  !tableState.eliminatedSeats.includes(otherSeat) &&
                  tableState.guesses.length < tableState.maxAttempts
                ) {
                  const drop = cfg.dropWrong || 500;
                  tableState.currentValue = Math.max(
                    500,
                    tableState.currentValue - drop
                  );
                  tableState.activeTurn = otherSeat;
                  tableState.turnTimeLeft = 10;
                  const nextTurnName = getSeatPlayerName(otherSeat);
                  tableState.statusMessage = `${actorName} kural ihlali yaptı (${reason})! Bu kelime için kalan tüm tahmin hakları ${nextTurnName} oyuncusuna geçti.`;
                  broadcastTableState();
                  break;
                }
              }

              finishServerWord(
                false,
                true,
                actorName,
                client.seat,
                reason,
                tableState.guesses.length
              );
              break;
            }

            const colors = evaluateGuess(tableState.secretWord, guess);
            const newRecord: GuessRecord = {
              word: guess,
              colors,
              by: client.seat,
              playerName: actorName,
            };
            tableState.guesses.push(newRecord);
            tableState.typingPlayerName = '';

            if (guess === tableState.secretWord) {
              finishServerWord(
                true,
                false,
                actorName,
                client.seat,
                undefined,
                tableState.guesses.length
              );
              break;
            }

            // In Stage 3 (1v1 Duel or Solo)
            if (
              tableState.playMode === 'competition' &&
              cfg?.mode === 'versus'
            ) {
              if (tableState.matchType === 'solo') {
                if (tableState.guesses.length >= tableState.maxAttempts) {
                  finishServerWord(
                    false,
                    false,
                    actorName,
                    client.seat,
                    undefined,
                    tableState.guesses.length
                  );
                  break;
                }
                tableState.currentInput = tableState.secretWord[0] || '';
                const drop = cfg.dropWrong || 500;
                tableState.currentValue = Math.max(
                  500,
                  tableState.currentValue - drop
                );
                tableState.turnTimeLeft = 10;
                const duelQ =
                  (tableState.compStepIdx === 3 ? 4 : 0) +
                  tableState.compWordInStep +
                  1;
                tableState.statusMessage = `${cfg.desc} (Tek Kişilik) · Soru ${duelQ}/8 · Yanlış tahmin! Kalan Hak: ${
                  tableState.maxAttempts - tableState.guesses.length
                }`;
                broadcastTableState();
                break;
              }

              // DUO MODE: Normal yanlış tahmin yarışmacıyı elemez, sırayı rakibe devreder.
              const otherSeat: 1 | 2 = client.seat === 1 ? 2 : 1;
              const nextTurn = tableState.eliminatedSeats.includes(otherSeat)
                ? client.seat // Rakip daha önce ihlal yapıp elendiyse sıra yarışmacıda kalır
                : otherSeat;  // Aksi halde sıra rakibe geçer

              if (tableState.guesses.length >= tableState.maxAttempts) {
                finishServerWord(
                  false,
                  false,
                  actorName,
                  client.seat,
                  undefined,
                  tableState.guesses.length
                );
                break;
              }

              tableState.currentInput = tableState.secretWord[0] || '';
              const drop = cfg.dropWrong || 500;
              tableState.currentValue = Math.max(
                500,
                tableState.currentValue - drop
              );
              tableState.activeTurn = nextTurn;
              tableState.turnTimeLeft = 10;
              const nextTurnName = getSeatPlayerName(nextTurn);
              const duelQ =
                (tableState.compStepIdx === 3 ? 4 : 0) +
                tableState.compWordInStep +
                1;
              tableState.statusMessage = `${cfg.desc} · Soru ${duelQ}/8 · Yanlış tahmin! Sıra: ${nextTurnName} (Kalan Hak: ${
                tableState.maxAttempts - tableState.guesses.length
              })`;
              broadcastTableState();
              break;
            }

            if (tableState.guesses.length >= tableState.maxAttempts) {
              finishServerWord(
                false,
                false,
                actorName,
                client.seat,
                undefined,
                tableState.guesses.length
              );
              break;
            }

            tableState.currentInput = tableState.secretWord[0] || '';
            tableState.turnTimeLeft =
              tableState.playMode === 'training' &&
              tableState.trainTimerMode > 0
                ? tableState.trainTimerMode
                : 10;
            broadcastTableState();
            break;
          }

          case 'skip_transition': {
            if (tableState.transition.active) {
              tableState.transition.active = false;
              tableState.transition.countdown = 0;
              const cb = afterTransitionCallback;
              afterTransitionCallback = null;
              if (cb) {
                cb();
              } else {
                broadcastTableState();
              }
            }
            break;
          }

          case 'pass_word': {
            const cfg = STAGE_SEQUENCE[tableState.compStepIdx];
            if (
              tableState.playMode === 'competition' &&
              cfg?.mode === 'final' &&
              tableState.guesses.length >= 1 &&
              !tableState.transition.active &&
              !tableState.isPaused
            ) {
              const targetLen = tableState.wordLen;
              triggerServerTransition(
                'failed',
                `KELİME PAS GEÇİLDİ! · Doğru Cevap: ${tableState.secretWord}`,
                `Pas geçilen kelimenin doğrusu "${tableState.secretWord}" idi. Yeni ${targetLen} harfli kelimeye geçiliyor...`,
                0,
                () => setupCompetitionWord(tableState.compStepIdx, 0, targetLen)
              );
            }
            break;
          }

          case 'toggle_ready': {
            const s = client.seat;
            tableState.seatReady[s] = !tableState.seatReady[s];
            if (tableState.matchType === 'duo') {
              if (tableState.seatReady[1] && tableState.seatReady[2]) {
                tableState.inLobby = false;
                tableState.seatReady[1] = false;
                tableState.seatReady[2] = false;
                tableState.isPaused = false;
                tableState.isStopped = false;
                tableState.gameOver = false;
                tableState.teamBank = 0;
                tableState.player1Bank = 0;
                tableState.player2Bank = 0;
                tableState.compStepIdx = 0;
                tableState.compWordInStep = 0;
                tableState.compStage1Streak = 0;
                tableState.statusMessage =
                  'Her iki yarışmacı da hazır! Yarışma Başladı.';
                setupCompetitionWord(0, 0, 4);
                return;
              }
            }
            broadcastTableState();
            break;
          }

          case 'start_game': {
            tableState.inLobby = false;
            tableState.seatReady[1] = false;
            tableState.seatReady[2] = false;
            tableState.isPaused = false;
            tableState.isStopped = false;
            tableState.gameOver = false;
            tableState.teamBank = 0;
            tableState.player1Bank = 0;
            tableState.player2Bank = 0;
            tableState.compStepIdx = 0;
            tableState.compWordInStep = 0;
            tableState.compStage1Streak = 0;
            tableState.statusMessage =
              tableState.matchType === 'solo'
                ? 'Tek Kişilik Yarışma Başladı! Başarılar.'
                : 'Yarışma Başladı! İyi yarışlar.';
            setupCompetitionWord(0, 0, 4);
            break;
          }

          case 'return_to_lobby': {
            tableState.inLobby = true;
            tableState.seatReady[1] = false;
            tableState.seatReady[2] = false;
            tableState.isPaused = false;
            tableState.isStopped = false;
            tableState.statusMessage = 'Lobiye dönüldü.';
            broadcastTableState();
            break;
          }

          case 'final_7_decision': {
            if (tableState.finalAwait7Decision) {
              tableState.finalAwait7Decision = false;
              if (msg.accept) {
                tableState.final7Active = true;
                setupCompetitionWord(tableState.compStepIdx, 0, 7);
              } else {
                tableState.gameOver = true;
                tableState.statusMessage = `Tebrikler! Yarışmadan ${tableState.teamBank.toLocaleString(
                  'tr-TR'
                )} TL ödülle çekildiniz.`;
                broadcastTableState();
              }
            }
            break;
          }

          case 'pause_toggle': {
            tableState.isPaused = !tableState.isPaused;
            broadcastTableState();
            break;
          }

          case 'stop_game': {
            tableState.transition.active = false;
            afterTransitionCallback = null;
            tableState.isPaused = false;
            tableState.isStopped = true;
            tableState.statusMessage = `Yarışma durduruldu. Mevcut Kasa: ${tableState.teamBank.toLocaleString(
              'tr-TR'
            )} TL`;
            broadcastTableState();
            break;
          }

          case 'restart_competition': {
            const targetStepIdx = Number(msg.stepIdx ?? 0);
            tableState.transition.active = false;
            afterTransitionCallback = null;
            tableState.isPaused = false;
            tableState.isStopped = false;
            tableState.gameOver = false;
            tableState.finalAwait7Decision = false;
            tableState.final7Active = false;
            tableState.playMode = 'competition';
            if (targetStepIdx === 0) {
              tableState.teamBank = 0;
              tableState.player1Bank = 0;
              tableState.player2Bank = 0;
              tableState.compStage1Streak = 0;
            } else if (
              STAGE_SEQUENCE[targetStepIdx]?.stage === 3 &&
              STAGE_SEQUENCE[tableState.compStepIdx]?.stage !== 3
            ) {
              tableState.player1Bank = tableState.teamBank;
              tableState.player2Bank = tableState.teamBank;
            } else if (STAGE_SEQUENCE[targetStepIdx]?.stage === 4) {
              const maxBank = Math.max(
                tableState.teamBank,
                tableState.player1Bank,
                tableState.player2Bank
              );
              tableState.finalBasePot = maxBank > 0 ? maxBank : 30000;
              tableState.teamBank = 0;
              tableState.finalTimeLeft = 120;
            }
            tableState.compStepIdx = targetStepIdx;
            tableState.compWordInStep = 0;
            setupCompetitionWord(targetStepIdx, 0, 4);
            break;
          }

          case 'set_match_type': {
            const nextMode: 'solo' | 'duo' =
              msg.matchType === 'solo' ? 'solo' : 'duo';
            tableState.matchType = nextMode;
            tableState.inLobby = true;
            tableState.seatReady = { 1: false, 2: false };
            if (nextMode === 'solo') {
              tableState.activeTurn = 1;
              tableState.eliminatedSeats = [];
            }
            tableState.statusMessage =
              nextMode === 'solo'
                ? 'Tek Kişilik Lobi: "Yarışmaya Başla" butonuyla başlatabilirsiniz.'
                : '2 Kişilik Lobi: Her iki yarışmacı da hazır olunca yarışma başlayacaktır.';
            broadcastTableState();
            break;
          }

          case 'set_play_mode': {
            const mode =
              msg.playMode === 'training' ? 'training' : 'competition';
            tableState.playMode = mode;
            tableState.isPaused = false;
            tableState.isStopped = false;
            tableState.gameOver = false;
            tableState.transition.active = false;
            afterTransitionCallback = null;
            if (mode === 'training') {
              tableState.inLobby = false;
              let shouldSetupNewWord = false;
              if (msg.len !== undefined) {
                const nextLen = Math.min(7, Math.max(4, Number(msg.len)));
                if (nextLen !== tableState.trainLen) {
                  tableState.trainLen = nextLen;
                  shouldSetupNewWord = true;
                }
              }
              if (msg.letter !== undefined) {
                const nextLetter = String(msg.letter);
                if (nextLetter !== tableState.trainLetter) {
                  tableState.trainLetter = nextLetter;
                  shouldSetupNewWord = true;
                }
              }
              if (msg.timerMode !== undefined) {
                const nextTimer = Number(msg.timerMode);
                tableState.trainTimerMode = nextTimer === 15 ? 10 : nextTimer;
                tableState.turnTimeLeft =
                  tableState.trainTimerMode > 0 ? tableState.trainTimerMode : 10;
              }
              if (msg.forceNew || shouldSetupNewWord || !tableState.secretWord) {
                setupTrainingWord(tableState.trainLen, tableState.trainLetter);
              } else {
                broadcastTableState();
              }
            } else {
              tableState.inLobby = true;
              setupCompetitionWord(
                tableState.compStepIdx,
                tableState.compWordInStep
              );
            }
            break;
          }
        }
      } catch (err) {
        console.error('WS message error:', err);
      }
    });

    ws.on('close', () => {
      clients.delete(clientId);
      broadcastTableState();
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
