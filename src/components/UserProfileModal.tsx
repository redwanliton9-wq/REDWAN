import { useState, useEffect, useRef } from 'react';
import {
  X,
  Smartphone,
  Laptop,
  Globe,
  Check,
  Phone,
  LogOut,
  RefreshCw,
  Palette,
  Sparkles,
  Camera,
  Trash2,
  Mail,
} from 'lucide-react';
import { ChatBackgroundId, DeviceType } from '../types/chat.ts';
import { CHAT_BACKGROUNDS } from '../constants/chatBackgrounds.ts';
import { compressProfileImage } from '../utils/avatarImage.ts';
import { UserAvatar } from './UserAvatar.tsx';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentName: string;
  currentColor: string;
  currentAvatarUrl?: string;
  currentDevice: DeviceType;
  currentPhone?: string;
  currentEmail?: string;
  currentAuthMethod?: 'phone' | 'google' | 'email';
  currentAbout?: string;
  currentChatBackground?: ChatBackgroundId;
  onChangeChatBackground?: (bg: ChatBackgroundId) => void;
  onSave: (
    name: string,
    color: string,
    device: DeviceType,
    about?: string,
    chatBackground?: ChatBackgroundId,
    avatarUrl?: string
  ) => void;
  onChangePhoneNumber?: () => void;
  onLogout?: () => void;
}

const AVATAR_COLORS = [
  '#10b981', // Emerald WhatsApp
  '#06b6d4', // Cyan
  '#6366f1', // Indigo
  '#8b5cf6', // Violet
  '#ec4899', // Pink
  '#f43f5e', // Rose
  '#f97316', // Orange
  '#eab308', // Amber
  '#3b82f6', // Blue
];

export function UserProfileModal({
  isOpen,
  onClose,
  currentName,
  currentColor,
  currentAvatarUrl = '',
  currentDevice,
  currentPhone = '',
  currentEmail = '',
  currentAuthMethod = 'phone',
  currentAbout = 'Hey there! I am using REDTEXT.',
  currentChatBackground = 'default',
  onChangeChatBackground,
  onSave,
  onChangePhoneNumber,
  onLogout,
}: UserProfileModalProps) {
  const [name, setName] = useState(currentName);
  const [color, setColor] = useState(currentColor);
  const [avatarUrl, setAvatarUrl] = useState(currentAvatarUrl);
  const [photoError, setPhotoError] = useState('');
  const [device, setDevice] = useState<DeviceType>(currentDevice);
  const [about, setAbout] = useState(currentAbout);
  const [chatBackground, setChatBackground] = useState<ChatBackgroundId>(currentChatBackground);
  const [bgCategory, setBgCategory] = useState<'pattern' | 'solid'>(() => {
    const activeOption = CHAT_BACKGROUNDS.find((bg) => bg.id === currentChatBackground);
    return activeOption?.category || 'pattern';
  });
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Sync modal form state when opened with latest props
  useEffect(() => {
    if (isOpen) {
      setName(currentName);
      setColor(currentColor);
      setAvatarUrl(currentAvatarUrl || '');
      setPhotoError('');
      setDevice(currentDevice);
      setAbout(currentAbout);
      setChatBackground(currentChatBackground);
      const activeOption = CHAT_BACKGROUNDS.find((bg) => bg.id === currentChatBackground);
      if (activeOption) {
        setBgCategory(activeOption.category);
      }
    }
  }, [isOpen, currentName, currentColor, currentAvatarUrl, currentDevice, currentAbout, currentChatBackground]);

  if (!isOpen) return null;

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError('');
    try {
      const compressed = await compressProfileImage(file, 256);
      setAvatarUrl(compressed);
    } catch (err: any) {
      setPhotoError(err?.message || 'Could not load image.');
    }
  };

  const handleSelectBackground = (bgId: ChatBackgroundId) => {
    setChatBackground(bgId);
    onChangeChatBackground?.(bgId);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave(name.trim(), color, device, about.trim(), chatBackground, avatarUrl || undefined);
    onClose();
  };

  const visibleBackgrounds = CHAT_BACKGROUNDS.filter((bg) => bg.category === bgCategory);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#111b21] border border-[#222e35] rounded-3xl w-full max-w-md p-6 shadow-2xl relative animate-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto"
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-[#202c33] transition"
        >
          <X className="w-5 h-5" />
        </button>

        {/* WhatsApp Profile Photo Uploader */}
        <div className="flex flex-col items-center text-center mb-5 pt-1">
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoUpload}
            className="hidden"
          />
          <div className="relative">
            <UserAvatar
              name={name || 'User'}
              avatarColor={color}
              avatarUrl={avatarUrl || undefined}
              sizeClass="w-24 h-24 ring-2 ring-[#00a884]/40"
              textClass="text-3xl"
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a] border-2 border-[#111b21] flex items-center justify-center shadow-lg transition active:scale-95"
              title="Change profile photo"
            >
              <Camera className="w-4 h-4" />
            </button>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="text-xs font-semibold text-[#00a884] hover:text-[#06cf9c] transition"
            >
              {avatarUrl ? 'Change photo' : 'Add profile picture'}
            </button>
            {avatarUrl && (
              <>
                <span className="text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() => setAvatarUrl('')}
                  className="text-xs font-semibold text-rose-400 hover:text-rose-300 flex items-center gap-1 transition"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              </>
            )}
          </div>
          {photoError && <p className="text-xs text-rose-400 mt-1">{photoError}</p>}
          <h3 className="font-bold text-slate-100 text-base mt-2">REDTEXT Profile</h3>
          <p className="text-xs text-slate-400">Profile photo, name, wallpaper &amp; identity</p>
        </div>

        {/* Verified Phone & Email Identity Card */}
        <div className="bg-[#202c33] p-3.5 rounded-2xl border border-[#2a3942] mb-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <Phone className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">
                  Phone Number (Main)
                </p>
                <p className="font-mono text-sm font-bold text-white truncate">
                  {currentPhone || 'Not linked yet'}
                </p>
              </div>
            </div>

            {onChangePhoneNumber && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onChangePhoneNumber();
                }}
                className="text-xs font-bold text-emerald-400 hover:text-emerald-300 bg-emerald-950/60 hover:bg-emerald-900/80 px-2.5 py-1.5 rounded-xl border border-emerald-500/30 transition flex items-center gap-1.5 shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{currentPhone ? 'Change' : 'Add & Verify'}</span>
              </button>
            )}
          </div>

          {currentEmail && (
            <div className="pt-2 border-t border-[#2a3942] flex items-center gap-2.5 text-xs text-slate-300">
              <Mail className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="truncate flex-1">{currentEmail}</span>
              <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/25 shrink-0">
                {currentAuthMethod === 'google' ? 'Google' : 'Email'}
              </span>
            </div>
          )}
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Display Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={28}
              placeholder="Enter your name"
              className="w-full bg-[#202c33] border border-[#2a3942] rounded-xl px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              About / Bio
            </label>
            <input
              type="text"
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              maxLength={64}
              placeholder="Hey there! I am using REDTEXT."
              className="w-full bg-[#202c33] border border-[#2a3942] rounded-xl px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 transition"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-2">
              Avatar Color
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  style={{ backgroundColor: c }}
                  className={`w-7 h-7 rounded-xl flex items-center justify-center transition-transform ${
                    color === c ? 'scale-110 ring-2 ring-white shadow-md' : 'hover:scale-105 opacity-80'
                  }`}
                >
                  {color === c && <Check className="w-4 h-4 text-white stroke-[3]" />}
                </button>
              ))}
            </div>
          </div>

          {/* Chat Wallpaper / Background Pattern & Color Toggle */}
          <div className="bg-[#0b141a]/70 border border-[#2a3942] rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-emerald-400" />
                <span>Chat Background</span>
              </label>

              {/* Toggle between Patterns and Solid Colors */}
              <div className="flex items-center bg-[#202c33] p-0.5 rounded-xl border border-[#2a3942] text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setBgCategory('pattern')}
                  className={`px-2.5 py-1 rounded-lg transition flex items-center gap-1 ${
                    bgCategory === 'pattern'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Patterns</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBgCategory('solid')}
                  className={`px-2.5 py-1 rounded-lg transition ${
                    bgCategory === 'solid'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Solid Colors
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {visibleBackgrounds.map((bg) => {
                const isSelected = chatBackground === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    onClick={() => handleSelectBackground(bg.id)}
                    className={`group relative rounded-xl overflow-hidden border text-left transition ${
                      isSelected
                        ? 'border-emerald-500 ring-2 ring-emerald-500/40'
                        : 'border-[#2a3942] hover:border-slate-500'
                    }`}
                  >
                    {/* Live Mini Preview of the Pattern / Solid Color */}
                    <div className={`h-11 w-full ${bg.className} p-1.5 flex flex-col justify-between`}>
                      <div className="w-10 h-2 rounded-full bg-[#202c33]/90 border border-white/5" />
                      <div className="self-end w-12 h-2.5 rounded-full bg-[#005c4b]/90 border border-emerald-400/20" />
                    </div>

                    <div className="bg-[#182229] px-2.5 py-1.5 flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] truncate font-medium ${
                          isSelected ? 'text-emerald-400 font-bold' : 'text-slate-300'
                        }`}
                      >
                        {bg.label}
                      </span>
                      {isSelected && (
                        <span className="w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-2">
              Device Type
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setDevice('android')}
                className={`p-2.5 rounded-xl border text-xs font-medium flex flex-col items-center gap-1.5 transition ${
                  device === 'android'
                    ? 'bg-emerald-950/80 border-emerald-500 text-emerald-400 font-bold'
                    : 'bg-[#202c33] border-[#2a3942] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                <span>Android</span>
              </button>

              <button
                type="button"
                onClick={() => setDevice('windows')}
                className={`p-2.5 rounded-xl border text-xs font-medium flex flex-col items-center gap-1.5 transition ${
                  device === 'windows'
                    ? 'bg-sky-950/80 border-sky-500 text-sky-400 font-bold'
                    : 'bg-[#202c33] border-[#2a3942] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Laptop className="w-4 h-4" />
                <span>Windows</span>
              </button>

              <button
                type="button"
                onClick={() => setDevice('web')}
                className={`p-2.5 rounded-xl border text-xs font-medium flex flex-col items-center gap-1.5 transition ${
                  device === 'web'
                    ? 'bg-indigo-950/80 border-indigo-500 text-indigo-400 font-bold'
                    : 'bg-[#202c33] border-[#2a3942] text-slate-400 hover:text-slate-200'
                }`}
              >
                <Globe className="w-4 h-4" />
                <span>Web</span>
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-[#2a3942] flex items-center justify-between">
            {onLogout ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogout();
                }}
                className="px-3 py-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/70 border border-rose-500/30 text-rose-400 text-xs font-semibold flex items-center gap-1.5 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log Out</span>
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-[#202c33] hover:bg-[#2a3942] text-slate-300 text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-semibold shadow-lg shadow-emerald-600/30 transition"
              >
                Save Profile
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
