// Compra parcelada no cartão: quanto rendeu deixar o dinheiro na caixinha em vez de pagar à vista.
// Cada parcela fica rendendo do dia da compra até o vencimento da fatura em que é paga.
// Dias sem CDI publicado (futuro) usam a última taxa conhecida.

import { CdiData, isBusinessDay, irRateFor, daysBetween, contaFactor, bankOf } from './cdiYield';
import { Transaction } from '../types';

const INSTALLMENT_RE = /^(.*?)\s*\(?(\d+)\/(\d+)\)?$/;

export const installmentInfo = (description: string) => {
  const m = (description || '').trim().match(INSTALLMENT_RE);
  if (!m) return null;
  const n = parseInt(m[2], 10);
  const total = parseInt(m[3], 10);
  if (!(total > 1) || !(n >= 1) || n > total) return null;
  return { base: m[1].trim(), n, total };
};

/** Todas as parcelas da mesma compra (mesmo nome-base e mesmo cartão), em ordem. */
export const installmentsOf = (tx: Transaction, all: Transaction[]) => {
  const info = installmentInfo(tx.description);
  if (!info) return [];
  const key = info.base.toLowerCase();
  return all
    .filter((t) => {
      const i = installmentInfo(t.description);
      return t.type === 'expense' && i && i.base.toLowerCase() === key && i.total === info.total && (t.paymentMethod || '') === (tx.paymentMethod || '');
    })
    .sort((a, b) => installmentInfo(a.description)!.n - installmentInfo(b.description)!.n);
};

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Fator de rendimento entre duas datas (a partir de `from`, até a véspera de `to`). */
const growth = (cdi: CdiData, pct: number, from: string, to: string) => {
  const last = cdi.daily[cdi.daily.length - 1];
  let f = 1;
  for (const d of cdi.daily) if (d.date >= from && d.date < to) f *= 1 + (d.rate / 100) * (pct / 100);
  for (let day = addDays(last.date, 1); day < to; day = addDays(day, 1)) {
    if (day >= from && isBusinessDay(day)) f *= 1 + (last.rate / 100) * (pct / 100);
  }
  return f;
};

export interface InstallmentRow {
  n: number;
  total: number;
  amount: number;
  dueDate: string; // pagamento da fatura (AAAA-MM-DD)
  paid: boolean;
  daysInvested: number;
  yieldGross: number; // quanto essa parcela rendeu até ser paga
  yieldConta: number; // como cai na conta (líquido no PicPay/Mercado Pago)
  cashback: number;
  remainingAfter: number; // quanto ainda fica rendendo depois desse pagamento
}

export interface InstallmentPlan {
  base: string;
  card: string;
  purchaseDate: string;
  amount: number; // total da compra
  rows: InstallmentRow[];
  yieldToDate: number;
  yieldTotal: number;
  cashbackToDate: number;
  cashbackTotal: number;
  gainTotal: number;
  gainPct: number; // ganho total / valor da compra
}

export function buildInstallmentPlan(
  parcels: Transaction[],
  cdi: CdiData,
  account: { name: string; pct: number },
  cashbackPct: number,
  todayIso: string
): InstallmentPlan | null {
  if (!parcels.length) return null;
  const first = parcels[0];
  const info = installmentInfo(first.description)!;
  const purchaseDate = first.date.slice(0, 10); // a 1ª parcela leva a data da compra
  const amount = parcels.reduce((s, t) => s + t.amount, 0);
  const bank = bankOf(account.name);
  let remaining = amount;
  const rows: InstallmentRow[] = parcels.map((t) => {
    const i = installmentInfo(t.description)!;
    const dueDate = (t.effectiveExpenseDate || t.date).slice(0, 10);
    const f = growth(cdi, account.pct, purchaseDate, dueDate);
    const yieldGross = t.amount * (f - 1);
    const days = Math.max(0, daysBetween(purchaseDate, dueDate));
    const yieldConta = yieldGross * contaFactor(bank, irRateFor(days));
    remaining -= t.amount;
    return {
      n: i.n,
      total: i.total,
      amount: t.amount,
      dueDate,
      paid: dueDate <= todayIso,
      daysInvested: days,
      yieldGross,
      yieldConta,
      cashback: (t.amount * cashbackPct) / 100,
      remainingAfter: Math.max(0, remaining),
    };
  });
  const sum = (pick: (r: InstallmentRow) => number, onlyPaid = false) =>
    rows.filter((r) => !onlyPaid || r.paid).reduce((s, r) => s + pick(r), 0);
  const yieldTotal = sum((r) => r.yieldConta);
  const cashbackTotal = sum((r) => r.cashback);
  return {
    base: info.base,
    card: first.paymentMethod || '',
    purchaseDate,
    amount,
    rows,
    yieldToDate: sum((r) => r.yieldConta, true),
    yieldTotal,
    cashbackToDate: sum((r) => r.cashback, true),
    cashbackTotal,
    gainTotal: yieldTotal + cashbackTotal,
    gainPct: amount > 0 ? ((yieldTotal + cashbackTotal) / amount) * 100 : 0,
  };
}
