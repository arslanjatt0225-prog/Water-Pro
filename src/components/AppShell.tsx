import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  MoreHorizontal,
  Search,
  User as UserIcon,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAWidgets';
import { WATERPRO_ASSETS, WaterProDroplet } from './WaterProBrand';

export interface NavItem {
  key: string;
  label: string;
  shortLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function AppShell({
  brandTitle = 'WaterPro',
  panelSubtitle = 'Admin Panel',
  sidebarTagline = 'Pure Water\nBetter Tomorrow',
  workspaceLabel,
  user,
  navItems,
  mobileNavKeys,
  activeKey,
  onSelect,
  onLogout,
  unreadCount = 0,
  onOpenNotifications,
  searchValue,
  onSearchChange,
  children,
}: {
  brandTitle?: string;
  panelSubtitle?: string;
  sidebarTagline?: string;
  workspaceLabel: string;
  user: { name: string; email: string; role: string };
  navItems: NavItem[];
  mobileNavKeys?: string[];
  activeKey: string;
  onSelect: (key: string) => void;
  onLogout: () => void;
  unreadCount?: number;
  onOpenNotifications?: () => void;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const activeItem = navItems.find((n) => n.key === activeKey);

  // Pick up to 4 bottom tabs for native mobile app feel
  const bottomTabs: NavItem[] = mobileNavKeys
    ? mobileNavKeys
        .map((k) => navItems.find((n) => n.key === k))
        .filter((n): n is NavItem => Boolean(n))
        .slice(0, 4)
    : navItems.slice(0, 4);

  const renderSidebarContent = (isMobile: boolean) => (
    <div className="relative flex flex-col h-full overflow-hidden bg-gradient-to-b from-[#00347A] via-[#002B66] to-[#001B44] text-white shadow-[6px_0_30px_-16px_rgba(0,25,70,0.45)]">
      {/* Water splash graphic pinned to bottom of dark navy sidebar matching reference */}
      <div className="pointer-events-none select-none absolute inset-x-0 bottom-0 h-56 overflow-hidden">
        <img
          src={WATERPRO_ASSETS.sidebarSplash}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-bottom opacity-80"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#002354] via-[#002354]/45 to-[#00183B]/40"
        />
      </div>

      {/* Top Brand Lockup */}
      <div
        className={`relative z-10 h-[72px] flex items-center px-4 shrink-0 ${
          collapsed && !isMobile ? 'justify-center px-2' : 'justify-between'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 group">
          <WaterProDroplet className="w-9 h-9 shrink-0 drop-shadow-[0_6px_14px_rgba(0,18,60,0.55)] transition-transform duration-200 group-hover:scale-105" />
          {(!collapsed || isMobile) && (
            <div className="leading-tight min-w-0">
              <div className="text-[19px] font-extrabold tracking-tight text-white truncate">
                {brandTitle}
              </div>
              <div className="text-[11px] font-medium text-sky-200/85 truncate -mt-0.5">
                {panelSubtitle}
              </div>
            </div>
          )}
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-sky-100 hover:bg-white/12 active:scale-95 transition-all cursor-pointer"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex p-1.5 rounded-lg text-sky-200/75 hover:text-white hover:bg-white/12 active:scale-95 transition-all cursor-pointer"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Navigation Items */}
      <nav className="relative z-10 flex-1 overflow-y-auto wp-sidebar-scroll py-2 px-3 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = item.key === activeKey;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                onSelect(item.key);
                setMobileOpen(false);
              }}
              title={collapsed && !isMobile ? item.label : undefined}
              className={`group relative w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[42px] rounded-xl text-[13px] font-semibold transition-all duration-150 whitespace-nowrap cursor-pointer active:scale-[0.98] ${
                active
                  ? 'text-white shadow-[0_8px_20px_-6px_rgba(0,132,255,0.72)]'
                  : 'text-sky-100/82 hover:text-white hover:bg-white/10'
              } ${collapsed && !isMobile ? 'justify-center px-2' : ''}`}
            >
              {active && (
                <motion.span
                  layoutId={isMobile ? 'wp-mobile-nav-active' : 'wp-desktop-nav-active'}
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  className="absolute inset-0 rounded-xl bg-gradient-to-r from-[#0086FF] to-[#005DD4]"
                />
              )}
              <Icon
                className={`relative z-10 w-[18px] h-[18px] shrink-0 transition-transform duration-150 ${
                  active ? 'text-white scale-105' : 'text-sky-200/85 group-hover:text-white group-hover:scale-105'
                }`}
              />
              {(!collapsed || isMobile) && (
                <span className="relative z-10 truncate">{item.label}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Bottom Controls & Brand Tagline */}
      <div className="relative z-10 p-3 space-y-2 border-t border-white/10 shrink-0">
        <PWAInstallButton variant={collapsed && !isMobile ? 'sidebar-collapsed' : 'sidebar'} />
        <button
          type="button"
          onClick={onLogout}
          className={`group w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[42px] rounded-xl text-[13px] font-semibold text-sky-100/90 hover:text-white hover:bg-rose-500/25 active:scale-[0.98] transition-all whitespace-nowrap cursor-pointer ${
            collapsed && !isMobile ? 'justify-center px-2' : ''
          }`}
        >
          <LogOut className="w-[18px] h-[18px] shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5" />
          {(!collapsed || isMobile) && <span>Logout</span>}
        </button>

        {(!collapsed || isMobile) && (
          <div className="pt-2 pb-1 text-center">
            <p className="text-[12px] font-semibold italic tracking-wide text-white/95 drop-shadow-[0_2px_8px_rgba(0,15,45,0.85)] whitespace-pre-line leading-snug">
              {sidebarTagline}
            </p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-transparent text-[#0D214A] overflow-x-clip">
      {/* Desktop Dark Navy Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] sticky top-0 h-screen z-20 ${
          collapsed ? 'w-[74px]' : 'w-[244px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile & Tablet Navigation Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              key="wp-drawer-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 bg-[#00183D]/55 backdrop-blur-[2px]"
              onClick={() => setMobileOpen(false)}
            />
            <motion.div
              key="wp-drawer-panel"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-[274px] max-w-[82vw] h-full z-10 shadow-2xl"
            >
              {renderSidebarContent(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white/92 backdrop-blur-md border-b border-[#DCE8F6] shadow-[0_6px_22px_-16px_rgba(0,60,140,0.18)] px-3.5 sm:px-5 lg:px-7 flex items-center justify-between gap-3 no-print pt-safe">
          <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 1024) {
                  setCollapsed((c) => !c);
                } else {
                  setMobileOpen(true);
                }
              }}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-[#132F60] hover:bg-[#EDF5FF] hover:text-[#0066E6] active:scale-95 transition-all cursor-pointer shrink-0"
              aria-label="Toggle menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Mobile compact brand title */}
            <div className="flex lg:hidden items-center gap-2 min-w-0">
              <WaterProDroplet className="w-6 h-6 shrink-0" />
              <span className="font-extrabold text-[15px] text-[#0A204C] truncate">
                {activeItem?.label || brandTitle}
              </span>
            </div>

            {/* Desktop rounded search bar matching reference */}
            {onSearchChange ? (
              <div className="group hidden md:flex items-center relative w-full max-w-[340px]">
                <Search className="w-4 h-4 text-[#5A759E] group-focus-within:text-[#0066E6] absolute left-3.5 pointer-events-none transition-colors duration-150" />
                <input
                  type="text"
                  value={searchValue || ''}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search anything..."
                  className="w-full h-10 pl-10 pr-4 text-[13px] bg-[#F1F6FC] border border-[#DFEAF7] hover:border-[#BED6F2] focus:border-[#0066E6] focus:ring-4 focus:ring-[#0066E6]/10 focus:bg-white rounded-full focus:outline-none text-[#0D214A] placeholder:text-[#6B84A8] transition-all duration-150"
                />
              </div>
            ) : (
              <div className="hidden lg:flex items-center gap-2 text-sm min-w-0">
                <span className="text-[#5A759E] font-medium whitespace-nowrap">{workspaceLabel}</span>
                <span className="text-[#B8CEE6]">/</span>
                <span className="font-bold text-[#0A204C] truncate">{activeItem?.label || 'Dashboard'}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton variant="topbar" />
            </div>

            {onOpenNotifications && (
              <button
                type="button"
                onClick={onOpenNotifications}
                className="group relative min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full text-[#132F60] hover:bg-[#EDF5FF] hover:text-[#0066E6] active:scale-95 transition-all duration-150 cursor-pointer"
                aria-label="Open notifications"
              >
                <Bell className="w-[19px] h-[19px] transition-transform duration-200 group-hover:rotate-12" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 min-w-[17px] h-[17px] px-1 text-[10px] font-bold bg-[#EF4444] text-white rounded-full flex items-center justify-center tabular-nums shadow-xs ring-2 ring-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((o) => !o)}
                className="group flex items-center gap-2 pl-1 pr-1.5 sm:pr-2.5 py-1 rounded-full hover:bg-[#F1F6FC] active:scale-[0.98] transition-all duration-150 cursor-pointer min-h-[40px]"
              >
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#007BFF] to-[#003F9A] text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-[0_4px_12px_-3px_rgba(0,95,210,0.45)] ring-2 ring-white transition-transform duration-150 group-hover:scale-105">
                  {(user.name || 'U').slice(0, 1).toUpperCase()}
                </div>
                <span className="hidden sm:block text-[13px] font-semibold text-[#0D214A] max-w-[130px] truncate">
                  {user.name}
                </span>
                <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-[#5A759E]" />
              </button>

              <AnimatePresence>
                {profileOpen && (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setProfileOpen(false)} />
                    <motion.div
                      key="wp-profile-dropdown"
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute right-0 mt-2 w-60 bg-white border border-[#DCE8F6] rounded-2xl shadow-[0_18px_40px_-14px_rgba(0,45,110,0.24)] py-1.5 z-20 overflow-hidden"
                    >
                      <div className="px-4 py-3 border-b border-[#EBF2FA] bg-gradient-to-r from-[#EFF6FF] to-white">
                        <div className="text-[13px] font-bold text-[#0A204C] truncate">{user.name}</div>
                        <div className="text-[11px] text-[#5A759E] truncate">{user.email}</div>
                        <div className="text-[10px] font-semibold text-[#0066E6] mt-1 capitalize">
                          {user.role.replace('_', ' ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onSelect('profile');
                        }}
                        className="group w-full flex items-center gap-2.5 px-4 py-2.5 min-h-[42px] text-[13px] font-medium text-[#1D355E] hover:bg-[#EFF6FF] hover:text-[#0066E6] transition-colors cursor-pointer"
                      >
                        <UserIcon className="w-4 h-4" />
                        My Profile
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          onLogout();
                        }}
                        className="group w-full flex items-center gap-2.5 px-4 py-2.5 min-h-[42px] text-[13px] font-medium text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        Logout
                      </button>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 p-3.5 sm:p-5 lg:p-6 pb-24 lg:pb-8 max-w-[1600px] w-full mx-auto min-w-0">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeKey}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="min-w-0"
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Native Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#D8E7F7] shadow-[0_-8px_28px_-14px_rgba(0,45,115,0.22)] pb-safe no-print"
      >
        <div className="grid grid-cols-5 h-[62px] items-center px-1">
          {bottomTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeKey === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => onSelect(tab.key)}
                className={`relative flex flex-col items-center justify-center h-full min-h-[48px] px-1 rounded-xl transition-colors cursor-pointer active:scale-95 ${
                  active ? 'text-[#0066E6]' : 'text-[#5E7699] hover:text-[#0D214A]'
                }`}
              >
                {active && (
                  <span className="absolute top-1 w-7 h-1 rounded-full bg-gradient-to-r from-[#0086FF] to-[#00C2E8]" />
                )}
                <Icon className="w-[20px] h-[20px]" />
                <span className={`text-[10px] mt-1 leading-none truncate max-w-full ${active ? 'font-bold' : 'font-medium'}`}>
                  {tab.shortLabel || tab.label.split(' ')[0]}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex flex-col items-center justify-center h-full min-h-[48px] px-1 rounded-xl text-[#5E7699] hover:text-[#0066E6] transition-colors cursor-pointer active:scale-95"
          >
            <MoreHorizontal className="w-[20px] h-[20px]" />
            <span className="text-[10px] mt-1 leading-none font-medium">More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
