import React, { useState, useRef, useEffect, useCallback } from 'react';
import { GuessRecord, TileColor } from '../utils/wordEngine';
import { Delete, CornerDownLeft, Mic, Lock, X, ExternalLink, AlertCircle } from 'lucide-react';

interface TurkishKeyboardProps {
  onKey: (key: string) => void;
  onVoiceInput?: (spokenText: string) => void;
  guesses: GuessRecord[];
  disabled?: boolean;
}

const KEY_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', 'Ğ', 'Ü'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ş', 'İ'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M', 'Ö', 'Ç', 'SIL'],
];

export const TurkishKeyboard: React.FC<TurkishKeyboardProps> = ({
  onKey,
  onVoiceInput,
  guesses,
  disabled = false,
}) => {
  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [voiceNotice, setVoiceNotice] = useState<string>('');
  const [showMicModal, setShowMicModal] = useState<boolean>(false);

  const onKeyRef = useRef(onKey);
  const onVoiceInputRef = useRef(onVoiceInput);
  const backspaceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const backspaceIntervalRef = useRef<ReturnType<typeof setInterval> | null>(
    null
  );
  const recognitionRef = useRef<any>(null);
  const isListeningRef = useRef<boolean>(false);
  const isHoldingButtonRef = useRef<boolean>(false);
  const hasReceivedResultRef = useRef<boolean>(false);
  const voiceNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onKeyRef.current = onKey;
  }, [onKey]);

  useEffect(() => {
    onVoiceInputRef.current = onVoiceInput;
  }, [onVoiceInput]);

  const triggerHaptic = (ms: number = 8) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(ms);
      }
    } catch {
      // Ignore on unsupported devices
    }
  };

  const requestMicPermission = useCallback(async (): Promise<boolean> => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        setVoiceNotice('Tarayıcınız mikrofon erişimini desteklemiyor.');
        return false;
      }
      setVoiceNotice('Mikrofon izni isteniyor...');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setVoiceNotice('Mikrofon izni verildi! Şimdi basılı tutarak konuşabilirsiniz.');
      setShowMicModal(false);
      return true;
    } catch (err: any) {
      console.warn('Microphone permission request error:', err);
      setShowMicModal(true);
      setVoiceNotice('Mikrofon erişim izni engellendi (Yardım için tıklayın).');
      return false;
    }
  }, []);

  const launchRecognitionSession = useCallback(() => {
    if (!isHoldingButtonRef.current) return;

    const SpeechRecognition =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition ||
          (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRecognition) return;

    try {
      if (recognitionRef.current) {
        const oldRec = recognitionRef.current;
        oldRec.onresult = null;
        oldRec.onerror = null;
        oldRec.onend = null;
        try {
          oldRec.abort();
        } catch {}
      }

      const rec = new SpeechRecognition();
      rec.lang = 'tr-TR';
      // Keep session open while holding button down
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        if (!isHoldingButtonRef.current) {
          try {
            rec.abort();
          } catch {}
          return;
        }
        isListeningRef.current = true;
        setIsListening(true);
        setVoiceNotice('Dinleniyor... Kelimeyi söyleyin');
      };

      rec.onresult = (event: any) => {
        // STRICT GUARD: Only accept speech while user is physically holding the button
        if (!isHoldingButtonRef.current || !isListeningRef.current) {
          return;
        }
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += (event.results[i][0]?.transcript || '') + ' ';
        }
        const clean = transcript.trim();
        if (clean && isHoldingButtonRef.current && onVoiceInputRef.current) {
          hasReceivedResultRef.current = true;
          onVoiceInputRef.current(clean);
          setVoiceNotice(`Algılandı: "${clean}"`);
        }
      };

      rec.onerror = (event: any) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          isHoldingButtonRef.current = false;
          isListeningRef.current = false;
          setIsListening(false);
          setShowMicModal(true);
          setVoiceNotice('Mikrofon izni engellendi (Açmak için tıklayın).');
        }
        // Ignore 'no-speech' or 'aborted' while user is holding button so it doesn't interrupt
      };

      rec.onend = () => {
        // If user is STILL holding the button down, keep listening seamlessly
        if (isHoldingButtonRef.current) {
          try {
            rec.start();
            return;
          } catch {
            // Fallback to creating a fresh instance if start() throws
            setTimeout(() => {
              if (isHoldingButtonRef.current) {
                launchRecognitionSession();
              }
            }, 60);
            return;
          }
        }
        isListeningRef.current = false;
        setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      if (!isHoldingButtonRef.current) {
        isListeningRef.current = false;
        setIsListening(false);
      }
    }
  }, []);

  const startListening = useCallback(() => {
    if (disabled || isHoldingButtonRef.current) return;

    const SpeechRecognition =
      typeof window !== 'undefined'
        ? (window as any).SpeechRecognition ||
          (window as any).webkitSpeechRecognition
        : null;

    if (!SpeechRecognition) {
      setVoiceNotice('Tarayıcınız ses tanımayı desteklemiyor (Chrome/Edge önerilir).');
      if (voiceNoticeTimerRef.current) clearTimeout(voiceNoticeTimerRef.current);
      voiceNoticeTimerRef.current = setTimeout(() => setVoiceNotice(''), 3000);
      return;
    }

    if (voiceNoticeTimerRef.current) {
      clearTimeout(voiceNoticeTimerRef.current);
    }

    isHoldingButtonRef.current = true;
    isListeningRef.current = true;
    hasReceivedResultRef.current = false;
    setIsListening(true);
    setVoiceNotice('Dinleniyor... Kelimeyi söyleyin');
    triggerHaptic(18);

    launchRecognitionSession();
  }, [disabled, launchRecognitionSession]);

  const stopListening = useCallback(() => {
    if (!isHoldingButtonRef.current && !isListeningRef.current) return;

    isHoldingButtonRef.current = false;
    isListeningRef.current = false;
    setIsListening(false);
    triggerHaptic(10);

    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try {
        // Instantly nullify callbacks and abort so no trailing audio bleeds into next row
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        rec.abort();
      } catch {}
    }

    if (!hasReceivedResultRef.current) {
      setVoiceNotice('Basılı tutarken kelimeyi yüksek sesle söyleyin.');
    }

    if (voiceNoticeTimerRef.current) clearTimeout(voiceNoticeTimerRef.current);
    voiceNoticeTimerRef.current = setTimeout(() => setVoiceNotice(''), 2200);
  }, []);

  // Global safety listener: when user releases mouse/finger anywhere on screen, stop listening
  useEffect(() => {
    const handleGlobalRelease = () => {
      if (isHoldingButtonRef.current || isListeningRef.current) {
        stopListening();
      }
    };
    window.addEventListener('pointerup', handleGlobalRelease);
    window.addEventListener('pointercancel', handleGlobalRelease);
    window.addEventListener('mouseup', handleGlobalRelease);
    window.addEventListener('touchend', handleGlobalRelease);
    window.addEventListener('touchcancel', handleGlobalRelease);
    window.addEventListener('blur', handleGlobalRelease);
    return () => {
      window.removeEventListener('pointerup', handleGlobalRelease);
      window.removeEventListener('pointercancel', handleGlobalRelease);
      window.removeEventListener('mouseup', handleGlobalRelease);
      window.removeEventListener('touchend', handleGlobalRelease);
      window.removeEventListener('touchcancel', handleGlobalRelease);
      window.removeEventListener('blur', handleGlobalRelease);
    };
  }, [stopListening]);

  useEffect(() => {
    return () => {
      isHoldingButtonRef.current = false;
      isListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onresult = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.abort();
        } catch {}
      }
      if (voiceNoticeTimerRef.current) {
        clearTimeout(voiceNoticeTimerRef.current);
      }
    };
  }, []);

  const stopBackspaceRepeat = useCallback(() => {
    if (backspaceTimerRef.current) {
      clearTimeout(backspaceTimerRef.current);
      backspaceTimerRef.current = null;
    }
    if (backspaceIntervalRef.current) {
      clearInterval(backspaceIntervalRef.current);
      backspaceIntervalRef.current = null;
    }
    setPressedKey(null);
  }, []);

  useEffect(() => {
    return () => stopBackspaceRepeat();
  }, [stopBackspaceRepeat]);

  const handleKeyPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    key: string
  ) => {
    e.preventDefault();
    if (disabled) return;

    setPressedKey(key);
    triggerHaptic();
    onKeyRef.current(key);

    // Support press-and-hold rapid delete on SİL key
    if (key === 'SIL') {
      stopBackspaceRepeat();
      setPressedKey('SIL');
      backspaceTimerRef.current = setTimeout(() => {
        backspaceIntervalRef.current = setInterval(() => {
          triggerHaptic();
          onKeyRef.current('SIL');
        }, 75);
      }, 320);
    }
  };

  const handleKeyPointerUpOrLeave = () => {
    stopBackspaceRepeat();
  };

  // Fallback for keyboard accessibility (Enter/Space on focused button)
  const handleKeyClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    key: string
  ) => {
    if (disabled) return;
    // detail === 0 means triggered by keyboard accessibility rather than pointer
    if (e.detail === 0) {
      onKeyRef.current(key);
    }
  };

  // Determine best known status per letter across valid guesses
  const keyColors = React.useMemo(() => {
    const map: Record<string, TileColor> = {};
    for (const g of guesses) {
      if (g.isInvalid) continue;
      for (let i = 0; i < g.word.length; i++) {
        const ch = g.word[i];
        const col = g.colors[i];
        if (!ch || ch === '-' || ch === '!') continue;
        const prev = map[ch];
        if (col === 'green') {
          map[ch] = 'green';
        } else if (col === 'yellow' && prev !== 'green') {
          map[ch] = 'yellow';
        } else if (col === 'gray' && !prev) {
          map[ch] = 'gray';
        }
      }
    }
    return map;
  }, [guesses]);

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="w-full max-w-2xl mx-auto select-none space-y-1.5 pt-1.5 -mx-2 sm:mx-0 px-0.5 sm:px-2 touch-manipulation"
    >
      {KEY_ROWS.map((row, rIdx) => (
        <div
          key={rIdx}
          className={`flex justify-center gap-[3px] sm:gap-1.5 w-full ${
            rIdx === 1 ? 'px-1.5 sm:px-4' : rIdx === 2 ? 'pl-1 sm:pl-4 pr-0' : ''
          }`}
        >
          {row.map((key) => {
            const isBackspace = key === 'SIL';
            const status = keyColors[key];
            const isPressed = pressedKey === key;

            let btnStyle =
              'bg-slate-800/95 border-slate-600/90 border-b-slate-950 text-white shadow-sm';
            if (isBackspace) {
              btnStyle =
                'bg-rose-950/90 border-rose-500/70 border-b-rose-950 text-rose-100 shadow-sm';
            } else if (status === 'green') {
              btnStyle =
                'bg-emerald-600 border-emerald-400 border-b-emerald-900 text-white shadow-sm';
            } else if (status === 'yellow') {
              btnStyle =
                'bg-amber-500 border-amber-300 border-b-amber-800 text-slate-950 shadow-sm';
            } else if (status === 'gray') {
              btnStyle =
                'bg-slate-900/95 border-slate-800 border-b-slate-950 text-slate-500';
            }

            return (
              <button
                key={key}
                type="button"
                disabled={disabled}
                onPointerDown={(e) => handleKeyPointerDown(e, key)}
                onPointerUp={handleKeyPointerUpOrLeave}
                onPointerCancel={handleKeyPointerUpOrLeave}
                onPointerLeave={handleKeyPointerUpOrLeave}
                onClick={(e) => handleKeyClick(e, key)}
                className={`relative ${
                  isBackspace
                    ? 'flex-[1.45] min-w-[46px] sm:min-w-[68px]'
                    : 'flex-1 min-w-0'
                } h-[52px] sm:h-14 rounded-lg sm:rounded-xl border border-b-[3px] font-display font-extrabold text-[15px] sm:text-base flex items-center justify-center transition-transform duration-75 cursor-pointer disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap ${
                  isPressed ? 'scale-95 brightness-125 translate-y-[1px]' : ''
                } ${btnStyle}`}
              >
                {/* Native Mobile Style Floating Magnifier Popup on Touch */}
                {isPressed && !isBackspace && (
                  <span className="pointer-events-none absolute -top-12 left-1/2 -translate-x-1/2 z-40 w-11 h-11 rounded-xl bg-amber-400 text-slate-950 font-display font-black text-xl flex items-center justify-center shadow-xl border-2 border-white">
                    {key}
                  </span>
                )}

                {isBackspace ? (
                  <span className="inline-flex items-center gap-0.5 sm:gap-1 font-extrabold">
                    <Delete className="w-4 h-4 sm:w-5 sm:h-5" />
                    <span className="text-[11px] sm:text-xs">SİL</span>
                  </span>
                ) : (
                  <span className="leading-none">{key}</span>
                )}
              </button>
            );
          })}
        </div>
      ))}

      {/* Live Voice Status Feedback Banner */}
      {(isListening || voiceNotice) && (
        <div
          onClick={() => {
            if (voiceNotice.includes('izin') || voiceNotice.includes('engellendi')) {
              setShowMicModal(true);
            }
          }}
          className={`flex items-center justify-center gap-2 py-1.5 px-3 rounded-xl text-xs font-bold transition-all shadow-md select-none border ${
            voiceNotice.includes('izin') || voiceNotice.includes('engellendi')
              ? 'bg-amber-950/90 border-amber-500/70 text-amber-200 cursor-pointer hover:bg-amber-900/90'
              : 'bg-slate-900 border-slate-700'
          }`}
        >
          {isListening ? (
            <>
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
              <Mic className="w-4 h-4 text-red-400 animate-bounce" />
              <span className="text-red-300 font-extrabold">{voiceNotice || 'Dinleniyor... Kelimeyi söyleyin'}</span>
              <span className="text-[10px] text-slate-400 font-normal hidden xs:inline">(Bırakınca kutulara yazar)</span>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              {voiceNotice.includes('izin') || voiceNotice.includes('engellendi') ? (
                <>
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-amber-300">{voiceNotice}</span>
                  <span className="underline ml-1 text-amber-400 text-[11px]">İzin Rehberi</span>
                </>
              ) : (
                <span className="text-emerald-400 font-semibold">{voiceNotice}</span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Row 4: Voice Hold-to-Talk Button + Submit Action Row */}
      <div className="flex items-center gap-2 pt-0.5">
        <button
          type="button"
          disabled={disabled}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            e.preventDefault();
            startListening();
          }}
          onPointerUp={(e) => {
            e.preventDefault();
            stopListening();
          }}
          onPointerCancel={() => {
            stopListening();
          }}
          className={`flex-1 h-[50px] sm:h-13 rounded-xl border border-b-[3px] font-display font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 shadow-lg transition-all duration-75 cursor-pointer disabled:opacity-40 disabled:pointer-events-none select-none touch-none ${
            isListening
              ? 'bg-red-600 hover:bg-red-500 border-red-300 border-b-red-950 text-white ring-4 ring-red-500/50 scale-[0.98]'
              : 'bg-indigo-600 hover:bg-indigo-500 border-indigo-400 border-b-indigo-950 text-white active:scale-[0.98]'
          }`}
          title="Basılı tutarak kelimeyi söyleyin, bırakınca kutulara yazılsın"
        >
          <Mic className={`w-4 h-4 sm:w-5 sm:h-5 shrink-0 ${isListening ? 'animate-bounce text-yellow-300' : 'text-indigo-200'}`} />
          <span className="whitespace-nowrap">
            {isListening ? 'Dinleniyor... (Bırakınca Durur)' : 'Basılı Tut & Konuş'}
          </span>
        </button>

        <button
          type="button"
          disabled={disabled}
          onPointerDown={(e) => handleKeyPointerDown(e, 'OK')}
          onPointerUp={handleKeyPointerUpOrLeave}
          onPointerCancel={handleKeyPointerUpOrLeave}
          onPointerLeave={handleKeyPointerUpOrLeave}
          onClick={(e) => handleKeyClick(e, 'OK')}
          className={`flex-[1.25] h-[50px] sm:h-13 rounded-xl bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 border-b-[3px] border-b-emerald-900 text-white font-display font-extrabold text-xs sm:text-sm flex items-center justify-center gap-1.5 sm:gap-2 shadow-lg transition-transform duration-75 cursor-pointer disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap ${
            pressedKey === 'OK' ? 'scale-[0.98] brightness-110 translate-y-[1px]' : ''
          }`}
        >
          <span>CEVABI GÖNDER</span>
          <CornerDownLeft className="w-4 h-4 sm:w-5 sm:h-5" />
        </button>
      </div>

      {/* Microphone Permission Helper Modal */}
      {showMicModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/50 rounded-2xl p-5 sm:p-6 w-full max-w-md space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400">
                <Mic className="w-6 h-6 text-amber-400" />
              </div>
              <button
                type="button"
                onClick={() => setShowMicModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <h3 className="font-display font-extrabold text-lg text-white">
                Mikrofon Erişimi İzni Gerekli
              </h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                Sesli komutla kelimeyi söyleyerek ekrana yazdırmak için tarayıcınızın mikrofon iznine ihtiyacı vardır.
              </p>
            </div>

            <div className="bg-slate-950/80 rounded-xl p-3.5 border border-slate-800 text-xs text-slate-300 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Mikrofon İzni Nasıl Açılır?</span>
              </div>
              <ul className="list-disc list-inside space-y-1.5 text-slate-400 text-[11px] leading-relaxed">
                <li>
                  Tarayıcınızın adres çubuğundaki <strong className="text-amber-300">Kilit (🔒)</strong> veya site ayarları simgesine dokunun.
                </li>
                <li>
                  <strong className="text-white">Mikrofon</strong> iznini <strong className="text-emerald-400">İzin Ver</strong> (Allow) yapın.
                </li>
                <li>
                  Önizleme penceresi mikrofonu kısıtlıyorsa, aşağıdaki <strong className="text-amber-300">&ldquo;Yeni Sekmede Aç&rdquo;</strong> butonuyla oyunu tam tarayıcı sekmesinde açabilirsiniz.
                </li>
              </ul>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => requestMicPermission()}
                className="flex-1 py-3 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-md transition-colors"
              >
                <Mic className="w-4 h-4" />
                <span>İzni Tekrar İste</span>
              </button>

              <a
                href={typeof window !== 'undefined' ? window.location.href : '#'}
                target="_blank"
                rel="noreferrer"
                className="flex-1 py-3 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-display font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer text-center transition-colors"
              >
                <span>Yeni Sekmede Aç</span>
                <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
