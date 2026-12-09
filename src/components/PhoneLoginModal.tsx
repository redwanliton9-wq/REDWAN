import { useState, useEffect, useRef } from 'react';
import {
  Phone,
  ShieldCheck,
  ArrowRight,
  Smartphone,
  Laptop,
  Globe,
  Check,
  RefreshCw,
  AlertCircle,
  X,
  Camera,
  Mail,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
} from 'lucide-react';
import { DeviceType } from '../types/chat.ts';
import { compressProfileImage } from '../utils/avatarImage.ts';
import { RedTextLogo, MetaBrandLockup } from './RedTextLogo.tsx';
import { COUNTRIES, CountryItem, findMatchingCountry } from '../constants/countryCodes.ts';
import { CountryCodeDropdown, CountryFlag } from './CountryCodeDropdown.tsx';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  fetchVerifiedUserFromFirestore,
  syncVerifiedUserToFirestore,
  AuthMethod,
} from '../firebase.ts';

const PRESET_COLORS = [
  '#10b981',
  '#06b6d4',
  '#6366f1',
  '#8b5cf6',
  '#ec4899',
  '#f43f5e',
  '#f97316',
  '#3b82f6',
];

const DEFAULT_ABOUTS = [
  'Hey there! I am using REDTEXT.',
  'Available for live audio calls 🎙️',
  'Urgent calls only ⚡',
  'At work / In a meeting 💻',
  'Available',
];

interface PhoneLoginModalProps {
  isOpen: boolean;
  onClose?: () => void;
  allowClose?: boolean;
  currentPhone?: string;
  currentEmail?: string;
  currentAuthMethod?: AuthMethod;
  currentName?: string;
  currentAvatar?: string;
  currentAvatarUrl?: string;
  currentAbout?: string;
  currentDevice?: DeviceType;
  onLoginSuccess: (user: {
    phone: string;
    email?: string;
    authMethod: AuthMethod;
    name: string;
    avatarColor: string;
    avatarUrl?: string;
    about: string;
    deviceType: DeviceType;
  }) => void;
}

export function PhoneLoginModal({
  isOpen,
  onClose,
  allowClose = false,
  currentPhone = '',
  currentEmail = '',
  currentAuthMethod = 'phone',
  currentName = '',
  currentAvatar = '#10b981',
  currentAvatarUrl = '',
  currentAbout = 'Hey there! I am using REDTEXT.',
  currentDevice = 'web',
  onLoginSuccess,
}: PhoneLoginModalProps) {
  // Primary mode switcher: 'phone' (MAIN) vs 'google_email' (Google / Email & Password)
  const [loginMethodTab, setLoginMethodTab] = useState<'phone' | 'google_email'>('phone');
  const [authMethod, setAuthMethod] = useState<AuthMethod>(currentAuthMethod);

  // Step state: 'auth' -> 'otp' -> 'profile'
  const [step, setStep] = useState<'auth' | 'otp' | 'profile'>('auth');

  // Country selection
  const [selectedCountry, setSelectedCountry] = useState<CountryItem>(COUNTRIES[0]);

  // Phone inputs
  const [phoneDigits, setPhoneDigits] = useState('');
  const [dialCode, setDialCode] = useState(COUNTRIES[0].dialCode);
  const [fullPhoneNumber, setFullPhoneNumber] = useState(currentPhone || '');
  const [isPhoneVerified, setIsPhoneVerified] = useState(Boolean(currentPhone));

  // OTP inputs (entered manually from host / 3rd-party SMS — never auto-filled)
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendTimer, setResendTimer] = useState(30);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);

  // Google & Email/Password auth states
  const [emailAuthMode, setEmailAuthMode] = useState<'signin' | 'signup'>('signin');
  const [emailInput, setEmailInput] = useState(currentEmail || '');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSocialLoading, setIsSocialLoading] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState(currentEmail || '');
  const [emailVerificationNotice, setEmailVerificationNotice] = useState('');
  const [showEmailConsoleGuide, setShowEmailConsoleGuide] = useState(false);

  // Inline Phone OTP linker inside profile step for Google/Email users
  const [inlineOtpSent, setInlineOtpSent] = useState(false);
  const [inlineOtpInput, setInlineOtpInput] = useState('');

  const [errorMessage, setErrorMessage] = useState('');

  // Profile setup
  const [profileName, setProfileName] = useState(currentName || '');
  const [profileAbout, setProfileAbout] = useState(currentAbout || 'Hey there! I am using REDTEXT.');
  const [profileAvatar, setProfileAvatar] = useState(currentAvatar || '#10b981');
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(currentAvatarUrl || '');
  const [profileDevice, setProfileDevice] = useState<DeviceType>(currentDevice || 'web');

  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const profilePhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Reset transient auth errors when modal opens
  useEffect(() => {
    if (isOpen) {
      setErrorMessage('');
      setShowEmailConsoleGuide(false);
      setStep('auth');
      setOtpDigits(['', '', '', '', '', '']);
      setInlineOtpSent(false);
      setInlineOtpInput('');
      setAuthMethod(currentAuthMethod);
      if (currentEmail) {
        setEmailInput(currentEmail);
        setSignedInEmail(currentEmail);
      }
      setIsPhoneVerified(Boolean(currentPhone));
      setFullPhoneNumber(currentPhone || '');
    }
  }, [isOpen, currentAuthMethod, currentEmail, currentPhone]);

  // Initialize from existing phone if provided
  useEffect(() => {
    if (currentPhone) {
      const match = findMatchingCountry(currentPhone);
      if (match) {
        setSelectedCountry(match);
        setDialCode(match.dialCode);
        setPhoneDigits(currentPhone.replace(match.dialCode, '').trim());
      } else {
        setPhoneDigits(currentPhone);
      }
    }
  }, [currentPhone]);

  // Resend countdown timer
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    if (step === 'otp' && resendTimer > 0) {
      timer = setInterval(() => {
        setResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [step, resendTimer]);

  if (!isOpen) return null;

  const handleSelectCountry = (country: CountryItem) => {
    setSelectedCountry(country);
    setDialCode(country.dialCode);
  };

  // ================= MAIN: APP SERVER PHONE OTP FLOW =================
  const handleSendOtp = async (phoneToVerify?: string, inlineMode = false) => {
    setErrorMessage('');
    const targetPhone = phoneToVerify || `${dialCode} ${phoneDigits.trim()}`;
    const cleanDigits = targetPhone.replace(/\D/g, '');

    if (cleanDigits.length < 7) {
      setErrorMessage('Please enter a valid phone number with country code');
      return;
    }

    setIsSendingOtp(true);
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: targetPhone }),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to send verification code');
      }

      setFullPhoneNumber(targetPhone);

      if (data.existingUser) {
        if (data.existingUser.name && !profileName) setProfileName(data.existingUser.name);
        if (data.existingUser.about) setProfileAbout(data.existingUser.about);
        if (data.existingUser.avatarColor) setProfileAvatar(data.existingUser.avatarColor);
        if (data.existingUser.deviceType) setProfileDevice(data.existingUser.deviceType);
      }

      if (inlineMode) {
        setInlineOtpSent(true);
        setInlineOtpInput('');
      } else {
        setAuthMethod('phone');
        setStep('otp');
        setOtpDigits(['', '', '', '', '', '']);
        setResendTimer(30);
        setTimeout(() => {
          otpInputRefs.current[0]?.focus();
        }, 150);
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Unable to connect to verification service');
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const digit = value.replace(/\D/g, '').slice(-1);
    const updated = [...otpDigits];
    updated[index] = digit;
    setOtpDigits(updated);
    setErrorMessage('');

    if (digit && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }

    if (digit && index === 5 && updated.every((d) => d !== '')) {
      handleVerifyOtp(updated.join(''));
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;

    const updated = [...otpDigits];
    for (let i = 0; i < pasted.length; i++) {
      updated[i] = pasted[i];
    }
    setOtpDigits(updated);

    if (pasted.length === 6) {
      handleVerifyOtp(pasted);
    } else {
      otpInputRefs.current[Math.min(pasted.length, 5)]?.focus();
    }
  };

  const handleVerifyOtp = async (codeToVerify?: string, inlineMode = false) => {
    const code = codeToVerify || (inlineMode ? inlineOtpInput.trim() : otpDigits.join(''));
    if (code.length !== 6) {
      setErrorMessage('Please enter the complete 6-digit verification code');
      return;
    }

    setIsVerifyingOtp(true);
    setErrorMessage('');

    try {
      let storedClientId: string | undefined;
      try {
        storedClientId = localStorage.getItem('echolive_client_id') || undefined;
      } catch {}

      const targetPhone = inlineMode ? `${dialCode} ${phoneDigits.trim()}` : fullPhoneNumber;
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: targetPhone,
          code,
          email: signedInEmail || undefined,
          clientId: storedClientId,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Invalid verification code');
      }

      if (data.clientId) {
        try {
          localStorage.setItem('echolive_client_id', data.clientId);
        } catch {}
      }

      if (data.user) {
        if (data.user.name && !profileName) setProfileName(data.user.name);
        if (data.user.about) setProfileAbout(data.user.about);
        if (data.user.avatarColor) setProfileAvatar(data.user.avatarColor);
      }

      setFullPhoneNumber(targetPhone);
      setIsPhoneVerified(true);

      if (inlineMode) {
        setInlineOtpSent(false);
        setInlineOtpInput('');
      } else {
        setStep('profile');
      }
    } catch (err: any) {
      setErrorMessage(
        err.message || 'Verification failed. Check your 6-digit code or request a new one.'
      );
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  // ================= SECONDARY: GOOGLE & EMAIL/PASSWORD AUTH =================
  const syncAfterFirebaseSignIn = async (
    method: 'google' | 'email',
    email: string,
    displayName?: string | null,
    emailVerified?: boolean
  ) => {
    let storedClientId: string | undefined;
    try {
      storedClientId = localStorage.getItem('echolive_client_id') || undefined;
    } catch {}

    // Fetch previously stored profile & linked phone from Firestore if verified
    let cloudProfile: Awaited<ReturnType<typeof fetchVerifiedUserFromFirestore>> = null;
    if (emailVerified) {
      try {
        cloudProfile = await fetchVerifiedUserFromFirestore();
      } catch {}
    }

    const derivedName =
      cloudProfile?.name ||
      displayName ||
      profileName ||
      email.split('@')[0] ||
      'REDTEXT User';

    try {
      const res = await fetch('/api/auth/social-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          name: derivedName,
          phone: cloudProfile?.phone || fullPhoneNumber || undefined,
          about: cloudProfile?.about || profileAbout,
          avatarColor: cloudProfile?.avatarColor || profileAvatar,
          deviceType: cloudProfile?.deviceType || profileDevice,
          authMethod: method,
          clientId: storedClientId,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.clientId) {
          try {
            localStorage.setItem('echolive_client_id', data.clientId);
          } catch {}
        }
        if (data.user?.phone && !fullPhoneNumber) {
          setFullPhoneNumber(data.user.phone);
          setIsPhoneVerified(true);
        }
      }
    } catch {}

    setSignedInEmail(email);
    setAuthMethod(method);
    if (cloudProfile?.name) {
      setProfileName(cloudProfile.name);
    } else if (displayName && !profileName) {
      setProfileName(displayName);
    } else if (!profileName) {
      setProfileName(derivedName);
    }
    if (cloudProfile?.about) setProfileAbout(cloudProfile.about);
    if (cloudProfile?.avatarColor) setProfileAvatar(cloudProfile.avatarColor);
    if (cloudProfile?.avatarUrl && !profileAvatarUrl) setProfileAvatarUrl(cloudProfile.avatarUrl);
    if (cloudProfile?.phone) {
      setFullPhoneNumber(cloudProfile.phone);
      setIsPhoneVerified(true);
      const match = findMatchingCountry(cloudProfile.phone);
      if (match) {
        setSelectedCountry(match);
        setDialCode(match.dialCode);
        setPhoneDigits(cloudProfile.phone.replace(match.dialCode, '').trim());
      } else {
        setPhoneDigits(cloudProfile.phone);
      }
    }

    setStep('profile');
  };

  const handleGoogleLogin = async () => {
    setErrorMessage('');
    setShowEmailConsoleGuide(false);
    setEmailVerificationNotice('');
    setIsSocialLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      await syncAfterFirebaseSignIn(
        'google',
        user.email || '',
        user.displayName,
        user.emailVerified
      );
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMessage('Google sign-in popup was closed. Tap Continue with Google to try again.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMessage('Pop-up was blocked by browser. Please allow pop-ups for this site and retry.');
      } else if (code === 'auth/unauthorized-domain') {
        setErrorMessage('This domain is not yet authorized in Firebase Authentication settings.');
      } else {
        setErrorMessage(err?.message || 'Google sign-in failed. Please try again.');
      }
    } finally {
      setIsSocialLoading(false);
    }
  };

  const handleEmailPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setShowEmailConsoleGuide(false);
    setEmailVerificationNotice('');

    const cleanEmail = emailInput.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (passwordInput.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    setIsSocialLoading(true);
    try {
      if (emailAuthMode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, passwordInput);
        try {
          await sendEmailVerification(cred.user);
          setEmailVerificationNotice(
            `Verification link sent to ${cleanEmail}. Check your inbox to verify cloud sync.`
          );
        } catch {}
        await syncAfterFirebaseSignIn('email', cleanEmail, cred.user.displayName, cred.user.emailVerified);
      } else {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, passwordInput);
        if (!cred.user.emailVerified) {
          setEmailVerificationNotice(
            `Signed in as ${cleanEmail}. Verify your inbox email for cloud profile sync.`
          );
        }
        await syncAfterFirebaseSignIn('email', cleanEmail, cred.user.displayName, cred.user.emailVerified);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setShowEmailConsoleGuide(true);
        setErrorMessage(
          'Email/Password sign-in is not yet enabled in your Firebase Console for this project.'
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        setErrorMessage('Incorrect email or password. Try again or create a new account.');
      } else if (code === 'auth/user-not-found') {
        setErrorMessage('No account found for this email. Switch to Create Account to sign up.');
      } else if (code === 'auth/email-already-in-use') {
        setErrorMessage('An account with this email already exists. Switch to Sign In.');
      } else if (code === 'auth/weak-password') {
        setErrorMessage('Password is too weak. Use at least 6 characters.');
      } else {
        setErrorMessage(err?.message || 'Email/password authentication failed.');
      }
    } finally {
      setIsSocialLoading(false);
    }
  };

  const handleResendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    try {
      await sendEmailVerification(auth.currentUser);
      setEmailVerificationNotice(`Verification email resent to ${auth.currentUser.email}.`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not resend verification email.');
    }
  };

  // ================= PROFILE COMPLETION =================
  const handleProfilePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressProfileImage(file, 256);
      setProfileAvatarUrl(compressed);
    } catch {}
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const fallbackSuffix = fullPhoneNumber
      ? fullPhoneNumber.replace(/\D/g, '').slice(-4)
      : signedInEmail
      ? signedInEmail.split('@')[0]
      : String(Math.floor(1000 + Math.random() * 9000));
    const finalName = profileName.trim() || `User_${fallbackSuffix}`;
    const finalAbout = profileAbout.trim() || 'Hey there! I am using REDTEXT.';
    const finalPhone = isPhoneVerified ? fullPhoneNumber : fullPhoneNumber.trim();

    if (signedInEmail) {
      try {
        await fetch('/api/auth/social-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: signedInEmail,
            name: finalName,
            phone: finalPhone,
            about: finalAbout,
            avatarColor: profileAvatar,
            avatarUrl: profileAvatarUrl || undefined,
            deviceType: profileDevice,
            authMethod,
            clientId: (() => {
              try {
                return localStorage.getItem('echolive_client_id') || undefined;
              } catch {
                return undefined;
              }
            })(),
          }),
        });
      } catch {}
    }

    if (auth.currentUser?.emailVerified) {
      try {
        await syncVerifiedUserToFirestore({
          name: finalName,
          about: finalAbout,
          avatarColor: profileAvatar,
          avatarUrl: profileAvatarUrl || undefined,
          deviceType: profileDevice,
          authMethod,
          email: signedInEmail || auth.currentUser.email || '',
          phone: finalPhone,
          hasPhoneVerified: isPhoneVerified,
        });
      } catch (err) {
        console.warn('Firestore profile sync skipped:', err);
      }
    }

    onLoginSuccess({
      phone: finalPhone,
      email: signedInEmail || undefined,
      authMethod,
      name: finalName,
      avatarColor: profileAvatar,
      avatarUrl: profileAvatarUrl || undefined,
      about: finalAbout,
      deviceType: profileDevice,
    });

    if (onClose) onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4 select-none">
      <div className="bg-[#111b21] border border-[#222e35] rounded-3xl w-full max-w-md shadow-2xl overflow-hidden relative animate-in zoom-in-95 duration-200 max-h-[94vh] flex flex-col">
        {allowClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 z-10 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-[#202c33] transition"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        )}

        {/* REDTEXT Brand Banner */}
        <div className="bg-[#202c33] px-6 py-4 border-b border-[#2a3942] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <RedTextLogo sizeClass="w-12 h-12" />
            <div>
              <h2 className="text-white font-extrabold text-base tracking-tight flex items-center gap-2">
                <span>REDTEXT</span>
                <span className="text-[10px] font-bold bg-[#00a884]/20 text-[#25D366] px-1.5 py-0.5 rounded border border-[#00a884]/30 tracking-wider">
                  ORGANISED BY SAS
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                {step === 'auth' &&
                  (loginMethodTab === 'phone'
                    ? 'Main Sign-In · App Server OTP'
                    : 'Google & Email/Password Sign-In')}
                {step === 'otp' && 'Enter 6-digit SMS code'}
                {step === 'profile' && 'Setup your REDTEXT profile'}
              </p>
            </div>
          </div>
          <span className="p-2 rounded-xl bg-[#111b21] text-[#00a884]">
            <ShieldCheck className="w-4 h-4" />
          </span>
        </div>

        {/* Main Scrollable Step Content */}
        <div className="p-5 sm:p-6 overflow-y-auto flex-1">
          {/* ================= STEP 1: MAIN PHONE NUMBER OR GOOGLE / EMAIL ================= */}
          {step === 'auth' && (
            <div className="space-y-4">
              {/* Sign-In Mode Switcher: Phone Number (Main) vs Google / Email */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#0b141a] border border-[#222e35] rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMethodTab('phone');
                    setErrorMessage('');
                    setShowEmailConsoleGuide(false);
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                    loginMethodTab === 'phone'
                      ? 'bg-[#00a884] text-[#0b141a] shadow-md'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span>Phone Number</span>
                  <span
                    className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded-full ${
                      loginMethodTab === 'phone'
                        ? 'bg-[#0b141a]/20 text-[#0b141a]'
                        : 'bg-[#00a884]/20 text-[#25d366]'
                    }`}
                  >
                    Main
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLoginMethodTab('google_email');
                    setErrorMessage('');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                    loginMethodTab === 'google_email'
                      ? 'bg-[#00a884] text-[#0b141a] shadow-md'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span>Google / Email</span>
                </button>
              </div>

              {loginMethodTab === 'phone' ? (
                /* ---------- PRIMARY MAIN OPTION: PHONE NUMBER + SERVER OTP ---------- */
                <div className="space-y-4">
                  <div className="text-center space-y-1">
                    <h3 className="text-lg font-bold text-slate-100">Enter your phone number</h3>
                    <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                      Primary sign-in: The REDTEXT app server verifies your number via a 6-digit OTP code.
                    </p>
                  </div>

                  {/* Country Picker Selector */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Country / Region
                    </label>
                    <CountryCodeDropdown
                      selectedCountry={selectedCountry}
                      onSelect={handleSelectCountry}
                      variant="full"
                    />
                  </div>

                  {/* Dial Code & Phone Number Input */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                      Phone Number
                    </label>
                    <div className="flex items-center gap-2.5">
                      <div className="bg-[#202c33] border border-[#2a3942] rounded-2xl px-3.5 py-3 font-mono font-bold text-emerald-400 text-sm shrink-0 flex items-center gap-2">
                        <CountryFlag
                          code={selectedCountry.code}
                          name={selectedCountry.name}
                          fallbackEmoji={selectedCountry.flag}
                          className="w-5 h-3.5"
                        />
                        <span>{dialCode}</span>
                      </div>
                      <input
                        type="tel"
                        value={phoneDigits}
                        onChange={(e) => setPhoneDigits(e.target.value)}
                        placeholder="1712 345678"
                        className="flex-1 bg-[#202c33] border border-[#2a3942] rounded-2xl px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 font-mono tracking-wider transition"
                        autoFocus
                      />
                    </div>
                  </div>

                  {errorMessage && (
                    <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-2xl flex items-center gap-2 text-rose-300 text-xs">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleSendOtp()}
                    disabled={isSendingOtp}
                    className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 transition"
                  >
                    {isSendingOtp ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Sending OTP...</span>
                      </>
                    ) : (
                      <>
                        <span>Verify Phone with OTP</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              ) : (
                /* ---------- SECONDARY OPTION: GOOGLE SIGN-IN OR EMAIL & PASSWORD ---------- */
                <div className="space-y-4">
                  <div className="text-center space-y-1">
                    <h3 className="text-lg font-bold text-slate-100">Google or Email Sign-In</h3>
                    <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
                      Sign in with your Google account or email &amp; password. You can also link a phone number next.
                    </p>
                  </div>

                  {/* Continue with Google Button */}
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={isSocialLoading}
                    className="w-full py-3 px-4 rounded-2xl bg-white hover:bg-slate-100 active:scale-[0.98] disabled:opacity-50 text-slate-900 font-bold text-sm flex items-center justify-center gap-2.5 shadow-lg transition"
                  >
                    {isSocialLoading ? (
                      <RefreshCw className="w-4 h-4 animate-spin text-slate-700" />
                    ) : (
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.98-2.19-6.96-5.14H1.04v3.14C3.05 21.14 7.21 24 12 24z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.04 14.01c-.25-.73-.39-1.52-.39-2.33s.14-1.6.39-2.33V6.21H1.04C.38 7.53 0 9.02 0 10.68s.38 3.15 1.04 4.47l4-1.14z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.79 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.86 1.04 7.21l4 3.14c.98-2.95 3.72-5.6 6.96-5.6z"
                        />
                      </svg>
                    )}
                    <span>Continue with Google</span>
                  </button>

                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span className="flex-1 h-px bg-[#2a3942]" />
                    <span>or use email &amp; password</span>
                    <span className="flex-1 h-px bg-[#2a3942]" />
                  </div>

                  {/* Email & Password Form */}
                  <form onSubmit={handleEmailPasswordSubmit} className="space-y-3">
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0b141a] border border-[#222e35] text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => {
                          setEmailAuthMode('signin');
                          setErrorMessage('');
                        }}
                        className={`py-1.5 rounded-lg transition ${
                          emailAuthMode === 'signin'
                            ? 'bg-[#202c33] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEmailAuthMode('signup');
                          setErrorMessage('');
                        }}
                        className={`py-1.5 rounded-lg transition ${
                          emailAuthMode === 'signup'
                            ? 'bg-[#202c33] text-white'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Create Account
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Email Address
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={emailInput}
                          onChange={(e) => setEmailInput(e.target.value)}
                          placeholder="you@gmail.com"
                          className="w-full bg-[#202c33] border border-[#2a3942] rounded-2xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00a884] transition"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Password
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder="Minimum 6 characters"
                          className="w-full bg-[#202c33] border border-[#2a3942] rounded-2xl pl-10 pr-10 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00a884] transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((p) => !p)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    {errorMessage && (
                      <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-2xl flex items-start gap-2 text-rose-300 text-xs">
                        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{errorMessage}</span>
                      </div>
                    )}

                    {showEmailConsoleGuide && (
                      <div className="p-3 rounded-2xl bg-amber-950/50 border border-amber-500/40 text-[11px] text-amber-200 space-y-1.5">
                        <p className="font-bold text-amber-300">
                          Enable Email/Password in Firebase Console:
                        </p>
                        <ol className="list-decimal list-inside space-y-0.5 text-amber-100/90">
                          <li>Open Firebase Console → Authentication → Sign-in method</li>
                          <li>Click <strong>Add new provider</strong> → <strong>Email/Password</strong></li>
                          <li>Toggle <strong>Enable</strong> and click <strong>Save</strong></li>
                        </ol>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSocialLoading}
                      className="w-full py-3 px-4 rounded-2xl bg-[#00a884] hover:bg-[#06cf9c] active:scale-[0.98] disabled:opacity-50 text-[#0b141a] font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition"
                    >
                      {isSocialLoading ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Authenticating...</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {emailAuthMode === 'signup'
                              ? 'Create Account with Email'
                              : 'Sign In with Email'}
                          </span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* ================= STEP 2: VERIFY SERVER OTP ================= */}
          {step === 'otp' && (
            <div className="space-y-5">
              <div className="text-center space-y-1.5">
                <h3 className="text-lg font-bold text-slate-100">Verifying your number</h3>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  Enter the 6-digit OTP code sent via SMS to{' '}
                  <span className="font-mono text-emerald-400 font-bold">{fullPhoneNumber}</span>.{' '}
                  <button
                    type="button"
                    onClick={() => setStep('auth')}
                    className="text-emerald-400 hover:underline font-semibold"
                  >
                    Wrong number?
                  </button>
                </p>
              </div>

              <div>
                <label className="block text-center text-xs font-semibold text-slate-300 mb-3">
                  Enter 6-digit code
                </label>
                <div className="flex items-center justify-center gap-2" onPaste={handleOtpPaste}>
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={(el) => {
                        otpInputRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                      className={`w-11 h-13 rounded-2xl bg-[#202c33] border text-center text-xl font-bold font-mono text-white focus:outline-none transition ${
                        digit
                          ? 'border-emerald-500 shadow-md shadow-emerald-500/20'
                          : 'border-[#2a3942] focus:border-emerald-500'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {errorMessage && (
                <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-2xl flex items-center gap-2 text-rose-300 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
                <span>Didn't receive code?</span>
                {resendTimer > 0 ? (
                  <span className="font-mono text-slate-400">
                    Resend SMS in 0:{resendTimer < 10 ? `0${resendTimer}` : resendTimer}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSendOtp(fullPhoneNumber)}
                    className="text-emerald-400 hover:underline font-bold"
                  >
                    Resend SMS
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep('auth')}
                  className="flex-1 py-3 px-4 rounded-2xl bg-[#202c33] hover:bg-[#2a3942] text-slate-300 text-xs font-semibold transition"
                >
                  Back
                </button>

                <button
                  type="button"
                  onClick={() => handleVerifyOtp()}
                  disabled={isVerifyingOtp}
                  className="flex-[2] py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 transition"
                >
                  {isVerifyingOtp ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <span>Verify &amp; Continue</span>
                      <Check className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* ================= STEP 3: PROFILE INFO + OPTIONAL PHONE LINK ================= */}
          {step === 'profile' && (
            <form onSubmit={handleCompleteProfile} className="space-y-4">
              <div className="text-center space-y-1">
                <h3 className="text-lg font-bold text-slate-100">Profile info</h3>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  Customize your name, photo, and status for your contacts on REDTEXT.
                </p>
              </div>

              {/* Profile Picture Uploader & Fallback Color Palette */}
              <div className="flex flex-col items-center gap-3 pt-1">
                <input
                  ref={profilePhotoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleProfilePhotoChange}
                  className="hidden"
                />
                <div
                  onClick={() => profilePhotoInputRef.current?.click()}
                  className="w-22 h-22 rounded-full flex items-center justify-center text-white font-extrabold text-2xl shadow-xl ring-4 ring-[#202c33] relative cursor-pointer overflow-visible"
                  style={{ backgroundColor: profileAvatar }}
                  title="Tap to upload profile picture"
                >
                  {profileAvatarUrl ? (
                    <img
                      src={profileAvatarUrl}
                      alt="Profile preview"
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    (profileName || 'U').slice(0, 2).toUpperCase()
                  )}
                  <span className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#00a884] border-2 border-[#111b21] flex items-center justify-center text-[#0b141a] shadow">
                    <Camera className="w-3.5 h-3.5" />
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => profilePhotoInputRef.current?.click()}
                    className="text-[#00a884] font-semibold hover:underline"
                  >
                    {profileAvatarUrl ? 'Change photo' : 'Upload profile photo'}
                  </button>
                  {profileAvatarUrl && (
                    <button
                      type="button"
                      onClick={() => setProfileAvatarUrl('')}
                      className="text-rose-400 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-wrap justify-center">
                  {PRESET_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setProfileAvatar(color)}
                      style={{ backgroundColor: color }}
                      className={`w-6 h-6 rounded-full transition-transform ${
                        profileAvatar === color
                          ? 'scale-125 ring-2 ring-white shadow-md'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Active Account Badge */}
              <div className="bg-[#202c33] p-2.5 rounded-xl border border-[#2a3942] flex items-center justify-between text-xs gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span className="text-slate-400 shrink-0">
                    {authMethod === 'phone'
                      ? 'Verified Phone:'
                      : authMethod === 'google'
                      ? 'Google:'
                      : 'Email:'}
                  </span>
                  <span className="font-mono font-bold text-emerald-400 truncate">
                    {authMethod === 'phone' ? fullPhoneNumber : signedInEmail}
                  </span>
                </div>
                <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-md shrink-0">
                  Active
                </span>
              </div>

              {emailVerificationNotice && (
                <div className="p-2.5 rounded-xl bg-amber-950/50 border border-amber-500/35 text-[11px] text-amber-200 flex items-center justify-between gap-2">
                  <span>{emailVerificationNotice}</span>
                  <button
                    type="button"
                    onClick={handleResendVerificationEmail}
                    className="text-amber-300 font-bold hover:underline shrink-0"
                  >
                    Resend
                  </button>
                </div>
              )}

              {/* Optional Phone OTP Link for Google / Email Users */}
              {authMethod !== 'phone' && (
                <div className="p-3 rounded-2xl bg-[#0b141a] border border-[#222e35] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#00a884]" />
                      <span>Phone Number (Main Option)</span>
                    </span>
                    {isPhoneVerified && fullPhoneNumber ? (
                      <span className="text-[11px] font-bold text-[#25d366] flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>OTP Verified</span>
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-400">Optional</span>
                    )}
                  </div>

                  {isPhoneVerified && fullPhoneNumber ? (
                    <div className="flex items-center justify-between text-xs bg-[#182229] px-3 py-2 rounded-xl border border-[#2a3942]">
                      <span className="font-mono font-bold text-emerald-300">{fullPhoneNumber}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsPhoneVerified(false);
                          setInlineOtpSent(false);
                        }}
                        className="text-[11px] text-slate-400 hover:text-white"
                      >
                        Change
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        <CountryCodeDropdown
                          selectedCountry={selectedCountry}
                          onSelect={handleSelectCountry}
                          variant="compact"
                          dropdownDirection="up"
                        />
                        <input
                          type="tel"
                          value={phoneDigits}
                          onChange={(e) => setPhoneDigits(e.target.value)}
                          placeholder="Add phone number..."
                          className="flex-1 min-w-0 bg-[#202c33] border border-[#2a3942] rounded-xl px-3 py-2 text-xs text-white font-mono placeholder:text-slate-500 outline-none focus:border-[#00a884]"
                        />
                        <button
                          type="button"
                          onClick={() => handleSendOtp(`${dialCode} ${phoneDigits.trim()}`, true)}
                          disabled={isSendingOtp || !phoneDigits.trim()}
                          className="px-3 py-2 rounded-xl bg-[#00a884]/20 hover:bg-[#00a884]/30 disabled:opacity-40 text-[#00a884] text-xs font-bold border border-[#00a884]/40 shrink-0 transition"
                        >
                          {isSendingOtp ? '...' : 'Verify OTP'}
                        </button>
                      </div>

                      {inlineOtpSent && (
                        <div className="space-y-2 pt-1">
                          <p className="text-[11px] text-emerald-300/90">
                            Enter the 6-digit OTP code sent via SMS to your number.
                          </p>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={inlineOtpInput}
                              onChange={(e) => setInlineOtpInput(e.target.value.replace(/\D/g, ''))}
                              placeholder="6-digit OTP"
                              className="flex-1 bg-[#202c33] border border-[#2a3942] rounded-xl px-3 py-1.5 text-xs text-white font-mono outline-none focus:border-[#00a884]"
                            />
                            <button
                              type="button"
                              onClick={() => handleVerifyOtp(undefined, true)}
                              disabled={isVerifyingOtp || inlineOtpInput.length !== 6}
                              className="px-3 py-1.5 rounded-xl bg-[#00a884] hover:bg-[#06cf9c] disabled:opacity-40 text-[#0b141a] text-xs font-bold transition"
                            >
                              Confirm
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {errorMessage && (
                <div className="p-2.5 bg-rose-950/60 border border-rose-500/40 rounded-2xl flex items-center gap-2 text-rose-300 text-xs">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Name Input */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Display Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  maxLength={28}
                  placeholder="Type your name here"
                  className="w-full bg-[#202c33] border border-[#2a3942] rounded-2xl px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition"
                  required
                  autoFocus
                />
              </div>

              {/* About / Status */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  About / Status
                </label>
                <input
                  type="text"
                  value={profileAbout}
                  onChange={(e) => setProfileAbout(e.target.value)}
                  maxLength={64}
                  placeholder="Hey there! I am using REDTEXT."
                  className="w-full bg-[#202c33] border border-[#2a3942] rounded-2xl px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 transition"
                />

                <div className="flex gap-1.5 overflow-x-auto pt-2 pb-1 scrollbar-none">
                  {DEFAULT_ABOUTS.map((ab) => (
                    <button
                      key={ab}
                      type="button"
                      onClick={() => setProfileAbout(ab)}
                      className="text-[10px] px-2.5 py-1 rounded-lg bg-[#202c33] hover:bg-[#2a3942] text-slate-300 whitespace-nowrap transition border border-[#2a3942]"
                    >
                      {ab}
                    </button>
                  ))}
                </div>
              </div>

              {/* Device Selector */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Device Type
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setProfileDevice('android')}
                    className={`p-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                      profileDevice === 'android'
                        ? 'bg-emerald-950/80 border-emerald-500 text-emerald-400 font-bold'
                        : 'bg-[#202c33] border-[#2a3942] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Android</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProfileDevice('windows')}
                    className={`p-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                      profileDevice === 'windows'
                        ? 'bg-sky-950/80 border-sky-500 text-sky-400 font-bold'
                        : 'bg-[#202c33] border-[#2a3942] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Laptop className="w-3.5 h-3.5" />
                    <span>Windows</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setProfileDevice('web')}
                    className={`p-2 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 transition ${
                      profileDevice === 'web'
                        ? 'bg-indigo-950/80 border-indigo-500 text-indigo-400 font-bold'
                        : 'bg-[#202c33] border-[#2a3942] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Web</span>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/30 transition mt-2"
              >
                <span>Start Chatting</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}

          <div className="mt-5 pt-3 border-t border-[#222e35] flex justify-center">
            <MetaBrandLockup compact />
          </div>
        </div>
      </div>
    </div>
  );
}
