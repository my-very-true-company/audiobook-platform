'use client';

import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { cn } from '@/utils/format';

interface Toast {
  id: number;
  text: string;
  tone: 'success' | 'error';
  action?: { label: string; run: () => void };
}

interface ToastApi {
  success: (text: string, action?: Toast['action']) => void;
  error: (text: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const remove = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const id = Date.now() + Math.random();
      setToasts((list) => [...list.slice(-2), { ...t, id }]);
      setTimeout(() => remove(id), t.action ? 7000 : 4500);
    },
    [remove],
  );
  const api: ToastApi = {
    success: (text, action) => push({ text, tone: 'success', action }),
    error: (text) => push({ text, tone: 'error' }),
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-28 z-50 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              'pointer-events-auto flex max-w-[560px] items-center gap-3 rounded-xl px-4 py-3 shadow-lg',
              t.tone === 'error' ? 'bg-unavailable text-inverse' : 'bg-ink text-night-text',
            )}
            role="status"
          >
            {t.tone === 'error' ? (
              <CircleAlert size={18} />
            ) : (
              <CircleCheck size={18} className="text-published-soft" />
            )}
            <span className="t-body">{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="t-body-strong text-accent-soft underline-offset-4 hover:underline"
                onClick={() => {
                  t.action!.run();
                  remove(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button
              type="button"
              aria-label="بستن"
              onClick={() => remove(t.id)}
              className="opacity-60 hover:opacity-100"
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast outside ToastProvider');
  return ctx;
}
