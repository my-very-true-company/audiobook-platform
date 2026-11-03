'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { LedgerAccountType } from '@nava/domain';
import { errorMessage, get, post } from '@/lib/api';
import { useAuth } from '@/providers/AuthProvider';
import { useToast } from '@/providers/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Field, TextInput } from '@/components/ui/Controls';
import { ErrorBanner, ListSkeleton } from '@/components/states/States';
import {
  LEDGER_ACCOUNT_TYPE_LABEL,
  LEDGER_ENTRY_TYPE_LABEL,
  LEDGER_GROUP_KIND_LABEL,
  PAYOUT_STATUS_LABEL,
  labelOf,
} from '@/components/admin/labels';
import {
  AdminCard,
  AdminPageHeader,
  AdminSection,
  AdminTable,
  AdminTableHead,
  ConfirmButton,
  KeyValue,
  RequirePerm,
  StatusBadge,
  faDate,
} from '@/components/admin/ui';
import { cn, num, toman } from '@/utils/format';

interface Summary {
  gross: number;
  fees: number;
  refunds: number;
  netDistributable: number;
  platform: number;
  narrators: number;
  rightsHolder: number;
}

interface LedgerRow {
  id: string;
  groupId: string;
  entryType: string;
  accountType: string;
  accountId: string | null;
  amount: number;
  description?: string | null;
  createdAt: string;
  editionId?: string | null;
  purchaseId?: string | null;
  payoutId?: string | null;
}

type LedgerGroupKind = 'sale' | 'refund' | 'payout' | 'adjustment' | 'other';

interface LedgerGroup {
  groupId: string;
  kind: LedgerGroupKind;
  createdAt: string;
  purchaseId: string | null;
  editionId: string | null;
  description: string | null;
  lines: LedgerRow[];
  grossAbs: number;
  sources: string[];
  destinations: string[];
}

interface PayoutRow {
  id: string;
  accountType: string;
  accountId: string;
  amount: number;
  status: string;
  bankReference?: string | null;
  createdAt: string;
  paidAt?: string | null;
}

function FinanceAdmin() {
  const { can } = useAuth();
  const toast = useToast();
  const params = useSearchParams();
  const qc = useQueryClient();
  const editionId = params.get('editionId') || undefined;
  const [payoutAccountId, setPayoutAccountId] = useState('');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [bankRef, setBankRef] = useState('');

  const summary = useQuery({
    queryKey: ['admin-finance-summary', editionId],
    queryFn: () => get<Summary>('/admin/finance/summary', { editionId }),
  });

  const ledger = useQuery({
    queryKey: ['admin-finance-ledger', editionId],
    queryFn: () => get<LedgerRow[]>('/admin/finance/ledger', { editionId }),
  });

  const payouts = useQuery({
    queryKey: ['admin-finance-payouts'],
    queryFn: () => get<PayoutRow[]>('/admin/finance/payouts'),
  });

  const createPayout = useMutation({
    mutationFn: () =>
      post('/admin/finance/payouts', {
        accountType: LedgerAccountType.NARRATOR,
        accountId: payoutAccountId,
        amount: Number(payoutAmount),
      }),
    onSuccess: () => {
      toast.success('درخواست تسویه ثبت شد');
      setPayoutAmount('');
      void qc.invalidateQueries({ queryKey: ['admin-finance-payouts'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const markPaid = useMutation({
    mutationFn: (id: string) =>
      post(`/admin/finance/payouts/${id}/paid`, { bankReference: bankRef || `REF-${Date.now()}` }),
    onSuccess: () => {
      toast.success('تسویه پرداخت‌شده علامت خورد');
      setBankRef('');
      void qc.invalidateQueries({ queryKey: ['admin-finance-payouts'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const cancelPayout = useMutation({
    mutationFn: (id: string) => post(`/admin/finance/payouts/${id}/cancel`),
    onSuccess: () => {
      toast.success('تسویه لغو شد');
      void qc.invalidateQueries({ queryKey: ['admin-finance-payouts'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  if (summary.isLoading) return <ListSkeleton rows={6} />;
  if (summary.error) {
    return (
      <ErrorBanner
        title="مالی بارگذاری نشد"
        text={errorMessage(summary.error)}
        onRetry={() => void summary.refetch()}
      />
    );
  }

  const s = summary.data;

  return (
    <RequirePerm anyOf={['finance.read', 'finance.operate']}>
      <div className="flex flex-col gap-8">
        <AdminPageHeader
          title="مالی"
          description={
            editionId
              ? `خلاصه و دفترکل برای نسخه ${editionId.slice(0, 8)}…`
              : 'خلاصه درآمد، دفترکل و تسویه‌ها.'
          }
        />

        {s && (
          <KeyValue
            items={[
              { label: 'ناخالص', value: toman(s.gross) },
              { label: 'کارمزد', value: toman(s.fees) },
              { label: 'استرداد', value: toman(s.refunds) },
              { label: 'قابل تقسیم', value: toman(s.netDistributable) },
              { label: 'پلتفرم', value: toman(s.platform) },
              { label: 'گویندگان', value: toman(s.narrators) },
              { label: 'حقوق‌دار', value: toman(s.rightsHolder) },
            ]}
          />
        )}

        {can('finance.operate') && (
          <AdminSection title="ثبت تسویه گوینده">
            <AdminCard className="flex flex-wrap items-end gap-3 p-5">
              <Field label="شناسه گوینده">
                <TextInput value={payoutAccountId} onChange={(e) => setPayoutAccountId(e.target.value)} dir="ltr" />
              </Field>
              <Field label="مبلغ (ریال)">
                <TextInput value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} dir="ltr" />
              </Field>
              <Button
                size="S"
                loading={createPayout.isPending}
                disabled={!payoutAccountId || !payoutAmount}
                onClick={() => createPayout.mutate()}
              >
                ثبت درخواست
              </Button>
            </AdminCard>
          </AdminSection>
        )}

        <AdminSection title="تسویه‌ها">
          {payouts.isLoading && <ListSkeleton rows={3} />}
          {payouts.data && (
            <AdminTable>
              <table>
                <AdminTableHead cols={['حساب', 'مبلغ', 'وضعیت', 'تاریخ', '']} />
                <tbody>
                  {payouts.data.map((p) => (
                    <tr key={p.id}>
                      <td className="truncate t-caption text-ink-2" dir="ltr">
                        {p.accountType}:{p.accountId.slice(0, 8)}
                      </td>
                      <td>{toman(p.amount)}</td>
                      <td>
                        <StatusBadge label={labelOf(PAYOUT_STATUS_LABEL, p.status)} />
                      </td>
                      <td className="truncate t-caption text-ink-3">{faDate(p.createdAt)}</td>
                      <td>
                        {can('finance.operate') && p.status === 'requested' && (
                          <div className="inline-flex flex-wrap justify-center gap-1.5">
                            <TextInput
                              className="w-36"
                              value={bankRef}
                              onChange={(e) => setBankRef(e.target.value)}
                              placeholder="مرجع بانکی"
                            />
                            <Button size="S" onClick={() => markPaid.mutate(p.id)}>
                              پرداخت شد
                            </Button>
                            <ConfirmButton label="لغو" confirm="تسویه لغو شود؟" onConfirm={() => cancelPayout.mutate(p.id)} />
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </AdminTable>
          )}
        </AdminSection>

        <AdminSection
          title="دفترکل"
          description="هر کارت یک تراکنش است (فروش، استرداد، تسویه). جزئیات حساب‌ها با باز کردن کارت دیده می‌شود."
        >
          {ledger.isLoading && <ListSkeleton rows={4} />}
          {ledger.data && <LedgerGroupList rows={ledger.data} />}
        </AdminSection>
      </div>
    </RequirePerm>
  );
}

function accountLabel(type: string, id: string | null) {
  const base = labelOf(LEDGER_ACCOUNT_TYPE_LABEL, type);
  return id ? `${base} · ${id.slice(0, 8)}` : base;
}

function groupKind(lines: LedgerRow[]): LedgerGroupKind {
  if (lines.some((l) => l.entryType === 'refund_reversal')) return 'refund';
  if (lines.some((l) => l.entryType === 'payout')) return 'payout';
  if (lines.some((l) => l.entryType === 'adjustment')) return 'adjustment';
  if (lines.some((l) => l.entryType === 'sale_share' || l.entryType === 'payment_fee')) return 'sale';
  return 'other';
}

function groupLedger(rows: LedgerRow[], maxGroups = 200): LedgerGroup[] {
  const order: string[] = [];
  const map = new Map<string, LedgerRow[]>();
  for (const row of rows) {
    const key = row.groupId || row.id;
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(row);
  }

  return order.slice(0, maxGroups).map((groupId) => {
    const lines = map.get(groupId)!;
    const kind = groupKind(lines);
    const credits = lines.filter((l) => l.amount > 0);
    const debits = lines.filter((l) => l.amount < 0);
    const counterparty =
      kind === 'refund' ? 'خریدار (استرداد)' : kind === 'payout' ? 'حساب بانکی' : 'خریدار';

    const sources =
      debits.length > 0
        ? debits.map((l) => accountLabel(l.accountType, l.accountId))
        : [counterparty];
    const destinations =
      credits.length > 0
        ? credits.map((l) => accountLabel(l.accountType, l.accountId))
        : [counterparty];

    return {
      groupId,
      kind,
      createdAt: lines[0]?.createdAt ?? '',
      purchaseId: lines.find((l) => l.purchaseId)?.purchaseId ?? null,
      editionId: lines.find((l) => l.editionId)?.editionId ?? null,
      description: lines.find((l) => l.description)?.description ?? null,
      lines,
      grossAbs: lines.reduce((a, l) => a + Math.abs(l.amount), 0),
      sources: [...new Set(sources)],
      destinations: [...new Set(destinations)],
    };
  });
}

function MoneyTone({ amount, className }: { amount: number; className?: string }) {
  const credit = amount >= 0;
  return (
    <span
      className={cn(
        't-body-strong tabular-nums',
        credit ? 'text-published' : 'text-unavailable',
        className,
      )}
    >
      {toman(Math.abs(amount))}
    </span>
  );
}

function LedgerGroupList({ rows }: { rows: LedgerRow[] }) {
  const groups = useMemo(() => groupLedger(rows), [rows]);
  if (!groups.length) {
    return <AdminCard className="p-6 t-body text-ink-3">هنوز سندی در دفترکل نیست.</AdminCard>;
  }
  return (
    <div className="flex flex-col gap-3">
      <p className="t-caption text-ink-3">{num(groups.length)} تراکنش اخیر</p>
      {groups.map((g) => (
        <LedgerGroupCard key={g.groupId} group={g} />
      ))}
    </div>
  );
}

function LedgerGroupCard({ group }: { group: LedgerGroup }) {
  const [open, setOpen] = useState(false);
  const kindLabel = labelOf(LEDGER_GROUP_KIND_LABEL, group.kind);

  return (
    <AdminCard className="overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full flex-col gap-3 p-5 text-start hover:bg-paper/60"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge label={kindLabel} />
              <span className="t-caption text-ink-3">{faDate(group.createdAt)}</span>
              <span className="t-caption text-ink-3">{num(group.lines.length)} ردیف</span>
            </div>
            <MoneyTone amount={group.kind === 'refund' || group.kind === 'payout' ? -group.grossAbs : group.grossAbs} />
            {(group.purchaseId || group.editionId) && (
              <div className="flex flex-wrap gap-x-4 gap-y-1 t-caption text-ink-3" dir="ltr">
                {group.purchaseId && <span>purchase {group.purchaseId.slice(0, 8)}</span>}
                {group.editionId && <span>edition {group.editionId.slice(0, 8)}</span>}
              </div>
            )}
          </div>
          <ChevronDown
            size={18}
            className={cn('mt-1 shrink-0 text-ink-3 transition-transform', open && 'rotate-180')}
          />
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-[10px] bg-paper px-3 py-2">
            <div className="t-caption text-ink-3">مبدأ</div>
            <div className="mt-1 flex flex-col gap-0.5">
              {group.sources.map((s) => (
                <span key={`from-${s}`} className="t-caption-strong text-ink">
                  {s}
                </span>
              ))}
            </div>
          </div>
          <div className="rounded-[10px] bg-paper px-3 py-2">
            <div className="t-caption text-ink-3">مقصد</div>
            <div className="mt-1 flex flex-col gap-0.5">
              {group.destinations.map((s) => (
                <span key={`to-${s}`} className="t-caption-strong text-ink">
                  {s}
                </span>
              ))}
            </div>
          </div>
        </div>
      </button>

      {open && (
        <div className="border-t border-line bg-paper/40 px-5 py-4">
          <div className="flex flex-col gap-2">
            {group.lines.map((line) => {
              const isCredit = line.amount >= 0;
              return (
                <div
                  key={line.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-line bg-surface px-3 py-2.5"
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="t-caption-strong text-ink">
                      {accountLabel(line.accountType, line.accountId)}
                    </span>
                    <span className="t-caption text-ink-3">
                      {labelOf(LEDGER_ENTRY_TYPE_LABEL, line.entryType)}
                      {' · '}
                      {isCredit ? 'مقصد (بستانکار)' : 'مبدأ (بدهکار)'}
                    </span>
                  </div>
                  <MoneyTone amount={line.amount} />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </AdminCard>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <FinanceAdmin />
    </Suspense>
  );
}
