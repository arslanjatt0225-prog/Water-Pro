import React from 'react';
import { motion } from 'framer-motion';

export const WATERPRO_ASSETS = {
  adminBanner: '/src/assets/images/waterpro_admin_banner_1798540597841.jpg',
  userBanner: '/src/assets/images/waterpro_user_banner_1798540597817.jpg',
  riderBanner: '/src/assets/images/waterpro_rider_banner_1798540598673.jpg',
  sidebarSplash: '/src/assets/images/waterpro_sidebar_splash_1798540598248.jpg',
};

export function WaterProDroplet({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="wpLogoOuter" x1="16" y1="6" x2="48" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A6EFFF" />
          <stop offset="48%" stopColor="#2FB7FF" />
          <stop offset="100%" stopColor="#0066E6" />
        </linearGradient>
        <linearGradient id="wpLogoGloss" x1="16" y1="18" x2="32" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d="M32 5C32 5 11 26.8 11 40.5C11 51.8 20.4 60 32 60C43.6 60 53 51.8 53 40.5C53 26.8 32 5 32 5Z"
        fill="url(#wpLogoOuter)"
      />
      <path
        d="M24 27C19.6 33.4 17.8 38.5 18.8 44C19.6 48.2 22.8 51.5 27.5 52.8C22.4 49 21 43.2 22.8 36.2C23.5 33.2 24.7 30 24 27Z"
        fill="url(#wpLogoGloss)"
      />
      <path
        d="M40.5 34C43.5 38.2 44.6 43.6 42.2 48.2C40.2 52 36.2 54.2 32 54.4C38.4 53.2 42.2 48.8 42.4 43C42.5 39.8 41.8 36.8 40.5 34Z"
        fill="#E0F7FF"
        opacity="0.72"
      />
    </svg>
  );
}

export function CircularProgressRing({
  percentage,
  size = 136,
  strokeWidth = 14,
  color = '#00A86B',
  trackColor = '#E2EEF8',
  label,
  sublabel,
}: {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  color?: string;
  trackColor?: string;
  label?: string;
  sublabel?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - clamped / 100);

  return (
    <div className="flex flex-col items-center justify-center">
      <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={trackColor}
            strokeWidth={strokeWidth}
            fill="none"
          />
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-2xl sm:text-[28px] font-extrabold text-[#0A1D4E] tabular-nums leading-none">
            {label ?? `${clamped}%`}
          </span>
        </div>
      </div>
      {sublabel && (
        <span className="mt-2.5 text-xs font-semibold text-[#1E3A63] text-center">{sublabel}</span>
      )}
    </div>
  );
}

export function WaterProHeroBanner({
  title,
  subtitle,
  action,
  imageSrc,
  imageAlt,
  imagePosition = 'right center',
  compact = false,
}: {
  title: React.ReactNode;
  subtitle: string;
  action?: React.ReactNode;
  imageSrc: string;
  imageAlt: string;
  imagePosition?: string;
  compact?: boolean;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className={`relative overflow-hidden rounded-[22px] sm:rounded-[26px] border border-[#CFE4F9] bg-gradient-to-r from-[#CBE8FF] via-[#DCEFFF] to-[#8FD3FF] shadow-[0_14px_34px_-16px_rgba(0,95,210,0.28)] ${
        compact ? 'min-h-[150px] sm:min-h-[172px]' : 'min-h-[180px] sm:min-h-[214px]'
      }`}
    >
      {/* Background illustration anchored cleanly on right */}
      <img
        src={imageSrc}
        alt={imageAlt}
        referrerPolicy="no-referrer"
        style={{ objectPosition: imagePosition }}
        className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover opacity-95 sm:opacity-100"
      />
      {/* Measured light sky scrim on left ensuring crisp dark-navy text legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#CBE8FF]/96 via-[#D8EEFF]/82 sm:via-[#D8EEFF]/55 to-transparent"
      />
      <div className={`relative z-10 flex flex-col justify-center ${compact ? 'px-6 py-6 sm:px-8 sm:py-7' : 'px-6 py-7 sm:px-10 sm:py-9'} max-w-xl`}>
        <h1 className={`${compact ? 'text-[22px] sm:text-[28px]' : 'text-[26px] sm:text-[34px]'} font-extrabold tracking-[-0.025em] text-[#0A204C] leading-[1.12]`}>
          {title}
        </h1>
        <p className="mt-2 text-[13px] sm:text-[15px] font-medium text-[#1D3E6E] leading-relaxed max-w-md">
          {subtitle}
        </p>
        {action && <div className="mt-4 sm:mt-5 flex flex-wrap items-center gap-2.5">{action}</div>}
      </div>
    </motion.section>
  );
}
