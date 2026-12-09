import { useState, useEffect } from 'react';
import {
  X,
  Smartphone,
  Laptop,
  Download,
  Check,
  Share2,
  ExternalLink,
  ShieldCheck,
  Zap,
  CheckCircle2,
  Copy,
  Star,
  Flame,
  Package,
  Bluetooth,
  Terminal,
} from 'lucide-react';
import { RedTextLogo } from './RedTextLogo.tsx';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  deferredPrompt: any;
}

export function InstallAppModal({ isOpen, onClose, deferredPrompt }: InstallAppModalProps) {
  const [activeOs, setActiveOs] = useState<'android' | 'apk' | 'windows'>('android');
  const [installed, setInstalled] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [activeStep, setActiveStep] = useState<number>(1);

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      if (/Windows/i.test(navigator.userAgent)) {
        setActiveOs('windows');
      } else if (/Android/i.test(navigator.userAgent)) {
        setActiveOs('android');
      }
    }
  }, []);

  if (!isOpen) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const gradleCmd = `cd android-apk && WHATSAPP_SERVER_URL="${origin}" gradle assembleDebug`;
  const bubblewrapCmd = `npx @bubblewrap/cli init --manifest ${origin}/manifest.json && npx @bubblewrap/cli build`;

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === 'accepted') {
          setInstalled(true);
        }
      } catch (err) {
        console.warn('Install error:', err);
      }
    } else {
      setActiveStep(1);
    }
  };

  const handleCopyLink = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(origin);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleCopyCmd = (id: string, cmd: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(cmd);
      setCopiedCmd(id);
      setTimeout(() => setCopiedCmd(null), 2000);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Install REDTEXT on Android',
          text: 'Install REDTEXT for Android — fast free calling and live chat!',
          url: origin,
        });
      } catch {}
    } else {
      handleCopyLink();
    }
  };

  const handleDownloadWindowsLauncher = () => {
    const launcherScript = `@echo off
title REDTEXT Windows Desktop Launcher
echo Launching REDTEXT in standalone window...
start msedge --app="${origin}" || start chrome --app="${origin}" || start "" "${origin}"
exit
`;
    const blob = new Blob([launcherScript], { type: 'application/bat' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'REDTEXT-Windows.bat';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#111b21] border border-[#202c33] rounded-3xl w-full max-w-lg p-5 sm:p-6 shadow-2xl relative animate-in zoom-in-95 duration-200 flex flex-col max-h-[92vh] overflow-hidden"
      >
        {/* Play Store / Android App Style Header */}
        <div className="pb-4 border-b border-[#202c33] shrink-0">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              {/* REDTEXT App Icon */}
              <div className="relative shrink-0">
                <RedTextLogo sizeClass="w-14 h-14" />
                <span className="absolute -top-1 -right-1 bg-[#25D366] text-[#0b141a] text-[9px] font-black px-1.5 py-0.5 rounded-full border border-[#111b21]">
                  APK
                </span>
              </div>

              <div>
                <div className="flex items-center gap-1.5">
                  <h3 className="font-extrabold text-white text-lg tracking-tight">REDTEXT</h3>
                  <CheckCircle2 className="w-4 h-4 text-[#25D366] fill-[#25D366]/20" />
                </div>
                <p className="text-xs text-[#00a884] font-semibold">ORGANISED BY SAS • Android APK &amp; WebAPK</p>

                {/* App stats */}
                <div className="flex items-center gap-3 mt-1 text-[11px] text-slate-400 font-medium">
                  <span className="flex items-center gap-1 text-amber-400">
                    <Star className="w-3.5 h-3.5 fill-amber-400" />
                    <span className="font-bold text-white">4.9</span>
                  </span>
                  <span>•</span>
                  <span>com.sas.redtext</span>
                  <span>•</span>
                  <span className="text-sky-400 font-semibold flex items-center gap-1">
                    <Bluetooth className="w-3 h-3" />
                    Earbuds Ready
                  </span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-[#202c33] transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Platform Selector */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0b141a] border border-[#202c33] rounded-2xl my-3 shrink-0 text-[11px] sm:text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveOs('android')}
            className={`py-2 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
              activeOs === 'android'
                ? 'bg-[#25D366] text-[#075e54] shadow-md shadow-emerald-500/20 font-black'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">1-Tap WebAPK</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveOs('apk')}
            className={`py-2 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
              activeOs === 'apk'
                ? 'bg-[#00a884] text-[#0b141a] shadow-md shadow-emerald-600/30 font-black'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Package className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Android .APK</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveOs('windows')}
            className={`py-2 px-2 rounded-xl transition flex items-center justify-center gap-1.5 ${
              activeOs === 'windows'
                ? 'bg-sky-600 text-white shadow-md shadow-sky-600/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Laptop className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Windows PC</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
          {activeOs === 'android' ? (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Primary Instant Install Button */}
              {installed ? (
                <div className="p-4 rounded-2xl bg-emerald-950/60 border border-emerald-500/40 text-center space-y-1">
                  <div className="inline-flex p-2 rounded-full bg-emerald-500/20 text-emerald-400 mb-1">
                    <Check className="w-6 h-6" />
                  </div>
                  <h4 className="font-bold text-white text-sm">App Successfully Installed!</h4>
                  <p className="text-slate-300 text-xs">
                    REDTEXT WebAPK is now on your Android Home Screen and App Drawer.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={handleInstallClick}
                    className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#25D366] to-[#128C7E] hover:from-[#20ba5a] hover:to-[#0f7a6e] active:scale-98 text-white font-black text-sm sm:text-base shadow-xl shadow-emerald-950/60 transition flex items-center justify-center gap-2 border border-emerald-400/40"
                  >
                    <Download className="w-5 h-5 text-white" />
                    <span>INSTALL ON ANDROID PHONE</span>
                  </button>
                  <p className="text-[11px] text-center text-slate-400">
                    {deferredPrompt
                      ? '✓ Chrome WebAPK 1-tap installer is ready'
                      : 'Tap button above or follow the 3 easy steps below in Android Chrome'}
                  </p>
                </div>
              )}

              {/* Visual 3-Step Android Installation Guide */}
              <div className="p-3.5 rounded-2xl bg-[#0b141a] border border-[#202c33] space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Instant WebAPK Install (No PC Required):</span>
                  </span>
                  <span className="text-[10px] text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded-full font-mono border border-emerald-800/40">
                    Android Chrome
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5">
                  <div
                    onClick={() => setActiveStep(1)}
                    className={`p-3 rounded-xl border transition cursor-pointer flex items-start gap-3 ${
                      activeStep === 1
                        ? 'bg-[#182229] border-emerald-500/50'
                        : 'bg-[#111b21]/70 border-[#202c33]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-xl bg-emerald-500/20 text-emerald-400 font-black flex items-center justify-center shrink-0 text-xs">
                      1
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-bold text-xs flex items-center gap-1.5">
                        <span>Tap the 3 dots menu</span>
                        <span className="bg-[#202c33] text-emerald-400 px-1.5 py-0.5 rounded text-[11px] font-mono">
                          ⋮
                        </span>
                      </p>
                      <p className="text-slate-400 text-[11px] mt-0.5">
                        Look at the top-right corner of Google Chrome or Android browser bar.
                      </p>
                    </div>
                  </div>

                  <div
                    onClick={() => setActiveStep(2)}
                    className={`p-3 rounded-xl border transition cursor-pointer flex items-start gap-3 ${
                      activeStep === 2
                        ? 'bg-[#182229] border-emerald-500/50'
                        : 'bg-[#111b21]/70 border-[#202c33]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-xl bg-emerald-500/20 text-emerald-400 font-black flex items-center justify-center shrink-0 text-xs">
                      2
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-bold text-xs flex items-center gap-1.5">
                        <span>Select &quot;Install app&quot; or &quot;Add to Home screen&quot;</span>
                      </p>
                      <p className="text-slate-400 text-[11px] mt-0.5">
                        Android Chrome compiles and installs a signed <strong className="text-emerald-400">REDTEXT WebAPK</strong> cleanly.
                      </p>
                    </div>
                  </div>

                  <div
                    onClick={() => setActiveStep(3)}
                    className={`p-3 rounded-xl border transition cursor-pointer flex items-start gap-3 ${
                      activeStep === 3
                        ? 'bg-[#182229] border-emerald-500/50'
                        : 'bg-[#111b21]/70 border-[#202c33]'
                    }`}
                  >
                    <div className="w-7 h-7 rounded-xl bg-emerald-500/20 text-emerald-400 font-black flex items-center justify-center shrink-0 text-xs">
                      3
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-white font-bold text-xs">
                        Allow Microphone &amp; Nearby Devices (Bluetooth Earbuds)
                      </p>
                      <p className="text-slate-400 text-[11px] mt-0.5">
                        Launches full-screen from your App Drawer with Bluetooth earbuds call support!
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Android Benefits Pill Grid */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="p-2.5 rounded-xl bg-[#0b141a] border border-[#202c33] flex items-center gap-2">
                  <Zap className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-slate-300">Full-screen (No address bar)</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#0b141a] border border-[#202c33] flex items-center gap-2">
                  <Bluetooth className="w-4 h-4 text-sky-400 shrink-0" />
                  <span className="text-slate-300">Bluetooth earbuds HFP/SCO</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#0b141a] border border-[#202c33] flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-slate-300">App drawer launch</span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#0b141a] border border-[#202c33] flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-slate-300">Fast 1.4 MB footprint</span>
                </div>
              </div>

              {/* Share / Send Link to Android Phone */}
              <div className="p-3 rounded-2xl bg-[#182229] border border-[#202c33] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-white text-xs truncate">Share link with another phone</p>
                  <p className="text-[11px] text-slate-400 truncate">Open on any Android browser</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="p-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-slate-200 transition flex items-center gap-1 text-xs"
                    title="Copy URL"
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="p-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition flex items-center gap-1 text-xs font-semibold"
                    title="Share"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share</span>
                  </button>
                </div>
              </div>
            </div>
          ) : activeOs === 'apk' ? (
            <div className="space-y-3.5 animate-in fade-in duration-150">
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-emerald-950/60 to-[#0b141a] border border-[#00a884]/35 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-[#25D366]">
                    <Package className="w-4 h-4" />
                    <span>Native Android `.apk` Project (`com.sas.redtext`)</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-300 font-semibold">
                    Bluetooth SCO Ready
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  Includes full Kotlin <code className="text-emerald-300">MainActivity</code>,{' '}
                  <code className="text-emerald-300">BLUETOOTH_CONNECT</code> &amp;{' '}
                  <code className="text-emerald-300">AudioManager</code> earbuds SCO routing, WebRTC camera/mic permissions, and REDTEXT launcher icons.
                </p>
              </div>

              <a
                href="/api/android-apk-kit"
                download="REDTEXT-Android-APK-Kit.tar.gz"
                className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#25D366] to-[#00a884] hover:from-[#2be06f] hover:to-[#06cf9c] active:scale-98 text-[#0b141a] font-black text-xs sm:text-sm shadow-xl shadow-emerald-950/50 transition flex items-center justify-center gap-2 border border-emerald-300/40"
              >
                <Download className="w-4 h-4" />
                <span>Download Android APK Studio Kit (.tar.gz)</span>
              </a>

              {/* Option 1: Gradle / Android Studio */}
              <div className="p-3 rounded-2xl bg-[#0b141a] border border-[#202c33] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-200 flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-[#00a884]" />
                    <span>1. Build Native .APK (Android Studio / Gradle)</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCmd('gradle', gradleCmd)}
                    className="px-2 py-1 rounded-lg bg-[#202c33] hover:bg-[#2a3942] text-[10px] font-semibold text-emerald-300 flex items-center gap-1"
                  >
                    {copiedCmd === 'gradle' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCmd === 'gradle' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="p-2.5 rounded-xl bg-[#070d12] border border-[#1f2c34] text-[10px] font-mono text-emerald-200 overflow-x-auto">
                  {gradleCmd}
                </pre>
                <p className="text-[11px] text-slate-400">
                  Or push to GitHub and run the included <strong className="text-slate-200">Build REDTEXT Android APK</strong> GitHub Action to download a ready <code className="text-slate-300">.apk</code> artifact without installing Android Studio.
                </p>
              </div>

              {/* Option 2: Bubblewrap TWA APK */}
              <div className="p-3 rounded-2xl bg-[#0b141a] border border-[#202c33] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-200 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
                    <span>2. Or Build Signed TWA .APK via Bubblewrap</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCmd('twa', bubblewrapCmd)}
                    className="px-2 py-1 rounded-lg bg-[#202c33] hover:bg-[#2a3942] text-[10px] font-semibold text-emerald-300 flex items-center gap-1"
                  >
                    {copiedCmd === 'twa' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCmd === 'twa' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="p-2.5 rounded-xl bg-[#070d12] border border-[#1f2c34] text-[10px] font-mono text-sky-200 overflow-x-auto">
                  {bubblewrapCmd}
                </pre>
              </div>
            </div>
          ) : (
            <div className="space-y-3.5 animate-in fade-in duration-150">
              {/* Highlight card */}
              <div className="p-3.5 rounded-2xl bg-gradient-to-br from-sky-950/80 to-[#0b141a] border border-sky-500/30 space-y-2">
                <div className="flex items-center gap-2 font-bold text-sky-400">
                  <Laptop className="w-4 h-4" />
                  <span>Windows Desktop App</span>
                </div>
                <p className="text-slate-300 leading-relaxed">
                  Enjoy dedicated taskbar pinning, separate standalone window mode (no browser tabs), and global keyboard shortcuts.
                </p>
              </div>

              {/* Direct Install & Launcher Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="py-2.5 px-3 rounded-2xl bg-sky-600 hover:bg-sky-500 active:scale-95 text-white font-semibold text-xs shadow-lg shadow-sky-600/30 transition flex items-center justify-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Install via Edge / Chrome</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadWindowsLauncher}
                  className="py-2.5 px-3 rounded-2xl bg-[#202c33] hover:bg-[#2a3942] active:scale-95 text-slate-200 border border-slate-700 font-semibold text-xs transition flex items-center justify-center gap-1.5"
                >
                  <ExternalLink className="w-4 h-4 text-sky-400" />
                  <span>Download .bat Launcher</span>
                </button>
              </div>

              {/* Windows Instructions */}
              <div className="p-3.5 rounded-2xl bg-[#0b141a] border border-[#202c33] space-y-2.5">
                <span className="font-bold text-slate-300 uppercase tracking-wider text-[11px] block">
                  How to Install in Microsoft Edge or Google Chrome:
                </span>
                <ol className="space-y-2 text-slate-300 list-decimal list-inside leading-relaxed">
                  <li>
                    Look at the right side of the address bar at the top for the <strong>⊕ (App Available)</strong> icon.
                  </li>
                  <li>
                    Click <strong>&quot;Install REDTEXT&quot;</strong>.
                  </li>
                  <li>
                    Check <strong>&quot;Pin to taskbar&quot;</strong> and <strong>&quot;Create Desktop shortcut&quot;</strong>.
                  </li>
                  <li>
                    REDTEXT now launches as a dedicated Windows program!
                  </li>
                </ol>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="pt-3 border-t border-[#202c33] shrink-0 mt-3 flex items-center justify-between">
          <span className="text-[11px] text-slate-400 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>REDTEXT • ORGANISED BY SAS • WebAPK &amp; Native APK Ready</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-slate-200 text-xs font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
