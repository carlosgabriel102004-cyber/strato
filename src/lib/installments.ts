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
  gainPct: number; // economia total / valor da compra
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

export type TimelineKind = 'compra' | 'rendimento' | 'parcela' | 'cashback' | 'sobra';

export interface TimelineStep {
  key: string;
  kind: TimelineKind;
  date: string; // AAAA-MM-DD (rendimento: último dia do período)
  from?: string; // rendimento: primeiro dia do período
  label: string; // "1/12" etc.
  delta: number; // + entra / - sai do cofrinho
  balanceBefore: number;
  balanceAfter: number;
  future: boolean; // depois de hoje (previsão)
}

export interface InstallmentTimeline {
  steps: TimelineStep[];
  yieldTotal: number;
  yieldToDate: number;
  cashbackTotal: number;
  cashbackToDate: number;
  finalBalance: number; // o que sobra no cofrinho depois da última parcela = quanto economizou
}

/**
 * O saldo que ficou no cofrinho por causa da compra: começa no valor total, rende até a véspera
 * de cada vencimento, sai a parcela, entra o cashback da fatura, e assim até a última.
 * O que sobra no fim é quanto se economizou parcelando em vez de pagar à vista.
 */
export function buildInstallmentTimeline(
  parcels: Transaction[],
  cdi: CdiData,
  account: { name: string; pct: number },
  cashbackPct: number,
  todayIso: string
): InstallmentTimeline | null {
  if (!parcels.length) return null;
  const purchaseDate = parcels[0].date.slice(0, 10);
  const amount = parcels.reduce((s, t) => s + t.amount, 0);
  const bank = bankOf(account.name);
  const steps: TimelineStep[] = [];
  let balance = amount;
  steps.push({ key: 'compra', kind: 'compra', date: purchaseDate, label: 'Compra', delta: amount, balanceBefore: 0, balanceAfter: amount, future: false });
  let periodStart = purchaseDate;
  let yieldTotal = 0;
  let yieldToDate = 0;
  let cashbackTotal = 0;
  let cashbackToDate = 0;
  for (const t of parcels) {
    const i = installmentInfo(t.description)!;
    const due = (t.effectiveExpenseDate || t.date).slice(0, 10);
    const ir = irRateFor(Math.max(0, daysBetween(purchaseDate, due)));
    const toConta = contaFactor(bank, ir);
    const y = balance * (growth(cdi, account.pct, periodStart, due) - 1) * toConta;
    if (due <= todayIso) yieldToDate += y;
    else if (periodStart <= todayIso) yieldToDate += balance * (growth(cdi, account.pct, periodStart, addDays(todayIso, 1)) - 1) * toConta;
    yieldTotal += y;
    steps.push({ key: `r${i.n}`, kind: 'rendimento', date: addDays(due, -1), from: periodStart, label: `${i.n}/${i.total}`, delta: y, balanceBefore: balance, balanceAfter: balance + y, future: due > todayIso });
    balance += y;
    steps.push({ key: `p${i.n}`, kind: 'parcela', date: due, label: `${i.n}/${i.total}`, delta: -t.amount, balanceBefore: balance, balanceAfter: balance - t.amount, future: due > todayIso });
    balance -= t.amount;
    const cb = (t.amount * cashbackPct) / 100;
    if (cb > 0) {
      steps.push({ key: `c${i.n}`, kind: 'cashback', date: due, label: `${i.n}/${i.total}`, delta: cb, balanceBefore: balance, balanceAfter: balance + cb, future: due > todayIso });
      balance += cb;
      cashbackTotal += cb;
      if (due <= todayIso) cashbackToDate += cb;
    }
    periodStart = due;
  }
  const last = steps[steps.length - 1];
  steps.push({ key: 'sobra', kind: 'sobra', date: last.date, label: 'Sobrou', delta: balance, balanceBefore: 0, balanceAfter: balance, future: last.future });
  return { steps, yieldTotal, yieldToDate, cashbackTotal, cashbackToDate, finalBalance: balance };
}
