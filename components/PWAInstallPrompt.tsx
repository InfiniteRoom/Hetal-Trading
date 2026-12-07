'use client';

import React, { useState, useEffect } from 'react';
import { FiDownload, FiX, FiShare, FiPlusSquare } from 'react-icons/fi';
import { useAppDialog } from './AppDialogProvider';

const SNOOZE_DURATION_MS = 30 * 24 * 60 * 60 * 1000; // 30 Days in milliseconds
const LOCAL_STORAGE_KEY = 'pwa_prompt_dismissed_time';

export default function PWAInstallPrompt() {
  const { showAlert } = useAppDialog();
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    // 1. Check if already running in standalone mode (already installed & opened as PWA app)
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as any).standalone === true ||
      document.referrer.includes('android-app://');

    if (isStandalone) {
      setIsInstalled(true);
      return;
    }

    // 2. Check 30-day snooze period in localStorage
    const storedDismissedTime = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (storedDismissedTime) {
      const elapsed = Date.now() - Number(storedDismissedTime);
      if (elapsed < SNOOZE_DURATION_MS) {
        return; // Snoozed for 30 days
      }
    }

    // 3. Detect iOS device
    const userAgent = window.navigator.userAgent;
    const iosDevice = /iPad|iPhone|iPod/.test(userAgent) && !(window as any).MSStream;
    setIsIOS(iosDevice);

    // 4. Capture 'beforeinstallprompt' event for Android / Chrome / Edge / Desktop
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setIsVisible(true);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setIsVisible(false);
      localStorage.setItem(LOCAL_STORAGE_KEY, Date.now().toString());
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    // Default to visible for eligible users so prompt appears
    setIsVisible(true);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    // Store current timestamp so popup doesn't appear for 30 days
    localStorage.setItem(LOCAL_STORAGE_KEY, Date.now().toString());
    setIsVisible(false);
  };

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        setIsVisible(false);
      }
      setDeferredPrompt(null);
      localStorage.setItem(LOCAL_STORAGE_KEY, Date.now().toString());
    } else if (isIOS) {
      setShowIOSGuide(true);
    } else {
      await showAlert({
        title: 'Install Hetal Trading Co.',
        message: "To install Hetal Trading Co. (https://hetal-trading.vercel.app/) on your device:\n1. Open https://hetal-trading.vercel.app/ in Chrome or Edge\n2. Click the 'Install' icon in your browser address bar, or open the browser menu (⋮) and select 'Install Hetal Trading Co.'",
        variant: 'info',
      });
      handleDismiss();
    }
  };

  if (!isVisible || isInstalled) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 sm:max-w-sm z-50 animate-in fade-in slide-in-from-bottom-6 duration-300 pointer-events-auto">
      <div className="bg-white/95 backdrop-blur-md rounded-2xl border border-zinc-200/90 shadow-2xl shadow-zinc-950/15 p-4 sm:p-4.5 relative overflow-hidden text-zinc-900">
        {/* Top accent bar */}
        <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-[#0B2747] via-[#1BA8E6] to-[#EF9322]" />

        {/* Close / Dismiss Button */}
        <button
          onClick={handleDismiss}
          className="absolute top-3 right-3 p-1.5 text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100 rounded-xl transition-colors cursor-pointer"
          title="Dismiss for 30 days"
        >
          <FiX className="h-4 w-4" />
        </button>

        <div className="flex items-start space-x-3">
          <div className="w-11 h-11 rounded-xl overflow-hidden border border-zinc-200 shadow-sm flex-shrink-0 bg-white p-0.5">
            <img src="/logo-icon.png" alt="Hetal Trading Co. Logo" className="w-full h-full object-contain" />
          </div>

          <div className="flex-1 pr-4">
            <div className="flex items-center space-x-1.5">
              <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#1BA8E6]/10 text-[#0B2747] border border-[#1BA8E6]/30">
                Official Web App
              </span>
            </div>
            <h4 className="text-xs font-bold text-zinc-900 mt-1">
              Install Hetal Trading Co. App
            </h4>
            <p className="text-[11px] text-zinc-500 mt-0.5 leading-snug font-medium">
              Install on your phone or desktop for instant 1-tap access and enhanced experience.
            </p>
          </div>
        </div>

        {/* iOS Step-by-step guidance modal overlay inside card */}
        {showIOSGuide ? (
          <div className="mt-3 pt-2.5 border-t border-zinc-100 space-y-2 text-xs text-zinc-700 bg-indigo-50/50 p-2.5 rounded-xl border border-indigo-100">
            <div className="font-bold text-indigo-900 flex items-center justify-between text-[11px]">
              <span>Instructions for iOS Safari:</span>
              <button onClick={() => setShowIOSGuide(false)} className="text-indigo-600 font-semibold underline">Back</button>
            </div>
            <div className="flex items-center space-x-2 text-[11px]">
              <span className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[9px] font-bold">1</span>
              <span>Tap the <strong className="text-zinc-900 inline-flex items-center">Share <FiShare className="inline h-3 w-3 text-indigo-600 ml-0.5" /></strong> icon in Safari toolbar.</span>
            </div>
            <div className="flex items-center space-x-2 text-[11px]">
              <span className="w-4 h-4 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[9px] font-bold">2</span>
              <span>Scroll down & tap <strong className="text-zinc-900 inline-flex items-center">Add to Home Screen <FiPlusSquare className="inline h-3 w-3 text-indigo-600 ml-0.5" /></strong>.</span>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex items-center justify-end space-x-2 pt-1">
            <button
              onClick={handleDismiss}
              className="px-3 py-1.5 text-xs font-semibold text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 rounded-xl transition-all cursor-pointer"
            >
              Maybe Later
            </button>
            <button
              onClick={handleInstallClick}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-[#0B2747] to-[#1BA8E6] hover:from-[#133863] hover:to-[#1391C8] rounded-xl shadow-md shadow-[#0B2747]/20 transition-all cursor-pointer transform active:scale-95"
            >
              <FiDownload className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
