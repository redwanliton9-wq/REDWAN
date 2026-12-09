import { useState, useEffect, useMemo } from 'react';
import {
  X,
  UserPlus,
  Users,
  Search,
  MessageSquare,
  QrCode,
  Phone,
  ShieldCheck,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { User, Contact } from '../types/chat.ts';
import { UserAvatar } from './UserAvatar.tsx';
import { COUNTRIES, CountryItem, findMatchingCountry } from '../constants/countryCodes.ts';
import { CountryCodeDropdown, CountryFlag } from './CountryCodeDropdown.tsx';

interface AddPeopleModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserId: string;
  currentUserName: string;
  directoryUsers?: User[];
  onStartDirectChat: (targetUser: {
    id: string;
    name: string;
    avatarColor?: string;
    avatarUrl?: string;
  }) => void;
  onCreateGroup: (groupName: string, participantIds: string[]) => void;
  onOpenShareModal: () => void;
}

export function AddPeopleModal({
  isOpen,
  onClose,
  currentUserId,
  directoryUsers = [],
  onStartDirectChat,
  onCreateGroup,
  onOpenShareModal,
}: AddPeopleModalProps) {
  const [activeTab, setActiveTab] = useState<'chats' | 'new_contact' | 'new_group'>('chats');
  const [searchQuery, setSearchQuery] = useState('');
  const [fetchedUsers, setFetchedUsers] = useState<User[]>([]);

  // Saved contacts in localStorage
  const [contacts, setContacts] = useState<Contact[]>(() => {
    try {
      const saved = localStorage.getItem('echolive_contacts');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  // New Contact Form (Phone Number is Main + OTP Verified)
  const [selectedCountry, setSelectedCountry] = useState<CountryItem>(COUNTRIES[0]);
  const [newContactPhoneDigits, setNewContactPhoneDigits] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [newContactAbout, setNewContactAbout] = useState('Hey there! I am using REDTEXT.');
  const [contactOtpSent, setContactOtpSent] = useState(false);
  const [contactOtpCode, setContactOtpCode] = useState('');
  const [isSendingContactOtp, setIsSendingContactOtp] = useState(false);
  const [isVerifyingContactOtp, setIsVerifyingContactOtp] = useState(false);
  const [isContactOtpVerified, setIsContactOtpVerified] = useState(false);
  const [verifiedContactPhone, setVerifiedContactPhone] = useState('');
  const [matchedContactUser, setMatchedContactUser] = useState<{
    id: string;
    name: string;
    about?: string;
    avatarColor?: string;
    avatarUrl?: string;
  } | null>(null);
  const [contactError, setContactError] = useState('');

  // New Group Form
  const [groupName, setGroupName] = useState('');
  const [selectedGroupMembers, setSelectedGroupMembers] = useState<string[]>([]);

  // Fetch registered & online app users from server
  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/users')
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.users)) {
          setFetchedUsers(data.users.filter((u: User) => u.id !== currentUserId));
        }
      })
      .catch((err) => console.warn('Could not fetch app users:', err));
  }, [isOpen, currentUserId]);

  const appUsers = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of fetchedUsers) {
      if (u.id !== currentUserId) map.set(u.id, u);
    }
    for (const u of directoryUsers) {
      if (u.id !== currentUserId) map.set(u.id, u);
    }
    return Array.from(map.values()).sort((a, b) => {
      if (Boolean(a.isOnline) !== Boolean(b.isOnline)) {
        return a.isOnline ? -1 : 1;
      }
      return (b.lastActive || b.joinedAt || 0) - (a.lastActive || a.joinedAt || 0);
    });
  }, [fetchedUsers, directoryUsers, currentUserId]);

  // Persist contacts
  const saveContacts = (updated: Contact[]) => {
    setContacts(updated);
    try {
      localStorage.setItem('echolive_contacts', JSON.stringify(updated));
      window.dispatchEvent(new Event('echolive-contacts-updated'));
    } catch {}
  };

  const resetContactOtpState = () => {
    setIsContactOtpVerified(false);
    setVerifiedContactPhone('');
    setContactOtpSent(false);
    setContactOtpCode('');
    setMatchedContactUser(null);
    setContactError('');
  };

  const resetNewContactForm = () => {
    setNewContactPhoneDigits('');
    setNewContactName('');
    setNewContactAbout('Hey there! I am using REDTEXT.');
    resetContactOtpState();
  };

  const handleSendContactOtp = async () => {
    setContactError('');
    const targetPhone = `${selectedCountry.dialCode} ${newContactPhoneDigits.trim()}`;
    const digits = targetPhone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      setContactError('Enter a valid phone number with country code (7–15 digits).');
      return;
    }

    setIsSendingContactOtp(true);
    try {
      const res = await fetch('/api/contacts/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: targetPhone }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to send verification OTP');
      }

      setContactOtpSent(true);
      setContactOtpCode('');
      if (data.matchedUser) {
        setMatchedContactUser(data.matchedUser);
        if (!newContactName.trim() && data.matchedUser.name) {
          setNewContactName(data.matchedUser.name);
        }
        if (data.matchedUser.about) {
          setNewContactAbout(data.matchedUser.about);
        }
      }
    } catch (err: any) {
      setContactError(err.message || 'Unable to send OTP right now.');
    } finally {
      setIsSendingContactOtp(false);
    }
  };

  const handleVerifyContactOtp = async (overrideCode?: string): Promise<boolean> => {
    const code = (overrideCode ?? contactOtpCode).trim();
    if (code.length !== 6) {
      setContactError('Enter the 6-digit OTP verification code.');
      return false;
    }

    const targetPhone = `${selectedCountry.dialCode} ${newContactPhoneDigits.trim()}`;
    setIsVerifyingContactOtp(true);
    setContactError('');

    try {
      const res = await fetch('/api/contacts/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: targetPhone, code }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Invalid OTP code');
      }

      const confirmedPhone = data.verifiedPhone || targetPhone;
      setIsContactOtpVerified(true);
      setVerifiedContactPhone(confirmedPhone);
      setContactOtpSent(false);
      if (data.matchedUser) {
        setMatchedContactUser(data.matchedUser);
        if (!newContactName.trim() && data.matchedUser.name) {
          setNewContactName(data.matchedUser.name);
        }
        if (data.matchedUser.about) {
          setNewContactAbout(data.matchedUser.about);
        }
      }
      return true;
    } catch (err: any) {
      setContactError(err.message || 'OTP verification failed. Try again.');
      return false;
    } finally {
      setIsVerifyingContactOtp(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError('');

    const targetPhone = verifiedContactPhone || `${selectedCountry.dialCode} ${newContactPhoneDigits.trim()}`;
    const digits = targetPhone.replace(/\D/g, '');
    if (digits.length < 7) {
      setContactError('Phone number is the main field. Enter a valid phone number.');
      return;
    }

    if (!isContactOtpVerified) {
      if (!contactOtpSent) {
        await handleSendContactOtp();
        setContactError('Verify this contact phone number with the 6-digit OTP below to continue.');
        return;
      }
      if (contactOtpCode.trim().length === 6) {
        const ok = await handleVerifyContactOtp();
        if (!ok) return;
      } else {
        setContactError('Please enter and confirm the 6-digit OTP before saving this contact.');
        return;
      }
    }

    const finalPhone = verifiedContactPhone || targetPhone;
    const finalName =
      newContactName.trim() ||
      matchedContactUser?.name ||
      `Contact_${digits.slice(-4)}`;

    const newContact: Contact = {
      id: matchedContactUser?.id || `contact-${Date.now()}`,
      name: finalName,
      phone: finalPhone,
      phoneVerified: true,
      verifiedAt: Date.now(),
      avatarColor:
        matchedContactUser?.avatarColor ||
        ['#00a884', '#10b981', '#06b6d4', '#6366f1', '#f97316'][Math.floor(Math.random() * 5)],
      avatarUrl: matchedContactUser?.avatarUrl,
      about: newContactAbout.trim() || 'Hey there! I am using REDTEXT.',
    };

    const existingWithoutDup = contacts.filter(
      (c) => (c.phone || '').replace(/\D/g, '') !== digits && c.id !== newContact.id
    );
    const updated = [newContact, ...existingWithoutDup];
    saveContacts(updated);
    resetNewContactForm();
    setActiveTab('chats');

    // Immediately open chat with this verified contact
    onStartDirectChat({
      id: newContact.id,
      name: newContact.name,
      avatarColor: newContact.avatarColor,
      avatarUrl: newContact.avatarUrl,
    });
    onClose();
  };

  const handleCreateGroupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    onCreateGroup(groupName.trim(), selectedGroupMembers);
    setGroupName('');
    setSelectedGroupMembers([]);
    onClose();
  };

  const toggleSelectMember = (userId: string) => {
    setSelectedGroupMembers((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  if (!isOpen) return null;

  const q = searchQuery.trim().toLowerCase();
  const filteredAppUsers = appUsers.filter(
    (u) =>
      !q ||
      u.name.toLowerCase().includes(q) ||
      (u.phone && u.phone.toLowerCase().includes(q)) ||
      (u.about && u.about.toLowerCase().includes(q))
  );
  const onlinePeople = filteredAppUsers.filter((u) => u.isOnline !== false);
  const offlineAppPeople = filteredAppUsers.filter((u) => u.isOnline === false);

  const filteredContacts = contacts.filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.phone && c.phone.toLowerCase().includes(q))
  );

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-[#111b21] border border-[#222e35] rounded-3xl w-full max-w-md p-5 sm:p-6 shadow-2xl relative animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]"
      >
        {/* Header (Meta WhatsApp style) */}
        <div className="flex items-center justify-between pb-3 border-b border-[#222e35] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-[#00a884]/20 border border-[#00a884]/40 text-[#00a884] flex items-center justify-center">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">Select Contact</h3>
              <p className="text-xs text-[#8696a0]">
                {onlinePeople.length} online · {appUsers.length + contacts.length} people on REDTEXT
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full text-slate-400 hover:text-white hover:bg-[#202c33] transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#0b141a] border border-[#222e35] rounded-2xl my-3 shrink-0 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab('chats')}
            className={`py-1.5 px-2 rounded-xl transition text-center ${
              activeTab === 'chats'
                ? 'bg-[#00a884] text-[#0b141a] font-bold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            People ({appUsers.length + contacts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('new_contact')}
            className={`py-1.5 px-2 rounded-xl transition text-center ${
              activeTab === 'new_contact'
                ? 'bg-[#00a884] text-[#0b141a] font-bold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            + New Contact
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('new_group')}
            className={`py-1.5 px-2 rounded-xl transition text-center ${
              activeTab === 'new_group'
                ? 'bg-[#00a884] text-[#0b141a] font-bold shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            + New Group
          </button>
        </div>

        {/* Tab 1: Online & Added People */}
        {activeTab === 'chats' && (
          <div className="flex-1 overflow-y-auto space-y-4 pr-1">
            {/* Search Box */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#8696a0] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search name or phone number..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#202c33] border border-[#2a3942] rounded-full pl-9 pr-3 py-2 text-xs text-white placeholder-[#8696a0] outline-none focus:border-[#00a884] transition"
              />
            </div>

            {/* Quick Action Buttons */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('new_contact')}
                className="p-2.5 rounded-2xl bg-[#182229] border border-[#222e35] hover:border-[#00a884]/50 hover:bg-[#202c33] transition flex items-center gap-2 text-slate-200 font-medium"
              >
                <div className="w-7 h-7 rounded-full bg-[#00a884]/20 text-[#00a884] flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <span>New Contact</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShareModal();
                }}
                className="p-2.5 rounded-2xl bg-[#182229] border border-[#222e35] hover:border-[#00a884]/50 hover:bg-[#202c33] transition flex items-center gap-2 text-slate-200 font-medium"
              >
                <div className="w-7 h-7 rounded-full bg-[#00a884]/20 text-[#00a884] flex items-center justify-center">
                  <QrCode className="w-4 h-4" />
                </div>
                <span>Invite via QR</span>
              </button>
            </div>

            {/* Online Now */}
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold text-[#00a884] uppercase tracking-wider mb-2 px-1">
                <span>Online Now ({onlinePeople.length})</span>
                <span className="w-2 h-2 rounded-full bg-[#25d366] animate-pulse" />
              </div>

              {onlinePeople.length > 0 ? (
                <div className="space-y-1.5">
                  {onlinePeople.map((user) => (
                    <div
                      key={user.id}
                      onClick={() => {
                        onStartDirectChat({
                          id: user.id,
                          name: user.name,
                          avatarColor: user.avatarColor,
                          avatarUrl: user.avatarUrl,
                        });
                        onClose();
                      }}
                      className="p-2.5 rounded-2xl bg-[#182229] border border-[#222e35] flex items-center justify-between hover:border-[#00a884]/50 hover:bg-[#202c33] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          name={user.name}
                          avatarColor={user.avatarColor || '#00a884'}
                          avatarUrl={user.avatarUrl}
                          sizeClass="w-10 h-10"
                          textClass="text-xs"
                          status="online"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-white text-xs truncate">{user.name}</p>
                          <p className="text-[11px] text-[#25d366] truncate">
                            Online · {user.about || 'Hey there! I am using REDTEXT.'}
                          </p>
                        </div>
                      </div>

                      <span className="px-3 py-1.5 rounded-full bg-[#00a884] text-[#0b141a] text-xs font-bold flex items-center gap-1.5 shrink-0">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Chat</span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-2xl bg-[#0b141a] border border-[#222e35] text-center text-xs text-[#8696a0]">
                  <p>No other people online right now.</p>
                  <p className="text-[10px] text-slate-500 mt-1">
                    Share the QR invite link to connect with friends on REDTEXT.
                  </p>
                </div>
              )}
            </div>

            {/* People Joined in App (Recently Active / Offline) */}
            {offlineAppPeople.length > 0 && (
              <div>
                <div className="flex items-center justify-between text-[11px] font-bold text-[#8696a0] uppercase tracking-wider mb-2 px-1">
                  <span>People on REDTEXT ({offlineAppPeople.length})</span>
                </div>
                <div className="space-y-1.5">
                  {offlineAppPeople.map((user) => (
                    <div
                      key={user.id}
                      onClick={() => {
                        onStartDirectChat({
                          id: user.id,
                          name: user.name,
                          avatarColor: user.avatarColor,
                          avatarUrl: user.avatarUrl,
                        });
                        onClose();
                      }}
                      className="p-2.5 rounded-2xl bg-[#182229] border border-[#222e35] flex items-center justify-between hover:border-[#00a884]/50 hover:bg-[#202c33] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar
                          name={user.name}
                          avatarColor={user.avatarColor || '#00a884'}
                          avatarUrl={user.avatarUrl}
                          sizeClass="w-10 h-10"
                          textClass="text-xs"
                          status="offline"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-white text-xs truncate">{user.name}</p>
                          <p className="text-[11px] text-[#8696a0] truncate">
                            {user.about || user.phone || 'On REDTEXT'}
                          </p>
                        </div>
                      </div>

                      <span className="px-3 py-1.5 rounded-full bg-[#202c33] text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-[#2a3942] shrink-0">
                        <MessageSquare className="w-3.5 h-3.5 text-[#00a884]" />
                        <span>Message</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Saved Contacts List */}
            {filteredContacts.length > 0 && (
              <div>
                <div className="flex items-center justify-between text-[11px] font-bold text-[#8696a0] uppercase tracking-wider mb-2 px-1">
                  <span>Saved Contacts ({filteredContacts.length})</span>
                </div>

                <div className="space-y-1.5">
                  {filteredContacts.map((contact) => {
                    const matchedCountry = contact.phone
                      ? findMatchingCountry(contact.phone)
                      : undefined;
                    return (
                      <div
                        key={contact.id}
                        onClick={() => {
                          onStartDirectChat({
                            id: contact.id,
                            name: contact.name,
                            avatarColor: contact.avatarColor,
                            avatarUrl: contact.avatarUrl,
                          });
                          onClose();
                        }}
                        className="p-2.5 rounded-2xl bg-[#182229] border border-[#222e35] flex items-center justify-between hover:border-[#00a884]/50 hover:bg-[#202c33] transition cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar
                            name={contact.name}
                            avatarColor={contact.avatarColor || '#00a884'}
                            avatarUrl={contact.avatarUrl}
                            sizeClass="w-10 h-10"
                            textClass="text-xs"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-semibold text-white text-xs truncate">
                                {contact.name}
                              </p>
                              {contact.phoneVerified && (
                                <span
                                  className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0"
                                  title="OTP Verified Phone Contact"
                                >
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                  <span>Verified</span>
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#8696a0] truncate flex items-center gap-1.5 mt-0.5">
                              {matchedCountry && (
                                <CountryFlag
                                  code={matchedCountry.code}
                                  name={matchedCountry.name}
                                  fallbackEmoji={matchedCountry.flag}
                                  className="w-3.5 h-2.5"
                                />
                              )}
                              <span className={contact.phone ? 'font-mono text-slate-300' : ''}>
                                {contact.phone || contact.about || 'REDTEXT contact'}
                              </span>
                            </p>
                          </div>
                        </div>

                        <span className="px-3 py-1.5 rounded-full bg-[#202c33] text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-[#2a3942] shrink-0">
                          <MessageSquare className="w-3.5 h-3.5 text-[#00a884]" />
                          <span>Message</span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Add New Contact (Phone Number Main + Verified OTP) */}
        {activeTab === 'new_contact' && (
          <form onSubmit={handleAddContact} className="flex-1 space-y-3.5 overflow-y-auto pr-1">
            <div className="p-3 rounded-2xl bg-[#00a884]/10 border border-[#00a884]/30 text-xs text-[#25d366] flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Phone number is the main contact ID. Verify the number with a 6-digit OTP to save and chat on REDTEXT.
              </span>
            </div>

            {/* Phone Number (MAIN + OTP Verified) */}
            <div className="bg-[#0b141a] border border-[#222e35] rounded-2xl p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-100 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-[#00a884]" />
                  <span>Phone Number</span>
                  <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full bg-[#00a884]/20 text-[#25d366] border border-[#00a884]/30">
                    Main
                  </span>
                  <span className="text-rose-400">*</span>
                </label>

                {isContactOtpVerified ? (
                  <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 rounded-full flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>OTP Verified</span>
                  </span>
                ) : (
                  <span className="text-[10px] text-amber-300 font-semibold">OTP Required</span>
                )}
              </div>

              {isContactOtpVerified && verifiedContactPhone ? (
                <div className="flex items-center justify-between gap-2 bg-[#182229] border border-emerald-500/40 rounded-xl px-3 py-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <CountryFlag
                      code={selectedCountry.code}
                      name={selectedCountry.name}
                      fallbackEmoji={selectedCountry.flag}
                      className="w-5 h-3.5"
                    />
                    <span className="font-mono text-xs font-bold text-emerald-300 truncate">
                      {verifiedContactPhone}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={resetContactOtpState}
                    className="text-[11px] font-semibold text-slate-400 hover:text-white shrink-0"
                  >
                    Change
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <CountryCodeDropdown
                      selectedCountry={selectedCountry}
                      onSelect={(country) => {
                        setSelectedCountry(country);
                        if (contactOtpSent || isContactOtpVerified) {
                          resetContactOtpState();
                        }
                      }}
                      variant="compact"
                      dropdownDirection="down"
                    />
                    <input
                      type="tel"
                      required
                      placeholder="1712 345678"
                      value={newContactPhoneDigits}
                      onChange={(e) => {
                        setNewContactPhoneDigits(e.target.value);
                        if (contactOtpSent || isContactOtpVerified) {
                          resetContactOtpState();
                        } else {
                          setContactError('');
                        }
                      }}
                      className="flex-1 min-w-0 bg-[#202c33] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white font-mono placeholder-[#8696a0] outline-none focus:border-[#00a884] transition"
                    />
                    <button
                      type="button"
                      onClick={handleSendContactOtp}
                      disabled={isSendingContactOtp || newContactPhoneDigits.replace(/\D/g, '').length < 6}
                      className="px-3 py-2 rounded-xl bg-[#00a884]/20 hover:bg-[#00a884]/30 disabled:opacity-40 text-[#00a884] text-xs font-bold border border-[#00a884]/40 shrink-0 transition flex items-center gap-1"
                    >
                      {isSendingContactOtp ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <span>{contactOtpSent ? 'Resend' : 'Send OTP'}</span>
                      )}
                    </button>
                  </div>

                  {contactOtpSent && (
                    <div className="space-y-2 pt-1 animate-in fade-in duration-150">
                      <p className="text-[11px] text-emerald-300/90">
                        Enter the 6-digit OTP sent via SMS to{' '}
                        <span className="font-mono font-semibold">
                          {selectedCountry.dialCode} {newContactPhoneDigits.trim()}
                        </span>
                        .
                      </p>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={contactOtpCode}
                          onChange={(e) => {
                            setContactOtpCode(e.target.value.replace(/\D/g, ''));
                            setContactError('');
                          }}
                          placeholder="Enter 6-digit OTP"
                          className="flex-1 bg-[#202c33] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white font-mono tracking-widest outline-none focus:border-[#00a884]"
                        />
                        <button
                          type="button"
                          onClick={() => handleVerifyContactOtp()}
                          disabled={isVerifyingContactOtp || contactOtpCode.length !== 6}
                          className="px-3.5 py-2 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] disabled:opacity-40 text-[#0b141a] text-xs font-bold transition shrink-0"
                        >
                          {isVerifyingContactOtp ? 'Verifying...' : 'Verify OTP'}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {contactError && (
              <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 flex items-center gap-2 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{contactError}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Contact Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. David Miller"
                value={newContactName}
                onChange={(e) => setNewContactName(e.target.value)}
                className="w-full bg-[#202c33] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white placeholder-[#8696a0] outline-none focus:border-[#00a884] transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                About / Status
              </label>
              <input
                type="text"
                placeholder="Hey there! I am using REDTEXT."
                value={newContactAbout}
                onChange={(e) => setNewContactAbout(e.target.value)}
                className="w-full bg-[#202c33] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white placeholder-[#8696a0] outline-none focus:border-[#00a884] transition"
              />
            </div>

            <button
              type="submit"
              disabled={isSendingContactOtp || isVerifyingContactOtp}
              className={`w-full mt-2 py-2.5 rounded-full active:scale-95 disabled:opacity-50 font-bold text-xs shadow-lg transition flex items-center justify-center gap-1.5 ${
                isContactOtpVerified
                  ? 'bg-[#00a884] hover:bg-[#06cf9c] text-[#0b141a]'
                  : 'bg-[#202c33] hover:bg-[#2a3942] text-emerald-300 border border-[#00a884]/40'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>
                {isContactOtpVerified
                  ? 'Save Verified Contact & Start Chat'
                  : contactOtpSent
                  ? 'Confirm OTP & Save Contact'
                  : 'Send OTP to Verify & Save Contact'}
              </span>
            </button>
          </form>
        )}

        {/* Tab 3: Create New Group */}
        {activeTab === 'new_group' && (
          <form onSubmit={handleCreateGroupSubmit} className="flex-1 space-y-3.5 overflow-y-auto pr-1">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Group Subject *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Family, Project Team, Friends"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                className="w-full bg-[#202c33] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white placeholder-[#8696a0] outline-none focus:border-[#00a884] transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Select Participants ({selectedGroupMembers.length} selected)
              </label>

              <div className="space-y-1.5 max-h-48 overflow-y-auto bg-[#0b141a] p-2 rounded-2xl border border-[#222e35]">
                {[...appUsers, ...contacts].length === 0 ? (
                  <p className="text-[11px] text-[#8696a0] text-center py-4">
                    No contacts added yet — you can still create a group and invite via QR link.
                  </p>
                ) : (
                  [...appUsers, ...contacts].map((p) => {
                    const isChecked = selectedGroupMembers.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className="flex items-center justify-between p-2 rounded-xl hover:bg-[#182229] cursor-pointer text-xs transition"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            name={p.name}
                            avatarColor={p.avatarColor || '#00a884'}
                            sizeClass="w-7 h-7"
                            textClass="text-[10px]"
                          />
                          <span className="text-slate-200 font-medium truncate">{p.name}</span>
                        </div>

                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectMember(p.id)}
                          className="w-4 h-4 accent-[#00a884] rounded cursor-pointer"
                        />
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={!groupName.trim()}
              className="w-full mt-2 py-2.5 rounded-full bg-[#00a884] hover:bg-[#06cf9c] active:scale-95 text-[#0b141a] font-bold text-xs shadow-lg transition disabled:opacity-40 flex items-center justify-center gap-1.5"
            >
              <Users className="w-4 h-4" />
              <span>Create Group</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
