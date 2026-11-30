import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const HOLD_MS = 5500;
const FADE_MS = 1200;

export type ActionToastTone = 'info' | 'error';

export interface ActionToastProps {
  message: string | null;
  tone?: ActionToastTone;
  onDismiss: () => void;
}

/** Fixed top slide-down notice — portaled to body so scrolling never clips it. */
export function ActionToast({ message, tone = 'info', onDismiss }: ActionToastProps) {
  const [mounted, setMounted] = useState(false);
  const [entered, setEntered] = useState(false);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!message) {
      setMounted(false);
      setEntered(false);
      setLeaving(false);
      return;
    }
    setMounted(true);
    setLeaving(false);
    setEntered(false);

    let enterRaf2 = 0;
    const enterRaf1 = window.requestAnimationFrame(() => {
      enterRaf2 = window.requestAnimationFrame(() => setEntered(true));
    });

    const fadeTimer = window.setTimeout(() => setLeaving(true), HOLD_MS);
    const clearTimer = window.setTimeout(() => {
      onDismiss();
      setMounted(false);
      setEntered(false);
      setLeaving(false);
    }, HOLD_MS + FADE_MS);

    return () => {
      window.cancelAnimationFrame(enterRaf1);
      window.cancelAnimationFrame(enterRaf2);
      window.clearTimeout(fadeTimer);
      window.clearTimeout(clearTimer);
    };
  }, [message, onDismiss]);

  if (!message || !mounted || typeof document === 'undefined') return null;

  const visible = entered && !leaving;
  const toneClass =
    tone === 'error'
      ? 'border-alert bg-alert text-alert-ink'
      : 'border-accent/80 bg-surface text-text';

  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-0 top-16 z-[100] flex justify-center px-4"
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
    >
      <div
        className={[
          'pointer-events-auto w-full max-w-md rounded-card border-2 px-4 py-3 shadow-[0_8px_30px_rgba(0,0,0,0.55)] ease-out',
          toneClass,
          visible ? 'translate-y-0 opacity-100' : '-translate-y-3 opacity-0',
        ].join(' ')}
        style={{
          transitionProperty: 'opacity, transform',
          transitionDuration: leaving ? `${FADE_MS}ms` : '280ms',
        }}
      >
        <p className="text-sm font-medium leading-snug">{message}</p>
      </div>
    </div>,
    document.body,
  );
}
