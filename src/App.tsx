import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  wordEngine,
  normalizeTr,
  evaluateGuess,
  GuessRecord,
  TR_STARTING_LETTERS,
} from './utils/wordEngine';
import {
  logWordPerformance,
  getSavedUsername,
  saveDeviceUsername,
  getSavedSeat,
  saveDeviceSeat,
  getSavedMatchType,
  saveDeviceMatchType,
  mergeServerWordLogs,
  getFavoriteWords,
  toggleFavoriteWord,
  addFavoriteWord,
  removeFavoriteWord,
} from './utils/statsStorage';
import { soundFX } from './utils/sound';
import { LingoBoard } from './components/LingoBoard';
import { TurkishKeyboard } from './components/TurkishKeyboard';
import { TransitionBanner, TransitionState } from './components/TransitionBanner';
import { CoachPanel } from './components/CoachPanel';
import { MatrixTab } from './components/MatrixTab';
import { FavoritesTab } from './components/FavoritesTab';
import { StatsTab } from './components/StatsTab';
import {
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  SkipForward,
  Trophy,
  Dumbbell,
  Grid,
  BarChart3,
  User,
  Users,
  Radio,
  Menu,
  X,
  Brain,
  LogOut,
  Star,
} from 'lucide-react';

type ActiveTab = 'competition' | 'training' | 'matrix' | 'favorites' | 'stats';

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

interface TablePlayer {
  clientId: string;
  playerName: string;
  seat: 1 | 2;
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
    desc: '1. Etap: 4 Harfli Kelimeler (Ortak Kasa)',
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
    desc: '2. Etap: 5 Harfli Kelimeler (Ortak Kasa)',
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
    desc: '3. Etap Düello: 5 Harfli Kelimeler (1v1)',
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
    desc: '3. Etap Düello: 6 Harfli Kelimeler (1v1)',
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
    desc: '4. Etap: Büyük Final (120 Saniye)',
    shortLabel: '4. Etap Final',
  },
];

export default function App() {
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>('competition');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(soundFX.enabled);

  // Player Identity & Device Default Persistence
  const [playerName, setPlayerName] = useState<string>(() => getSavedUsername());
  const [nameInputDraft, setNameInputDraft] = useState<string>(() =>
    getSavedUsername()
  );
  const [playerSeat, setPlayerSeat] = useState<1 | 2>(() => getSavedSeat());
  const [matchType, setMatchType] = useState<'solo' | 'duo'>(
    () => getSavedMatchType() || 'solo'
  );
  const [showModeSelectModal, setShowModeSelectModal] = useState<boolean>(true);
  const [showJoinModal, setShowJoinModal] = useState<boolean>(false);

  // Live Multiplayer WebSocket State
  const [wsConnected, setWsConnected] = useState<boolean>(false);
  const [tablePlayers, setTablePlayers] = useState<TablePlayer[]>([]);
  const [typingPlayerName, setTypingPlayerName] = useState<string>('');
  const wsRef = useRef<WebSocket | null>(null);

  // Competition Mode State
  const [compStepIdx, setCompStepIdx] = useState<number>(0);
  const [compWordInStep, setCompWordInStep] = useState<number>(0);
  const [compStage1Streak, setCompStage1Streak] = useState<number>(0);
  const [teamBank, setTeamBank] = useState<number>(0);
  const [player1Bank, setPlayer1Bank] = useState<number>(0);
  const [player2Bank, setPlayer2Bank] = useState<number>(0);
  const [activeTurn, setActiveTurn] = useState<number>(1);
  const [starterPlayer, setStarterPlayer] = useState<number>(1);
  const [duelStarter, setDuelStarter] = useState<1 | 2>(1);
  const [inLobby, setInLobby] = useState<boolean>(true);
  const [seatReady, setSeatReady] = useState<{ 1: boolean; 2: boolean }>({
    1: false,
    2: false,
  });
  const [eliminatedSeats, setEliminatedSeats] = useState<number[]>([]);
  const [finalBasePot, setFinalBasePot] = useState<number>(0);
  const [showCoach, setShowCoach] = useState<boolean>(false);
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const [favoriteWords, setFavoriteWords] = useState<string[]>(() =>
    getFavoriteWords()
  );

  const handleToggleFavorite = useCallback((word: string) => {
    setFavoriteWords(toggleFavoriteWord(word));
  }, []);

  const handleAddFavorite = useCallback((word: string) => {
    setFavoriteWords(addFavoriteWord(word));
  }, []);

  const handleRemoveFavorite = useCallback((word: string) => {
    setFavoriteWords(removeFavoriteWord(word));
  }, []);

  // Training Mode Configuration (4, 5, 6, 7 Harf — No Puzzle)
  const [trainLen, setTrainLen] = useState<number>(5);
  const [trainLetter, setTrainLetter] = useState<string>('ALL');
  const [trainTimerMode, setTrainTimerMode] = useState<number>(0);
  const [trainStreak, setTrainStreak] = useState<number>(0);
  const [trainSolvedCount, setTrainSolvedCount] = useState<number>(0);

  // Shared Active Board State
  const [secretWord, setSecretWord] = useState<string>('');
  const [wordLen, setWordLen] = useState<number>(4);
  const [wordType, setWordType] = useState<'normal' | 'final'>('normal');
  const [guesses, setGuesses] = useState<GuessRecord[]>([]);
  const [currentInput, setCurrentInput] = useState<string>('');
  const [maxAttempts, setMaxAttempts] = useState<number>(5);
  const [currentValue, setCurrentValue] = useState<number>(1000);
  const [turnTimeLeft, setTurnTimeLeft] = useState<number>(10);
  const [finalTimeLeft, setFinalTimeLeft] = useState<number>(120);
  const [finalAwait7Decision, setFinalAwait7Decision] = useState<boolean>(false);
  const [final7Active, setFinal7Active] = useState<boolean>(false);

  // Match Control State (Pause / Stop / Restart)
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isStopped, setIsStopped] = useState<boolean>(false);
  const [gameOver, setGameOver] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>(
    'Sözlük yükleniyor...'
  );

  // 3-Second Animated Word Transition State
  const [transition, setTransition] = useState<TransitionState>({
    active: false,
    outcome: 'solved',
    title: '',
    subtitle: '',
    secretWord: '',
    earnedMoney: 0,
    countdown: 3,
  });

  const usedWordsRef = useRef<Set<string>>(new Set());
  const wordStartTimeRef = useRef<number>(Date.now());
  const nextWordCallbackRef = useRef<(() => void) | null>(null);
  const prevServerGuessesLenRef = useRef<number>(0);
  const prevServerTransActiveRef = useRef<boolean>(false);
  const prevServerCountdownRef = useRef<number>(3);
  const hasJoinedTableRef = useRef<boolean>(false);
  const playerNameRef = useRef<string>(playerName);
  const playerSeatRef = useRef<1 | 2>(playerSeat);
  const lastSubmitTimeRef = useRef<number>(0);

  useEffect(() => {
    playerNameRef.current = playerName;
  }, [playerName]);

  useEffect(() => {
    playerSeatRef.current = playerSeat;
  }, [playerSeat]);

  const sendWsAction = useCallback((payload: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  // Connect to Authoritative Multiplayer WebSocket Server
  useEffect(() => {
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/ws`;
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (unmounted) return;
        setWsConnected(true);
        // Only auto-send join_table on reconnect if the user already confirmed joining in this session
        if (hasJoinedTableRef.current) {
          socket.send(
            JSON.stringify({
              action: 'join_table',
              playerName:
                playerNameRef.current || getSavedUsername() || 'Oyuncu',
              seat: playerSeatRef.current,
            })
          );
        }
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === 'table_state' && data.state) {
            const st = data.state;
            const incomingPlayers: TablePlayer[] = data.players || [];
            setTablePlayers(incomingPlayers);

            // If user already joined a seat and that seat's occupant name was updated, keep in sync
            if (hasJoinedTableRef.current) {
              const mySeatOccupant = incomingPlayers.find(
                (p) => p.seat === playerSeatRef.current
              );
              if (
                mySeatOccupant &&
                mySeatOccupant.playerName &&
                mySeatOccupant.playerName !== playerNameRef.current
              ) {
                setPlayerName(mySeatOccupant.playerName);
              }
            }

            if (data.newLog) {
              mergeServerWordLogs([data.newLog]);
            }

            // Trigger sound effects on remote/shared transitions & row evaluations
            if (
              st.transition?.active &&
              !prevServerTransActiveRef.current
            ) {
              if (st.transition.outcome === 'solved') {
                soundFX.playVictory();
              } else if (st.transition.outcome === 'invalid_red') {
                soundFX.playRedPenalty();
              } else {
                soundFX.playFail();
              }
            } else if (
              st.transition?.active &&
              st.transition.countdown !== prevServerCountdownRef.current &&
              st.transition.countdown > 0
            ) {
              soundFX.playCountdownTick(st.transition.countdown);
            } else if (
              !st.transition?.active &&
              st.guesses?.length > prevServerGuessesLenRef.current
            ) {
              const latest = st.guesses[st.guesses.length - 1];
              if (latest && !latest.isInvalid) {
                soundFX.playRowFeedback(latest.colors);
              }
            }

            prevServerGuessesLenRef.current = st.guesses?.length || 0;
            prevServerTransActiveRef.current = Boolean(st.transition?.active);
            prevServerCountdownRef.current = st.transition?.countdown ?? 3;

            // Sync all board & match state from authoritative table
            if (st.matchType) {
              setMatchType(st.matchType);
            }
            if (st.inLobby !== undefined) {
              setInLobby(Boolean(st.inLobby));
            }
            if (st.seatReady) {
              setSeatReady(st.seatReady);
            }
            if (st.duelStarter) {
              setDuelStarter(st.duelStarter);
            }
            setCompStepIdx(st.compStepIdx ?? 0);
            setCompWordInStep(st.compWordInStep ?? 0);
            setCompStage1Streak(st.compStage1Streak ?? 0);
            setTeamBank(st.teamBank ?? 0);
            setPlayer1Bank(st.player1Bank ?? 0);
            setPlayer2Bank(st.player2Bank ?? 0);
            setActiveTurn(st.activeTurn ?? 1);
            setStarterPlayer(st.starterPlayer ?? 1);
            setEliminatedSeats(
              Array.isArray(st.eliminatedSeats) ? st.eliminatedSeats : []
            );

            setTrainLen(st.trainLen ?? 5);
            setTrainLetter(st.trainLetter ?? 'ALL');
            setTrainTimerMode(st.trainTimerMode ?? 0);
            setTrainStreak(st.trainStreak ?? 0);
            setTrainSolvedCount(st.trainSolvedCount ?? 0);

            setSecretWord(st.secretWord || '');
            setWordLen(st.wordLen || 4);
            setWordType(st.wordType || 'normal');
            setGuesses(st.guesses || []);
            setCurrentInput(st.currentInput || '');
            setTypingPlayerName(st.typingPlayerName || '');
            setMaxAttempts(st.maxAttempts || 5);
            setCurrentValue(st.currentValue ?? 1000);
            setTurnTimeLeft(st.turnTimeLeft ?? 10);
            setFinalTimeLeft(st.finalTimeLeft ?? 120);
            setFinalBasePot(st.finalBasePot ?? 0);
            setFinalAwait7Decision(Boolean(st.finalAwait7Decision));
            setFinal7Active(Boolean(st.final7Active));

            setIsPaused(Boolean(st.isPaused));
            setIsStopped(Boolean(st.isStopped));
            setGameOver(Boolean(st.gameOver));
            setStatusMessage(st.statusMessage || '');
            if (st.transition) {
              setTransition(st.transition);
            }

            // Keep competition vs training tab synced with table playMode unless user is inspecting Matrix/Stats
            setActiveTab((prevTab) => {
              if (prevTab === 'matrix' || prevTab === 'stats') return prevTab;
              return st.playMode === 'training' ? 'training' : 'competition';
            });
          }
        } catch {
          // Ignore malformed WS packets
        }
      };

      socket.onclose = () => {
        if (unmounted) return;
        setWsConnected(false);
        reconnectTimer = setTimeout(connect, 2000);
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();

    // Fetch existing server logs once on mount
    fetch('/api/stats')
      .then((r) => r.json())
      .then((d) => {
        if (d?.logs) mergeServerWordLogs(d.logs);
      })
      .catch(() => {});

    return () => {
      unmounted = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  // Join Table Handler (Saves Username as Default for this Device)
  const handleConfirmJoinTable = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = nameInputDraft.trim() || 'Oyuncu';
    setPlayerName(clean);
    setNameInputDraft(clean);
    saveDeviceUsername(clean);
    saveDeviceSeat(playerSeat);
    hasJoinedTableRef.current = true;
    setShowJoinModal(false);

    sendWsAction({
      action: 'join_table',
      playerName: clean,
      seat: playerSeat,
    });
  };

  // Play directly as the person already occupying a seat (prevents >2 players on the table)
  const handlePlayAsOccupiedSeat = (seat: 1 | 2, occupantName: string) => {
    const clean = occupantName.trim() || `${seat}. Oyuncu`;
    setPlayerSeat(seat);
    setPlayerName(clean);
    setNameInputDraft(clean);
    saveDeviceUsername(clean);
    saveDeviceSeat(seat);
    hasJoinedTableRef.current = true;
    setShowJoinModal(false);

    sendWsAction({
      action: 'join_table',
      playerName: clean,
      seat,
    });
  };

  // Fallback Local Setup (used only if WS is offline)
  const setupCompetitionWord = useCallback(
    (
      overrideStepIdx?: number,
      overrideWordInStep?: number,
      overrideFinalLen?: number
    ) => {
      const sIdx = overrideStepIdx !== undefined ? overrideStepIdx : compStepIdx;
      const wIdx =
        overrideWordInStep !== undefined ? overrideWordInStep : compWordInStep;

      if (sIdx >= STAGE_SEQUENCE.length) {
        setGameOver(true);
        setStatusMessage(
          `Yarışma tamamlandı! Toplam Kasa: ${teamBank.toLocaleString('tr-TR')} TL`
        );
        return;
      }

      const cfg = STAGE_SEQUENCE[sIdx];
      const targetLen =
        cfg.mode === 'final' ? overrideFinalLen || 4 : cfg.len;
      const picked = wordEngine.pickRandomWord(
        targetLen,
        'ALL',
        usedWordsRef.current
      );
      usedWordsRef.current.add(picked);

      setSecretWord(picked);
      setWordLen(targetLen);
      setWordType(cfg.type);
      setGuesses([]);
      setEliminatedSeats([]);
      setCurrentInput(picked[0] || '');
      setMaxAttempts(5);
      setCurrentValue(cfg.baseVal);
      wordStartTimeRef.current = Date.now();
      setTurnTimeLeft(10);

      if (cfg.mode === 'versus') {
        if (matchType === 'solo') {
          setActiveTurn(1);
        } else {
          if (sIdx === 2 && wIdx === 0) {
            const starter: 1 | 2 =
              player1Bank < player2Bank ? 1 : player2Bank < player1Bank ? 2 : 1;
            setDuelStarter(starter);
            setActiveTurn(starter);
          } else {
            setDuelStarter((prev) => {
              const next: 1 | 2 = prev === 1 ? 2 : 1;
              setActiveTurn(next);
              return next;
            });
          }
        }
      } else {
        setActiveTurn(1);
      }

      setStatusMessage(
        `${cfg.desc} · Kelime ${wIdx + 1}/${cfg.count} · İlk harf: ${picked[0]}`
      );
    },
    [compStepIdx, compWordInStep, matchType, player1Bank, player2Bank, teamBank]
  );

  const setupTrainingWord = useCallback(
    (overrideLen?: number, overrideLetter?: string) => {
      const targetLen = overrideLen !== undefined ? overrideLen : trainLen;
      const targetLetter =
        overrideLetter !== undefined ? overrideLetter : trainLetter;

      const picked = wordEngine.pickRandomWord(
        targetLen,
        targetLetter,
        usedWordsRef.current
      );
      usedWordsRef.current.add(picked);

      setSecretWord(picked);
      setWordLen(targetLen);
      setWordType('normal');
      setGuesses([]);
      setEliminatedSeats([]);
      setCurrentInput(picked[0] || '');
      setMaxAttempts(5);
      setCurrentValue(targetLen * 500);
      setTurnTimeLeft(trainTimerMode > 0 ? trainTimerMode : 10);
      wordStartTimeRef.current = Date.now();

      setStatusMessage(`Antrenman (${targetLen} Harf) · İlk harf: ${picked[0]}`);
    },
    [trainLen, trainLetter, trainTimerMode]
  );

  // Initialize Dictionary on Mount
  useEffect(() => {
    wordEngine.init().then(() => {
      setIsLoaded(true);
      setSecretWord((prev) => {
        if (prev) return prev;
        const picked = wordEngine.pickRandomWord(4, 'ALL', usedWordsRef.current);
        usedWordsRef.current.add(picked);
        setWordLen(4);
        setWordType('normal');
        setCurrentInput(picked[0] || '');
        setStatusMessage(
          `1. Etap: 4 Harfli Kelimeler · Kelime 1/3 · İlk harf: ${picked[0]}`
        );
        return picked;
      });
    });
  }, []);

  const triggerWordTransition = useCallback(
    (
      outcome: 'solved' | 'invalid_red' | 'failed',
      title: string,
      subtitle: string,
      earnedMoney: number,
      onComplete: () => void
    ) => {
      nextWordCallbackRef.current = onComplete;
      setTransition({
        active: true,
        outcome,
        title,
        subtitle,
        secretWord,
        earnedMoney,
        countdown: 3,
      });
    },
    [secretWord]
  );

  const handleSkipTransitionWait = useCallback(() => {
    if (wsConnected) {
      sendWsAction({ action: 'skip_transition' });
      return;
    }
    setTransition((prev) => ({ ...prev, active: false }));
    if (nextWordCallbackRef.current) {
      const cb = nextWordCallbackRef.current;
      nextWordCallbackRef.current = null;
      cb();
    }
  }, [wsConnected, sendWsAction]);

  // Local Transition Timer Fallback (only when WS is disconnected)
  useEffect(() => {
    if (wsConnected || !transition.active || isPaused) return;

    const timer = setInterval(() => {
      setTransition((prev) => {
        if (!prev.active) return prev;
        if (prev.countdown <= 1) {
          clearInterval(timer);
          if (nextWordCallbackRef.current) {
            const cb = nextWordCallbackRef.current;
            nextWordCallbackRef.current = null;
            setTimeout(() => cb(), 50);
          }
          return { ...prev, active: false, countdown: 0 };
        }
        const nextCount = prev.countdown - 1;
        soundFX.playCountdownTick(nextCount);
        return { ...prev, countdown: nextCount };
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [wsConnected, transition.active, isPaused]);

  const finishCurrentWord = useCallback(
    (
      solved: boolean,
      invalidPenalty: boolean,
      invalidReason?: string,
      attemptsOverride?: number
    ) => {
      const elapsedSec = (Date.now() - wordStartTimeRef.current) / 1000;
      const attemptsUsed =
        attemptsOverride !== undefined ? attemptsOverride : guesses.length;
      const activeUser = playerName || 'Oyuncu';

      if (activeTab === 'training') {
        const earned = solved ? currentValue : 0;
        logWordPerformance({
          playerName: activeUser,
          gameMode: 'training',
          stage: 0,
          wordType,
          wordLength: wordLen,
          firstLetter: secretWord[0] || '',
          secretWord,
          solved,
          attemptsUsed,
          invalidWordPenalty: invalidPenalty,
          invalidReason,
          timeSpentSec: elapsedSec,
          moneyEarned: earned,
        });

        if (solved) {
          setTrainStreak((s) => s + 1);
          setTrainSolvedCount((c) => c + 1);
          soundFX.playVictory();
          triggerWordTransition(
            'solved',
            `DOĞRU BİLİNDİ! (${activeUser})`,
            `${attemptsUsed}. tahminde doğru kelimeyi buldunuz.`,
            earned,
            () => setupTrainingWord()
          );
        } else if (invalidPenalty) {
          setTrainStreak(0);
          soundFX.playRedPenalty();
          triggerWordTransition(
            'invalid_red',
            `KURAL İHLALİ: ${invalidReason?.toUpperCase()} — Doğru Cevap: ${secretWord}`,
            `Doğru Kelime: "${secretWord}" idi. Sözlükte olmayan veya boyu uyuşmayan cevap yazıldığı için kelime geçti.`,
            0,
            () => setupTrainingWord()
          );
        } else {
          setTrainStreak(0);
          soundFX.playFail();
          triggerWordTransition(
            'failed',
            `KELİME BİLİNEMEDİ! · Doğru Cevap: ${secretWord}`,
            `Aranan kelime "${secretWord}" idi. Sıradaki kelimeye geçiliyor.`,
            0,
            () => setupTrainingWord()
          );
        }
        return;
      }

      const cfg = STAGE_SEQUENCE[compStepIdx];
      if (!cfg) return;

      let earned = 0;
      let nextStepIdx = compStepIdx;
      let nextWordInStep = compWordInStep + 1;
      const nextFinalLen = wordLen;
      let nextStreak = compStage1Streak;

      if (cfg.mode === 'final') {
        const basePot = finalBasePot > 0 ? finalBasePot : 30000;
        if (solved) {
          soundFX.playVictory();
          if (wordLen === 4) {
            const nextBank = Math.floor(basePot / 2);
            earned = nextBank;
            setTeamBank(nextBank);
            logWordPerformance({
              playerName: activeUser,
              gameMode: 'competition',
              stage: 4,
              wordType: 'final',
              wordLength: 4,
              firstLetter: secretWord[0],
              secretWord,
              solved: true,
              attemptsUsed,
              invalidWordPenalty: false,
              timeSpentSec: elapsedSec,
              moneyEarned: earned,
            });
            triggerWordTransition(
              'solved',
              `4 HARFLİ FİNAL KELİMESİ BİLİNDİ! (${activeUser})`,
              `Kasa: ${nextBank.toLocaleString('tr-TR')} TL (1/2 Hedef Kasa)! Şimdi 5 harfli kelimeye geçiliyor.`,
              earned,
              () => setupCompetitionWord(compStepIdx, 0, 5)
            );
            return;
          } else if (wordLen === 5) {
            const nextBank = basePot;
            earned = nextBank - teamBank;
            setTeamBank(nextBank);
            logWordPerformance({
              playerName: activeUser,
              gameMode: 'competition',
              stage: 4,
              wordType: 'final',
              wordLength: 5,
              firstLetter: secretWord[0],
              secretWord,
              solved: true,
              attemptsUsed,
              invalidWordPenalty: false,
              timeSpentSec: elapsedSec,
              moneyEarned: earned,
            });
            triggerWordTransition(
              'solved',
              `5 HARFLİ FİNAL KELİMESİ BİLİNDİ! (${activeUser})`,
              `Kasa: ${nextBank.toLocaleString('tr-TR')} TL (1x Tam Hedef Kasa)! Şimdi 6 harfli kelimeye geçiliyor.`,
              earned,
              () => setupCompetitionWord(compStepIdx, 0, 6)
            );
            return;
          } else if (wordLen === 6) {
            const nextBank = basePot * 2;
            earned = nextBank - teamBank;
            setTeamBank(nextBank);
            logWordPerformance({
              playerName: activeUser,
              gameMode: 'competition',
              stage: 4,
              wordType: 'final',
              wordLength: 6,
              firstLetter: secretWord[0],
              secretWord,
              solved: true,
              attemptsUsed,
              invalidWordPenalty: false,
              timeSpentSec: elapsedSec,
              moneyEarned: earned,
            });
            triggerWordTransition(
              'solved',
              `6 HARFLİ FİNAL KELİMESİ BİLİNDİ! (${activeUser})`,
              `Kasa ikiye katlandı: ${nextBank.toLocaleString('tr-TR')} TL (2x Kasa)! Şimdi +250.000 TL değerindeki 7 Harfli Büyük Ödül sorusu için karar zamanı!`,
              earned,
              () => {
                setFinalAwait7Decision(true);
                setStatusMessage(
                  `6 Harfli Kelime Bilindi! Kasa: ${nextBank.toLocaleString('tr-TR')} TL · 250.000 TL'lik 7 Harfli Soru İçin Karar Bekleniyor...`
                );
              }
            );
            return;
          } else if (wordLen === 7) {
            earned = 250000;
            const newBank = teamBank + earned;
            setTeamBank(newBank);
            logWordPerformance({
              playerName: activeUser,
              gameMode: 'competition',
              stage: 4,
              wordType: 'final',
              wordLength: 7,
              firstLetter: secretWord[0],
              secretWord,
              solved: true,
              attemptsUsed,
              invalidWordPenalty: false,
              timeSpentSec: elapsedSec,
              moneyEarned: earned,
            });
            triggerWordTransition(
              'solved',
              `MUHTEŞEM ZAFER! 7 HARFLİ KELİME BİLİNDİ! (${activeUser})`,
              `+250.000 TL Büyük Ödül Kasaya Eklendi! Toplam Kasa: ${newBank.toLocaleString('tr-TR')} TL`,
              earned,
              () => {
                setGameOver(true);
                setStatusMessage(
                  `BÜYÜK ZAFER! Toplam Kasa: ${newBank.toLocaleString('tr-TR')} TL`
                );
              }
            );
            return;
          }
        } else {
          if (invalidPenalty) {
            soundFX.playRedPenalty();
          } else {
            soundFX.playFail();
          }

          // In Final Stage (including 7-letter words): A failed word DOES NOT end the game.
          // A new word of the same length comes in while 120s timer keeps ticking!
          triggerWordTransition(
            invalidPenalty ? 'invalid_red' : 'failed',
            invalidPenalty
              ? `KURAL İHLALİ: ${invalidReason?.toUpperCase()} — Doğru Cevap: ${secretWord}`
              : `${wordLen} HARFLİ KELİME KAÇTI! · Doğru Cevap: ${secretWord}`,
            `Doğru Kelime: "${secretWord}" idi. Aynı uzunlukta (${wordLen} harf) yeni final kelimesine geçiliyor!`,
            0,
            () => setupCompetitionWord(compStepIdx, 0, nextFinalLen)
          );
          return;
        }
      }

      let bonusNote = '';
      let updatedTeamBank = teamBank;
      let updatedP1Bank = player1Bank;
      let updatedP2Bank = player2Bank;

      if (solved) {
        earned = currentValue;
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
        setCompStage1Streak(nextStreak);

        if (cfg.mode === 'versus') {
          if (activeTurn === 1) {
            updatedP1Bank += earned;
            setPlayer1Bank(updatedP1Bank);
            bonusNote += ` (1. Oyuncu Kasası: ${updatedP1Bank.toLocaleString('tr-TR')} TL)`;
          } else {
            updatedP2Bank += earned;
            setPlayer2Bank(updatedP2Bank);
            bonusNote += ` (2. Oyuncu Kasası: ${updatedP2Bank.toLocaleString('tr-TR')} TL)`;
          }
        } else {
          updatedTeamBank += earned;
          setTeamBank(updatedTeamBank);
        }
        soundFX.playVictory();
      } else {
        if (cfg.mode === 'versus') {
          setActiveTurn((t) => (t === 1 ? 2 : 1));
        }
        if (invalidPenalty) {
          soundFX.playRedPenalty();
        } else {
          soundFX.playFail();
        }
      }

      logWordPerformance({
        playerName: activeUser,
        gameMode: 'competition',
        stage: cfg.stage,
        wordType: cfg.type,
        wordLength: wordLen,
        firstLetter: secretWord[0] || '',
        secretWord,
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
      const nextStage = STAGE_SEQUENCE[nextStepIdx]?.stage ?? 99;
      let stageTransitionExtra = '';

      if (prevStage !== 3 && nextStage === 3) {
        setPlayer1Bank(updatedTeamBank);
        setPlayer2Bank(updatedTeamBank);
        setActiveTurn(1);
        stageTransitionExtra = ` 3. Etap Düello Başlıyor! İki yarışmacının kasası da ${updatedTeamBank.toLocaleString('tr-TR')} TL olarak ayrıldı.`;
      } else if (prevStage === 3 && nextStage === 4) {
        const merged = Math.max(updatedP1Bank, updatedP2Bank);
        const targetPot = merged > 0 ? merged : 30000;
        setFinalBasePot(targetPot);
        setTeamBank(0); // Finalde kasa sıfırlanır!
        setFinalTimeLeft(120);
        stageTransitionExtra = ` 3. Etap Bitti! Hedef Kasa (${targetPot.toLocaleString('tr-TR')} TL) olarak belirlendi. Finalde kasa 0 TL'den başlar; bildikçe 1/2, 1 ve 2 katına çıkar!`;
      }

      setCompStepIdx(nextStepIdx);
      setCompWordInStep(nextWordInStep);

      const outcomeType = solved
        ? 'solved'
        : invalidPenalty
        ? 'invalid_red'
        : 'failed';
      const titleText = solved
        ? `DOĞRU TAHMİN! (${activeUser})${bonusNote}`
        : invalidPenalty
        ? `KURAL İHLALİ: ${invalidReason?.toUpperCase()} — Doğru Cevap: ${secretWord}`
        : `KELİME BİLİNEMEDİ! · Doğru Cevap: ${secretWord}`;
      const subText =
        (solved
          ? `${attemptsUsed}. denemede doğru cevap bulundu.`
          : invalidPenalty
          ? `Doğru Kelime: "${secretWord}" idi. Sözlükte olmayan veya boyu uyuşmayan cevap nedeniyle tüm harfler kırmızı yandı.`
          : `Doğru Kelime: "${secretWord}" idi. Tahmin hakkı veya süre dolduğu için sıradaki kelimeye geçiliyor.`) +
        stageTransitionExtra;

      triggerWordTransition(outcomeType, titleText, subText, earned, () => {
        setupCompetitionWord(nextStepIdx, nextWordInStep, 4);
      });
    },
    [
      activeTab,
      activeTurn,
      compStage1Streak,
      compStepIdx,
      compWordInStep,
      currentValue,
      final7Active,
      guesses.length,
      player1Bank,
      player2Bank,
      playerName,
      secretWord,
      setupCompetitionWord,
      setupTrainingWord,
      teamBank,
      triggerWordTransition,
      wordLen,
      wordType,
    ]
  );

  // Submit a Guess (Broadcasts via WebSocket if connected, else local fallback)
  const handleSubmitGuess = useCallback(
    (rawWord: string) => {
      if (isPaused || isStopped || gameOver || transition.active) return;
      lastSubmitTimeRef.current = Date.now();

      const isVersus =
        activeTab === 'competition' &&
        STAGE_SEQUENCE[compStepIdx]?.mode === 'versus';
      if (
        isVersus &&
        (playerSeat !== activeTurn || eliminatedSeats.includes(playerSeat))
      ) {
        return;
      }

      const guess = normalizeTr(rawWord);

      if (wsConnected) {
        sendWsAction({ action: 'submit_guess', word: guess });
        return;
      }

      const isLengthMismatch = guess.length !== wordLen;
      const isNotInDict = !isLengthMismatch && !wordEngine.isInDictionary(guess);

      if (isLengthMismatch || isNotInDict) {
        const paddedRedWord = guess.padEnd(wordLen, '!').slice(0, wordLen);
        const redColors = Array(wordLen).fill('red') as ('red')[];
        const reason = isLengthMismatch
          ? `Boyut Uyuşmuyor (${guess.length}/${wordLen} Harf)`
          : `"${guess}" Sözlükte Yok`;

        const redRecord: GuessRecord = {
          word: paddedRedWord,
          colors: redColors,
          by: isVersus ? activeTurn : playerSeat,
          playerName: playerName || 'Oyuncu',
          isInvalid: true,
          invalidReason: reason,
        };

        const updatedGuesses = [...guesses, redRecord];
        setGuesses(updatedGuesses);

        if (isVersus) {
          soundFX.playRedPenalty();
          if (matchType === 'solo') {
            setCurrentInput('');
            finishCurrentWord(false, true, reason, updatedGuesses.length);
            return;
          }
          const nextElim = eliminatedSeats.includes(activeTurn)
            ? eliminatedSeats
            : [...eliminatedSeats, activeTurn];
          setEliminatedSeats(nextElim);
          const otherSeat: 1 | 2 = activeTurn === 1 ? 2 : 1;
          if (
            nextElim.includes(otherSeat) ||
            updatedGuesses.length >= maxAttempts
          ) {
            setCurrentInput('');
            finishCurrentWord(false, true, reason, updatedGuesses.length);
            return;
          }
          const drop = STAGE_SEQUENCE[compStepIdx]?.dropWrong || 500;
          setCurrentValue((v) => Math.max(500, v - drop));
          setActiveTurn(otherSeat);
          setCurrentInput(secretWord[0] || '');
          setTurnTimeLeft(10);
          setStatusMessage(
            `${reason} — Kural ihlali! Bu kelime için kalan tüm tahmin hakları ${otherSeat}. Koltuğa geçti!`
          );
          return;
        }

        setCurrentInput('');
        finishCurrentWord(false, true, reason, updatedGuesses.length);
        return;
      }

      const colors = evaluateGuess(secretWord, guess);
      const newRecord: GuessRecord = {
        word: guess,
        colors,
        by: isVersus ? activeTurn : playerSeat,
        playerName: playerName || 'Oyuncu',
      };
      const nextGuesses = [...guesses, newRecord];
      setGuesses(nextGuesses);

      if (guess === secretWord) {
        finishCurrentWord(true, false, undefined, nextGuesses.length);
        return;
      }

      soundFX.playRowFeedback(colors);

      if (isVersus) {
        if (matchType === 'solo') {
          if (nextGuesses.length >= maxAttempts) {
            finishCurrentWord(false, false, undefined, nextGuesses.length);
            return;
          }
          setCurrentInput(secretWord[0] || '');
          const drop = STAGE_SEQUENCE[compStepIdx]?.dropWrong || 500;
          setCurrentValue((v) => Math.max(500, v - drop));
          setTurnTimeLeft(10);
          setStatusMessage(
            `Yanlış tahmin! Kalan Hak: ${maxAttempts - nextGuesses.length}`
          );
          return;
        }

        const otherSeat: 1 | 2 = activeTurn === 1 ? 2 : 1;
        const nextTurn = eliminatedSeats.includes(otherSeat)
          ? activeTurn
          : otherSeat;
        if (nextGuesses.length >= maxAttempts) {
          finishCurrentWord(false, false, undefined, nextGuesses.length);
          return;
        }
        setCurrentInput(secretWord[0] || '');
        const drop = STAGE_SEQUENCE[compStepIdx]?.dropWrong || 500;
        setCurrentValue((v) => Math.max(500, v - drop));
        setActiveTurn(nextTurn);
        setTurnTimeLeft(10);
        setStatusMessage(
          `Yanlış tahmin! Sıra ${nextTurn}. Koltukta (Kalan Hak: ${
            maxAttempts - nextGuesses.length
          })`
        );
        return;
      }

      if (nextGuesses.length >= maxAttempts) {
        finishCurrentWord(false, false, undefined, nextGuesses.length);
        return;
      }

      setCurrentInput(secretWord[0] || '');
      setTurnTimeLeft(
        activeTab === 'training' && trainTimerMode > 0 ? trainTimerMode : 10
      );
    },
    [
      activeTab,
      activeTurn,
      compStepIdx,
      eliminatedSeats,
      finishCurrentWord,
      gameOver,
      guesses,
      isPaused,
      isStopped,
      maxAttempts,
      playerName,
      playerSeat,
      secretWord,
      sendWsAction,
      trainTimerMode,
      transition.active,
      wordLen,
      wsConnected,
    ]
  );

  // Fallback Local 1-Second Loop (only runs if WebSocket is disconnected)
  useEffect(() => {
    if (
      wsConnected ||
      !isLoaded ||
      isPaused ||
      isStopped ||
      gameOver ||
      transition.active ||
      finalAwait7Decision
    ) {
      return;
    }
    if (activeTab !== 'competition' && activeTab !== 'training') {
      return;
    }

    const interval = setInterval(() => {
      if (activeTab === 'competition' && inLobby) return;
      // Timer pause while typing (boxes filled beyond clue)
      if (currentInput.length > 1) return;

      if (activeTab === 'training' && trainTimerMode === 0) {
        return;
      }

      if (
        activeTab === 'competition' &&
        STAGE_SEQUENCE[compStepIdx]?.mode === 'final'
      ) {
        setFinalTimeLeft((prev) => {
          if (prev <= 1) {
            setTeamBank(0);
            const revealedWord = secretWord;
            triggerWordTransition(
              'failed',
              '120 SANİYE BÜYÜK FİNAL SÜRESİ DOLDU!',
              `Son kelimenin doğrusu: "${revealedWord}"`,
              0,
              () => {
                setGameOver(true);
                setStatusMessage(
                  `120 Saniye Büyük Final Süresi Doldu! Son Kelimenin Doğrusu: "${revealedWord}" · Toplam Kasa: 0 TL`
                );
              }
            );
            return 0;
          }
          return prev - 1;
        });
        return;
      }

      setTurnTimeLeft((prev) => {
        if (prev <= 1) {
          const timeoutRecord: GuessRecord = {
            word: '-'.repeat(wordLen),
            colors: Array(wordLen).fill('red'),
            by: activeTurn,
            playerName: playerName || 'Oyuncu',
            isInvalid: true,
            invalidReason: 'Süre Doldu',
          };
          const updated = [...guesses, timeoutRecord];
          setGuesses(updated);

          if (activeTab === 'training') {
            if (updated.length < maxAttempts) {
              soundFX.playRedPenalty();
              setCurrentInput(secretWord[0] || '');
              return trainTimerMode > 0 ? trainTimerMode : 10;
            }
            finishCurrentWord(false, false, 'Süre Doldu', updated.length);
            return trainTimerMode > 0 ? trainTimerMode : 10;
          }

          const isVersus =
            activeTab === 'competition' &&
            STAGE_SEQUENCE[compStepIdx]?.mode === 'versus';
          if (isVersus) {
            soundFX.playRedPenalty();
            if (matchType === 'solo') {
              finishCurrentWord(
                false,
                true,
                'Süre Doldu (Kural İhlali)',
                updated.length
              );
              return 10;
            }
            const nextElim = eliminatedSeats.includes(activeTurn)
              ? eliminatedSeats
              : [...eliminatedSeats, activeTurn];
            setEliminatedSeats(nextElim);
            const otherSeat: 1 | 2 = activeTurn === 1 ? 2 : 1;
            if (nextElim.includes(otherSeat) || updated.length >= maxAttempts) {
              finishCurrentWord(false, true, 'Süre Doldu', updated.length);
              return 10;
            }
            const drop = STAGE_SEQUENCE[compStepIdx]?.dropWrong || 500;
            setCurrentValue((v) => Math.max(500, v - drop));
            setActiveTurn(otherSeat);
            setCurrentInput(secretWord[0] || '');
            setStatusMessage(
              `Süre Doldu (İhlal)! Kalan tüm tahmin hakları ${otherSeat}. Koltuğa geçti.`
            );
            return 10;
          }

          finishCurrentWord(false, true, 'Süre Doldu', updated.length);
          return 10;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [
    activeTab,
    activeTurn,
    compStepIdx,
    eliminatedSeats,
    finalAwait7Decision,
    finishCurrentWord,
    gameOver,
    guesses,
    isLoaded,
    isPaused,
    isStopped,
    maxAttempts,
    playerName,
    secretWord,
    teamBank,
    trainTimerMode,
    transition.active,
    wordLen,
    wsConnected,
  ]);

  // Update shared currentInput and broadcast live typing to the table
  const updateSharedInput = useCallback(
    (nextVal: string) => {
      const isVersus =
        activeTab === 'competition' &&
        STAGE_SEQUENCE[compStepIdx]?.mode === 'versus';
      if (
        isVersus &&
        (playerSeat !== activeTurn || eliminatedSeats.includes(playerSeat))
      ) {
        return;
      }
      setCurrentInput(nextVal);
      if (wsConnected) {
        sendWsAction({ action: 'input_change', input: nextVal });
      }
    },
    [
      activeTab,
      activeTurn,
      compStepIdx,
      eliminatedSeats,
      playerSeat,
      wsConnected,
      sendWsAction,
    ]
  );

  // Keyboard Input Handler
  const handleKeyInput = useCallback(
    (key: string) => {
      if (
        showJoinModal ||
        !isLoaded ||
        isPaused ||
        isStopped ||
        gameOver ||
        transition.active ||
        finalAwait7Decision
      ) {
        return;
      }
      if (activeTab !== 'competition' && activeTab !== 'training') return;

      const isVersus =
        activeTab === 'competition' &&
        STAGE_SEQUENCE[compStepIdx]?.mode === 'versus';
      if (
        isVersus &&
        (playerSeat !== activeTurn || eliminatedSeats.includes(playerSeat))
      ) {
        return;
      }

      if (key === 'SIL') {
        soundFX.playKeyTap();
        const next =
          currentInput.length > 1 ? currentInput.slice(0, -1) : currentInput;
        updateSharedInput(next);
      } else if (key === 'OK') {
        if (currentInput.length > 0) {
          handleSubmitGuess(currentInput);
        }
      } else {
        if (currentInput.length < wordLen) {
          soundFX.playKeyTap();
          const next = currentInput + key;
          updateSharedInput(next);
        }
      }
    },
    [
      activeTab,
      activeTurn,
      compStepIdx,
      currentInput,
      eliminatedSeats,
      finalAwait7Decision,
      gameOver,
      handleSubmitGuess,
      isLoaded,
      isPaused,
      isStopped,
      playerSeat,
      showJoinModal,
      transition.active,
      updateSharedInput,
      wordLen,
    ]
  );

  // Voice Command Input Handler (Push-to-Talk)
  const handleVoiceInput = useCallback(
    (transcript: string) => {
      if (
        showJoinModal ||
        !isLoaded ||
        isPaused ||
        isStopped ||
        gameOver ||
        transition.active ||
        finalAwait7Decision
      ) {
        return;
      }
      // Drop any lingering voice input right after submitting a word
      if (Date.now() - lastSubmitTimeRef.current < 1200) {
        return;
      }
      if (activeTab !== 'competition' && activeTab !== 'training') return;

      const isVersus =
        activeTab === 'competition' &&
        STAGE_SEQUENCE[compStepIdx]?.mode === 'versus';
      if (
        isVersus &&
        (playerSeat !== activeTurn || eliminatedSeats.includes(playerSeat))
      ) {
        return;
      }

      const clueLetter = secretWord[0] || '';
      // Clean and normalize Turkish transcript
      const words = transcript
        .trim()
        .split(/\s+/)
        .map((w) => normalizeTr(w).replace(/[^A-ZÇĞİÖŞÜ]/g, ''))
        .filter((w) => w.length > 0);

      if (words.length === 0) return;

      // Handle spelled out letters (e.g. "K A L E M")
      const joinedSpelled = words.join('');
      let candidate = '';

      if (
        words.length > 1 &&
        joinedSpelled.length <= wordLen &&
        joinedSpelled.startsWith(clueLetter)
      ) {
        candidate = joinedSpelled;
      } else {
        // Find token that starts with clueLetter, or fallback to the last spoken word
        candidate =
          words.find((w) => w.startsWith(clueLetter)) || words[words.length - 1];
      }

      let formatted = '';
      if (candidate.startsWith(clueLetter)) {
        formatted = candidate.slice(0, wordLen);
      } else if (candidate.length === wordLen - 1) {
        // Speaker articulated the remainder without repeating the clue letter (e.g. "ALEM" when clue is "K")
        formatted = (clueLetter + candidate).slice(0, wordLen);
      } else {
        // Ensure the fixed initial clue letter is preserved
        formatted = (clueLetter + candidate.slice(1)).slice(0, wordLen);
      }

      // Only update if there are at least 2 characters (more than the initial clue letter) and changes current input
      if (formatted.length >= 2 && formatted !== currentInput) {
        soundFX.playKeyTap();
        updateSharedInput(formatted);
      }
    },
    [
      activeTab,
      activeTurn,
      compStepIdx,
      currentInput,
      eliminatedSeats,
      finalAwait7Decision,
      gameOver,
      isLoaded,
      isPaused,
      isStopped,
      playerSeat,
      secretWord,
      showJoinModal,
      transition.active,
      updateSharedInput,
      wordLen,
    ]
  );

  // Physical Keyboard Listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showJoinModal) return;
      if (activeTab !== 'competition' && activeTab !== 'training') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Backspace') {
        e.preventDefault();
        handleKeyInput('SIL');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (transition.active) {
          handleSkipTransitionWait();
        } else {
          handleKeyInput('OK');
        }
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const ch = normalizeTr(e.key);
        if ('ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZ'.includes(ch)) {
          e.preventDefault();
          handleKeyInput(ch);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    handleKeyInput,
    handleSkipTransitionWait,
    showJoinModal,
    transition.active,
  ]);

  // Restart Competition
  const handleRestartCompetition = useCallback(
    (targetStepIdx: number = 0) => {
      if (wsConnected) {
        sendWsAction({ action: 'restart_competition', stepIdx: targetStepIdx });
        return;
      }
      setTransition((prev) => ({ ...prev, active: false }));
      nextWordCallbackRef.current = null;
      setIsPaused(false);
      setIsStopped(false);
      setGameOver(false);
      setFinalAwait7Decision(false);
      setFinal7Active(false);
      if (targetStepIdx === 0) {
        setTeamBank(0);
        setPlayer1Bank(0);
        setPlayer2Bank(0);
        setCompStage1Streak(0);
      } else if (STAGE_SEQUENCE[targetStepIdx]?.stage === 3) {
        setPlayer1Bank(teamBank);
        setPlayer2Bank(teamBank);
        setActiveTurn(1);
      } else if (STAGE_SEQUENCE[targetStepIdx]?.stage === 4) {
        const targetPot = Math.max(teamBank, player1Bank, player2Bank, 30000);
        setFinalBasePot(targetPot);
        setTeamBank(0);
        setFinalTimeLeft(120);
      }
      setCompStepIdx(targetStepIdx);
      setCompWordInStep(0);
      setupCompetitionWord(targetStepIdx, 0, 4);
    },
    [player1Bank, player2Bank, setupCompetitionWord, sendWsAction, teamBank, wsConnected]
  );

  // Stop Competition
  const handleStopCompetition = () => {
    if (wsConnected) {
      sendWsAction({ action: 'stop_game' });
      return;
    }
    setTransition((prev) => ({ ...prev, active: false }));
    nextWordCallbackRef.current = null;
    setIsPaused(false);
    setIsStopped(true);
    setStatusMessage(
      `Yarışma durduruldu. Mevcut Kasa: ${teamBank.toLocaleString('tr-TR')} TL`
    );
  };

  // Compute Coach Advice for Current Word (Only in Training Mode - Completely Disabled in Competition)
  const coachAdvice = useMemo(() => {
    if (activeTab !== 'training' || !isLoaded || !secretWord || wordLen > 7) {
      return null;
    }
    return wordEngine.getCoachAdvice(wordLen, secretWord[0], guesses);
  }, [activeTab, isLoaded, secretWord, wordLen, guesses]);

  // Jump from Matrix or Stats tab into Training Mode with specific letter & length
  const handleStartTrainingFromMatrix = (length: number, letter: string) => {
    const safeLen = Math.min(7, Math.max(4, length));
    setTrainLen(safeLen);
    setTrainLetter(letter);
    setActiveTab('training');
    if (wsConnected) {
      sendWsAction({
        action: 'set_play_mode',
        playMode: 'training',
        len: safeLen,
        letter,
      });
      return;
    }
    setIsPaused(false);
    setIsStopped(false);
    setGameOver(false);
    setTransition((prev) => ({ ...prev, active: false }));
    setTimeout(() => {
      setupTrainingWord(safeLen, letter);
    }, 20);
  };

  const currentStageCfg = STAGE_SEQUENCE[compStepIdx] || STAGE_SEQUENCE[0];
  const isVersusStage =
    activeTab === 'competition' && currentStageCfg.mode === 'versus';
  const isMySeatEliminated =
    isVersusStage && matchType === 'duo' && eliminatedSeats.includes(playerSeat);
  const isMyTurn =
    matchType === 'solo' ||
    !isVersusStage ||
    (playerSeat === activeTurn && !isMySeatEliminated);
  const stage3QuestionNum = (compStepIdx === 3 ? 4 : 0) + compWordInStep + 1;

  const handleSelectSoloMode = (customName?: string) => {
    const cleanName =
      (customName || nameInputDraft || playerName || 'Oyuncu').trim() ||
      'Oyuncu';
    saveDeviceUsername(cleanName);
    saveDeviceMatchType('solo');
    setPlayerName(cleanName);
    setPlayerSeat(1);
    setMatchType('solo');
    setShowModeSelectModal(false);
    hasJoinedTableRef.current = true;
    sendWsAction({ action: 'set_match_type', matchType: 'solo' });
    sendWsAction({ action: 'join_table', playerName: cleanName, seat: 1 });
  };

  const handleSelectDuoMode = () => {
    saveDeviceMatchType('duo');
    setMatchType('duo');
    setShowModeSelectModal(false);
    setShowJoinModal(true);
    sendWsAction({ action: 'set_match_type', matchType: 'duo' });
  };

  const seat1Players = tablePlayers.filter((p) => p.seat === 1);
  const seat2Players = tablePlayers.filter((p) => p.seat === 2);

  const seat1Occupant = seat1Players[0]?.playerName || null;
  const seat2Occupant = seat2Players[0]?.playerName || null;

  const seat1Label =
    seat1Occupant ||
    (playerSeat === 1 ? playerName || '1. Oyuncu' : '1. Oyuncu');

  const seat2Label =
    seat2Occupant ||
    (playerSeat === 2 ? playerName || '2. Oyuncu' : '2. Oyuncu');

  const handleQuickSeatSwitch = (nextSeat: 1 | 2) => {
    const existingOccupant = nextSeat === 1 ? seat1Occupant : seat2Occupant;
    const targetName =
      existingOccupant || playerName || getSavedUsername() || 'Oyuncu';
    setPlayerSeat(nextSeat);
    setPlayerName(targetName);
    setNameInputDraft(targetName);
    saveDeviceSeat(nextSeat);
    saveDeviceUsername(targetName);
    hasJoinedTableRef.current = true;
    sendWsAction({
      action: 'join_table',
      playerName: targetName,
      seat: nextSeat,
    });
  };

  return (
    <div className="min-h-screen bg-[#0B1120] text-slate-100 flex flex-col">
      {/* INITIAL GAME MODE SELECTION MODAL (TEK KİŞİLİK vs İKİ KİŞİLİK) */}
      {showModeSelectModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700/90 rounded-2xl p-5 sm:p-7 w-full max-w-xl space-y-6 shadow-2xl animate-in fade-in duration-200">
            {/* Header */}
            <div className="text-center space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-bold">
                <Trophy className="w-3.5 h-3.5 text-amber-400" />
                Lingo Türkiye Yarışması
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                Oyun Modunu Seçin
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                Nasıl yarışmak istediğinizi seçin. İstediğiniz zaman menüden oyun türünü değiştirebilirsiniz.
              </p>
            </div>

            {/* Mode Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* CARD 1: TEK KİŞİLİK */}
              <div
                onClick={() => handleSelectSoloMode(nameInputDraft)}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                  matchType === 'solo'
                    ? 'bg-amber-950/40 border-amber-400 ring-2 ring-amber-400/40 shadow-xl'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 inline-block">
                      <User className="w-6 h-6" />
                    </span>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300">
                      ÖNERİLEN
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display font-extrabold text-lg text-white">
                      Tek Kişilik
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Tüm 4 etabı tek başınıza kesintisiz oynayın. <strong>3. Etapta sıra geçişi olmadan</strong> kelimeleri siz çözersiniz (kelime başı 5 tahmin hakkı).
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectSoloMode(nameInputDraft);
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-extrabold text-xs transition-colors cursor-pointer shadow-md text-center"
                  >
                    👤 Tek Kişilik Olarak Başla
                  </button>
                </div>
              </div>

              {/* CARD 2: İKİ KİŞİLİK (CANLI MASA) */}
              <div
                onClick={handleSelectDuoMode}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                  matchType === 'duo'
                    ? 'bg-indigo-950/40 border-indigo-400 ring-2 ring-indigo-400/40 shadow-xl'
                    : 'bg-slate-950 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-400 inline-block">
                      <Users className="w-6 h-6" />
                    </span>
                    <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300">
                      CANLI MASA
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display font-extrabold text-lg text-white">
                      İki Kişilik
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Canlı masada arkadaşınızla beraber yarışın. 1 ve 2. etapta ortak masa, <strong>3. etapta 1v1 sıra geçişli ve elenmeli düello</strong>.
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSelectDuoMode();
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-display font-extrabold text-xs transition-colors cursor-pointer shadow-md text-center"
                  >
                    👥 İki Kişilik Masaya Geç
                  </button>
                </div>
              </div>
            </div>

            {/* Username input strip */}
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Kullanıcı Adınız (İstatistikleriniz bu isme kaydedilir)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={nameInputDraft}
                  onChange={(e) => setNameInputDraft(e.target.value)}
                  placeholder="Kullanıcı adınız..."
                  className="flex-1 px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 focus:border-amber-400 focus:outline-none text-sm text-white font-bold"
                />
              </div>
            </div>

            {hasJoinedTableRef.current && (
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => setShowModeSelectModal(false)}
                  className="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  Kapat ve Mevcut Oyuna Dön
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* USERNAME ENTRY & LIVE TABLE SEAT MODAL (Max 2 Seats + Play As Occupied Player) */}
      {showJoinModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmJoinTable}
            className="bg-slate-900 border border-slate-700/90 rounded-2xl p-6 w-full max-w-lg space-y-5 shadow-2xl"
          >
            <div className="text-center space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-bold">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                Canlı Ortak Masa (Maksimum 2 Yarışmacı)
              </div>
              <h2 className="font-display text-2xl font-extrabold text-white">
                Lingo Türkiye Masasına Katıl
              </h2>
              <p className="text-xs text-slate-400">
                Masada dolu bir koltuk varsa doğrudan o kişi olarak oynayabilir veya boş koltuğa kendi adınızla oturabilirsiniz.
              </p>
            </div>

            {/* 2 SEATS STATUS & "DOLU OLAN KİŞİ OLARAK OYNA" BUTTONS */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Masadaki Koltuklar (1. Koltuk &amp; 2. Koltuk)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* SEAT 1 CARD */}
                <div
                  onClick={() => setPlayerSeat(1)}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                    playerSeat === 1
                      ? 'bg-emerald-950/50 border-emerald-400 text-white ring-1 ring-emerald-400/40'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm text-emerald-400">
                        1. Oyuncu Koltuğu
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          seat1Occupant
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {seat1Occupant ? 'DOLU' : 'BOŞ'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 mt-1 font-semibold truncate">
                      {seat1Occupant
                        ? `Masadaki Yarışmacı: ${seat1Occupant}`
                        : 'Şu an boş — oturabilirsiniz'}
                    </div>
                  </div>

                  {seat1Occupant ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlayAsOccupiedSeat(1, seat1Occupant);
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-display font-extrabold text-xs transition-colors cursor-pointer shadow"
                    >
                      👤 &ldquo;{seat1Occupant}&rdquo; Olarak Oyna
                    </button>
                  ) : (
                    <div className="text-[11px] text-emerald-400/90 font-semibold">
                      {playerSeat === 1
                        ? '✓ Bu koltuk seçildi'
                        : 'Bu koltuğu seçmek için tıklayın'}
                    </div>
                  )}
                </div>

                {/* SEAT 2 CARD */}
                <div
                  onClick={() => setPlayerSeat(2)}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${
                    playerSeat === 2
                      ? 'bg-indigo-950/50 border-indigo-400 text-white ring-1 ring-indigo-400/40'
                      : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm text-indigo-400">
                        2. Oyuncu Koltuğu
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          seat2Occupant
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                            : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                        }`}
                      >
                        {seat2Occupant ? 'DOLU' : 'BOŞ'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 mt-1 font-semibold truncate">
                      {seat2Occupant
                        ? `Masadaki Yarışmacı: ${seat2Occupant}`
                        : 'Şu an boş — oturabilirsiniz'}
                    </div>
                  </div>

                  {seat2Occupant ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handlePlayAsOccupiedSeat(2, seat2Occupant);
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-display font-extrabold text-xs transition-colors cursor-pointer shadow"
                    >
                      👤 &ldquo;{seat2Occupant}&rdquo; Olarak Oyna
                    </button>
                  ) : (
                    <div className="text-[11px] text-indigo-400/90 font-semibold">
                      {playerSeat === 2
                        ? '✓ Bu koltuk seçildi'
                        : 'Bu koltuğu seçmek için tıklayın'}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 pt-1 border-t border-slate-800">
              <label className="block text-xs font-semibold text-slate-300">
                {playerSeat === 1 && seat1Occupant
                  ? `1. Koltuk İsim Güncelle / Yeni İsimle Otur`
                  : playerSeat === 2 && seat2Occupant
                  ? `2. Koltuk İsim Güncelle / Yeni İsimle Otur`
                  : `${playerSeat}. Koltuk İçin Kullanıcı Adınız`}
              </label>
              <input
                type="text"
                required
                value={nameInputDraft}
                onChange={(e) => setNameInputDraft(e.target.value)}
                placeholder="Adınızı yazın (Örn: Bahadır)"
                className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 focus:outline-none font-display font-bold text-base text-white"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-extrabold text-sm tracking-wide transition-colors cursor-pointer shadow-lg"
            >
              {playerSeat === 1 && seat1Occupant
                ? `1. Koltuğa "${nameInputDraft.trim() || 'Oyuncu'}" Adıyla Geç`
                : playerSeat === 2 && seat2Occupant
                ? `2. Koltuğa "${nameInputDraft.trim() || 'Oyuncu'}" Adıyla Geç`
                : `${playerSeat}. Koltuğa Katıl ve Oyna`}
            </button>
          </form>
        </div>
      )}

      {/* SLIDE-OVER LEFT NAVIGATION DRAWER (Replaces Crowded Horizontal Top Tabs on Mobile) */}
      {isMenuOpen && (
        <div className="fixed inset-0 z-50 flex">
          {/* Backdrop */}
          <div
            onClick={() => setIsMenuOpen(false)}
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm transition-opacity"
          />

          {/* Drawer Panel */}
          <div className="relative w-full max-w-xs sm:max-w-sm bg-slate-900 border-r border-slate-700 h-full p-5 flex flex-col justify-between shadow-2xl z-10 overflow-y-auto">
            <div className="space-y-6">
              {/* Drawer Header */}
              <div className="flex items-center justify-between pb-4 border-b border-slate-800">
                <div>
                  <h2 className="font-display text-lg font-extrabold text-white">
                    Lingo Türkiye
                  </h2>
                  <p className="text-xs text-slate-400">Navigasyon &amp; Mod Seçimi</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsMenuOpen(false)}
                  className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Navigation Options */}
              <div className="space-y-2">
                {/* Item 1: Yarışma Modu */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('competition');
                    setIsMenuOpen(false);
                    if (wsConnected) {
                      sendWsAction({
                        action: 'set_play_mode',
                        playMode: 'competition',
                      });
                    } else {
                      setIsPaused(false);
                      setTransition((prev) => ({ ...prev, active: false }));
                      setupCompetitionWord(compStepIdx, compWordInStep);
                    }
                  }}
                  className={`w-full text-left p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                    activeTab === 'competition'
                      ? 'bg-amber-500/15 border-amber-400/80 text-amber-300 font-bold'
                      : 'bg-slate-950/70 border-slate-800 text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400">
                      <Trophy className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-display font-bold text-sm text-white">
                        Yarışma Modu
                      </div>
                      <div className="text-[11px] text-slate-400">
                        4 Etap · Canlı 2 Kişilik Ortak Masa &amp; Düello
                      </div>
                    </div>
                  </div>
                  {activeTab === 'competition' && (
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  )}
                </button>

                {/* Item 2: Antrenman Modu */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('training');
                    setIsMenuOpen(false);
                    if (wsConnected) {
                      sendWsAction({
                        action: 'set_play_mode',
                        playMode: 'training',
                        len: trainLen,
                        letter: trainLetter,
                        timerMode: trainTimerMode,
                      });
                    } else {
                      setIsPaused(false);
                      setIsStopped(false);
                      setGameOver(false);
                      setTransition((prev) => ({ ...prev, active: false }));
                      setupTrainingWord();
                    }
                  }}
                  className={`w-full text-left p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                    activeTab === 'training'
                      ? 'bg-amber-500/15 border-amber-400/80 text-amber-300 font-bold'
                      : 'bg-slate-950/70 border-slate-800 text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-emerald-500/20 text-emerald-400">
                      <Dumbbell className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-display font-bold text-sm text-white">
                        Antrenman Modu
                      </div>
                      <div className="text-[11px] text-slate-400">
                        4, 5, 6, 7 Harf · Serbest Pratik
                      </div>
                    </div>
                  </div>
                  {activeTab === 'training' && (
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  )}
                </button>

                {/* Item 3: Öğretici Kelimeler */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('matrix');
                    setIsMenuOpen(false);
                  }}
                  className={`w-full text-left p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                    activeTab === 'matrix'
                      ? 'bg-amber-500/15 border-amber-400/80 text-amber-300 font-bold'
                      : 'bg-slate-950/70 border-slate-800 text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-indigo-500/20 text-indigo-400">
                      <Grid className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-display font-bold text-sm text-white">
                        Öğretici Kelimeler
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Her harfe özel en yüksek frekanslı açılışlar
                      </div>
                    </div>
                  </div>
                  {activeTab === 'matrix' && (
                    <span className="w-2.5 h-2.5 rounded-full bg-indigo-400" />
                  )}
                </button>

                {/* Item 4: Favori Kelimeler */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('favorites');
                    setIsMenuOpen(false);
                  }}
                  className={`w-full text-left p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                    activeTab === 'favorites'
                      ? 'bg-amber-500/15 border-amber-400/80 text-amber-300 font-bold'
                      : 'bg-slate-950/70 border-slate-800 text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400">
                      <Star className="w-5 h-5 fill-amber-400" />
                    </div>
                    <div>
                      <div className="font-display font-bold text-sm text-white flex items-center gap-2">
                        <span>Favori Kelimeler</span>
                        {favoriteWords.length > 0 && (
                          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 font-mono-num">
                            {favoriteWords.length}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Kelime ara, ekle · Harf ve uzunluğa göre grupla
                      </div>
                    </div>
                  </div>
                  {activeTab === 'favorites' && (
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                  )}
                </button>

                {/* Item 5: İstatistikler */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('stats');
                    setIsMenuOpen(false);
                  }}
                  className={`w-full text-left p-3.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                    activeTab === 'stats'
                      ? 'bg-amber-500/15 border-amber-400/80 text-amber-300 font-bold'
                      : 'bg-slate-950/70 border-slate-800 text-slate-200 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-teal-500/20 text-teal-400">
                      <BarChart3 className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="font-display font-bold text-sm text-white">
                        Oyuncu İstatistikleri
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Kullanıcı bazlı kelime başarı raporları
                      </div>
                    </div>
                  </div>
                  {activeTab === 'stats' && (
                    <span className="w-2.5 h-2.5 rounded-full bg-teal-400" />
                  )}
                </button>
              </div>

              {/* Game Mode Switcher Section Inside Drawer */}
              <div className="pt-4 border-t border-slate-800 space-y-2">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Oyun Modu
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectSoloMode();
                      setIsMenuOpen(false);
                    }}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      matchType === 'solo'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <User className="w-4 h-4 text-amber-400" />
                    <span>Tek Kişilik</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleSelectDuoMode();
                      setIsMenuOpen(false);
                    }}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex flex-col items-center gap-1 transition-all cursor-pointer ${
                      matchType === 'duo'
                        ? 'bg-indigo-500/20 border-indigo-400 text-indigo-300'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Users className="w-4 h-4 text-indigo-400" />
                    <span>İki Kişilik (Masa)</span>
                  </button>
                </div>
              </div>

              {/* Quick Utilities Section Inside Drawer */}
              <div className="pt-4 border-t border-slate-800 space-y-2.5">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Hızlı Seçenekler
                </div>

                {/* Coach Toggle in Drawer - Only Active in Training Mode */}
                {activeTab === 'training' ? (
                  <button
                    type="button"
                    onClick={() => setShowCoach((p) => !p)}
                    className={`w-full py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-between cursor-pointer transition-colors ${
                      showCoach
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Brain className="w-4 h-4 text-amber-400" />
                      Canlı Koç &amp; Açılış Rehberi
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded font-extrabold ${
                        showCoach
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {showCoach ? 'AÇIK' : 'KAPALI'}
                    </span>
                  </button>
                ) : (
                  <div className="w-full py-2 px-3 rounded-xl bg-slate-950/60 border border-slate-800/80 text-[11px] text-slate-500 flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <Brain className="w-4 h-4 text-slate-600" />
                      Canlı Koç Desteği
                    </span>
                    <span className="text-[10px] text-amber-400/80 font-semibold">
                      Sadece Antrenmanda
                    </span>
                  </div>
                )}

                {/* Seat Switch in Drawer */}
                <button
                  type="button"
                  onClick={() => {
                    handleQuickSeatSwitch(playerSeat === 1 ? 2 : 1);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 text-xs font-bold text-slate-300 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-emerald-400" />
                    Koltuk Değiştir
                  </span>
                  <span className="text-[11px] text-emerald-400">
                    {playerSeat}. Koltuk ⇄ {playerSeat === 1 ? '2. Koltuk' : '1. Koltuk'}
                  </span>
                </button>

                {/* Name Change in Drawer */}
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    setNameInputDraft(playerName || getSavedUsername());
                    setShowJoinModal(true);
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-700 text-xs font-bold text-slate-300 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <User className="w-4 h-4 text-amber-400" />
                    Kullanıcı Adı Düzenle
                  </span>
                  <span className="text-[11px] text-amber-300">
                    {playerName || 'Oyuncu'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOP BAR CONTRACT: CLEAN HEADER WITH TOP-LEFT HAMBURGER MENU */}
      <header className="w-full border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-4">
          {/* Top-Left: Menu Drawer Toggle + App Brand */}
          <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsMenuOpen(true)}
              aria-label="Menüyü Aç"
              className="inline-flex items-center gap-2 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-400 font-display font-bold text-xs sm:text-sm cursor-pointer transition-colors shadow-sm"
            >
              <Menu className="w-4 h-4 sm:w-5 sm:h-5 text-amber-400" />
              <span>Menü</span>
            </button>

            <div className="flex items-center gap-2">
              <span className="font-display text-base sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap">
                Lingo Türkiye
              </span>
              <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded-full bg-slate-900 text-amber-300 font-bold border border-slate-700">
                {activeTab === 'competition'
                  ? 'Yarışma'
                  : activeTab === 'training'
                  ? 'Antrenman'
                  : activeTab === 'matrix'
                  ? 'Öğretici Kelimeler'
                  : activeTab === 'favorites'
                  ? 'Favori Kelimeler'
                  : 'İstatistik'}
              </span>
            </div>
          </div>

          {/* Top-Right: Game Mode Pill, Active User Pill & Sound Toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Mode Switcher Pill */}
            <button
              type="button"
              onClick={() => setShowModeSelectModal(true)}
              title="Oyun modunu değiştir (Tek Kişilik / İki Kişilik)"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer whitespace-nowrap shadow-sm ${
                matchType === 'solo'
                  ? 'bg-amber-500/15 border-amber-400/60 text-amber-300 hover:bg-amber-500/25'
                  : 'bg-indigo-500/15 border-indigo-400/60 text-indigo-300 hover:bg-indigo-500/25'
              }`}
            >
              {matchType === 'solo' ? (
                <>
                  <User className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden xs:inline">Tek Kişilik</span>
                  <span className="xs:hidden">Tekli</span>
                </>
              ) : (
                <>
                  <Users className="w-3.5 h-3.5 text-indigo-400" />
                  <span className="hidden xs:inline">2 Kişilik Masa</span>
                  <span className="xs:hidden">2 Kişi</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (matchType === 'solo') {
                  setShowModeSelectModal(true);
                } else {
                  setNameInputDraft(playerName || getSavedUsername());
                  setShowJoinModal(true);
                }
              }}
              title="Kullanıcı adını veya koltuğu değiştir"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-amber-300 transition-colors whitespace-nowrap cursor-pointer"
            >
              <User className="w-3.5 h-3.5 text-emerald-400" />
              <span className="max-w-[75px] sm:max-w-none truncate">{playerName || 'Oyuncu'}</span>
              {matchType === 'duo' && (
                <span className="text-[10px] text-slate-400">
                  ({playerSeat}.K)
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                const next = soundFX.toggle();
                setSoundEnabled(next);
              }}
              className="inline-flex items-center p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors shrink-0 cursor-pointer"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* MAIN WORKSPACE CONTAINER */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-1.5 sm:px-6 py-2.5 sm:py-4">
        {!isLoaded ? (
          <div className="py-24 text-center space-y-3">
            <div className="font-display text-xl font-bold text-amber-400">
              Günlük Türkçe Corpus ve Canlı Masa Yükleniyor...
            </div>
          </div>
        ) : activeTab === 'matrix' ? (
          <MatrixTab
            onStartTrainingWithLetter={handleStartTrainingFromMatrix}
            favoriteWords={favoriteWords}
            onToggleFavorite={handleToggleFavorite}
          />
        ) : activeTab === 'favorites' ? (
          <FavoritesTab
            favoriteWords={favoriteWords}
            onToggleFavorite={handleToggleFavorite}
            onAddFavorite={handleAddFavorite}
            onRemoveFavorite={handleRemoveFavorite}
            onStartTrainingWithLetter={handleStartTrainingFromMatrix}
          />
        ) : activeTab === 'stats' ? (
          <StatsTab
            currentPlayerName={playerName || 'Oyuncu'}
            onPracticeWeakLetter={(letter) =>
              handleStartTrainingFromMatrix(5, letter)
            }
          />
        ) : (
          /* ACTIVE PLAY VIEW: SINGLE ERGONOMIC ZERO-SCROLL COLUMN */
          <div className="max-w-2xl mx-auto space-y-3">
            {/* LIVE SHARED TABLE BAR: Shows all players competing at the same table in real time */}
            <div className="bg-slate-900/95 border border-slate-800 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-xs font-display font-bold text-emerald-400 whitespace-nowrap">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      wsConnected
                        ? 'bg-emerald-400 animate-pulse'
                        : 'bg-amber-400'
                    }`}
                  />
                  <Users className="w-3.5 h-3.5" />
                  Canlı Masa:
                </span>

                {tablePlayers.length === 0 ? (
                  <span className="text-xs text-slate-300 font-semibold">
                    {playerName || 'Oyuncu'} ({playerSeat}. Koltuk)
                  </span>
                ) : (
                  tablePlayers.map((tp) => {
                    const isTurn = isVersusStage && activeTurn === tp.seat;
                    const isTyping =
                      typingPlayerName &&
                      typingPlayerName.toLowerCase() ===
                        tp.playerName.toLowerCase() &&
                      currentInput.length > 1;
                    return (
                      <span
                        key={tp.clientId}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-xs font-bold border transition-colors ${
                          isTurn
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-slate-950 border-slate-800 text-slate-200'
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>{tp.playerName}</span>
                        <span className="text-[10px] text-slate-400">
                          ({tp.seat}.O)
                        </span>
                        {isTurn && (
                          <span className="text-[10px] text-amber-300 font-extrabold">
                            • SIRA ONDA
                          </span>
                        )}
                        {isTyping && (
                          <span className="text-[10px] text-emerald-300 font-normal">
                            yazıyor...
                          </span>
                        )}
                      </span>
                    );
                  })
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleQuickSeatSwitch(playerSeat === 1 ? 2 : 1)}
                  className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 cursor-pointer whitespace-nowrap"
                >
                  Koltuk: {playerSeat}.O ⇄ {playerSeat === 1 ? '2.O' : '1.O'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNameInputDraft(playerName || getSavedUsername());
                    setShowJoinModal(true);
                  }}
                  className="text-[11px] font-semibold text-slate-400 hover:text-amber-300 cursor-pointer whitespace-nowrap"
                >
                  İsim Değiştir
                </button>
              </div>
            </div>

            {/* TOP CONTROL & STAGE BAR */}
            {activeTab === 'competition' ? (
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400 flex-wrap">
                      <span className="text-amber-400 font-semibold">
                        {isVersusStage
                          ? '3. Etap Birebir Düello (1v1)'
                          : currentStageCfg.mode === 'final'
                          ? '4. Etap Büyük Final (Beraber Yarışma)'
                          : `${currentStageCfg.stage}. Etap Beraber Yarışma (Ortak Kasa)`}
                      </span>
                      <span>·</span>
                      <span>
                        {isVersusStage
                          ? `Düello Soru ${stage3QuestionNum}/8 (${wordLen} Harf)`
                          : `Kelime ${compWordInStep + 1}/${currentStageCfg.count}`}
                      </span>
                      {isVersusStage && (
                        <>
                          <span>·</span>
                          <span className="text-emerald-400 font-bold">
                            Aktif Sıra: {activeTurn}. Koltuk ({activeTurn === 1 ? seat1Label : seat2Label})
                          </span>
                        </>
                      )}
                    </div>
                    <h1 className="font-display text-base sm:text-lg font-bold text-white">
                      {currentStageCfg.desc}
                    </h1>
                  </div>

                  {/* Competition Pause / Stop / Restart Controls */}
                  <div className="flex items-center gap-1.5">
                    {!isStopped && !gameOver && (
                      <button
                        type="button"
                        onClick={() => {
                          if (wsConnected) {
                            sendWsAction({ action: 'pause_toggle' });
                          } else {
                            setIsPaused((p) => !p);
                          }
                        }}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          isPaused
                            ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                            : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        }`}
                      >
                        {isPaused ? (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            Devam
                          </>
                        ) : (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            Duraklat
                          </>
                        )}
                      </button>
                    )}

                    {!isStopped && !gameOver && (
                      <button
                        type="button"
                        onClick={handleStopCompetition}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-red-950/80 hover:bg-red-900 border border-red-500/50 text-red-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Square className="w-3.5 h-3.5" />
                        Durdur
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleRestartCompetition(0)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Yeniden
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (wsConnected) {
                          sendWsAction({ action: 'return_to_lobby' });
                        } else {
                          setInLobby(true);
                          setIsPaused(false);
                          setStatusMessage('Lobiye dönüldü.');
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-300 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Lobi
                    </button>
                  </div>
                </div>

                {/* Stage Selector Strip (No Puzzle Steps) */}
                <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-slate-800/80 no-scrollbar">
                  {STAGE_SEQUENCE.map((st) => (
                    <button
                      key={st.stepIdx}
                      type="button"
                      onClick={() => handleRestartCompetition(st.stepIdx)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        compStepIdx === st.stepIdx
                          ? 'bg-amber-500/20 border border-amber-400/60 text-amber-300 font-bold'
                          : 'bg-slate-950/60 text-slate-400 hover:text-slate-200 border border-slate-800/80'
                      }`}
                    >
                      {st.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* TRAINING MODE CONFIGURATION BAR (4, 5, 6, 7 Harf) */
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                    {[4, 5, 6, 7].map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => {
                          setTrainLen(l);
                          if (wsConnected) {
                            sendWsAction({
                              action: 'set_play_mode',
                              playMode: 'training',
                              len: l,
                              letter: trainLetter,
                              timerMode: trainTimerMode,
                            });
                          } else {
                            setTransition((prev) => ({
                              ...prev,
                              active: false,
                            }));
                            setupTrainingWord(l, trainLetter);
                          }
                        }}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          trainLen === l
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {l} Harf
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={trainLetter}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTrainLetter(val);
                        if (wsConnected) {
                          sendWsAction({
                            action: 'set_play_mode',
                            playMode: 'training',
                            len: trainLen,
                            letter: val,
                            timerMode: trainTimerMode,
                          });
                        } else {
                          setTransition((prev) => ({ ...prev, active: false }));
                          setupTrainingWord(trainLen, val);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 focus:outline-none focus:border-amber-400"
                    >
                      <option value="ALL">Rastgele Harf</option>
                      {TR_STARTING_LETTERS.map((ch) => (
                        <option key={ch} value={ch}>
                          {ch} Harfi
                        </option>
                      ))}
                    </select>

                    <select
                      value={trainTimerMode}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTrainTimerMode(val);
                        setTurnTimeLeft(val > 0 ? val : 10);
                        if (wsConnected) {
                          sendWsAction({
                            action: 'set_play_mode',
                            playMode: 'training',
                            timerMode: val,
                          });
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-semibold text-slate-200 focus:outline-none focus:border-amber-400"
                    >
                      <option value={0}>Süresiz</option>
                      <option value={10}>10 sn</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => {
                        if (wsConnected) {
                          sendWsAction({
                            action: 'set_play_mode',
                            playMode: 'training',
                            len: trainLen,
                            letter: trainLetter,
                            timerMode: trainTimerMode,
                            forceNew: true,
                          });
                        } else {
                          setTransition((prev) => ({ ...prev, active: false }));
                          setupTrainingWord();
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-100 cursor-pointer whitespace-nowrap"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                      Yeni
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* LOBBY OR ACTIVE GAME CARD */}
            {activeTab === 'competition' && inLobby ? (
              <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 sm:p-7 space-y-6 shadow-2xl">
                {/* Lobby Header */}
                <div className="text-center space-y-2">
                  <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 font-display text-xs font-extrabold uppercase tracking-wider">
                    <Radio className="w-3.5 h-3.5 animate-pulse" />
                    Lingo Türkiye Resmi Yarışma Lobisi
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                    {matchType === 'solo'
                      ? '1 Kişilik Yarışma Lobisi'
                      : '2 Kişilik Canlı Masa Lobisi'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-400 max-w-xl mx-auto">
                    {matchType === 'solo'
                      ? 'Yarışmaya Başla butonuna bastığınızda 1. Etaptan itibaren büyük finale kadar yarışırsınız.'
                      : 'Masadaki her iki yarışmacı da "Hazırım" butonuna basınca yarışma başlayacaktır.'}
                  </p>
                </div>

                {/* Mode Selector */}
                <div className="flex justify-center">
                  <div className="bg-slate-950 p-1.5 rounded-2xl border border-slate-800 inline-flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (wsConnected) {
                          sendWsAction({
                            action: 'set_match_type',
                            matchType: 'solo',
                          });
                        } else {
                          setMatchType('solo');
                          setInLobby(true);
                        }
                      }}
                      className={`px-5 py-2.5 rounded-xl font-display text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-2 ${
                        matchType === 'solo'
                          ? 'bg-amber-500 text-slate-950 shadow-md'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <User className="w-4 h-4" />
                      1 Kişilik Oyna
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (wsConnected) {
                          sendWsAction({
                            action: 'set_match_type',
                            matchType: 'duo',
                          });
                        } else {
                          setMatchType('duo');
                          setInLobby(true);
                        }
                      }}
                      className={`px-5 py-2.5 rounded-xl font-display text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center gap-2 ${
                        matchType === 'duo'
                          ? 'bg-amber-500 text-slate-950 shadow-md'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Users className="w-4 h-4" />
                      2 Kişilik Oyna
                    </button>
                  </div>
                </div>

                {matchType === 'solo' ? (
                  <div className="space-y-6 max-w-xl mx-auto">
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center font-display font-extrabold text-lg">
                          {(playerName || 'Oyuncu')[0]}
                        </div>
                        <div>
                          <div className="font-display font-bold text-white text-sm">
                            Yarışmacı: {playerName || 'Oyuncu'}
                          </div>
                          <div className="text-xs text-emerald-400 font-semibold">
                            ✓ Lobiye Giriş Yapıldı
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setNameInputDraft(playerName || getSavedUsername());
                          setShowJoinModal(true);
                        }}
                        className="text-xs text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                      >
                        İsim Değiştir
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 space-y-1">
                        <span className="text-amber-400 font-bold">1. Etap: 4 Harfli (3 Soru)</span>
                        <p className="text-slate-400">Her kelime 1.000 TL · 3/3 seri yapana +1.000 TL bonus</p>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 space-y-1">
                        <span className="text-amber-400 font-bold">2. Etap: 5 Harfli (3 Soru)</span>
                        <p className="text-slate-400">Her kelime 2.000 TL · İlk tahminde bilene +1.000 TL bonus</p>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 space-y-1">
                        <span className="text-amber-400 font-bold">3. Etap: Düello (8 Soru)</span>
                        <p className="text-slate-400">3.000 TL taban değer · İhlal yapan kelimeyi kaybeder</p>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-3 space-y-1">
                        <span className="text-amber-400 font-bold">4. Etap: Büyük Final</span>
                        <p className="text-slate-400">120 saniye · 1/2x, 1x, 2x Kasa ve +250.000 TL süper soru</p>
                      </div>
                    </div>

                    <div className="text-center pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (wsConnected) {
                            sendWsAction({ action: 'start_game' });
                          } else {
                            setInLobby(false);
                            setIsPaused(false);
                            setIsStopped(false);
                            setGameOver(false);
                            setTeamBank(0);
                            setPlayer1Bank(0);
                            setPlayer2Bank(0);
                            setCompStepIdx(0);
                            setCompWordInStep(0);
                            setCompStage1Streak(0);
                            setupCompetitionWord(0, 0, 4);
                          }
                        }}
                        className="w-full sm:w-auto px-10 py-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-extrabold text-base tracking-wide transition-all cursor-pointer shadow-xl shadow-amber-500/20 inline-flex items-center justify-center gap-2"
                      >
                        <Play className="w-5 h-5 fill-current" />
                        Yarışmaya Başla
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-6 max-w-xl mx-auto">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Seat 1 Card */}
                      <div
                        className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                          seatReady[1]
                            ? 'bg-emerald-950/50 border-emerald-400'
                            : 'bg-slate-950/70 border-slate-800'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-display font-bold text-sm text-emerald-400">
                              1. Koltuk ({seat1Label})
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                seatReady[1]
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {seatReady[1] ? '✓ HAZIR' : 'BEKLENİYOR'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 mt-1">
                            {seat1Occupant ? `Masadaki Yarışmacı: ${seat1Occupant}` : 'Boş Koltuk'}
                          </div>
                        </div>

                        {playerSeat === 1 ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (wsConnected) {
                                sendWsAction({ action: 'toggle_ready' });
                              } else {
                                setSeatReady((p) => {
                                  const next = { ...p, 1: !p[1] };
                                  if (next[1] && next[2]) {
                                    setInLobby(false);
                                    setIsPaused(false);
                                    setIsStopped(false);
                                    setGameOver(false);
                                    setupCompetitionWord(0, 0, 4);
                                  }
                                  return next;
                                });
                              }
                            }}
                            className={`w-full py-2.5 rounded-lg font-display font-bold text-xs cursor-pointer transition-colors ${
                              seatReady[1]
                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                            }`}
                          >
                            {seatReady[1] ? 'Hazır Değilim Yap' : '✓ Hazırım (Hazır Ol)'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleQuickSeatSwitch(1)}
                            className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-display font-bold text-xs cursor-pointer"
                          >
                            Bu Koltuğa Geç
                          </button>
                        )}
                      </div>

                      {/* Seat 2 Card */}
                      <div
                        className={`p-4 rounded-xl border flex flex-col justify-between gap-3 ${
                          seatReady[2]
                            ? 'bg-indigo-950/50 border-indigo-400'
                            : 'bg-slate-950/70 border-slate-800'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-display font-bold text-sm text-indigo-400">
                              2. Koltuk ({seat2Label})
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                                seatReady[2]
                                  ? 'bg-indigo-400 text-slate-950'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {seatReady[2] ? '✓ HAZIR' : 'BEKLENİYOR'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 mt-1">
                            {seat2Occupant ? `Masadaki Yarışmacı: ${seat2Occupant}` : 'Boş Koltuk'}
                          </div>
                        </div>

                        {playerSeat === 2 ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (wsConnected) {
                                sendWsAction({ action: 'toggle_ready' });
                              } else {
                                setSeatReady((p) => {
                                  const next = { ...p, 2: !p[2] };
                                  if (next[1] && next[2]) {
                                    setInLobby(false);
                                    setIsPaused(false);
                                    setIsStopped(false);
                                    setGameOver(false);
                                    setupCompetitionWord(0, 0, 4);
                                  }
                                  return next;
                                });
                              }
                            }}
                            className={`w-full py-2.5 rounded-lg font-display font-bold text-xs cursor-pointer transition-colors ${
                              seatReady[2]
                                ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                                : 'bg-indigo-400 hover:bg-indigo-300 text-slate-950'
                            }`}
                          >
                            {seatReady[2] ? 'Hazır Değilim Yap' : '✓ Hazırım (Hazır Ol)'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleQuickSeatSwitch(2)}
                            className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-display font-bold text-xs cursor-pointer"
                          >
                            Bu Koltuğa Geç
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="text-center space-y-3 pt-2">
                      <p className="text-xs text-slate-400">
                        {seatReady[1] && seatReady[2]
                          ? '✓ Her iki yarışmacı da hazır! Yarışma başlatılabilir.'
                          : 'Yarışmanın başlaması için masadaki her iki yarışmacının da "Hazırım" butonuna basması gerekir.'}
                      </p>

                      <button
                        type="button"
                        onClick={() => {
                          if (wsConnected) {
                            sendWsAction({ action: 'start_game' });
                          } else {
                            setInLobby(false);
                            setIsPaused(false);
                            setIsStopped(false);
                            setGameOver(false);
                            setTeamBank(0);
                            setPlayer1Bank(0);
                            setPlayer2Bank(0);
                            setCompStepIdx(0);
                            setCompWordInStep(0);
                            setupCompetitionWord(0, 0, 4);
                          }
                        }}
                        className="w-full sm:w-auto px-10 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-extrabold text-sm tracking-wide transition-all cursor-pointer shadow-lg inline-flex items-center justify-center gap-2"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        Yarışmayı Başlat
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* MAIN GAME CARD */
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-2.5 sm:p-5 space-y-2.5 sm:space-y-3">
              {/* STAGE 3 DUEL: SEPARATE PLAYER BANKS & EXPLICIT TURN BANNER (DUO) OR SOLO HUD */}
              {isVersusStage && (
                matchType === 'solo' ? (
                  <div className="space-y-2.5 pb-2 border-b border-slate-800/90">
                    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400 flex items-center justify-center font-display font-black text-amber-300">
                          3
                        </div>
                        <div>
                          <div className="font-display font-bold text-sm text-white flex items-center gap-2">
                            <span>3. Etap (Tek Kişilik): {wordLen} Harfli Kelimeler</span>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-extrabold">
                              Sıra Geçişi Yok
                            </span>
                          </div>
                          <div className="text-xs text-slate-300 mt-0.5">
                            Soru {stage3QuestionNum}/8 · Kelimeleri tek başınıza çözüyorsunuz (5 tahmin hakkı, her yanlışta -500 TL).
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="text-right">
                          <div className="text-[10px] text-slate-400 font-semibold">KALAN TAHMİN HAKKI</div>
                          <div className="font-mono-num text-sm sm:text-base font-extrabold text-amber-400">
                            {Math.max(0, maxAttempts - guesses.length)} / {maxAttempts} Hak
                          </div>
                        </div>
                        <div className="text-right pl-3 border-l border-slate-800">
                          <div className="text-[10px] text-slate-400 font-semibold">3. ETAP KASANIZ</div>
                          <div className="font-mono-num text-base sm:text-xl font-extrabold text-white">
                            {teamBank.toLocaleString('tr-TR')} TL
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 pb-2 border-b border-slate-800/90">
                    <div className="grid grid-cols-2 gap-2.5">
                      {/* Player 1 Individual Duel Bank */}
                      <div
                        className={`rounded-xl p-2.5 border transition-all ${
                          eliminatedSeats.includes(1)
                            ? 'bg-red-950/35 border-red-500/40 opacity-75'
                            : activeTurn === 1
                            ? 'bg-emerald-950/60 border-emerald-400 ring-2 ring-emerald-400/30 shadow-lg'
                            : 'bg-slate-950/70 border-slate-800 opacity-75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-display font-bold text-emerald-300 truncate">
                            1. Koltuk: {seat1Label}
                          </span>
                          {eliminatedSeats.includes(1) ? (
                            <span className="px-1.5 py-0.5 rounded bg-red-500/25 border border-red-400/40 text-red-200 font-display font-extrabold text-[10px] shrink-0">
                              HAKKI BİTTİ
                            </span>
                          ) : activeTurn === 1 ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-display font-extrabold text-[10px] shrink-0">
                              SIRA ONDA
                            </span>
                          ) : null}
                        </div>
                        <div className="font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                          {player1Bank.toLocaleString('tr-TR')} TL
                        </div>
                      </div>

                      {/* Player 2 Individual Duel Bank */}
                      <div
                        className={`rounded-xl p-2.5 border transition-all ${
                          eliminatedSeats.includes(2)
                            ? 'bg-red-950/35 border-red-500/40 opacity-75'
                            : activeTurn === 2
                            ? 'bg-indigo-950/60 border-indigo-400 ring-2 ring-indigo-400/30 shadow-lg'
                            : 'bg-slate-950/70 border-slate-800 opacity-75'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-display font-bold text-indigo-300 truncate">
                            2. Koltuk: {seat2Label}
                          </span>
                          {eliminatedSeats.includes(2) ? (
                            <span className="px-1.5 py-0.5 rounded bg-red-500/25 border border-red-400/40 text-red-200 font-display font-extrabold text-[10px] shrink-0">
                              HAKKI BİTTİ
                            </span>
                          ) : activeTurn === 2 ? (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-400 text-slate-950 font-display font-extrabold text-[10px] shrink-0">
                              SIRA ONDA
                            </span>
                          ) : null}
                        </div>
                        <div className="font-mono-num text-lg sm:text-xl font-extrabold text-white mt-0.5">
                          {player2Bank.toLocaleString('tr-TR')} TL
                        </div>
                      </div>
                    </div>

                    {/* High-Visibility Active Turn & Input Lock Banner */}
                    <div
                      className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-xs font-display font-bold ${
                        isMyTurn
                          ? 'bg-emerald-950/80 border-emerald-400/80 text-emerald-200'
                          : 'bg-red-950/75 border-red-500/70 text-red-200'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                            isMyTurn
                              ? 'bg-emerald-400 animate-ping'
                              : 'bg-red-400'
                          }`}
                        />
                        <span>
                          {isMyTurn
                            ? `TAHMİN SIRASI SİZDE (${playerSeat}. Koltuk - ${
                                playerName || 'Oyuncu'
                              }) — Yazıp Gönderebilirsiniz`
                            : isMySeatEliminated
                            ? `BU KELİME İÇİN TAHMİN HAKKINIZ BİTTİ — Sıra ${activeTurn}. Koltuk (${
                                activeTurn === 1 ? seat1Label : seat2Label
                              }) Yarışmacısında`
                            : `SIRA KARŞI YARIŞMACIDA (${activeTurn}. Koltuk - ${
                                activeTurn === 1 ? seat1Label : seat2Label
                              }) — Klavyeniz Kilitli`}
                        </span>
                      </div>
                      <span className="text-[11px] font-mono-num text-amber-300">
                        Soru {stage3QuestionNum}/8 · En Yüksek Kasa Finale Taşınır
                      </span>
                    </div>
                  </div>
                )
              )}

              {/* HUD Strip: Bank / Value / Timer */}
              <div className="flex items-center justify-between gap-4 pb-2.5 border-b border-slate-800/80">
                <div className="flex items-center gap-5">
                  {activeTab === 'competition' ? (
                    <>
                      {currentStageCfg.mode === 'final' ? (
                        <>
                          <div>
                            <div className="text-[10px] text-slate-400">
                              KAZANILAN FİNAL KASASI
                            </div>
                            <div className="font-mono-num text-lg sm:text-xl font-bold text-amber-400">
                              {teamBank.toLocaleString('tr-TR')} TL
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">
                              HEDEF KASA (1x)
                            </div>
                            <div className="font-mono-num text-base sm:text-lg font-bold text-emerald-400">
                              {(finalBasePot > 0 ? finalBasePot : 30000).toLocaleString('tr-TR')} TL
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400">
                              SEVİYE
                            </div>
                            <div className="font-mono-num text-xs sm:text-sm font-bold text-amber-300">
                              {wordLen === 4
                                ? '1/2x Kasa'
                                : wordLen === 5
                                ? '1x Kasa'
                                : wordLen === 6
                                ? '2x Kasa'
                                : '+250.000 TL'}
                            </div>
                          </div>
                        </>
                      ) : !isVersusStage ? (
                        <div>
                          <div className="text-[10px] text-slate-400">
                            ORTAK MASA KASASI
                          </div>
                          <div className="font-mono-num text-lg sm:text-xl font-bold text-amber-400">
                            {teamBank.toLocaleString('tr-TR')} TL
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div className="text-[10px] text-slate-400">
                            FİNALE TAŞINACAK LİDER KASA
                          </div>
                          <div className="font-mono-num text-base sm:text-lg font-bold text-amber-400">
                            {Math.max(player1Bank, player2Bank).toLocaleString(
                              'tr-TR'
                            )}{' '}
                            TL
                          </div>
                        </div>
                      )}
                      {currentStageCfg.mode !== 'final' && (
                        <div>
                          <div className="text-[10px] text-slate-400">
                            KELİME DEĞERİ
                          </div>
                          <div className="font-mono-num text-base sm:text-lg font-bold text-emerald-400">
                            {`${currentValue.toLocaleString('tr-TR')} TL`}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div>
                        <div className="text-[10px] text-slate-400">
                          ÇÖZÜLEN KELİME
                        </div>
                        <div className="font-mono-num text-lg font-bold text-emerald-400">
                          {trainSolvedCount}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-slate-400">
                          AKTİF SERİ
                        </div>
                        <div className="font-mono-num text-lg font-bold text-amber-400">
                          {trainStreak}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Active Timer Display */}
                <div className="flex items-center gap-2">
                  {activeTab === 'training' && trainTimerMode === 0 ? (
                    <div className="px-3 py-1 rounded-xl bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-300">
                      Süresiz
                    </div>
                  ) : (
                    <div
                      className={`px-3.5 py-1.5 rounded-xl border font-mono-num text-lg font-bold min-w-[68px] text-center transition-colors ${
                        (activeTab === 'competition' &&
                          currentStageCfg.mode === 'final'
                          ? finalTimeLeft
                          : turnTimeLeft) <= 3
                          ? 'bg-red-600 border-red-400 text-white'
                          : 'bg-slate-950 border-slate-700 text-amber-400'
                      }`}
                    >
                      {activeTab === 'competition' &&
                      currentStageCfg.mode === 'final'
                        ? `${finalTimeLeft} sn`
                        : `${turnTimeLeft} sn`}
                    </div>
                  )}
                </div>
              </div>

              {/* COACH SUPPORT (ONLY IN TRAINING MODE - COMPLETELY DISABLED IN COMPETITION) */}
              {activeTab === 'training' && (
                <>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setShowCoach((p) => !p)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        showCoach
                          ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                      }`}
                    >
                      <Brain className="w-3.5 h-3.5 text-amber-400" />
                      <span>{showCoach ? '🧠 Canlı Koçu Gizle' : '🧠 Canlı Koç Rehberini Aç'}</span>
                    </button>
                  </div>

                  {/* INLINE ZERO-SCROLL COACH & OPENER STRIP (ONLY WHEN USER EXPLICITLY OPENS IT) */}
                  {showCoach && !isStopped && !gameOver && !finalAwait7Decision && coachAdvice && (
                    <CoachPanel
                      advice={coachAdvice}
                      guesses={guesses}
                      canApply={!transition.active && !isPaused && isMyTurn}
                      onApplySuggestedWord={(word) => {
                        updateSharedInput(word);
                      }}
                    />
                  )}
                </>
              )}

              {/* ANIMATED 3-SECOND WORD TRANSITION BANNER */}
              <TransitionBanner
                transition={transition}
                onSkipWait={handleSkipTransitionWait}
                isFavorite={favoriteWords.includes(transition.secretWord)}
                onToggleFavorite={handleToggleFavorite}
              />

              {/* Stopped / Game Over Banner */}
              {(isStopped || gameOver) && !transition.active && (
                <div className="bg-slate-950 border border-amber-500/50 rounded-2xl p-6 text-center space-y-4">
                  <h2 className="font-display text-2xl font-bold text-white">
                    {gameOver ? 'Yarışma Tamamlandı!' : 'Yarışma Durduruldu'}
                  </h2>
                  <p className="text-sm text-slate-300">{statusMessage}</p>

                  {/* Prominent Reveal Card of Final Secret Word */}
                  {secretWord && (
                    <div className="bg-slate-900/90 border-2 border-emerald-500/60 rounded-2xl p-4 max-w-md mx-auto shadow-xl space-y-3">
                      <div className="text-xs text-emerald-400 font-extrabold uppercase tracking-wider">
                        {currentStageCfg.mode === 'final'
                          ? 'Büyük Finalde Süre Dolan Son Kelime'
                          : 'Yarışmadaki Son Kelime'}
                      </div>
                      <div className="flex items-center justify-center gap-1.5 sm:gap-2">
                        {secretWord.split('').map((char, i) => (
                          <div
                            key={i}
                            className="w-10 h-11 sm:w-12 sm:h-13 rounded-xl bg-emerald-600 border-2 border-emerald-300 text-white font-display font-extrabold text-lg sm:text-2xl flex items-center justify-center shadow-lg shadow-emerald-950/70"
                          >
                            {char}
                          </div>
                        ))}
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(secretWord)}
                          className={`px-4 py-1.5 rounded-xl border font-display font-bold text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                            favoriteWords.includes(secretWord)
                              ? 'bg-amber-500 border-amber-300 text-slate-950'
                              : 'bg-slate-950 hover:bg-amber-500 hover:text-slate-950 border-amber-400/60 text-amber-300'
                          }`}
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              favoriteWords.includes(secretWord)
                                ? 'fill-slate-950'
                                : ''
                            }`}
                          />
                          <span>
                            {favoriteWords.includes(secretWord)
                              ? 'Favorilerde Kayıtlı'
                              : 'Favorilere Ekle'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="font-mono-num text-3xl font-extrabold text-amber-400">
                    Toplam Kasa: {teamBank.toLocaleString('tr-TR')} TL
                  </div>
                  <div className="flex justify-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => handleRestartCompetition(0)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      1. Etaptan Yeniden Başlat
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRestartCompetition(compStepIdx)}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-sm cursor-pointer"
                    >
                      Bu Etabı Tekrarla
                    </button>
                  </div>
                </div>
              )}

              {/* Stage 4: 7-Letter Risk Decision Box */}
              {finalAwait7Decision && !transition.active && (
                <div className="bg-amber-950/90 border-2 border-amber-400 rounded-2xl p-6 text-center space-y-4 shadow-2xl">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-extrabold uppercase tracking-wider">
                    6 Harfli Final Sorusu Bilindi · Kasa 2 Katına Çıktı!
                  </div>
                  <h3 className="font-display text-2xl font-extrabold text-amber-300">
                    250.000 TL'lik 7 Harfli Soru Kararı
                  </h3>
                  <p className="text-sm text-amber-100/90 max-w-lg mx-auto leading-relaxed">
                    Tebrikler! 6 harfli final kelimesini bilerek kasanızı{' '}
                    <strong className="font-mono-num text-emerald-300 text-base">
                      {teamBank.toLocaleString('tr-TR')} TL
                    </strong>{' '}
                    seviyesine çıkardınız. Kalan{' '}
                    <strong className="font-mono-num text-amber-300">{finalTimeLeft} saniye</strong>{' '}
                    sürede <strong className="text-white">+250.000 TL</strong> değerindeki 7 harfli soru için devam etmek ister misiniz, yoksa mevcut kasanızı alıp çekilir misiniz?
                    <br />
                    <span className="text-xs text-rose-300 font-semibold">
                      (Devam ederseniz ve süre bitene kadar 7 harfli kelimeyi bilemezseniz kasa sıfırlanır!)
                    </span>
                  </p>
                  <div className="flex flex-wrap justify-center gap-4 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (wsConnected) {
                          sendWsAction({
                            action: 'final_7_decision',
                            accept: true,
                          });
                        } else {
                          setFinalAwait7Decision(false);
                          setFinal7Active(true);
                          setupCompetitionWord(compStepIdx, 0, 7);
                        }
                      }}
                      className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-display font-bold text-sm shadow-lg cursor-pointer transition-all"
                    >
                      250.000 TL İçin Devam Et (7 Harfli Soru)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (wsConnected) {
                          sendWsAction({
                            action: 'final_7_decision',
                            accept: false,
                          });
                        } else {
                          setFinalAwait7Decision(false);
                          setGameOver(true);
                          setStatusMessage(
                            `Tebrikler! Yarışmadan ${teamBank.toLocaleString('tr-TR')} TL ödülle çekildiniz.`
                          );
                        }
                      }}
                      className="px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-display font-bold text-sm cursor-pointer transition-all"
                    >
                      {teamBank.toLocaleString('tr-TR')} TL Kasayı Al ve Çekil
                    </button>
                  </div>
                </div>
              )}

              {/* ACTIVE LINGO BOARD & KEYBOARD */}
              {!finalAwait7Decision && (
                <>
                  <LingoBoard
                    wordLen={wordLen}
                    wordType={wordType}
                    firstLetter={secretWord[0] || ''}
                    guesses={guesses}
                    maxAttempts={maxAttempts}
                    currentInput={currentInput}
                    typingPlayerName={typingPlayerName}
                    canType={!isStopped && !gameOver && !transition.active && !isPaused && isMyTurn}
                    revealSecretWord={
                      transition.active && transition.outcome !== 'solved'
                        ? transition.secretWord
                        : gameOver || isStopped
                        ? secretWord
                        : null
                    }
                    puzzleDisplay={[]}
                    puzzlePaused={false}
                    isPaused={isPaused}
                    onResumeGame={() => {
                      if (wsConnected) {
                        sendWsAction({ action: 'pause_toggle' });
                      } else {
                        setIsPaused(false);
                      }
                    }}
                    onRestartGame={() =>
                      activeTab === 'competition'
                        ? handleRestartCompetition(compStepIdx)
                        : wsConnected
                        ? sendWsAction({
                            action: 'set_play_mode',
                            playMode: 'training',
                            len: trainLen,
                            letter: trainLetter,
                            timerMode: trainTimerMode,
                          })
                        : setupTrainingWord()
                    }
                  />

                  {/* Final Stage Pass Button: Always visible in Final stage (including 7 letters), disabled before 1st guess, unlimited passes */}
                  {!isStopped &&
                    !gameOver &&
                    activeTab === 'competition' &&
                    currentStageCfg.mode === 'final' &&
                    !transition.active && (
                      <div className="flex justify-center">
                        <button
                          type="button"
                          disabled={guesses.length < 1 || isPaused}
                          onClick={() => {
                            if (guesses.length < 1 || isPaused) return;
                            if (wsConnected) {
                              sendWsAction({ action: 'pass_word' });
                            } else {
                              triggerWordTransition(
                                'failed',
                                `KELİME PAS GEÇİLDİ · Doğru Cevap: ${secretWord}`,
                                `Pas geçilen kelimenin doğrusu "${secretWord}" idi. Aynı uzunlukta (${wordLen} harf) yeni kelimeye geçiliyor...`,
                                0,
                                () => setupCompetitionWord(compStepIdx, 0, wordLen)
                              );
                            }
                          }}
                          className={`py-2 px-5 rounded-xl font-display font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 transition-all ${
                            guesses.length >= 1 && !isPaused
                              ? 'bg-orange-600 hover:bg-orange-500 text-white shadow-md cursor-pointer'
                              : 'bg-slate-800/70 border border-slate-700/80 text-slate-500 cursor-not-allowed opacity-70'
                          }`}
                        >
                          <SkipForward className="w-4 h-4" />
                          {guesses.length >= 1
                            ? 'Kelimeyi Pas Geç (Sınırsız Pas)'
                            : 'Pas Geç (Önce En Az 1 Tahmin Yapın)'}
                        </button>
                      </div>
                    )}

                  {/* Turkish Virtual Keyboard (WhatsApp Layout) */}
                  {!isStopped && !gameOver && (
                    <TurkishKeyboard
                      onKey={handleKeyInput}
                      onVoiceInput={handleVoiceInput}
                      guesses={guesses}
                      disabled={transition.active || isPaused || !isMyTurn}
                    />
                  )}
                </>
              )}
            </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
