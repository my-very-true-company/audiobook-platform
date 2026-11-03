'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { del, errorMessage, post } from '@/lib/api';
import type { RequestCard } from '@/types/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { num } from '@/utils/format';

/** "من هم می‌خواهم" — join the collective demand, with an undo in the toast. */
export function useSupportBook() {
  const qc = useQueryClient();
  const toast = useToast();
  const { requireLogin } = useAuth();
  const m = useMutation({
    mutationFn: (v: { bookId: string; preferences?: { dimensionKey: string; optionKey: string }[]; proposal?: string }) =>
      post<RequestCard>(`/books/${v.bookId}/request`, { preferences: v.preferences, proposal: v.proposal }),
    onSuccess: (r) => {
      void qc.invalidateQueries();
      toast.success(`درخواست شما ثبت شد — اکنون ${num(r.demand.supporters)} نفر هستید`, {
        label: 'بازگردانی',
        run: () => void del(`/requests/${r.id}/support`).then(() => qc.invalidateQueries()),
      });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return {
    ...m,
    support: (bookId: string, extra?: { preferences?: { dimensionKey: string; optionKey: string }[]; proposal?: string }) => {
      if (requireLogin()) m.mutate({ bookId, ...extra });
    },
  };
}

/** Community support for an audition (max N per call, enforced by the API). */
export function useSupportApplication() {
  const qc = useQueryClient();
  const toast = useToast();
  const { requireLogin } = useAuth();
  const m = useMutation({
    mutationFn: (v: { id: string; on: boolean; name?: string }) =>
      v.on ? post(`/applications/${v.id}/support`) : del(`/applications/${v.id}/support`),
    onSuccess: (_r, v) => {
      void qc.invalidateQueries();
      if (v.on) toast.success(`از آزمون ${v.name ?? ''} حمایت کردید`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return {
    ...m,
    toggle: (id: string, currentlySupported: boolean, name?: string) => {
      if (requireLogin()) m.mutate({ id, on: !currentlySupported, name });
    },
  };
}
