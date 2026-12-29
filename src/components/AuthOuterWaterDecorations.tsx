import React from 'react';

function GallonBottleSilhouette({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 180 280" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="wpGhostBottle" x1="20" y1="20" x2="160" y2="265" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
          <stop offset="48%" stopColor="#A6E9FF" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#3BBFFF" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id="wpGhostBottleEdge" x1="0" y1="0" x2="180" y2="280" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#B8F0FF" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      {/* Cap & neck */}
      <rect x="72" y="10" width="36" height="18" rx="5" fill="url(#wpGhostBottle)" stroke="url(#wpGhostBottleEdge)" strokeWidth="1.5" />
      <rect x="77" y="28" width="26" height="22" rx="3" fill="url(#wpGhostBottle)" fillOpacity="0.7" stroke="url(#wpGhostBottleEdge)" strokeWidth="1.5" />
      {/* Shoulders & body */}
      <path
        d="M77 50 C52 54 30 74 30 100 L30 246 C30 262 42 270 58 270 L122 270 C138 270 150 262 150 246 L150 100 C150 74 128 54 103 50 Z"
        fill="url(#wpGhostBottle)"
        fillOpacity="0.45"
        stroke="url(#wpGhostBottleEdge)"
        strokeWidth="2"
      />
      {/* Classic 19L structural ribs */}
      <path d="M31 114 Q90 124 149 114" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round" />
      <path d="M31 154 Q90 163 149 154" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round" />
      <path d="M31 196 Q90 205 149 196" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="3" strokeLinecap="round" />
      <path d="M31 236 Q90 244 149 236" stroke="#FFFFFF" strokeOpacity="0.35" strokeWidth="2.5" strokeLinecap="round" />
      {/* Internal handle recess highlight */}
      <rect x="116" y="128" width="14" height="44" rx="7" fill="#FFFFFF" fillOpacity="0.18" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="1.2" />
      {/* Glass sheen */}
      <path d="M48 96 C44 134 44 205 49 248" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="6" strokeLinecap="round" />
      <path d="M62 88 C59 116 59 162 62 192" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function TranslucentDroplet({ className, idSuffix }: { className?: string; idSuffix: string }) {
  return (
    <svg viewBox="0 0 120 156" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`wpOuterDrop-${idSuffix}`} x1="25" y1="8" x2="95" y2="148" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
          <stop offset="45%" stopColor="#9CEBFF" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#26A9FF" stopOpacity="0.14" />
        </linearGradient>
        <radialGradient id={`wpOuterDropSpec-${idSuffix}`} cx="36%" cy="56%" r="48%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path
        d="M60 6 C60 6 12 62 12 99 C12 128 33.5 150 60 150 C86.5 150 108 128 108 99 C108 62 60 6 60 6 Z"
        fill={`url(#wpOuterDrop-${idSuffix})`}
        stroke="#FFFFFF"
        strokeOpacity="0.55"
        strokeWidth="1.5"
      />
      <path
        d="M42 64 C32 82 28 99 31 114 C33 125 40 132 48 135 C38 125 35 109 39 90 C41 80 44 72 42 64 Z"
        fill={`url(#wpOuterDropSpec-${idSuffix})`}
      />
      <ellipse cx="78" cy="118" rx="10" ry="18" transform="rotate(24 78 118)" fill="#E0F7FF" fillOpacity="0.22" />
    </svg>
  );
}

function WaterSplashArc({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 200" fill="none" className={className} aria-hidden="true">
      <path
        d="M28 172 C34 114 78 72 134 52 C104 78 86 108 78 148 C108 118 146 98 194 94 C150 116 122 142 108 178"
        stroke="#B8F0FF"
        strokeOpacity="0.7"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 134 C46 100 84 82 132 76 C92 94 64 118 48 156"
        fill="#FFFFFF"
        fillOpacity="0.35"
      />
      <path
        d="M84 182 C112 138 158 114 218 112 C172 128 140 152 126 186 Z"
        fill="#AEEBFF"
        fillOpacity="0.32"
      />
      <circle cx="156" cy="40" r="5" fill="#FFFFFF" fillOpacity="0.75" />
      <circle cx="184" cy="60" r="3.5" fill="#C4F3FF" fillOpacity="0.7" />
      <circle cx="212" cy="82" r="4" fill="#FFFFFF" fillOpacity="0.65" />
      <circle cx="62" cy="54" r="4.5" fill="#D4F6FF" fillOpacity="0.6" />
      <circle cx="22" cy="96" r="3" fill="#FFFFFF" fillOpacity="0.6" />
    </svg>
  );
}

function Bubble({
  className,
  size,
  delay,
  duration,
  opacity = 0.28,
}: {
  className?: string;
  size: number;
  delay: string;
  duration?: string;
  opacity?: number;
}) {
  return (
    <span
      aria-hidden="true"
      className={`wp-bubble-drift block rounded-full border border-white/60 bg-[radial-gradient(circle_at_32%_28%,rgba(255,255,255,0.85),rgba(165,232,255,0.18)_48%,rgba(255,255,255,0.06)_76%)] shadow-[inset_-2px_-3px_6px_rgba(0,65,165,0.18)] ${className || ''}`}
      style={{
        width: size,
        height: size,
        animationDelay: delay,
        animationDuration: duration || '8.5s',
        opacity,
        ['--wp-op' as string]: opacity,
      }}
    />
  );
}

export function AuthOuterWaterDecorations() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 overflow-hidden z-0"
    >
      {/* ── Ambient Light Blue Glows ─────────────────────────────────────── */}
      <div className="absolute -top-24 -left-20 w-[420px] h-[420px] rounded-full bg-[#5AD4FF]/22 blur-3xl" />
      <div className="absolute -top-20 -right-24 w-[400px] h-[400px] rounded-full bg-[#7BE3FF]/20 blur-3xl" />
      <div className="absolute -bottom-32 -left-16 w-[440px] h-[440px] rounded-full bg-[#002D7A]/38 blur-3xl" />
      <div className="absolute -bottom-28 -right-14 w-[420px] h-[420px] rounded-full bg-[#00348F]/34 blur-3xl" />
      <div className="hidden xl:block absolute top-1/2 -left-10 -translate-y-1/2 w-56 h-56 rounded-full bg-[#8CE8FF]/14 blur-2xl" />
      <div className="hidden xl:block absolute top-1/2 -right-10 -translate-y-1/2 w-56 h-56 rounded-full bg-[#8CE8FF]/16 blur-2xl" />

      {/* ── Subtle Outer Soft Water Waves (bottom-left & top-right) ──────── */}
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full opacity-[0.11] sm:opacity-[0.13]"
      >
        <path
          d="M-60,820 C160,720 340,920 560,840 C780,760 1120,980 1440,860 C1660,780 1820,810 1980,750 L1980,1120 L-60,1120 Z"
          fill="#9CEBFF"
        />
        <path
          d="M-40,180 C180,260 320,90 540,140 C760,190 980,60 1280,110 C1560,155 1760,55 1980,120 L1980,-40 L-40,-40 Z"
          fill="#FFFFFF"
          fillOpacity="0.45"
        />
        <path
          d="M-80,930 C190,850 420,1010 720,940 C1040,865 1380,1020 1980,910 L1980,1120 L-80,1120 Z"
          fill="#002A6E"
          fillOpacity="0.42"
        />
      </svg>

      {/* ── Abstract Glass-Like Water Circles (Concentric Rings) ─────────── */}
      <div className="hidden md:block absolute -left-24 top-14 w-64 h-64 rounded-full border border-white/14 bg-white/[0.025] backdrop-blur-[1px] opacity-60 xl:opacity-90" />
      <div className="hidden xl:block absolute -left-12 top-24 w-40 h-40 rounded-full border border-[#B0EEFF]/18" />

      <div className="hidden md:block absolute -right-28 bottom-10 w-72 h-72 rounded-full border border-white/14 bg-cyan-200/[0.03] backdrop-blur-[1px] opacity-60 xl:opacity-90" />
      <div className="hidden xl:block absolute -right-14 bottom-24 w-44 h-44 rounded-full border border-[#C4F3FF]/18" />

      <div className="hidden lg:block absolute right-[3%] top-[34%] w-16 h-16 rounded-full border border-white/15 bg-white/[0.03] opacity-55 wp-float-gentle" />
      <div className="hidden lg:block absolute left-[3.5%] top-[44%] w-12 h-12 rounded-full border border-white/16 bg-cyan-100/[0.03] opacity-55 wp-float-gentle" style={{ animationDelay: '1.8s' }} />

      {/* ── LEFT MARGIN DECORATIONS ──────────────────────────────────────── */}
      <div className="absolute inset-y-0 left-0 w-[260px] max-w-[32vw] opacity-30 sm:opacity-55 lg:opacity-85 xl:opacity-100">
        {/* Large faint transparent 19L bottle (lower-left outer margin) */}
        <div
          className="hidden lg:block absolute -left-10 bottom-10 w-44 xl:w-52 wp-float-slow opacity-[0.11] xl:opacity-[0.13] blur-[0.5px]"
          style={{ ['--wp-rot' as string]: '-11deg' }}
        >
          <GallonBottleSilhouette className="w-full h-auto" />
        </div>

        {/* Subtle splash arc near lower-left bottle */}
        <div className="hidden xl:block absolute -left-4 bottom-36 w-52 opacity-[0.11] -rotate-12">
          <WaterSplashArc className="w-full h-auto" />
        </div>

        {/* Large transparent floating droplet (upper-left outer margin) */}
        <div
          className="hidden sm:block absolute left-3 xl:left-5 top-[12%] w-16 xl:w-24 wp-float-slow-alt opacity-[0.12] xl:opacity-[0.14] blur-[0.3px]"
          style={{ ['--wp-rot' as string]: '-8deg' }}
        >
          <TranslucentDroplet className="w-full h-auto" idSuffix="l1" />
        </div>

        {/* Medium secondary droplet (mid-left edge) */}
        <div
          className="hidden xl:block absolute left-6 top-[49%] w-12 wp-float-slow opacity-[0.12]"
          style={{ ['--wp-rot' as string]: '10deg', animationDelay: '2.2s' }}
        >
          <TranslucentDroplet className="w-full h-auto" idSuffix="l2" />
        </div>

        {/* Small floating water bubbles (left side) */}
        <Bubble size={18} delay="0s" duration="9s" opacity={0.22} className="hidden sm:block absolute left-7 top-[30%]" />
        <Bubble size={10} delay="1.4s" duration="7s" opacity={0.28} className="absolute left-4 top-[22%]" />
        <Bubble size={12} delay="2.6s" duration="8.5s" opacity={0.22} className="hidden lg:block absolute left-14 top-[42%]" />
        <Bubble size={22} delay="0.8s" duration="10.5s" opacity={0.18} className="hidden xl:block absolute left-3 top-[64%]" />
        <Bubble size={8} delay="3.1s" duration="6.5s" opacity={0.3} className="hidden md:block absolute left-16 top-[70%]" />
        <Bubble size={14} delay="1.9s" duration="9.2s" opacity={0.2} className="absolute left-6 bottom-[8%]" />
        <Bubble size={7} delay="0.4s" duration="7.4s" opacity={0.26} className="hidden sm:block absolute left-12 top-[8%]" />
      </div>

      {/* ── RIGHT MARGIN DECORATIONS ─────────────────────────────────────── */}
      <div className="absolute inset-y-0 right-0 w-[260px] max-w-[32vw] opacity-30 sm:opacity-55 lg:opacity-85 xl:opacity-100">
        {/* Large faint transparent 19L bottle (upper-right outer margin) */}
        <div
          className="hidden lg:block absolute -right-10 top-10 w-40 xl:w-48 wp-float-slow-alt opacity-[0.10] xl:opacity-[0.12] blur-[0.5px]"
          style={{ ['--wp-rot' as string]: '10deg' }}
        >
          <GallonBottleSilhouette className="w-full h-auto" />
        </div>

        {/* Subtle splash arc near upper-right edge */}
        <div className="hidden xl:block absolute -right-6 top-36 w-52 opacity-[0.10] rotate-12 scale-x-[-1]">
          <WaterSplashArc className="w-full h-auto" />
        </div>

        {/* Large transparent floating droplet (lower-right outer margin) */}
        <div
          className="hidden sm:block absolute right-3 xl:right-6 bottom-[12%] w-20 xl:w-28 wp-float-slow opacity-[0.12] xl:opacity-[0.15] blur-[0.3px]"
          style={{ ['--wp-rot' as string]: '8deg', animationDelay: '1.1s' }}
        >
          <TranslucentDroplet className="w-full h-auto" idSuffix="r1" />
        </div>

        {/* Small floating droplet (mid-right edge) */}
        <div
          className="hidden xl:block absolute right-8 top-[46%] w-11 wp-float-slow-alt opacity-[0.12]"
          style={{ ['--wp-rot' as string]: '-9deg', animationDelay: '2.7s' }}
        >
          <TranslucentDroplet className="w-full h-auto" idSuffix="r2" />
        </div>

        {/* Small floating water bubbles (right side) */}
        <Bubble size={16} delay="0.6s" duration="8.8s" opacity={0.22} className="hidden sm:block absolute right-8 top-[28%]" />
        <Bubble size={9} delay="2.1s" duration="7.2s" opacity={0.28} className="absolute right-4 top-[18%]" />
        <Bubble size={20} delay="1.3s" duration="10s" opacity={0.18} className="hidden xl:block absolute right-4 top-[56%]" />
        <Bubble size={11} delay="3.4s" duration="7.8s" opacity={0.24} className="hidden lg:block absolute right-14 top-[62%]" />
        <Bubble size={15} delay="0.9s" duration="9.4s" opacity={0.2} className="hidden md:block absolute right-12 bottom-[28%]" />
        <Bubble size={8} delay="2.5s" duration="6.8s" opacity={0.26} className="absolute right-5 bottom-[6%]" />
        <Bubble size={12} delay="1.7s" duration="8.2s" opacity={0.22} className="hidden sm:block absolute right-16 top-[9%]" />
      </div>
    </div>
  );
}
