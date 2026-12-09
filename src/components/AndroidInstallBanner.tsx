import React, { useState, useEffect } from 'react';
import { Download, X, Smartphone, CheckCircle2 } from 'lucide-react';
import { RedTextLogo } from './RedTextLogo.tsx';

interface AndroidInstallBannerProps {
  deferredPrompt: any;
  onOpenFullModal: () => void;
  isStandalone?: boolean;
}

export const AndroidInstallBanner: React.FC<AndroidInstallBannerProps> = ({
  deferredPrompt,
  onOpenFullModal,
  isStandalone = false,
}) => {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('wa_android_banner_dismissed') === 'true';
    } catch {
      return false;
    }
  });

  const [isAndroid, setIsAndroid] = useState<boolean>(false);
  const [installSuccess, setInstallSuccess] = useState<boolean>(false);
  const [isMinimized, setIsMinimized] = useState<boolean>(false);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent.toLowerCase();
      const isAndroidDevice = /android/.test(ua);
      const isMobileDevice = /mobile|android|iphone|ipad|touch/.test(ua) || window.innerWidth < 768;
      setIsAndroid(isAndroidDevice || isMobileDevice);
    }
  }, []);

  // Hide if already installed / running in standalone mode or dismissed
  if (isStandalone || installSuccess) {
    return null;
  }

  const handleInstallClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          setInstallSuccess(true);
        }
      } catch (err) {
        console.warn('Install prompt error:', err);
        onOpenFullModal();
      }
    } else {
      // Open the visual Android install tutorial
      onOpenFullModal();
    }
  };

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDismissed(true);
    try {
      sessionStorage.setItem('wa_android_banner_dismissed', 'true');
    } catch {}
  };

  // If user dismissed, show a sleek floating Android Install Pill on mobile
  if (dismissed || isMinimized) {
    return (
      <div className="fixed bottom-20 right-4 z-40 md:hidden animate-in fade-in zoom-in-95 duration-200">
        <button
          onClick={onOpenFullModal}
          className="flex items-center gap-2 bg-gradient-to-r from-[#25D366] to-[#00a884] hover:from-[#2be06f] hover:to-[#06cf9c] text-[#0b141a] px-3.5 py-2 rounded-full shadow-xl shadow-emerald-950/60 border border-emerald-300/40 text-xs font-bold transition active:scale-95"
          title="Install REDTEXT on Android"
        >
          <Smartphone className="w-4 h-4 text-[#0b141a] animate-pulse" />
          <span>Install Android App</span>
          <Download className="w-3.5 h-3.5 ml-0.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed top-14 left-0 right-0 z-30 px-2 sm:px-4 py-1.5 animate-in slide-in-from-top duration-300">
      <div className="max-w-2xl mx-auto bg-gradient-to-r from-[#128c7e] via-[#075e54] to-[#1f2c34] text-white rounded-2xl shadow-2xl border border-emerald-400/30 p-2.5 sm:p-3 flex items-center justify-between gap-2.5 backdrop-blur-md">
        {/* Left: App Icon + Details */}
        <div
          onClick={onOpenFullModal}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer flex-1"
        >
          <div className="relative shrink-0">
            <RedTextLogo sizeClass="w-10 h-10 sm:w-11 sm:h-11" className="ring-1 ring-white/40" />
            <span className="absolute -bottom-1 -right-1 bg-white text-[#075e54] text-[9px] font-black px-1 rounded-full border border-emerald-200">
              APK
            </span>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h4 className="font-extrabold text-xs sm:text-sm text-white tracking-tight truncate">
                REDTEXT for Android
              </h4>
              <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] bg-black/30 text-emerald-200 px-1.5 py-0.5 rounded-md font-medium border border-emerald-400/20">
                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-300" /> ORGANISED BY SAS
              </span>
            </div>
            <p className="text-[11px] text-emerald-100/90 truncate flex items-center gap-1">
              <span>Fast 1-tap install</span>
              <span>•</span>
              <span>HD Voice Calls &amp; Notifications</span>
            </p>
          </div>
        </div>

        {/* Right: Install Button & Dismiss */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleInstallClick}
            className="px-3 sm:px-4 py-2 rounded-xl bg-white hover:bg-emerald-50 text-[#075e54] font-extrabold text-xs sm:text-sm shadow-md hover:shadow-lg transition active:scale-95 flex items-center gap-1.5"
          >
            <Download className="w-4 h-4 text-[#128c7e]" />
            <span>Install</span>
          </button>

          <button
            onClick={handleDismiss}
            className="p-1.5 rounded-lg text-emerald-200/80 hover:text-white hover:bg-black/20 transition"
            title="Minimize banner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
