'use client';

import { useEffect } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getOpenModals(): HTMLElement[] {
  const candidates = Array.from(document.querySelectorAll<HTMLElement>('div.fixed.inset-0'));
  return candidates.filter((el) => {
    if (el.children.length === 0) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    const zIndex = Number.parseInt(style.zIndex || '0', 10);
    // Ignore low-z-index non-modal containers if any; modals use z-50+ or backdrop blur/bg
    return zIndex >= 40 || el.className.includes('bg-black') || el.className.includes('backdrop-blur');
  });
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
    return el.getClientRects().length > 0;
  });
}

export default function GlobalModalGuard() {
  useEffect(() => {
    let isLocked = false;
    let prevHtmlOverflow = '';
    let prevBodyOverflow = '';

    const syncScrollLock = () => {
      const openModals = getOpenModals();
      if (openModals.length > 0 && !isLocked) {
        prevHtmlOverflow = document.documentElement.style.overflow;
        prevBodyOverflow = document.body.style.overflow;
        document.documentElement.style.overflow = 'hidden';
        document.body.style.overflow = 'hidden';
        isLocked = true;
      } else if (openModals.length === 0 && isLocked) {
        document.documentElement.style.overflow = prevHtmlOverflow;
        document.body.style.overflow = prevBodyOverflow;
        isLocked = false;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const openModals = getOpenModals();
      if (openModals.length === 0) return;

      // Pick the topmost open modal (highest z-index, or last in DOM order)
      const topModal = openModals.reduce((top, current) => {
        const topZ = Number.parseInt(window.getComputedStyle(top).zIndex || '0', 10) || 0;
        const currZ = Number.parseInt(window.getComputedStyle(current).zIndex || '0', 10) || 0;
        return currZ >= topZ ? current : top;
      }, openModals[0]);

      const focusables = getFocusableElements(topModal);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (!active || !topModal.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }

      if (e.shiftKey) {
        if (active === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    syncScrollLock();

    const observer = new MutationObserver(() => {
      syncScrollLock();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', handleKeyDown, true);
      if (isLocked) {
        document.documentElement.style.overflow = prevHtmlOverflow;
        document.body.style.overflow = prevBodyOverflow;
      }
    };
  }, []);

  return null;
}
