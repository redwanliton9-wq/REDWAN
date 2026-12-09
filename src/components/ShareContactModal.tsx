import { useState, useEffect } from 'react';
import {
  X,
  Copy,
  Check,
  Share2,
  Download,
  Send,
  Phone,
  Smartphone,
  Laptop,
  Globe,
  QrCode,
  Contact,
} from 'lucide-react';
import { DeviceType } from '../types/chat.ts';
import { UserAvatar } from './UserAvatar.tsx';
import { getQrCodeUrl } from '../utils/qrCode.ts';

interface ShareContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  userName: string;
  userPhone: string;
  userAbout: string;
  avatarColor: string;
  avatarUrl?: string;
  deviceType: DeviceType;
  roomId: string;
  roomName: string;
  onSendContactInChat?: (formattedCardText: string) => void;
}

export function ShareContactModal({
  isOpen,
  onClose,
  userName,
  userPhone,
  userAbout,
  avatarColor,
  avatarUrl,
  deviceType,
  roomId,
  roomName,
  onSendContactInChat,
}: ShareContactModalProps) {
  const [copied, setCopied] = useState(false);
  const [includePhone, setIncludePhone] = useState<boolean>(Boolean(userPhone));
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setIncludePhone(Boolean(userPhone));
      setCopied(false);
    }
  }, [isOpen, userPhone]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const deviceLabel =
    deviceType === 'android' || deviceType === 'mobile'
      ? 'Android Mobile'
      : deviceType === 'windows' || deviceType === 'desktop'
      ? 'Windows Desktop'
      : 'Web Browser';

  const DeviceIcon =
    deviceType === 'android' || deviceType === 'mobile'
      ? Smartphone
      : deviceType === 'windows' || deviceType === 'desktop'
      ? Laptop
      : Globe;

  const contactUrl = `${window.location.origin}?room=${encodeURIComponent(roomId)}&contact=${encodeURIComponent(userName)}`;
  const qrUrl = getQrCodeUrl(contactUrl);

  const visiblePhone = includePhone && userPhone.trim() ? userPhone.trim() : '';

  const buildShareText = () => {
    const lines = [
      `Contact Card · ${userName}`,
      visiblePhone ? `Phone: ${visiblePhone}` : null,
      userAbout.trim() ? `About: ${userAbout.trim()}` : null,
      `Chat Room: ${roomName}`,
      `Connect: ${contactUrl}`,
    ].filter(Boolean);
    return lines.join('\n');
  };

  const handleCopyCard = () => {
    navigator.clipboard.writeText(buildShareText()).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  const handleDownloadVCard = () => {
    const safeName = userName.replace(/[\r\n;]/g, ' ').trim() || 'REDTEXT Contact';
    const safeAbout = userAbout.replace(/[\r\n]/g, ' ').trim();
    const vcardLines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${safeName}`,
      `N:${safeName};;;;`,
      visiblePhone ? `TEL;TYPE=CELL:${visiblePhone}` : null,
      safeAbout ? `NOTE:${safeAbout}` : null,
      `URL:${contactUrl}`,
      'END:VCARD',
    ]
      .filter(Boolean)
      .join('\r\n');

    const blob = new Blob([vcardLines], { type: 'text/vcard;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'contact'}.vcf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleNativeShare = () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      navigator
        .share({
          title: `${userName} · REDTEXT Contact`,
          text: buildShareText(),
          url: contactUrl,
        })
        .catch(() => {});
    } else {
      handleCopyCard();
    }
  };

  const handleSendToChat = () => {
    if (!onSendContactInChat) return;
    onSendContactInChat(buildShareText());
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-contact-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl bg-[#111b21] border border-[#222e35] shadow-2xl p-5 sm:p-6 text-slate-100 animate-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-3 border-b border-[#222e35]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#00a884]/15 border border-[#00a884]/35 text-[#00a884] flex items-center justify-center shrink-0">
              <Contact className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="share-contact-title" className="text-base font-bold text-white truncate">
                Share Contact
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Your digital REDTEXT contact card
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share contact modal"
            className="min-h-[44px] min-w-[44px] -mr-2 rounded-full text-slate-400 hover:text-white hover:bg-[#202c33] flex items-center justify-center transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Shareable Contact Card Preview */}
        <div className="mt-4 rounded-2xl bg-[#0b141a] border border-[#222e35] p-4 sm:p-5">
          <div className="flex items-center gap-3.5">
            <UserAvatar
              name={userName}
              avatarColor={avatarColor}
              avatarUrl={avatarUrl}
              sizeClass="w-16 h-16"
              textClass="text-xl"
            />
            <div className="min-w-0 flex-1">
              <h4 className="text-lg font-bold text-white truncate">{userName}</h4>
              <p className="text-xs text-slate-300 mt-0.5 line-clamp-2 leading-relaxed">
                {userAbout || 'Hey there! I am using REDTEXT.'}
              </p>
              <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                <DeviceIcon className="w-3.5 h-3.5 text-[#00a884] shrink-0" />
                <span className="truncate">{deviceLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate">{roomName}</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3.5 border-t border-[#222e35] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400 flex items-center gap-2 shrink-0">
                <Phone className="w-3.5 h-3.5 text-[#00a884]" />
                <span>Phone</span>
              </span>
              <span className="font-mono tabular-nums text-slate-200 truncate">
                {visiblePhone || (userPhone ? 'Hidden from card' : 'Not linked')}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400 shrink-0">Invite link</span>
              <span className="font-mono text-[11px] text-slate-300 truncate select-all">
                {contactUrl}
              </span>
            </div>
          </div>

          {/* QR Code Toggle Reveal */}
          {showQr && (
            <div className="mt-4 pt-4 border-t border-[#222e35] flex flex-col items-center text-center animate-in fade-in duration-150">
              <div className="p-2.5 bg-white rounded-2xl shadow-md">
                <img
                  src={qrUrl}
                  alt={`QR code for ${userName}`}
                  className="w-36 h-36 object-contain"
                  loading="lazy"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-2">
                Scan to connect with {userName}
              </p>
            </div>
          )}
        </div>

        {/* Phone Visibility & QR Toggles */}
        <div className="mt-3 flex items-center justify-between gap-2 px-1">
          {userPhone ? (
            <button
              type="button"
              onClick={() => setIncludePhone((prev) => !prev)}
              className="min-h-[40px] px-2.5 py-1.5 rounded-xl text-xs font-medium text-slate-300 hover:text-white hover:bg-[#202c33] flex items-center gap-2 transition"
            >
              <span
                className={`w-3.5 h-3.5 rounded border flex items-center justify-center transition ${
                  includePhone
                    ? 'bg-[#00a884] border-[#00a884] text-[#0b141a]'
                    : 'border-slate-500'
                }`}
              >
                {includePhone && <Check className="w-2.5 h-2.5 stroke-[3]" />}
              </span>
              <span>Include phone number</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">No phone number saved</span>
          )}

          <button
            type="button"
            onClick={() => setShowQr((prev) => !prev)}
            className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold text-[#00a884] hover:bg-[#202c33] flex items-center gap-1.5 transition shrink-0"
          >
            <QrCode className="w-4 h-4" />
            <span>{showQr ? 'Hide QR' : 'Show QR'}</span>
          </button>
        </div>

        {/* Action Buttons */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleCopyCard}
            className={`min-h-[44px] px-4 py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98] ${
              copied
                ? 'bg-[#00a884] text-[#0b141a]'
                : 'bg-[#202c33] hover:bg-[#2a3942] text-slate-100'
            }`}
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copied Card' : 'Copy Card'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadVCard}
            className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#202c33] hover:bg-[#2a3942] text-slate-100 text-xs font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98]"
          >
            <Download className="w-4 h-4 text-[#00a884]" />
            <span>Save .vcf</span>
          </button>

          {onSendContactInChat && (
            <button
              type="button"
              onClick={handleSendToChat}
              className="col-span-2 min-h-[46px] px-4 py-2.5 rounded-2xl bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] text-sm font-bold flex items-center justify-center gap-2 shadow-lg shadow-[#00a884]/20 transition active:scale-[0.98]"
            >
              <Send className="w-4 h-4" />
              <span>Send Card in {roomName}</span>
            </button>
          )}

          {typeof navigator !== 'undefined' && 'share' in navigator && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="col-span-2 min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#182229] hover:bg-[#202c33] border border-[#2a3942] text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98]"
            >
              <Share2 className="w-4 h-4 text-[#00a884]" />
              <span>Share via System Sheet</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
