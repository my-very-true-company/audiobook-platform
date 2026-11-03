'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Button, type ButtonType } from '@/components/ui/Button';

export type ConfirmTone = 'default' | 'danger';

export interface ConfirmOptions {
  /** Main question shown as the dialog heading */
  title: string;
  /** Optional supporting text */
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger → destructive confirm button */
  tone?: ConfirmTone;
}

interface ConfirmDialogProps extends ConfirmOptions {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  loading?: boolean;
}

const CONFIRM_VARIANT: Record<ConfirmTone, ButtonType> = {
  default: 'primary',
  danger: 'dark',
};

/** Controlled confirmation modal — shared by ConfirmButton and useConfirm. */
export function ConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  title,
  description,
  confirmLabel = 'تأیید',
  cancelLabel = 'انصراف',
  tone = 'default',
  loading,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const cancelId = useId();
  const [mounted, setMounted] = useState(false);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => document.getElementById(cancelId)?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onOpenChange(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, loading, onOpenChange, cancelId]);

  if (!mounted || !open) return null;

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="presentation">
      <button
        type="button"
        aria-label="بستن"
        className="absolute inset-0 bg-ink/45"
        disabled={loading}
        onClick={() => !loading && onOpenChange(false)}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className="relative z-10 flex w-full max-w-[400px] flex-col gap-5 rounded-2xl border border-line bg-surface p-6 shadow-[0_20px_50px_-20px_rgba(28,26,23,0.35)]"
      >
        <div className="flex flex-col gap-2">
          <h2 id={titleId} className="t-h3 text-ink">
            {title}
          </h2>
          {description && (
            <p id={descId} className="t-body text-ink-3">
              {description}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            id={cancelId}
            type="button"
            variant="ghost"
            size="S"
            disabled={loading}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={CONFIRM_VARIANT[tone]}
            size="S"
            loading={loading}
            onClick={() => onConfirm()}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

type AskFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<AskFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { open: boolean }) | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const ask = useCallback<AskFn>((options) => {
    return new Promise<boolean>((resolve) => {
      resolver.current?.(false);
      resolver.current = resolve;
      setState({ ...options, open: true });
    });
  }, []);

  const finish = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setState((s) => (s ? { ...s, open: false } : null));
  }, []);

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {state && (
        <ConfirmDialog
          open={state.open}
          title={state.title}
          description={state.description}
          confirmLabel={state.confirmLabel}
          cancelLabel={state.cancelLabel}
          tone={state.tone}
          onOpenChange={(open) => {
            if (!open) finish(false);
          }}
          onConfirm={() => finish(true)}
        />
      )}
    </ConfirmContext.Provider>
  );
}

/** Imperative confirm — returns true if the user confirmed. */
export function useConfirm() {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error('useConfirm must be used within ConfirmProvider');
  return ask;
}
