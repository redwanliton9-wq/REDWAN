import { useState } from 'react';
import { X, Copy, Check, QrCode, Smartphone, Laptop, Share2 } from 'lucide-react';
import { getQrCodeUrl } from '../utils/qrCode.ts';

interface ShareRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomId: string;
  roomName: string;
}

export function ShareRoomModal({ isOpen, onClose, roomId, roomName }: ShareRoomModalProps) {
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const roomUrl = `${window.location.origin}?room=${encodeURIComponent(roomId)}`;
  const qrUrl = getQrCodeUrl(roomUrl);

  const copyToClipboard = () => {
    navigator.clipboard.writeText(roomUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleShareNative = () => {
    if (navigator.share) {
      navigator.share({
        title: `Join REDTEXT: ${roomName}`,
        text: `Join me for live chat and audio calling in room ${roomName}!`,
        url: roomUrl,
      }).catch(() => {});
    } else {
      copyToClipboard();
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-sm p-6 shadow-2xl relative animate-in zoom-in-95 duration-200 text-center">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-500/40 text-indigo-400 mx-auto flex items-center justify-center mb-3">
          <QrCode className="w-6 h-6" />
        </div>

        <h3 className="font-bold text-slate-100 text-lg">Invite & Connect Devices</h3>
        <p className="text-xs text-slate-400 mt-1">
          Scan with your Android phone or copy link to open on Windows desktop
        </p>

        {/* QR Code Container */}
        <div className="my-5 p-3 bg-white rounded-2xl inline-block shadow-lg">
          <img
            src={qrUrl}
            alt="Room QR Code"
            className="w-44 h-44 object-contain mx-auto"
            loading="lazy"
          />
        </div>

        {/* Device Badges */}
        <div className="flex items-center justify-center gap-4 text-xs text-slate-400 mb-4">
          <div className="flex items-center gap-1.5 bg-slate-800/80 px-2.5 py-1 rounded-full border border-slate-700/50">
            <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
            <span>Android</span>
          </div>
          <span className="text-slate-600">⇄</span>
          <div className="flex items-center gap-1.5 bg-slate-800/80 px-2.5 py-1 rounded-full border border-slate-700/50">
            <Laptop className="w-3.5 h-3.5 text-sky-400" />
            <span>Windows</span>
          </div>
        </div>

        {/* URL Box & Copy */}
        <div className="flex items-center gap-2 bg-slate-950 border border-slate-800 p-1.5 rounded-xl text-left">
          <span className="text-xs text-slate-400 font-mono truncate px-2 select-all flex-1">
            {roomUrl}
          </span>
          <button
            onClick={copyToClipboard}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              copied
                ? 'bg-emerald-600 text-white'
                : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
        </div>

        {typeof navigator !== 'undefined' && 'share' in navigator && (
          <button
            onClick={handleShareNative}
            className="mt-3 w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition"
          >
            <Share2 className="w-4 h-4" />
            <span>Share via Android Share Sheet</span>
          </button>
        )}
      </div>
    </div>
  );
}
