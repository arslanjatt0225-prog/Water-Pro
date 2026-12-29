import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Building2,
  Check,
  Eye,
  EyeOff,
  Leaf,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { apiFetch, setAccessToken } from '../lib/api';
import { formatPKR } from '../lib/format';
import { useToast } from '../components/ui';
import { AuthOuterWaterDecorations } from '../components/AuthOuterWaterDecorations';

export interface AuthSession {
  accessToken: string;
  user: {
    id: string;
    plantId: string | null;
    name: string;
    email: string;
    phone: string;
    role: 'super_admin' | 'plant_admin' | 'manager' | 'accountant' | 'rider' | 'staff';
    permissions: string[];
  };
  plant: any;
  subscription: any;
}

const REFERENCE_ARTWORK = '/assets/aistudio/WaterPro_Clean_Water_Login_Experience_1c32fb94.png';

const cardMotion = {
  initial: { opacity: 0, y: 12, scale: 0.985 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -8, scale: 0.985 },
  transition: { duration: 0.22, ease: [0.16, 1, 0.3, 1] as const },
};

const authInputCls =
  'w-full h-10 2xl:h-[42px] rounded-[10px] bg-[#F1F5FA] border border-[#DCE5F2] text-[13px] text-[#0D214A] placeholder:text-[#6B7E9B] transition-all duration-150 hover:border-[#BFD0E8] hover:bg-[#F5F8FC] focus:bg-white focus:border-[#0066E6] focus:outline-none focus:ring-4 focus:ring-[#0066E6]/12';

const authPrimaryBtnCls =
  'saas-btn-sheen w-full h-10 2xl:h-[42px] inline-flex items-center justify-center gap-2 rounded-[10px] text-[13.5px] font-bold text-white bg-gradient-to-r from-[#0088FF] via-[#0066E6] to-[#0046B8] shadow-[0_8px_20px_-8px_rgba(0,102,230,0.62)] hover:shadow-[0_12px_24px_-8px_rgba(0,102,230,0.75)] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.985] transition-all duration-150 disabled:opacity-55 disabled:pointer-events-none cursor-pointer';

const modalInputCls =
  'w-full h-9 px-3 rounded-[9px] bg-[#F1F5FA] border border-[#DCE5F2] text-[12px] text-[#0D214A] placeholder:text-[#6B7E9B] transition-all duration-150 hover:border-[#BFD0E8] focus:bg-white focus:border-[#0066E6] focus:outline-none focus:ring-4 focus:ring-[#0066E6]/12';

const modalLabelCls = 'block text-[10.5px] font-semibold text-[#2B4066] mb-1';

function WaterProDroplet({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="wpDropOuter" x1="18" y1="6" x2="46" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#9CEBFF" />
          <stop offset="48%" stopColor="#35B8FF" />
          <stop offset="100%" stopColor="#005CD6" />
        </linearGradient>
        <linearGradient id="wpDropInner" x1="22" y1="18" x2="44" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#9CEBFF" stopOpacity="0.78" />
          <stop offset="100%" stopColor="#007BFF" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="wpDropShine" x1="16" y1="20" x2="32" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M32 5C32 5 11 26.8 11 40.5C11 51.8 20.4 60 32 60C43.6 60 53 51.8 53 40.5C53 26.8 32 5 32 5Z"
        fill="url(#wpDropOuter)"
      />
      <path
        d="M32 13C32 13 17 29.8 17 40.2C17 48.5 23.7 54.5 32 54.5C40.3 54.5 47 48.5 47 40.2C47 29.8 32 13 32 13Z"
        fill="url(#wpDropInner)"
        opacity="0.35"
      />
      <path
        d="M24 27C19.6 33.4 17.8 38.5 18.8 44C19.6 48.2 22.8 51.5 27.5 52.8C22.4 49 21 43.2 22.8 36.2C23.5 33.2 24.7 30 24 27Z"
        fill="url(#wpDropShine)"
      />
      <path
        d="M40.5 34C43.5 38.2 44.6 43.6 42.2 48.2C40.2 52 36.2 54.2 32 54.4C38.4 53.2 42.2 48.8 42.4 43C42.5 39.8 41.8 36.8 40.5 34Z"
        fill="#E0F7FF"
        opacity="0.7"
      />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-[17px] h-[17px] shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46c-.28 1.5-1.12 2.77-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.83z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.87-3c-1.07.72-2.44 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.27v3.1C3.25 21.32 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.37-2.29v-3.1H1.27A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.27 5.39l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0 7.31 0 3.25 2.68 1.27 6.61l4 3.1c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

function PasswordToggle({ show, onToggle }: { show: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#203253] hover:text-[#0066E6] hover:bg-blue-100/60 active:scale-90 transition-all cursor-pointer"
      aria-label={show ? 'Hide password' : 'Show password'}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={show ? 'hide' : 'show'}
          initial={{ opacity: 0, scale: 0.72, rotate: -14 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={{ opacity: 0, scale: 0.72, rotate: 14 }}
          transition={{ duration: 0.13 }}
          className="block"
        >
          {show ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

export function AuthPage({
  needsSetup,
  platformName,
  trialDays,
  plans,
  onAuthenticated,
}: {
  needsSetup: boolean;
  platformName: string;
  trialDays: number;
  plans: Array<{ id: string; code: string; name: string; description: string; monthly_price: number; features: string[] }>;
  onAuthenticated: (session: AuthSession) => void;
}) {
  const { toast } = useToast();
  const [mode, setMode] = useState<'setup' | 'login' | 'register' | 'forgot' | 'reset'>(needsSetup ? 'setup' : 'login');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Setup state
  const [setupName, setSetupName] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupPlatform, setSetupPlatform] = useState(platformName || 'WaterPro');

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  // Plant registration state
  const [plantName, setPlantName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCity, setRegCity] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [planCode, setPlanCode] = useState<'BASIC' | 'PROFESSIONAL' | 'ENTERPRISE'>('PROFESSIONAL');

  // Reset password state
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const brandLabel = 'WaterPro';

  async function handleSetup(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<AuthSession>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          name: setupName,
          email: setupEmail,
          password: setupPassword,
          platformName: setupPlatform,
        }),
      });
      setAccessToken(data.accessToken);
      toast('Super Admin account created successfully.', 'success');
      onAuthenticated(data);
    } catch (err: any) {
      setError(err.message || 'Setup failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<AuthSession>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, rememberMe }),
      });
      setAccessToken(data.accessToken);
      toast(`Welcome back, ${data.user.name}.`, 'success');
      onAuthenticated(data);
    } catch (err: any) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<AuthSession>('/api/auth/register-plant', {
        method: 'POST',
        body: JSON.stringify({
          plantName,
          ownerName,
          email: regEmail,
          phone: regPhone,
          city: regCity,
          address: regAddress,
          password: regPassword,
          planCode,
        }),
      });
      setAccessToken(data.accessToken);
      toast(`Plant registered! Your ${trialDays}-day free trial is active.`, 'success');
      onAuthenticated(data);
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const data = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setInfoMsg(data.message);
    } catch (err: any) {
      setError(err.message || 'Request failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      const data = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: resetToken, newPassword }),
      });
      toast(data.message, 'success');
      setMode('login');
    } catch (err: any) {
      setError(err.message || 'Reset failed');
    } finally {
      setLoading(false);
    }
  }

  function handleGoogleClick() {
    toast('Google Sign-In is not connected on this server yet. Please sign in with your email and password or contact your administrator.', 'info');
  }

  return (
    <div className="min-h-screen w-full relative overflow-x-clip overflow-y-auto lg:overflow-hidden flex items-center justify-center p-3 sm:p-5 lg:p-6 bg-gradient-to-br from-[#0046A8] via-[#0669DC] to-[#1A94FF]">
      {/* Outer water-themed background decorations (strictly outside & behind central card) */}
      <AuthOuterWaterDecorations />

      {/* Main Framed Canvas sized proportionally (~840×525 on standard laptops) */}
      <motion.div
        initial={{ opacity: 0, scale: 0.985, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-[440px] md:max-w-[700px] lg:max-w-[840px] 2xl:max-w-[920px] lg:min-h-[525px] 2xl:min-h-[568px] rounded-[24px] lg:rounded-[26px] 2xl:rounded-[28px] border border-white/35 shadow-[0_24px_64px_-18px_rgba(0,30,90,0.56)] overflow-hidden bg-gradient-to-br from-[#F0F7FE] via-[#F7FBFF] to-[#E9F4FE] flex flex-col lg:grid lg:grid-cols-12"
      >
        {/* ── Sweeping Curved Blue Shapes & Glowing Circles (Reference Backdrop) ── */}
        <div className="pointer-events-none hidden lg:block absolute inset-0 overflow-hidden">
          {/* Light sky-blue accent crescent peeking behind main wave */}
          <svg
            viewBox="0 0 1260 760"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="wpMainWaveGrad" x1="0" y1="0" x2="0.8" y2="1">
                <stop offset="0%" stopColor="#0055BA" />
                <stop offset="48%" stopColor="#004DB3" />
                <stop offset="100%" stopColor="#0066E0" />
              </linearGradient>
              <linearGradient id="wpAccentWaveGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#0FA4FF" />
                <stop offset="100%" stopColor="#26B7FF" />
              </linearGradient>
              <linearGradient id="wpGlowOrb" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#5CD1FF" stopOpacity="0.85" />
                <stop offset="100%" stopColor="#1B9AFF" stopOpacity="0.78" />
              </linearGradient>
              <linearGradient id="wpCornerBlue1" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#1FA8FF" />
                <stop offset="100%" stopColor="#0073E6" />
              </linearGradient>
              <linearGradient id="wpCornerBlue2" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#006CE0" />
                <stop offset="100%" stopColor="#0045A8" />
              </linearGradient>
            </defs>

            {/* Bright cyan top crescent peeking right of deep blue wave */}
            <path
              d="M0,0 L745,0 C742,100 682,190 612,240 L0,400 Z"
              fill="url(#wpAccentWaveGrad)"
            />

            {/* Soft glowing circle peeking behind left edge of Sign In card */}
            <circle cx="578" cy="368" r="108" fill="url(#wpGlowOrb)" />

            {/* Deep royal blue sweeping main wave */}
            <path
              d="M0,0 L622,0 C695,120 682,250 568,365 C468,465 370,585 0,665 Z"
              fill="url(#wpMainWaveGrad)"
            />

            {/* Subtle glowing soft bottom-right water arches */}
            <ellipse cx="995" cy="775" rx="220" ry="95" fill="#77C9FF" opacity="0.52" />
            <circle cx="1228" cy="740" r="138" fill="url(#wpCornerBlue1)" />
            <circle cx="1248" cy="760" r="118" fill="url(#wpCornerBlue2)" />
          </svg>

          {/* Soft translucent circle glows inside left hero */}
          <div className="absolute -left-24 top-1/4 w-72 h-72 rounded-full bg-[#38B6FF]/15 blur-2xl" />
          <div className="absolute left-36 top-16 w-44 h-44 rounded-full bg-white/6 blur-xl" />
        </div>

        {/* ── Top-Right Water Splash Artwork (cropped cleanly from attached reference PNG) ── */}
        <div
          className="pointer-events-none hidden sm:block absolute top-0 right-0 w-[150px] lg:w-[185px] 2xl:w-[205px] aspect-[268/156] overflow-hidden z-10"
          style={{
            WebkitMaskImage:
              'linear-gradient(to left, black 62%, transparent 100%), linear-gradient(to bottom, black 55%, transparent 100%)',
            WebkitMaskComposite: 'source-in',
            maskImage:
              'linear-gradient(to left, black 62%, transparent 100%), linear-gradient(to bottom, black 55%, transparent 100%)',
            maskComposite: 'intersect',
          }}
        >
          <svg viewBox="1140 34 268 156" className="w-full h-full block" aria-hidden="true">
            <image href={REFERENCE_ARTWORK} x="0" y="0" width="1448" height="1086" />
          </svg>
        </div>

        {/* ── Bottom-Left 19L Water Bottles & Dynamic Water Splash (from attached reference PNG) ── */}
        <div
          className="pointer-events-none hidden lg:block absolute bottom-0 left-0 w-[61%] aspect-[855/452] overflow-hidden z-[6]"
          style={{
            WebkitMaskImage:
              'linear-gradient(to top, black 78%, transparent 100%), linear-gradient(to right, black 76%, transparent 100%)',
            WebkitMaskComposite: 'source-in',
            maskImage:
              'linear-gradient(to top, black 78%, transparent 100%), linear-gradient(to right, black 76%, transparent 100%)',
            maskComposite: 'intersect',
          }}
        >
          <svg viewBox="40 595 855 452" className="w-full h-full block" aria-hidden="true">
            <image href={REFERENCE_ARTWORK} x="0" y="0" width="1448" height="1086" />
          </svg>
        </div>

        {/* ── LEFT COLUMN: WaterPro Branding, Headline, Feature Highlights ── */}
        <div className="relative z-10 lg:col-span-6 xl:col-span-6 flex flex-col justify-between p-6 sm:p-7 lg:px-9 lg:pt-8 lg:pb-6 2xl:px-10 2xl:pt-9 bg-gradient-to-br from-[#0052B4] via-[#004EB3] to-[#0074E4] lg:bg-none text-white">
          <div>
            {/* Logo Lockup */}
            <motion.div
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center gap-2.5 group w-fit"
            >
              <WaterProDroplet className="w-8 h-8 sm:w-9 sm:h-9 2xl:w-10 2xl:h-10 drop-shadow-[0_6px_14px_rgba(0,40,120,0.4)] transition-transform duration-200 group-hover:scale-105 group-hover:-rotate-3" />
              <div className="leading-tight">
                <div className="text-[19px] sm:text-[20px] 2xl:text-[22px] font-extrabold tracking-tight text-white">
                  {brandLabel}
                </div>
                <div className="text-[10px] 2xl:text-[11px] font-medium text-sky-100/90 tracking-[0.01em] -mt-0.5">
                  Pure Life, Healthy Life
                </div>
              </div>
            </motion.div>

            {/* Main Hero Heading */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
              className="mt-5 lg:mt-6 2xl:mt-7 max-w-sm"
            >
              <h1 className="text-[28px] sm:text-[31px] lg:text-[32px] 2xl:text-[36px] font-extrabold leading-[1.06] tracking-[-0.025em] text-white">
                Clean Water
                <span className="sr-only">, </span>
                <span className="block bg-gradient-to-r from-[#A5E8FF] via-[#8FE0FF] to-[#C2F1FF] bg-clip-text text-transparent">
                  Better Tomorrow
                </span>
              </h1>
              {/* Subtle curved aqua shimmer underline matching reference */}
              <svg viewBox="0 0 260 12" className="w-32 sm:w-36 lg:w-36 2xl:w-40 h-2.5 mt-0.5 ml-24 sm:ml-28 lg:ml-28 opacity-80" aria-hidden="true">
                <path
                  d="M2 7 C 75 1, 175 1, 258 6"
                  stroke="#95E4FF"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>

              <p className="mt-2 text-[12.5px] sm:text-[13px] lg:text-[12.5px] 2xl:text-[13.5px] font-medium text-sky-50/92 leading-relaxed max-w-[270px]">
                Manage your water filtration system with ease and efficiency.
              </p>
            </motion.div>

            {/* Three Circular Feature Highlights matching reference */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 lg:mt-5 2xl:mt-6 grid grid-cols-3 gap-2.5 sm:gap-3 max-w-[285px] 2xl:max-w-[310px]"
            >
              {[
                { icon: ShieldCheck, label: 'Safe &\nPure Water' },
                { icon: BarChart3, label: 'Smart\nMonitoring' },
                { icon: Leaf, label: 'Eco-Friendly\nSolution' },
              ].map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.label}
                    className="group flex flex-col items-center text-center"
                  >
                    <div className="w-9 h-9 2xl:w-10 2xl:h-10 rounded-full bg-gradient-to-b from-white/25 to-white/10 ring-1 ring-white/35 backdrop-blur-sm flex items-center justify-center shadow-[0_6px_16px_-6px_rgba(0,30,100,0.45)] transition-transform duration-200 group-hover:scale-110 group-hover:-translate-y-0.5">
                      <Icon className="w-4 h-4 2xl:w-[18px] 2xl:h-[18px] text-white" />
                    </div>
                    <span className="mt-1.5 text-[10px] 2xl:text-[11px] font-medium text-white/95 leading-snug whitespace-pre-line">
                      {feat.label}
                    </span>
                  </div>
                );
              })}
            </motion.div>
          </div>

          {/* Mobile/Tablet Water Bottle Splash Preview (hidden on desktop where absolute bottom-left layer sits) */}
          <div
            className="lg:hidden relative -mx-6 sm:-mx-7 -mb-6 sm:-mb-7 mt-5 aspect-[855/452] w-[calc(100%+3rem)] sm:w-[calc(100%+3.5rem)] overflow-hidden"
            style={{
              WebkitMaskImage: 'linear-gradient(to top, black 78%, transparent 100%)',
              maskImage: 'linear-gradient(to top, black 78%, transparent 100%)',
            }}
          >
            <svg viewBox="40 595 855 452" className="w-full h-full block" aria-hidden="true">
              <image href={REFERENCE_ARTWORK} x="0" y="0" width="1448" height="1086" />
            </svg>
          </div>

          {/* Desktop spacer keeping hero content cleanly above the 19L bottle splash */}
          <div className="hidden lg:block h-[180px] 2xl:h-[200px]" />
        </div>

        {/* ── RIGHT COLUMN: Elevated White Sign-In Card ── */}
        <div className="relative z-20 lg:col-span-6 xl:col-span-6 flex items-center justify-center p-5 sm:p-6 lg:p-6 lg:pr-9 2xl:p-8 2xl:pr-11">
          <div className="w-full max-w-[332px] 2xl:max-w-[362px]">
            <div className="bg-white rounded-[22px] 2xl:rounded-[24px] border border-white/90 shadow-[0_20px_50px_-16px_rgba(14,55,126,0.22),0_4px_14px_-6px_rgba(15,23,42,0.06)] px-6 py-6 sm:px-7 sm:py-6 2xl:px-8 2xl:py-7 transition-shadow duration-200 hover:shadow-[0_24px_56px_-16px_rgba(0,102,230,0.26),0_6px_18px_-6px_rgba(15,23,42,0.07)]">
              <AnimatePresence mode="wait">
                {needsSetup && mode === 'setup' && (
                  <motion.div key="setup" {...cardMotion}>
                    <div className="flex items-center gap-1.5 text-[#0066E6] mb-1">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span className="text-[11px] font-semibold">First-Time Platform Setup</span>
                    </div>
                    <h2 className="text-[22px] 2xl:text-[24px] font-extrabold tracking-tight text-[#0A1D4E]">Create Super Admin</h2>
                    <p className="text-[11.5px] text-[#354B70] mt-0.5 mb-3.5 leading-snug">
                      Launch {brandLabel} with your master administrator account and initial subscription plans.
                    </p>

                    {error && (
                      <div className="mb-4 px-3.5 py-2.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
                        {error}
                      </div>
                    )}

                    <form onSubmit={handleSetup} className="space-y-3">
                      <div>
                        <label className={modalLabelCls}>Platform Name</label>
                        <input className={modalInputCls} value={setupPlatform} onChange={(e) => setSetupPlatform(e.target.value)} required />
                      </div>
                      <div>
                        <label className={modalLabelCls}>Your Full Name</label>
                        <input className={modalInputCls} placeholder="Muhammad Bilal" value={setupName} onChange={(e) => setSetupName(e.target.value)} required />
                      </div>
                      <div>
                        <label className={modalLabelCls}>Admin Email</label>
                        <input type="email" className={modalInputCls} placeholder="admin@waterpro.com" value={setupEmail} onChange={(e) => setSetupEmail(e.target.value)} required />
                      </div>
                      <div>
                        <label className={modalLabelCls}>Strong Password (min. 8 characters)</label>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            className={`${modalInputCls} pr-10`}
                            value={setupPassword}
                            onChange={(e) => setSetupPassword(e.target.value)}
                            minLength={8}
                            required
                          />
                          <PasswordToggle show={showPassword} onToggle={() => setShowPassword((v) => !v)} />
                        </div>
                      </div>
                      <button type="submit" disabled={loading} className={`${authPrimaryBtnCls} mt-2`}>
                        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                        {loading ? 'Initializing...' : 'Create Super Admin Account'}
                        {!loading && <ArrowRight className="w-4 h-4" />}
                      </button>
                    </form>
                  </motion.div>
                )}

                {mode === 'login' && (
                  <motion.div key="login" {...cardMotion}>
                    <h2 className="text-[28px] 2xl:text-[31px] font-extrabold tracking-[-0.03em] text-[#0A1D4E] leading-tight">
                      Sign in
                    </h2>
                    <p className="text-[12px] 2xl:text-[12.5px] font-medium text-[#2A3E63] mt-0.5 mb-5">
                      Access your account to manage water services
                    </p>

                    {error && (
                      <div className="mb-3 px-3 py-2 text-[11.5px] font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
                        {error}
                      </div>
                    )}
                    {infoMsg && (
                      <div className="mb-3 px-3 py-2 text-[11.5px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl">
                        {infoMsg}
                      </div>
                    )}

                    <form onSubmit={handleLogin} className="space-y-3">
                      {/* Email Input */}
                      <div className="relative group">
                        <User className="w-4 h-4 text-[#1A2D50] group-focus-within:text-[#0066E6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors duration-150" />
                        <input
                          type="email"
                          aria-label="Email Address"
                          autoComplete="email"
                          className={`${authInputCls} pl-10 pr-3.5`}
                          placeholder="Email Address"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>

                      {/* Password Input */}
                      <div className="relative group">
                        <Lock className="w-4 h-4 text-[#1A2D50] group-focus-within:text-[#0066E6] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors duration-150" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          aria-label="Password"
                          autoComplete="current-password"
                          className={`${authInputCls} pl-10 pr-10`}
                          placeholder="Password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                        />
                        <PasswordToggle show={showPassword} onToggle={() => setShowPassword((v) => !v)} />
                      </div>

                      {/* Remember Me & Forgot Password */}
                      <div className="flex items-center justify-between pt-0.5 text-[11.5px]">
                        <label className="flex items-center gap-2 text-[#1A2D50] font-medium cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={rememberMe}
                            onChange={(e) => setRememberMe(e.target.checked)}
                            className="w-3.5 h-3.5 rounded accent-[#0066E6] border-[#B8C7DD] focus:ring-2 focus:ring-[#0066E6]/30"
                          />
                          Remember me
                        </label>
                        <button
                          type="button"
                          onClick={() => { setError(''); setInfoMsg(''); setMode('forgot'); }}
                          className="text-[#0066E6] hover:text-[#004BB5] font-semibold hover:underline transition-colors cursor-pointer"
                        >
                          Forgot Password?
                        </button>
                      </div>

                      {/* Primary Login Button */}
                      <button type="submit" disabled={loading} className={`${authPrimaryBtnCls} group mt-0.5`}>
                        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                        {loading ? 'Signing in...' : 'Login'}
                        {!loading && (
                          <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-1" />
                        )}
                      </button>
                    </form>

                    {/* Divider */}
                    <div className="flex items-center gap-2.5 my-3.5">
                      <div className="flex-1 h-px bg-[#DCE5F2]" />
                      <span className="text-[11px] font-medium text-[#5A6E8C]">or</span>
                      <div className="flex-1 h-px bg-[#DCE5F2]" />
                    </div>

                    {/* Google Sign-In Button */}
                    <button
                      type="button"
                      onClick={handleGoogleClick}
                      className="w-full h-10 2xl:h-[42px] inline-flex items-center justify-center gap-2.5 rounded-[10px] bg-white border border-[#2B4066]/65 text-[12.5px] font-semibold text-[#13264B] shadow-[0_2px_8px_-4px_rgba(15,23,42,0.1)] hover:bg-[#F5F9FF] hover:border-[#0066E6] hover:shadow-[0_6px_16px_-8px_rgba(0,102,230,0.28)] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.985] transition-all duration-150 cursor-pointer"
                    >
                      <GoogleIcon />
                      Sign in with Google
                    </button>

                    {/* Footer Links */}
                    <div className="mt-4 text-center space-y-1 text-[11.5px] text-[#1A2D50]">
                      <div>
                        Don&apos;t have an account?{' '}
                        <button
                          type="button"
                          onClick={() => { setError(''); setMode('register'); }}
                          className="text-[#0066E6] hover:text-[#004BB5] font-bold hover:underline cursor-pointer"
                        >
                          Sign Up
                        </button>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            toast('Need an account? Ask your WaterPro administrator to invite you or create your credentials.', 'info');
                          }}
                          className="text-[11px] font-medium text-[#5A6E8C] hover:text-[#0066E6] hover:underline transition-colors cursor-pointer"
                        >
                          Contact Administrator
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}

                {mode === 'register' && (
                  <motion.div key="register" {...cardMotion}>
                    <div className="flex items-center gap-1.5 text-[#0066E6] mb-1">
                      <Building2 className="w-4 h-4" />
                      <span className="text-xs font-semibold">{trialDays}-Day Free Trial</span>
                    </div>
                    <h2 className="text-[21px] font-extrabold tracking-tight text-[#0A1D4E]">Sign Up</h2>
                    <p className="text-[11px] text-[#354B70] mt-0.5 mb-2.5">
                      Register your water filtration plant on {brandLabel}.
                    </p>

                    {error && (
                      <div className="mb-3 px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
                        {error}
                      </div>
                    )}

                    <form onSubmit={handleRegister} className="space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className={modalLabelCls}>Plant Name</label>
                          <input className={modalInputCls} placeholder="Crystal Pure" value={plantName} onChange={(e) => setPlantName(e.target.value)} required />
                        </div>
                        <div>
                          <label className={modalLabelCls}>Owner Name</label>
                          <input className={modalInputCls} placeholder="Usman Ali" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className={modalLabelCls}>Phone</label>
                          <input className={modalInputCls} placeholder="0300-1234567" value={regPhone} onChange={(e) => setRegPhone(e.target.value)} required />
                        </div>
                        <div>
                          <label className={modalLabelCls}>City</label>
                          <input className={modalInputCls} placeholder="Lahore" value={regCity} onChange={(e) => setRegCity(e.target.value)} required />
                        </div>
                      </div>
                      <div>
                        <label className={modalLabelCls}>Address</label>
                        <input className={modalInputCls} placeholder="Block B, Main Boulevard" value={regAddress} onChange={(e) => setRegAddress(e.target.value)} />
                      </div>
                      <div>
                        <label className={modalLabelCls}>Email Address</label>
                        <input type="email" className={modalInputCls} placeholder="owner@waterplant.com" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} required />
                      </div>
                      <div>
                        <label className={modalLabelCls}>Password (min. 8 characters)</label>
                        <input type="password" className={modalInputCls} value={regPassword} onChange={(e) => setRegPassword(e.target.value)} minLength={8} required />
                      </div>

                      {plans.length > 0 && (
                        <div>
                          <label className={modalLabelCls}>Select Plan ({trialDays} Days Free)</label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {plans.map((pl) => {
                              const active = planCode === pl.code;
                              return (
                                <button
                                  key={pl.id}
                                  type="button"
                                  onClick={() => setPlanCode(pl.code as any)}
                                  className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                                    active
                                      ? 'border-[#0066E6] bg-[#EFF6FF] shadow-xs'
                                      : 'border-[#DCE5F2] hover:border-[#9EC2F5] bg-white'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-bold text-[#0A1D4E] truncate">{pl.name}</span>
                                    {active && <Check className="w-3 h-3 text-[#0066E6] shrink-0" />}
                                  </div>
                                  <div className="text-[10px] text-[#5A6E8C] tabular-nums">{formatPKR(pl.monthly_price)}/mo</div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      <button type="submit" disabled={loading} className={`${authPrimaryBtnCls} h-11 mt-1`}>
                        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                        {loading ? 'Creating Account...' : 'Start Free Trial'}
                      </button>
                    </form>

                    <div className="mt-4 text-center text-[12px] text-[#1A2D50]">
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => { setError(''); setMode('login'); }}
                        className="text-[#0066E6] font-bold hover:underline cursor-pointer"
                      >
                        Back to Sign in
                      </button>
                    </div>
                  </motion.div>
                )}

                {mode === 'forgot' && (
                  <motion.div key="forgot" {...cardMotion}>
                    <h2 className="text-[22px] font-extrabold tracking-tight text-[#0A1D4E]">Forgot Password</h2>
                    <p className="text-[12px] text-[#354B70] mt-1 mb-4">
                      Log a password reset request with your platform or plant administrator.
                    </p>
                    {error && (
                      <div className="mb-4 px-3.5 py-2.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
                        {error}
                      </div>
                    )}
                    {infoMsg && (
                      <div className="mb-4 px-3.5 py-2.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl">
                        {infoMsg}
                      </div>
                    )}
                    <form onSubmit={handleForgot} className="space-y-4">
                      <div className="relative group">
                        <Mail className="w-[18px] h-[18px] text-[#1A2D50] group-focus-within:text-[#0066E6] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none transition-colors" />
                        <input
                          type="email"
                          className={`${authInputCls} pl-11 pr-4`}
                          placeholder="Registered Email Address"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          required
                        />
                      </div>
                      <button type="submit" disabled={loading} className={authPrimaryBtnCls}>
                        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                        {loading ? 'Submitting...' : 'Request Reset'}
                      </button>
                    </form>
                    <div className="mt-5 flex items-center justify-between text-[13px]">
                      <button type="button" onClick={() => setMode('login')} className="text-[#354B70] font-medium hover:underline cursor-pointer">
                        Back to Sign in
                      </button>
                      <button type="button" onClick={() => setMode('reset')} className="text-[#0066E6] font-semibold hover:underline cursor-pointer">
                        Enter Reset Token
                      </button>
                    </div>
                  </motion.div>
                )}

                {mode === 'reset' && (
                  <motion.div key="reset" {...cardMotion}>
                    <h2 className="text-[22px] font-extrabold tracking-tight text-[#0A1D4E]">Set New Password</h2>
                    <p className="text-[12px] text-[#354B70] mt-1 mb-4">
                      Enter the one-time setup or reset token provided by your administrator.
                    </p>
                    {error && (
                      <div className="mb-4 px-3.5 py-2.5 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl">
                        {error}
                      </div>
                    )}
                    <form onSubmit={handleReset} className="space-y-3.5">
                      <div>
                        <label className={modalLabelCls}>One-Time Token</label>
                        <input className={`${modalInputCls} font-mono`} value={resetToken} onChange={(e) => setResetToken(e.target.value)} required />
                      </div>
                      <div>
                        <label className={modalLabelCls}>New Password (min. 8 characters)</label>
                        <input type="password" className={modalInputCls} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} required />
                      </div>
                      <button type="submit" disabled={loading} className={authPrimaryBtnCls}>
                        {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                        {loading ? 'Updating...' : 'Update Password'}
                      </button>
                    </form>
                    <div className="mt-5 text-center text-[13px]">
                      <button type="button" onClick={() => setMode('login')} className="text-[#0066E6] font-semibold hover:underline cursor-pointer">
                        Back to Sign in
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
