import { useState, useEffect } from 'react';
import { Lock, ShieldCheck, Delete, AlertCircle, LogOut } from 'lucide-react';
import { hashPinWithSalt } from '../utils/crypto.ts';
import { RedTextLogo, MetaBrandLockup } from './RedTextLogo.tsx';

interface AppLockOverlayProps {
  isLocked: boolean;
  pinHash: string;
  pinSalt: string;
  userName: string;
  onUnlock: () => void;
  onForgotReset?: () => void;
}

export function AppLockOverlay({
  isLocked,
  pinHash,
  pinSalt,
  userName,
  onUnlock,
  onForgotReset,
}: AppLockOverlayProps) {
  const [enteredPin, setEnteredPin] = useState('');
  const [error, setError] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownUntil, setCooldownUntil] = useState<number>(0);
  const [cooldownLeft, setCooldownLeft] = useState<number>(0);

  useEffect(() => {
    if (!isLocked) {
      setEnteredPin('');
      setError('');
    }
  }, [isLocked]);

  useEffect(() => {
    if (!cooldownUntil) return;
    const interval = window.setInterval(() => {
      const remaining = Math.ceil((cooldownUntil - Date.now()) / 1000);
      if (remaining <= 0) {
        setCooldownLeft(0);
        setCooldownUntil(0);
        setError('');
      } else {
        setCooldownLeft(remaining);
      }
    }, 300);
    return () => clearInterval(interval);
  }, [cooldownUntil]);

  if (!isLocked) return null;

  const verifyPin = async (candidate: string) => {
    if (Date.now() < cooldownUntil) return;
    const computed = await hashPinWithSalt(candidate, pinSalt);
    if (computed === pinHash) {
      setEnteredPin('');
      setError('');
      setFailedAttempts(0);
      onUnlock();
    } else {
      const nextAttempts = failedAttempts + 1;
      setFailedAttempts(nextAttempts);
      setEnteredPin('');
      if (nextAttempts >= 5) {
        const waitMs = 15000;
        setCooldownUntil(Date.now() + waitMs);
        setCooldownLeft(15);
        setError('Too many wrong attempts. Wait 15 seconds.');
      } else {
        setError(`Incorrect PIN (${5 - nextAttempts} attempts left)`);
      }
    }
  };

  const handleDigit = (d: string) => {
    if (Date.now() < cooldownUntil) return;
    if (enteredPin.length >= 6) return;
    const next = enteredPin + d;
    setEnteredPin(next);
    setError('');
    if (next.length >= 4) {
      // Auto-check at 4 or 6 digits cleanly
      hashPinWithSalt(next, pinSalt).then((computed) => {
        if (computed === pinHash) {
          setEnteredPin('');
          setError('');
          setFailedAttempts(0);
          onUnlock();
        } else if (next.length === 6) {
          verifyPin(next);
        }
      });
    }
  };

  const handleBackspace = () => {
    setEnteredPin((prev) => prev.slice(0, -1));
    setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (enteredPin.length < 4) {
      setError('Enter your 4–6 digit PIN');
      return;
    }
    verifyPin(enteredPin);
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[#0b141a]/98 backdrop-blur-xl flex flex-col items-center justify-center p-6 select-none">
      <div className="w-full max-w-xs flex flex-col items-center text-center space-y-6">
        <div className="relative">
          <RedTextLogo sizeClass="w-18 h-18" />
          <span className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-[#111b21] border-2 border-[#00a884]/70 flex items-center justify-center text-[#00a884] shadow-lg">
            <Lock className="w-3.5 h-3.5" />
          </span>
        </div>

        <div className="space-y-1">
          <h2 className="text-xl font-extrabold text-white flex items-center justify-center gap-2">
            <span>REDTEXT Locked</span>
            <ShieldCheck className="w-4 h-4 text-[#00a884]" />
          </h2>
          <MetaBrandLockup compact />
          <p className="text-xs text-slate-400 pt-1">
            Enter PIN to unlock chats for <span className="text-slate-200 font-semibold">{userName}</span>
          </p>
        </div>

        {/* PIN Dots */}
        <form onSubmit={handleSubmit} className="w-full space-y-4">
          <div className="flex items-center justify-center gap-3 py-2">
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <span
                key={idx}
                className={`w-3.5 h-3.5 rounded-full transition-all duration-150 ${
                  idx < enteredPin.length
                    ? 'bg-[#00a884] scale-110 shadow-[0_0_8px_rgba(0,168,132,0.6)]'
                    : idx < 4
                    ? 'bg-[#2a3942] border border-slate-600'
                    : 'bg-[#1a242b] border border-slate-800'
                }`}
              />
            ))}
          </div>

          {error && (
            <div className="px-3 py-2 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-300 flex items-center justify-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{cooldownLeft > 0 ? `Locked for ${cooldownLeft}s` : error}</span>
            </div>
          )}

          {/* Numeric Keypad */}
          <div className="grid grid-cols-3 gap-3 pt-1">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                disabled={cooldownLeft > 0}
                onClick={() => handleDigit(d)}
                className="h-14 rounded-2xl bg-[#111b21] hover:bg-[#202c33] active:scale-95 border border-[#222e35] text-xl font-bold text-white transition disabled:opacity-40"
              >
                {d}
              </button>
            ))}

            <button
              type="button"
              onClick={handleBackspace}
              className="h-14 rounded-2xl bg-[#111b21] hover:bg-[#202c33] active:scale-95 border border-[#222e35] text-slate-300 flex items-center justify-center transition"
              title="Delete digit"
            >
              <Delete className="w-5 h-5" />
            </button>

            <button
              type="button"
              disabled={cooldownLeft > 0}
              onClick={() => handleDigit('0')}
              className="h-14 rounded-2xl bg-[#111b21] hover:bg-[#202c33] active:scale-95 border border-[#222e35] text-xl font-bold text-white transition disabled:opacity-40"
            >
              0
            </button>

            <button
              type="submit"
              disabled={cooldownLeft > 0 || enteredPin.length < 4}
              className="h-14 rounded-2xl bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 disabled:opacity-40 text-[#0b141a] text-xs font-extrabold uppercase tracking-wider transition"
            >
              Unlock
            </button>
          </div>
        </form>

        {onForgotReset && (
          <button
            type="button"
            onClick={onForgotReset}
            className="text-xs text-slate-500 hover:text-rose-400 flex items-center gap-1.5 pt-2 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log out &amp; clear session</span>
          </button>
        )}
      </div>
    </div>
  );
}
