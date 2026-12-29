import React, { useState } from 'react';
import { Download, Share, WifiOff, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function PWAInstallButton({
  variant = 'topbar',
}: {
  variant?: 'topbar' | 'sidebar' | 'sidebar-collapsed';
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;
  if (!isInstallable && !isIOS) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const buttonClasses =
    variant === 'sidebar'
      ? 'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-semibold text-sky-100 bg-white/10 hover:bg-white/20 ring-1 ring-inset ring-white/20 active:scale-[0.98] transition-all cursor-pointer'
      : variant === 'sidebar-collapsed'
        ? 'w-full flex items-center justify-center p-2.5 rounded-xl text-sky-100 bg-white/10 hover:bg-white/20 ring-1 ring-inset ring-white/20 active:scale-95 transition-all cursor-pointer'
        : 'inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] rounded-xl text-xs font-semibold text-[#0057B8] bg-[#E8F3FF] border border-[#BFE0FF] hover:bg-[#D8ECFF] active:scale-[0.97] transition-all whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Install WaterPro App"
        className={buttonClasses}
      >
        <Download className="w-4 h-4 shrink-0" />
        {variant !== 'sidebar-collapsed' && (
          <span>{isIOS && !isInstallable ? 'Install on iOS' : 'Install App'}</span>
        )}
      </button>

      <AnimatePresence>
        {showIOSGuide && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-[#001A3D]/55 backdrop-blur-xs p-0 sm:p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.97 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl bg-white shadow-2xl overflow-hidden pb-safe"
            >
              <div className="h-1 bg-gradient-to-r from-[#0046A8] via-[#0095FF] to-[#00C8E8]" />
              <div className="p-6">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[#0A1D4E]">Install WaterPro on iPhone</h3>
                    <p className="text-xs text-slate-500 mt-0.5">Add WaterPro to your home screen for app-like access.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <ol className="mt-4 space-y-3 text-sm text-slate-700">
                  <li className="flex items-center gap-3 p-3 rounded-xl bg-[#F1F7FE] border border-[#DCEBFA]">
                    <span className="w-7 h-7 rounded-lg bg-[#0066E6] text-white text-xs font-bold flex items-center justify-center shrink-0">1</span>
                    <span>Tap the <Share className="inline w-4 h-4 text-[#0066E6] -mt-0.5 mx-0.5" /> <strong>Share</strong> icon in Safari.</span>
                  </li>
                  <li className="flex items-center gap-3 p-3 rounded-xl bg-[#F1F7FE] border border-[#DCEBFA]">
                    <span className="w-7 h-7 rounded-lg bg-[#0066E6] text-white text-xs font-bold flex items-center justify-center shrink-0">2</span>
                    <span>Scroll down and select <strong>Add to Home Screen</strong>.</span>
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="mt-5 w-full h-11 rounded-xl bg-gradient-to-r from-[#0055C4] to-[#0090FF] text-white text-sm font-semibold hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer"
                >
                  Got it
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  return (
    <AnimatePresence>
      {!isOnline && (
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 18 }}
          transition={{ duration: 0.2 }}
          role="alert"
          className="fixed bottom-20 lg:bottom-4 left-1/2 -translate-x-1/2 z-[95] flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-amber-600 text-white text-xs font-semibold shadow-[0_12px_28px_-8px_rgba(180,83,9,0.6)] max-w-[92vw]"
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span className="truncate">You are offline. Reconnect to load live data or save changes.</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
