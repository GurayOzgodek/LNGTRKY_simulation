import React, { useState, useMemo, useEffect } from 'react';
import {
  computePlayerStats,
  getKnownUsernames,
  mergeServerWordLogs,
  getUsersWithLogs,
  deleteWordLogsForUsers,
} from '../utils/statsStorage';
import {
  Trash2,
  Play,
  CheckCircle2,
  User,
  Users,
  Flame,
  Award,
  BarChart3,
  TrendingUp,
  X,
  CheckSquare,
  Square,
  Clock,
  Sparkles,
  Target,
  HelpCircle,
} from 'lucide-react';

interface StatsTabProps {
  currentPlayerName: string;
  onPracticeWeakLetter: (letter: string) => void;
}

export const StatsTab: React.FC<StatsTabProps> = ({
  currentPlayerName,
  onPracticeWeakLetter,
}) => {
  const [filterMode, setFilterMode] = useState<
    'all' | 'competition' | 'training'
  >('all');
  const [selectedPlayer, setSelectedPlayer] = useState<string>(
    () => currentPlayerName || 'ALL'
  );
  const [refreshTick, setRefreshTick] = useState<number>(0);

  // Interactive Letter Selection in Heatmap
  const [selectedLetterDetail, setSelectedLetterDetail] = useState<string | null>(
    null
  );

  // Delete Modal State (User requested: modal with checkboxes of users with logs + select all / delete all)
  const [showDeleteModal, setShowDeleteModal] = useState<boolean>(false);
  const [selectedUsersToDelete, setSelectedUsersToDelete] = useState<string[]>(
    []
  );
  const [isDeleting, setIsDeleting] = useState<boolean>(false);

  // Sync logs from server on mount so all usernames' stats are up to date
  useEffect(() => {
    fetch('/api/stats')
      .then((r) => r.json())
      .then((data) => {
        if (data?.logs) {
          mergeServerWordLogs(data.logs);
          setRefreshTick((t) => t + 1);
        }
      })
      .catch(() => {
        // Ignore offline/fetch errors
      });
  }, []);

  const knownUsers = useMemo(() => {
    const list = getKnownUsernames();
    if (
      currentPlayerName &&
      !list.some((u) => u.toLowerCase() === currentPlayerName.toLowerCase())
    ) {
      list.unshift(currentPlayerName);
    }
    return list;
  }, [currentPlayerName, refreshTick]);

  const stats = useMemo(
    () => computePlayerStats(filterMode, selectedPlayer),
    [filterMode, selectedPlayer, refreshTick]
  );

  const usersWithLogs = useMemo(
    () => getUsersWithLogs(),
    [refreshTick]
  );

  const handleOpenDeleteModal = () => {
    setSelectedUsersToDelete([]);
    setShowDeleteModal(true);
  };

  const handleToggleUserSelection = (userName: string) => {
    setSelectedUsersToDelete((prev) => {
      const lower = userName.toLowerCase();
      if (prev.some((u) => u.toLowerCase() === lower)) {
        return prev.filter((u) => u.toLowerCase() !== lower);
      } else {
        return [...prev, userName];
      }
    });
  };

  const handleToggleSelectAll = () => {
    if (selectedUsersToDelete.length === usersWithLogs.length) {
      setSelectedUsersToDelete([]);
    } else {
      setSelectedUsersToDelete(usersWithLogs.map((u) => u.playerName));
    }
  };

  const handleExecuteDeleteSelected = async () => {
    if (selectedUsersToDelete.length === 0) return;
    setIsDeleting(true);
    try {
      await deleteWordLogsForUsers(selectedUsersToDelete, false);
      setShowDeleteModal(false);
      setSelectedUsersToDelete([]);
      setRefreshTick((t) => t + 1);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleExecuteDeleteAll = async () => {
    setIsDeleting(true);
    try {
      await deleteWordLogsForUsers([], true);
      setShowDeleteModal(false);
      setSelectedUsersToDelete([]);
      setRefreshTick((t) => t + 1);
    } finally {
      setIsDeleting(false);
    }
  };

  const activeLetterObj = useMemo(() => {
    if (!selectedLetterDetail) return null;
    return stats.letterHeatmap.find((l) => l.letter === selectedLetterDetail) || null;
  }, [selectedLetterDetail, stats.letterHeatmap]);

  return (
    <div className="space-y-6">
      {/* HEADER & FILTERS */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-amber-400" />
              <span>Kullanıcı Performans &amp; Görsel İstatistikler</span>
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              Kullanıcı bazlı detaylı başarı oranları, tahmin dağılımları ve interaktif harf analizi.
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {/* Mode Filter */}
            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
              {[
                { id: 'all', label: 'Tümü' },
                { id: 'competition', label: 'Yarışma' },
                { id: 'training', label: 'Antrenman' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setFilterMode(item.id as 'all' | 'competition' | 'training')
                  }
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    filterMode === item.id
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* DELETE STATS BUTTON (OPENS MODAL WITH USER CHECKBOXES + DELETE ALL) */}
            <button
              type="button"
              onClick={handleOpenDeleteModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-red-950/40 hover:bg-red-900/60 border border-red-500/40 text-red-300 hover:text-red-100 text-xs font-bold transition-colors cursor-pointer shadow-sm"
              title="Kullanıcı istatistiklerini seçerek veya toplu silin"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-400" />
              <span>İstatistikleri Sil</span>
            </button>
          </div>
        </div>

        {/* User Selector Strip */}
        <div className="flex items-center gap-2 flex-wrap pt-3 border-t border-slate-800/80">
          <span className="text-xs font-semibold text-slate-400 inline-flex items-center gap-1.5 mr-1">
            <Users className="w-4 h-4 text-amber-400" />
            Kullanıcı:
          </span>

          {knownUsers.map((uName) => {
            const isSelected =
              selectedPlayer !== 'ALL' &&
              selectedPlayer.toLowerCase() === uName.toLowerCase();
            const isCurrentDeviceUser =
              currentPlayerName.toLowerCase() === uName.toLowerCase();
            return (
              <button
                key={uName}
                type="button"
                onClick={() => setSelectedPlayer(uName)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'bg-amber-500 border-amber-400 text-slate-950 shadow-sm'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>{uName}</span>
                {isCurrentDeviceUser && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded ${
                      isSelected
                        ? 'bg-slate-950/20 text-slate-950'
                        : 'bg-emerald-500/20 text-emerald-400'
                    }`}
                  >
                    Siz
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSelectedPlayer('ALL')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
              selectedPlayer === 'ALL'
                ? 'bg-emerald-500 border-emerald-400 text-slate-950 shadow-sm'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            Tüm Kullanıcılar ({knownUsers.length})
          </button>
        </div>
      </div>

      {/* KPI SUMMARY CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Total Played & Win Rate */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="text-[11px] text-slate-400 font-semibold">
            {selectedPlayer === 'ALL' ? 'Toplam Kelime' : `${selectedPlayer} · Kelime`}
          </div>
          <div className="font-mono-num text-2xl font-extrabold text-white my-1">
            {stats.summary.totalWords}
          </div>
          <div className="text-[11px] text-emerald-400 font-mono-num font-semibold">
            {stats.summary.totalSolved} Doğru · %{stats.summary.winRate}
          </div>
        </div>

        {/* Win Rate Progress Graphic */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="text-[11px] text-slate-400 font-semibold flex items-center justify-between">
            <span>Başarı Oranı</span>
            <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="font-mono-num text-2xl font-extrabold text-emerald-400 my-1">
            %{stats.summary.winRate}
          </div>
          <div className="w-full bg-slate-950 h-2 rounded-full overflow-hidden border border-slate-800">
            <div
              className="bg-emerald-400 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, stats.summary.winRate)}%` }}
            />
          </div>
        </div>

        {/* Avg Attempts */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="text-[11px] text-slate-400 font-semibold">Ortalama Tahmin</div>
          <div className="font-mono-num text-2xl font-extrabold text-amber-400 my-1">
            {stats.summary.avgAttempts || '—'}
          </div>
          <div className="text-[11px] text-slate-500">Doğru kelimelerde</div>
        </div>

        {/* Avg Time */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="text-[11px] text-slate-400 font-semibold flex items-center gap-1">
            <Clock className="w-3 h-3 text-slate-400" />
            <span>Ortalama Süre</span>
          </div>
          <div className="font-mono-num text-2xl font-extrabold text-slate-100 my-1">
            {stats.summary.avgTime} sn
          </div>
          <div className="text-[11px] text-slate-500">Kelime başına</div>
        </div>

        {/* Streaks (Best & Current) */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="text-[11px] text-slate-400 font-semibold flex items-center gap-1">
            <Flame className="w-3 h-3 text-amber-400" />
            <span>En İyi / Aktif Seri</span>
          </div>
          <div className="font-mono-num text-2xl font-extrabold text-amber-400 my-1 flex items-baseline gap-1.5">
            <span>{stats.summary.bestStreak}</span>
            <span className="text-xs text-slate-500 font-normal">/ {stats.summary.currentStreak} aktif</span>
          </div>
          <div className="text-[11px] text-slate-500">Ardışık doğru</div>
        </div>

        {/* Total Money */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 flex flex-col justify-between">
          <div className="text-[11px] text-slate-400 font-semibold flex items-center gap-1">
            <Award className="w-3 h-3 text-emerald-400" />
            <span>Kazanılan Ödül</span>
          </div>
          <div className="font-mono-num text-xl font-extrabold text-emerald-400 my-1 truncate">
            {stats.summary.totalMoney.toLocaleString('tr-TR')} TL
          </div>
          <div className="text-[11px] text-red-400 font-mono-num">
            {stats.summary.invalidPenalties} Kırmızı Ceza
          </div>
        </div>
      </div>

      {/* VISUAL & INTERACTIVE CHARTS: ATTEMPT DISTRIBUTION & WORD LENGTH BREAKDOWN */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* CHART 1: ATTEMPT DISTRIBUTION HISTOGRAM */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Target className="w-4 h-4 text-emerald-400" />
                <span>Tahmin Dağılımı (Kaçıncı Denemede Bildiniz?)</span>
              </h3>
              <p className="text-xs text-slate-400">
                Kelimelerin kaçıncı denemede çözüldüğünün görsel dağılımı.
              </p>
            </div>
            <span className="text-xs font-mono-num font-bold text-slate-400">
              {stats.summary.totalWords} Kelime
            </span>
          </div>

          <div className="space-y-2.5 pt-1">
            {stats.attemptDistribution.map((item) => (
              <div key={item.attempts} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">{item.attempts}</span>
                  <span className="font-mono-num text-slate-400">
                    <strong className="text-white">{item.count}</strong> kelime (%{item.pct})
                  </span>
                </div>
                <div className="w-full bg-slate-950 h-3 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className={`${item.color} h-full rounded-full transition-all duration-500`}
                    style={{ width: `${Math.max(item.count > 0 ? 3 : 0, item.pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* CHART 2: SUCCESS & TIME BY WORD LENGTH */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-amber-400" />
              <span>Kelime Boyutuna Göre Başarı &amp; Süre Grafiği</span>
            </h3>
            <p className="text-xs text-slate-400">
              4, 5, 6 ve 7 harfli kelimelerde doğruluk oranı ve ortalama hız.
            </p>
          </div>

          {stats.byLength.length === 0 ? (
            <p className="text-xs text-slate-500 py-10 text-center">
              Bu kullanıcı için henüz tamamlanmış kelime kaydı yok.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              {[4, 5, 6, 7].map((len) => {
                const row = stats.byLength.find((b) => b.wordLength === len);
                const winRate = row ? row.winRate : 0;
                const played = row ? row.played : 0;
                const solved = row ? row.solved : 0;
                const avgTime = row ? row.avgTime : 0;

                return (
                  <div
                    key={len}
                    className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 text-center flex flex-col justify-between"
                  >
                    <div>
                      <div className="text-xs font-bold text-amber-400 font-display">
                        {len} Harfli
                      </div>
                      <div className="font-mono-num text-2xl font-black text-white mt-1">
                        %{winRate}
                      </div>
                    </div>

                    <div className="my-2.5 flex justify-center">
                      <div className="w-12 h-12 rounded-full border-4 border-slate-800 flex items-center justify-center relative">
                        <div
                          className="absolute inset-0 rounded-full border-4 border-emerald-400"
                          style={{
                            clipPath: `polygon(50% 50%, 50% 0%, ${
                              winRate >= 25 ? '100% 0%,' : ''
                            } ${winRate >= 50 ? '100% 100%,' : ''} ${
                              winRate >= 75 ? '0% 100%,' : ''
                            } ${winRate > 0 ? '0% 0%' : '50% 0%'})`,
                          }}
                        />
                        <span className="text-[10px] font-mono-num font-bold text-slate-300">
                          {solved}/{played}
                        </span>
                      </div>
                    </div>

                    <div className="text-[10px] text-slate-400 font-mono-num">
                      Ort. {avgTime > 0 ? `${avgTime} sn` : '—'}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 29 TURKISH LETTERS INTERACTIVE PERFORMANCE HEATMAP */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>29 Türk Alfabesi Harf Başarı Haritası (İnteraktif)</span>
            </h3>
            <p className="text-xs text-slate-400">
              Her harfin üstüne tıklayarak performansını inceleyin veya o harfe özel antrenman başlatın.
            </p>
          </div>

          {/* Legend */}
          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              %75+ Usta
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              %50-74 İyi
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
              &lt;%50 Zayıf
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
              Oynanmadı
            </span>
          </div>
        </div>

        {/* Heatmap Grid */}
        <div className="grid grid-cols-7 sm:grid-cols-10 md:grid-cols-15 gap-1.5 sm:gap-2">
          {stats.letterHeatmap.map((item) => {
            const isSelected = selectedLetterDetail === item.letter;
            let bgClass = 'bg-slate-950 border-slate-800 text-slate-400';
            if (item.status === 'mastered') {
              bgClass = 'bg-emerald-950/70 border-emerald-500/80 text-emerald-300 hover:bg-emerald-900/70';
            } else if (item.status === 'good') {
              bgClass = 'bg-amber-950/70 border-amber-500/80 text-amber-300 hover:bg-amber-900/70';
            } else if (item.status === 'poor') {
              bgClass = 'bg-rose-950/70 border-rose-500/80 text-rose-300 hover:bg-rose-900/70';
            }

            return (
              <button
                key={item.letter}
                type="button"
                onClick={() =>
                  setSelectedLetterDetail((prev) =>
                    prev === item.letter ? null : item.letter
                  )
                }
                className={`p-2 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-between ${bgClass} ${
                  isSelected ? 'ring-2 ring-amber-400 scale-105 z-10 shadow-lg' : ''
                }`}
              >
                <span className="font-display font-extrabold text-base sm:text-lg">
                  {item.letter}
                </span>
                <span className="text-[10px] font-mono-num font-semibold mt-0.5">
                  {item.played > 0 ? `%{item.winRate}` : '—'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Letter Detail Card when clicked */}
        {activeLetterObj && (
          <div className="mt-3 bg-slate-950 border border-amber-500/50 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 animate-in fade-in duration-200">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-400 flex items-center justify-center font-display font-black text-2xl text-amber-300">
                {activeLetterObj.letter}
              </div>
              <div>
                <div className="font-display font-bold text-white text-sm sm:text-base">
                  &ldquo;{activeLetterObj.letter}&rdquo; Harfi Performans Detayı
                </div>
                <div className="text-xs text-slate-300 font-mono-num mt-0.5">
                  {activeLetterObj.played > 0
                    ? `${activeLetterObj.solved} / ${activeLetterObj.played} Doğru · Başarı: %${activeLetterObj.winRate}`
                    : 'Henüz bu başlangıç harfiyle oynanmış kelime bulunmuyor.'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onPracticeWeakLetter(activeLetterObj.letter)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow"
              >
                <Play className="w-3.5 h-3.5" />
                <span>&ldquo;{activeLetterObj.letter}&rdquo; İle Özel Antrenman Başlat</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedLetterDetail(null)}
                className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* STAGE-BY-STAGE SUCCESS & EARNINGS TABLE */}
      {stats.byStage.length > 0 && (
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-400" />
            <span>Etap Bazında Başarı &amp; Kazanılan Para</span>
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2 font-medium">Etap</th>
                  <th className="pb-2 font-medium">Oynanan</th>
                  <th className="pb-2 font-medium">Doğru</th>
                  <th className="pb-2 font-medium">Başarı Oranı</th>
                  <th className="pb-2 font-medium">Ort. Tahmin</th>
                  <th className="pb-2 font-medium text-right">Kazanılan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono-num">
                {stats.byStage.map((s) => (
                  <tr key={s.stage}>
                    <td className="py-2.5 font-sans font-semibold text-white">
                      {s.stage === 0
                        ? 'Antrenman Modu'
                        : s.stage === 4
                        ? '4. Etap (Büyük Final)'
                        : `${s.stage}. Etap`}
                    </td>
                    <td className="py-2.5 text-slate-300">{s.played}</td>
                    <td className="py-2.5 text-emerald-400">{s.solved}</td>
                    <td className="py-2.5 text-amber-300 font-bold">%{s.winRate}</td>
                    <td className="py-2.5 text-slate-300">
                      {s.avgAttempts > 0 ? s.avgAttempts : '—'}
                    </td>
                    <td className="py-2.5 text-emerald-400 font-bold text-right">
                      {s.money.toLocaleString('tr-TR')} TL
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* RECENT WORDS HISTORY */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
        <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-400" />
          <span>Son Oynanan Kelimeler ({selectedPlayer === 'ALL' ? 'Tümü' : selectedPlayer})</span>
        </h3>

        {stats.recentLogs.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Henüz kaydedilmiş kelime geçmişi bulunmuyor.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="pb-2 font-medium">Oyuncu</th>
                  <th className="pb-2 font-medium">Kelime</th>
                  <th className="pb-2 font-medium">Etap</th>
                  <th className="pb-2 font-medium">Sonuç</th>
                  <th className="pb-2 font-medium">Tahmin</th>
                  <th className="pb-2 font-medium">Süre</th>
                  <th className="pb-2 font-medium text-right">Ödül</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 font-mono-num">
                {stats.recentLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 font-sans font-semibold text-white">
                      {log.playerName}
                    </td>
                    <td className="py-2 font-display font-bold text-amber-300 tracking-wider">
                      {log.secretWord}
                    </td>
                    <td className="py-2 text-slate-400 font-sans text-xs">
                      {log.stage === 0
                        ? 'Antrenman'
                        : log.stage === 4
                        ? 'Final'
                        : `${log.stage}. Etap`}
                    </td>
                    <td className="py-2">
                      {log.solved ? (
                        <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Bildiniz
                        </span>
                      ) : log.invalidWordPenalty ? (
                        <span className="text-red-400 font-bold">
                          Kırmızı ({log.invalidReason || 'Ceza'})
                        </span>
                      ) : (
                        <span className="text-slate-400">Bilemedi</span>
                      )}
                    </td>
                    <td className="py-2 text-slate-300">{log.attemptsUsed}</td>
                    <td className="py-2 text-slate-400">{log.timeSpentSec} sn</td>
                    <td className="py-2 text-emerald-400 font-bold text-right">
                      {log.moneyEarned > 0
                        ? `+${log.moneyEarned.toLocaleString('tr-TR')} TL`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* USER-REQUESTED DELETE STATS MODAL WITH CHECKBOXES & SELECT ALL */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* Backdrop */}
          <div
            onClick={() => !isDeleting && setShowDeleteModal(false)}
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm transition-opacity"
          />

          {/* Modal Container */}
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl p-5 sm:p-6 shadow-2xl z-10 space-y-4">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 text-red-400">
                <Trash2 className="w-5 h-5" />
                <h3 className="font-display text-lg font-bold text-white">
                  İstatistikleri Sil &amp; Temizle
                </h3>
              </div>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setShowDeleteModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-300">
              Girdisi olan kullanıcıları aşağıdan tek tek işaretleyerek silebilir ya da tüm istatistik kayıtlarını tek seferde sıfırlayabilirsiniz.
            </p>

            {usersWithLogs.length === 0 ? (
              <div className="py-8 text-center text-slate-400 text-xs">
                Sistemde silinecek kayıtlı kullanıcı istatistiği bulunamadı.
              </div>
            ) : (
              <div className="space-y-3">
                {/* Select All Bar */}
                <div className="flex items-center justify-between bg-slate-950 px-3.5 py-2.5 rounded-xl border border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="flex items-center gap-2 font-bold text-slate-200 hover:text-amber-400 cursor-pointer"
                  >
                    {selectedUsersToDelete.length === usersWithLogs.length ? (
                      <CheckSquare className="w-4 h-4 text-amber-400" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500" />
                    )}
                    <span>
                      {selectedUsersToDelete.length === usersWithLogs.length
                        ? 'Seçimleri Kaldır'
                        : 'Hepsini Seç'}
                    </span>
                  </button>

                  <span className="text-[11px] font-mono-num text-slate-400">
                    {selectedUsersToDelete.length} / {usersWithLogs.length} kullanıcı seçildi
                  </span>
                </div>

                {/* Users List with Checkboxes */}
                <div className="max-h-60 overflow-y-auto space-y-2 pr-1 divide-y divide-slate-800/40">
                  {usersWithLogs.map((u) => {
                    const isChecked = selectedUsersToDelete.some(
                      (n) => n.toLowerCase() === u.playerName.toLowerCase()
                    );
                    const isCurrent =
                      currentPlayerName.toLowerCase() === u.playerName.toLowerCase();

                    return (
                      <div
                        key={u.playerName}
                        onClick={() => handleToggleUserSelection(u.playerName)}
                        className={`pt-2 flex items-center justify-between gap-3 p-2.5 rounded-xl border transition-all cursor-pointer ${
                          isChecked
                            ? 'bg-red-950/30 border-red-500/60 text-white'
                            : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-red-400 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-600 shrink-0" />
                          )}
                          <div>
                            <div className="font-display font-bold text-sm text-white flex items-center gap-1.5">
                              <span>{u.playerName}</span>
                              {isCurrent && (
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-emerald-300">
                                  Bu Cihaz
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono-num">
                              {u.solved}/{u.count} Doğru kelime
                            </div>
                          </div>
                        </div>

                        <div className="text-right text-[11px] text-slate-400 font-mono-num">
                          {u.count} Kayıt
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleExecuteDeleteAll}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-red-900/40 hover:text-red-200 border border-slate-700 text-xs font-bold text-slate-300 transition-colors cursor-pointer"
              >
                💥 Tüm İstatistikleri Sıfırla
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setShowDeleteModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Vazgeç
                </button>

                <button
                  type="button"
                  disabled={isDeleting || selectedUsersToDelete.length === 0}
                  onClick={handleExecuteDeleteSelected}
                  className={`px-4 py-2 rounded-xl text-xs font-display font-bold transition-all ${
                    selectedUsersToDelete.length > 0 && !isDeleting
                      ? 'bg-red-600 hover:bg-red-500 text-white cursor-pointer shadow-md'
                      : 'bg-slate-800 text-slate-500 cursor-not-allowed opacity-60'
                  }`}
                >
                  {isDeleting
                    ? 'Siliniyor...'
                    : `Seçilenleri Sil (${selectedUsersToDelete.length})`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
