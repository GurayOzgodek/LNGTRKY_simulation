import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, AlertOctagon, XCircle, FastForward, Star } from 'lucide-react';

export interface TransitionState {
  active: boolean;
  outcome: 'solved' | 'invalid_red' | 'failed';
  title: string;
  subtitle: string;
  secretWord: string;
  submittedWord?: string;
  earnedMoney: number;
  countdown: number; // 3, 2, 1
}

interface TransitionBannerProps {
  transition: TransitionState;
  onSkipWait: () => void;
  isFavorite?: boolean;
  onToggleFavorite?: (word: string) => void;
}

export const TransitionBanner: React.FC<TransitionBannerProps> = ({
  transition,
  onSkipWait,
  isFavorite = false,
  onToggleFavorite,
}) => {
  return (
    <AnimatePresence>
      {transition.active && (
        <motion.div
          key="word-transition-banner"
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -12, scale: 0.96 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className={`w-full rounded-2xl border p-4 shadow-2xl backdrop-blur-md ${
            transition.outcome === 'solved'
              ? 'bg-emerald-950/90 border-emerald-500/70 text-emerald-50'
              : transition.outcome === 'invalid_red'
              ? 'bg-red-950/95 border-red-500 text-red-50'
              : 'bg-amber-950/90 border-amber-500/70 text-amber-50'
          }`}
        >
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            {/* Left: Animated Icon + Outcome Message */}
            <div className="flex items-start gap-3.5">
              <motion.div
                initial={{ scale: 0.5, rotate: -12 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 18 }}
                className={`p-2.5 rounded-xl shrink-0 ${
                  transition.outcome === 'solved'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : transition.outcome === 'invalid_red'
                    ? 'bg-red-500/25 text-red-400'
                    : 'bg-amber-500/20 text-amber-400'
                }`}
              >
                {transition.outcome === 'solved' ? (
                  <CheckCircle2 className="w-7 h-7" />
                ) : transition.outcome === 'invalid_red' ? (
                  <AlertOctagon className="w-7 h-7" />
                ) : (
                  <XCircle className="w-7 h-7" />
                )}
              </motion.div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-lg font-bold tracking-tight">
                    {transition.title}
                  </span>
                  {transition.earnedMoney > 0 && (
                    <span className="font-mono-num text-sm font-bold text-emerald-300">
                      · +{transition.earnedMoney.toLocaleString('tr-TR')} TL
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm opacity-90">{transition.subtitle}</p>

                {/* Reveal Secret Word Tiles + Add to Favorites Button */}
                <div className="pt-2 flex items-center gap-2.5 flex-wrap">
                  <span
                    className={`text-xs sm:text-sm font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg border ${
                      transition.outcome === 'solved'
                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                        : 'bg-emerald-950/90 border-emerald-400 text-emerald-300 shadow-md'
                    }`}
                  >
                    {transition.outcome === 'solved'
                      ? 'Doğru Kelime:'
                      : 'Doğrusu:'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {transition.secretWord.split('').map((ch, idx) => (
                      <motion.span
                        key={idx}
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: idx * 0.04 }}
                        className="w-8 h-9 sm:w-10 sm:h-11 rounded-lg flex items-center justify-center font-display font-extrabold text-base sm:text-lg border-2 bg-emerald-600 border-emerald-300 text-white shadow-lg"
                      >
                        {ch}
                      </motion.span>
                    ))}
                  </div>

                  {onToggleFavorite && transition.secretWord && (
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(transition.secretWord)}
                      className={`px-3 py-1.5 rounded-xl border font-display font-bold text-xs inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-md ${
                        isFavorite
                          ? 'bg-amber-500 border-amber-300 text-slate-950'
                          : 'bg-slate-900/90 hover:bg-amber-500 hover:text-slate-950 border-amber-400/60 text-amber-300'
                      }`}
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          isFavorite ? 'fill-slate-950' : ''
                        }`}
                      />
                      <span>
                        {isFavorite ? 'Favorilerde Kayıtlı' : 'Favorilere Ekle'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right: 3-Second Countdown Ring & Immediate Skip Button */}
            <div className="flex items-center gap-3 self-end sm:self-center shrink-0 bg-black/30 px-3.5 py-2.5 rounded-xl border border-white/10">
              <div className="relative w-11 h-11 flex items-center justify-center">
                <svg className="w-11 h-11 -rotate-90" viewBox="0 0 40 40">
                  <circle
                    cx="20"
                    cy="20"
                    r="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    className="opacity-20"
                  />
                  <motion.circle
                    cx="20"
                    cy="20"
                    r="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={100.5}
                    animate={{
                      strokeDashoffset: 100.5 * (1 - transition.countdown / 3),
                    }}
                    transition={{ duration: 0.35 }}
                    className={
                      transition.outcome === 'solved'
                        ? 'text-emerald-400'
                        : transition.outcome === 'invalid_red'
                        ? 'text-red-400'
                        : 'text-amber-400'
                    }
                  />
                </svg>
                <motion.span
                  key={transition.countdown}
                  initial={{ scale: 1.35, opacity: 0.5 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.2 }}
                  className="absolute font-mono-num text-base font-bold"
                >
                  {transition.countdown}
                </motion.span>
              </div>

              <div className="text-left">
                <div className="text-[11px] opacity-75">Sonraki Kelime</div>
                <div className="font-mono-num text-xs font-semibold">
                  {transition.countdown} sn içinde...
                </div>
                <button
                  type="button"
                  onClick={onSkipWait}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-2 hover:opacity-100 opacity-85 cursor-pointer whitespace-nowrap"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  Hemen Geç
                </button>
              </div>
            </div>
          </div>

          {/* Smooth 3-second bottom progress bar */}
          <div className="mt-3 h-1.5 w-full bg-black/30 rounded-full overflow-hidden">
            <motion.div
              initial={{ width: '100%' }}
              animate={{ width: `${((transition.countdown - 1) / 3) * 100}%` }}
              transition={{ duration: 0.9, ease: 'linear' }}
              className={`h-full rounded-full ${
                transition.outcome === 'solved'
                  ? 'bg-emerald-400'
                  : transition.outcome === 'invalid_red'
                  ? 'bg-red-400'
                  : 'bg-amber-400'
              }`}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
