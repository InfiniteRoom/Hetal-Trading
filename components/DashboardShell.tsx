'use client';

import React, { useState, useMemo } from 'react';
import { useAuth } from './AuthProvider';
import { 
  FiLogOut, 
  FiUser, 
  FiChevronDown, 
  FiMenu, 
  FiX, 
  FiFileText, 
  FiBox, 
  FiUsers, 
  FiLayers, 
  FiActivity,
  FiShoppingBag,
  FiTruck,
  FiShoppingCart,
  FiClipboard,
  FiCreditCard,
  FiTag,
  FiDollarSign,
  FiPercent
} from 'react-icons/fi';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import BankDetailsModal from './BankDetailsModal';
import GstCalculatorModal from './GstCalculatorModal';

interface DashboardShellProps {
  children: React.ReactNode;
  sidebarNav?: React.ReactNode; // Optional now
  title: string;
}

export default function DashboardShell({ children, sidebarNav, title }: DashboardShellProps) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const currentTab = useMemo(() => {
    const parts = pathname.split('/').filter(Boolean);
    const roleBase = parts[0];
    if (roleBase === 'admin' || roleBase === 'accountant') {
      return parts[1] || 'dashboard';
    }
    return '';
  }, [pathname]);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMastersOpen, setIsMastersOpen] = useState(false);
  const [isBankDetailsModalOpen, setIsBankDetailsModalOpen] = useState(false);
  const [isGstCalculatorOpen, setIsGstCalculatorOpen] = useState(false);

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .substring(0, 2);
  };

  const getRoleBadgeClass = (role: string) => {
    switch (role) {
      case 'ADMIN':
        return 'bg-rose-100 text-rose-800 border-rose-200';
      case 'ACCOUNTANT':
        return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      default:
        return 'bg-zinc-100 text-zinc-800 border-zinc-200';
    }
  };

  // Main links that appear directly in the navbar
  const getMainLinks = (role: string) => {
    switch (role) {
      case 'ACCOUNTANT':
        return [
          { name: 'Dashboard', href: '/accountant', tab: 'dashboard', icon: FiActivity },
          { name: 'Sales', href: '/accountant/daily-entry', tab: 'daily-entry', icon: FiFileText },
          { name: 'Invoice', href: '/accountant/bills', tab: 'bills', icon: FiShoppingBag },
        ];
      case 'ADMIN':
        return [
          { name: 'Dashboard', href: '/admin', tab: 'dashboard', icon: FiActivity },
          { name: 'Sales', href: '/admin/daily-entry', tab: 'daily-entry', icon: FiFileText },
          { name: 'Purchase', href: '/admin/purchases', tab: 'purchases', icon: FiShoppingCart },
          { name: 'Invoice', href: '/admin/bills', tab: 'bills', icon: FiShoppingBag },
          { name: 'Quotation', href: '/admin/quotation', tab: 'quotation', icon: FiClipboard },
          { name: 'Expenses', href: '/admin/expenses', tab: 'expenses', icon: FiDollarSign },
        ];
      default:
        return [];
    }
  };

  // Submenu items under "Masters"
  const getMastersLinks = (role: string) => {
    switch (role) {
      case 'ACCOUNTANT':
        return [
          { name: 'Customer', href: '/accountant/clients', tab: 'clients', icon: FiUsers },
          { name: 'Product', href: '/accountant/products', tab: 'products', icon: FiBox },
        ];
      case 'ADMIN':
        return [
          { name: 'Customer', href: '/admin/clients', tab: 'clients', icon: FiUsers },
          { name: 'Vendor', href: '/admin/vendors', tab: 'vendors', icon: FiTruck },
          { name: 'Product', href: '/admin/products', tab: 'products', icon: FiBox },
        ];
      default:
        return [];
    }
  };

  const mainLinks = user ? getMainLinks(user.role) : [];
  const mastersLinks = user ? getMastersLinks(user.role) : [];
  
  // Helper to determine if a tab is active
  const isTabActive = (itemTab: string) => {
    if (!currentTab) {
      // If no tab in URL, dashboard is active by default
      return itemTab === 'dashboard';
    }
    return currentTab === itemTab;
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#F4F8FC] flex flex-col font-sans antialiased selection:bg-[#1BA8E6]/20 selection:text-[#0B2747]">
      {/* Brand Accent Top Bar */}
      <div className="h-1 w-full bg-gradient-to-r from-[#0B2747] via-[#1BA8E6] to-[#EF9322] sticky top-0 z-50" />
      {/* Premium Sticky Header */}
      <header className="sticky top-1 z-40 w-full border-b border-[#0B2747]/10 bg-white/95 backdrop-blur-md transition-all duration-300 shadow-2xs">
        <div className="w-full px-3 sm:px-4 lg:px-6">
          <div className="relative flex h-14 sm:h-16 items-center justify-between gap-2">
            {/* Left: Mobile/Tablet Hamburger (left of logo) OR Desktop Logo + Nav */}
            <div className="flex items-center gap-2 xl:gap-6 min-w-0">
              {/* Hamburger Menu Trigger (shown below xl so 768px & 1024px never clip) */}
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                aria-label="Toggle navigation menu"
                className="flex xl:hidden items-center justify-center p-2 -ml-1 rounded-xl text-[#0B2747] hover:bg-[#1BA8E6]/10 transition-colors cursor-pointer shrink-0"
              >
                {isMobileMenuOpen ? <FiX className="h-5 w-5" /> : <FiMenu className="h-5 w-5" />}
              </button>

              {/* Desktop Logo (left-aligned on xl+) */}
              <Link href={mainLinks[0]?.href || '/'} className="hidden xl:flex items-center space-x-2.5 group shrink-0">
                <img src="/logo-icon.png" alt="Hetal Trading Co. Logo" className="h-9 w-9 rounded-xl shadow-md object-contain bg-white border border-[#1BA8E6]/30 p-0.5 group-hover:scale-105 transition-transform duration-300 shrink-0" />
                <div className="flex flex-col leading-tight">
                  <span className="text-sm font-extrabold tracking-tight text-[#0B2747] group-hover:text-[#133863] transition-colors whitespace-nowrap">
                    Hetal Trading Co.
                  </span>
                  <span className="text-[9.5px] font-bold text-[#1BA8E6] tracking-wider uppercase whitespace-nowrap">
                    Paints <span className="text-[#EF9322]">&bull;</span> Water Tanks <span className="text-[#EF9322]">&bull;</span> Hardware
                  </span>
                </div>
              </Link>

              {/* Desktop Navigation Tabs (xl+ only to prevent overflow on 1024px/768px) */}
              <nav className="hidden xl:flex items-center gap-1">
                {mainLinks.map((item) => {
                  const Icon = item.icon;
                  const active = isTabActive(item.tab);
                  return (
                    <Link
                      key={item.name}
                      href={item.href}
                      className={`flex items-center px-3 py-2 text-[13px] font-semibold rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#0B2747] text-white shadow-sm shadow-[#0B2747]/20'
                          : 'text-[#0B2747]/70 hover:bg-[#1BA8E6]/10 hover:text-[#0B2747]'
                      }`}
                    >
                      <Icon className={`mr-1.5 h-4 w-4 shrink-0 ${active ? 'text-[#1BA8E6]' : ''}`} />
                      {item.name}
                    </Link>
                  );
                })}

                {/* Masters Dropdown */}
                {mastersLinks.length > 0 && (
                  <div className="relative shrink-0">
                    <button
                      onClick={() => setIsMastersOpen(!isMastersOpen)}
                      className={`flex items-center px-3 py-2 text-[13px] font-semibold rounded-xl transition-all duration-200 whitespace-nowrap cursor-pointer ${
                        mastersLinks.some(link => isTabActive(link.tab))
                          ? 'bg-[#0B2747] text-white shadow-sm shadow-[#0B2747]/20'
                          : 'text-[#0B2747]/70 hover:bg-[#1BA8E6]/10 hover:text-[#0B2747]'
                      }`}
                    >
                      <FiLayers className={`mr-1.5 h-4 w-4 shrink-0 ${mastersLinks.some(link => isTabActive(link.tab)) ? 'text-[#1BA8E6]' : ''}`} />
                      Masters
                      <FiChevronDown className={`ml-1 h-3.5 w-3.5 transition-transform duration-200 ${isMastersOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {isMastersOpen && (
                      <>
                        <div 
                          className="fixed inset-0 z-30" 
                          onClick={() => setIsMastersOpen(false)}
                        />
                        <div className="absolute left-0 mt-2 w-48 origin-top-left rounded-2xl border border-zinc-200/80 bg-white p-2.5 shadow-xl shadow-zinc-200/40 focus:outline-none z-40 animate-in fade-in slide-in-from-top-2 duration-200">
                          {mastersLinks.map((item) => {
                            const Icon = item.icon;
                            const active = isTabActive(item.tab);
                            return (
                              <Link
                                key={item.name}
                                href={item.href}
                                onClick={() => setIsMastersOpen(false)}
                                className={`flex items-center px-3 py-2 text-sm font-semibold rounded-xl transition-colors duration-150 mb-1 last:mb-0 ${
                                  active
                                    ? 'bg-zinc-100 text-zinc-900'
                                    : 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'
                                }`}
                              >
                                <Icon className="mr-2.5 h-4 w-4" />
                                {item.name}
                              </Link>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </nav>
            </div>

            {/* Center: Mobile/Tablet Centered Logo */}
            <Link
              href={mainLinks[0]?.href || '/'}
              className="xl:hidden absolute left-1/2 -translate-x-1/2 flex items-center space-x-2 group max-w-[52%] sm:max-w-none"
            >
              <img src="/logo-icon.png" alt="Hetal Trading Co. Logo" className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl shadow-sm object-contain bg-white border border-[#1BA8E6]/30 p-0.5 shrink-0" />
              <div className="flex flex-col leading-tight min-w-0">
                <span className="text-xs sm:text-sm font-extrabold tracking-tight text-[#0B2747] whitespace-nowrap truncate">
                  Hetal Trading Co.
                </span>
                <span className="hidden sm:block text-[9px] font-bold text-[#1BA8E6] tracking-wider uppercase whitespace-nowrap">
                  Paints <span className="text-[#EF9322]">&bull;</span> Water Tanks <span className="text-[#EF9322]">&bull;</span> Hardware
                </span>
              </div>
            </Link>

            {/* Right: GST Calculator Button & User Profile Menu */}
            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setIsGstCalculatorOpen(true)}
                className="inline-flex items-center gap-1 px-2 sm:px-3 py-1.5 rounded-xl border border-[#1BA8E6]/30 bg-[#1BA8E6]/10 hover:bg-[#1BA8E6] text-[#0B2747] hover:text-white text-[11px] sm:text-xs font-bold transition-all cursor-pointer shadow-2xs whitespace-nowrap shrink-0"
                title="Open GST Calculator"
              >
                <FiPercent className="h-3.5 w-3.5 shrink-0" />
                <span className="sm:hidden">GST</span>
                <span className="hidden sm:inline">GST Calc</span>
              </button>

              {/* Profile Info & Dropdown Trigger */}
              <div className="relative shrink-0">
                <button
                  onClick={() => setIsProfileOpen(!isProfileOpen)}
                  className="flex items-center gap-2 p-1 sm:p-1.5 sm:pr-2.5 rounded-xl hover:bg-zinc-100/80 transition-colors duration-200 cursor-pointer"
                >
                  {user ? (
                    <div className="h-8 w-8 rounded-lg bg-gradient-to-tr from-[#0B2747] to-[#1BA8E6] text-white flex items-center justify-center font-bold text-xs shadow-sm shrink-0">
                      {getInitials(user.name)}
                    </div>
                  ) : (
                    <div className="h-8 w-8 rounded-lg bg-zinc-200 flex items-center justify-center shrink-0">
                      <FiUser className="h-4 w-4 text-zinc-500" />
                    </div>
                  )}
                  <div className="hidden md:flex flex-col text-left leading-tight">
                    <span className="text-xs font-semibold text-zinc-900 whitespace-nowrap max-w-[130px] truncate">
                      {user?.name}
                    </span>
                    <span className={`inline-flex px-1.5 py-0.5 text-[9px] font-bold rounded-md border mt-0.5 max-w-max uppercase tracking-wider ${getRoleBadgeClass(user?.role || '')}`}>
                      {user?.role}
                    </span>
                  </div>
                  <FiChevronDown className={`hidden sm:block h-3 w-3 text-zinc-600 transition-transform duration-200 ${isProfileOpen ? 'rotate-180' : ''}`} />
                </button>

                {/* Profile Popover / Dropdown */}
                {isProfileOpen && (
                  <>
                    <div 
                      className="fixed inset-0 z-30" 
                      onClick={() => setIsProfileOpen(false)}
                    />
                    <div className="absolute right-0 mt-2 w-56 origin-top-right rounded-2xl border border-zinc-200/80 bg-white p-2.5 shadow-xl shadow-zinc-200/40 focus:outline-none z-40 animate-in fade-in slide-in-from-top-2 duration-200">
                      <div className="px-3 py-2 border-b border-zinc-100 mb-2">
                        <p className="text-xs font-bold text-zinc-500 uppercase tracking-wider">Signed in as</p>
                        <p className="text-sm font-semibold text-zinc-800 truncate mt-0.5">{user?.email}</p>
                      </div>
                      {user?.role === 'ADMIN' && (
                        <>
                          <Link
                            href="/admin/users"
                            onClick={() => setIsProfileOpen(false)}
                            className={`flex w-full items-center px-3 py-2 text-sm font-semibold rounded-xl transition-colors duration-150 mb-1 ${
                              isTabActive('users')
                                ? 'bg-zinc-100 text-zinc-900'
                                : 'text-zinc-700 hover:bg-zinc-50'
                            }`}
                          >
                            <FiUser className="mr-2.5 h-4 w-4 text-zinc-500" />
                            Manage Users
                          </Link>
                          <Link
                            href="/admin/categories"
                            onClick={() => setIsProfileOpen(false)}
                            className={`flex w-full items-center px-3 py-2 text-sm font-semibold rounded-xl transition-colors duration-150 mb-1 ${
                              isTabActive('categories')
                                ? 'bg-zinc-100 text-zinc-900'
                                : 'text-zinc-700 hover:bg-zinc-50'
                            }`}
                          >
                            <FiTag className="mr-2.5 h-4 w-4 text-zinc-500" />
                            Product Categories
                          </Link>
                          <Link
                            href="/admin/units"
                            onClick={() => setIsProfileOpen(false)}
                            className={`flex w-full items-center px-3 py-2 text-sm font-semibold rounded-xl transition-colors duration-150 mb-1 ${
                              isTabActive('units')
                                ? 'bg-zinc-100 text-zinc-900'
                                : 'text-zinc-700 hover:bg-zinc-50'
                            }`}
                          >
                            <FiLayers className="mr-2.5 h-4 w-4 text-zinc-500" />
                            Units
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setIsProfileOpen(false);
                              setIsBankDetailsModalOpen(true);
                            }}
                            className="flex w-full items-center px-3 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 rounded-xl transition-colors duration-150 mb-1 cursor-pointer"
                          >
                            <FiCreditCard className="mr-2.5 h-4 w-4 text-zinc-500" />
                            Bank Details
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => {
                          setIsProfileOpen(false);
                          logout();
                        }}
                        className="flex w-full items-center px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors duration-150"
                      >
                        <FiLogOut className="mr-2.5 h-4 w-4" />
                        Sign Out
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Mobile/Tablet Navigation Drawer */}
        {isMobileMenuOpen && (
          <div className="xl:hidden border-t border-zinc-200 bg-white px-3 sm:px-4 py-3 space-y-1.5 shadow-lg max-h-[calc(100dvh-4rem)] overflow-y-auto">
            {mainLinks.map((item) => {
              const Icon = item.icon;
              const active = isTabActive(item.tab);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setIsMobileMenuOpen(false)}
                  className={`flex items-center px-4 py-2.5 text-sm font-medium rounded-xl transition-colors ${
                    active
                      ? 'bg-[#0B2747] text-white'
                      : 'text-[#0B2747]/75 hover:bg-[#1BA8E6]/10 hover:text-[#0B2747]'
                  }`}
                >
                  <Icon className="mr-3 h-5 w-5 text-zinc-500" />
                  {item.name}
                </Link>
              );
            })}

            {mastersLinks.length > 0 && (
              <div className="pt-2 border-t border-zinc-100">
                <div className="px-4 py-1 text-xs font-bold text-zinc-400 uppercase tracking-wider flex items-center">
                  <FiLayers className="mr-2 h-3.5 w-3.5" />
                  Masters
                </div>
                <div className="pl-4 space-y-1 mt-1">
                  {mastersLinks.map((item) => {
                    const Icon = item.icon;
                    const active = isTabActive(item.tab);
                    return (
                      <Link
                        key={item.name}
                        href={item.href}
                        onClick={() => setIsMobileMenuOpen(false)}
                        className={`flex items-center px-4 py-2 text-sm font-medium rounded-xl transition-colors ${
                          active
                            ? 'bg-[#0B2747] text-white'
                            : 'text-[#0B2747]/75 hover:bg-[#1BA8E6]/10 hover:text-[#0B2747]'
                        }`}
                      >
                        <Icon className="mr-3 h-4 w-4 text-zinc-500" />
                        {item.name}
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full px-3 sm:px-4 lg:px-6 py-4 sm:py-6">
        <div className="space-y-4 sm:space-y-6">
          {/* Header Row */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-zinc-200/60 pb-4 sm:pb-6">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0B2747]">{title}</h1>
              <p className="text-xs font-medium text-[#0B2747]/60 mt-1">
                <span className="text-[#EF9322]">&bull;</span> Active Role: <span className="font-bold text-[#0B2747]">{user?.role}</span>
              </p>
            </div>
          </div>

          {/* Body */}
          <div className="animate-in fade-in duration-300">
            {children}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full border-t border-[#0B2747]/10 bg-white/90 backdrop-blur-sm py-3 px-4 mt-auto">
        <div className="w-full flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#0B2747]/70">
          <div className="flex items-center space-x-2">
            <img src="/logo-icon.png" alt="Hetal Trading Co. Logo" className="h-5 w-5 rounded object-contain bg-white border border-[#1BA8E6]/30" />
            <span className="font-bold text-[#0B2747]">Hetal Trading Co.</span>
            <span className="text-[#EF9322]">&bull;</span>
            <span className="font-semibold text-[#1BA8E6]">Paints &bull; Water Tanks &bull; Hardware</span>
          </div>
          <div className="flex flex-col sm:flex-row items-center gap-1.5 sm:gap-3 text-[11px] text-[#0B2747]/65 font-medium">
            <span>&copy; {new Date().getFullYear()} Hetal Trading Co. All rights reserved.</span>
            <span className="hidden sm:inline text-[#0B2747]/30">|</span>
            <span>
              Designed and Developed By:{' '}
              <a
                href="https://infiniteroom.in/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[#0B2747] hover:text-[#1BA8E6] underline decoration-[#1BA8E6]/50 underline-offset-2 transition-colors"
              >
                Infinite Room
              </a>
            </span>
          </div>
        </div>
      </footer>

      {user?.role === 'ADMIN' && (
        <BankDetailsModal
          isOpen={isBankDetailsModalOpen}
          onClose={() => setIsBankDetailsModalOpen(false)}
        />
      )}

      <GstCalculatorModal
        isOpen={isGstCalculatorOpen}
        onClose={() => setIsGstCalculatorOpen(false)}
      />
    </div>
  );
}
