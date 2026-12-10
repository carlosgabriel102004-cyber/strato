import React, { useMemo, useState } from 'react';
import { X, CreditCard } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell, LabelList } from 'recharts';
import { CreditCardSheet, Transaction } from '../types';
import { formatCurrency } from '../utils/formatters';
import { useCdi } from '../lib/useCdi';
import { buildInstallmentPlan, installmentsOf } from '../lib/installments';
import { CustomSelect } from './CustomSelect';

interface Props {
  transaction: Transaction;
  transactions: Transaction[];
  creditCards: CreditCardSheet[];
  accounts: { name: string; archived?: boolean }[];
  onClose: () => void;
}

const pctOf = (name: string) => {
  const m = name.match(/\((\d+(?:[.,]\d+)?)%\)\s*$/);
  return m ? parseFloat(m[1].replace(',', '.')) : 0;
};
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmtDate = (iso: string) => iso.split('-').reverse().join('/');
const fmtMonth = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }).replace('.', '');

interface TimelinePoint {
  key: string;
  kind: 'compra' | 'paga' | 'futura';
  base: number;
  value: number;
  top: string; // rótulo em cima da barra
  date: string; // AAAA-MM-DD
  label: string; // "Compra" ou "1/12"
  amount: number;
  gain: number;
  yieldConta: number;
  cashback: number;
  days: number;
  remainingAfter: number;
}

const compact = (v: number) =>
  v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : formatCurrency(v);

const TopLabel = ({ x, y, width, index, data }: any) => {
  const d: TimelinePoint | undefined = data?.[index];
  if (!d) return null;
  const cx = x + width / 2;
  return (
    <text x={cx} y={y - 8} textAnchor="middle" fontSize={d.kind === 'compra' ? 13 : 11} fontWeight={700} fill={d.kind === 'futura' ? '#11310C99' : '#11310C'}>
      {d.top}
    </text>
  );
};

const TimelineTick = ({ x, y, payload, data }: any) => {
  const d: TimelinePoint | undefined = data?.find((p: TimelinePoint) => p.key === payload.value);
  if (!d) return null;
  const when = d.kind === 'compra'
    ? fmtDate(d.date).slice(0, 5)
    : new Date(`${d.date}T12:00:00`).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') + '/' + d.date.slice(2, 4);
  return (
    <g transform={`translate(${x},${y + 6})`}>
      <text textAnchor="middle" fontSize={11} fontWeight={600} fill="#11310C" dy={8}>{d.label}</text>
      <text textAnchor="middle" fontSize={10} fill="#11310C99" dy={22}>{when}</text>
    </g>
  );
};

const TimelineTooltip = ({ active, payload }: any) => {
  const d: TimelinePoint | undefined = active && payload?.[0]?.payload;
  if (!d) return null;
  return (
    <div className="liquid-glass-tooltip p-3 rounded-xl text-[#FAFBF6] text-xs space-y-1 min-w-[210px]">
      <p className="font-bold text-[#C4C240]">{d.kind === 'compra' ? `Compra · ${fmtDate(d.date)}` : `Parcela ${d.label} · ${fmtDate(d.date)}`}</p>
      {d.kind === 'compra' ? (
        <p className="text-white/80">{formatCurrency(d.amount)} ficam na caixinha rendendo</p>
      ) : (
        <>
          <p className="flex justify-between gap-3"><span className="text-white/75">Parcela</span><span>{formatCurrency(d.amount)}</span></p>
          <p className="flex justify-between gap-3"><span className="text-white/75">Rendeu ({d.days} dias)</span><span>+{formatCurrency(d.yieldConta)}</span></p>
          {d.cashback > 0 && <p className="flex justify-between gap-3"><span className="text-white/75">Cashback</span><span>+{formatCurrency(d.cashback)}</span></p>}
          <p className="flex justify-between gap-3 border-t border-white/15 pt-1"><span className="text-white/75">Ainda rendendo depois</span><span>{formatCurrency(d.remainingAfter)}</span></p>
          {d.kind === 'futura' && <p className="text-[10px] text-white/60">previsão com o CDI de hoje</p>}
        </>
      )}
    </div>
  );
};

/** Caixinha onde o dinheiro do cartão fica rendendo: a do mesmo banco e PF/PJ do cartão, com maior % do CDI. */
const defaultAccountFor = (card: string, accounts: { name: string }[]) => {
  const c = norm(card);
  const bank = ['picpay', 'nubank', 'mercado pago', 'nu '].find((b) => c.includes(b.trim())) || '';
  const scope = /\bpj\b/.test(c) ? 'pj' : /\bpf\b|epic/.test(c) ? 'pf' : '';
  const candidates = accounts
    .filter((a) => pctOf(a.name) > 0)
    .map((a) => ({ a, n: norm(a.name) }))
    .filter(({ n }) => (!bank || n.includes(bank === 'nubank' ? 'nu' : bank)) && (!scope || new RegExp(`\\b${scope}\\b`).test(n)));
  candidates.sort((x, y) => pctOf(y.a.name) - pctOf(x.a.name));
  return candidates[0]?.a.name || accounts.find((a) => pctOf(a.name) > 0)?.name || '';
};

export const InstallmentDetail: React.FC<Props> = ({ transaction, transactions, creditCards, accounts, onClose }) => {
  const { cdi } = useCdi();
  const parcels = useMemo(() => installmentsOf(transaction, transactions), [transaction, transactions]);
  const card = creditCards.find((c) => c.name === transaction.paymentMethod);
  const yieldAccounts = accounts.filter((a) => !a.archived && pctOf(a.name) > 0);
  const [accountName, setAccountName] = useState(() => defaultAccountFor(transaction.paymentMethod || '', yieldAccounts));
  const todayIso = new Date().toLocaleDateString('sv-SE');

  const plan = useMemo(
    () => (cdi ? buildInstallmentPlan(parcels, cdi, { name: accountName, pct: pctOf(accountName) }, card?.cashbackPct || 0, todayIso) : null),
    [cdi, parcels, accountName, card, todayIso]
  );
  const paidCount = plan?.rows.filter((r) => r.paid).length || 0;
  const chartData: TimelinePoint[] = useMemo(() => {
    if (!plan) return [];
    const start: TimelinePoint = {
      key: 'compra', kind: 'compra', base: 0, value: plan.amount, top: compact(plan.amount), date: plan.purchaseDate,
      label: 'Compra', amount: plan.amount, gain: 0, yieldConta: 0, cashback: 0, days: 0, remainingAfter: plan.amount,
    };
    return [start, ...plan.rows.map((r) => ({
      key: `p${r.n}`, kind: (r.paid ? 'paga' : 'futura') as TimelinePoint['kind'], base: r.remainingAfter, value: r.amount,
      top: `+${formatCurrency(r.yieldConta + r.cashback).replace(/\s/g, ' ')}`, date: r.dueDate, label: `${r.n}/${r.total}`,
      amount: r.amount, gain: r.yieldConta + r.cashback, yieldConta: r.yieldConta, cashback: r.cashback, days: r.daysInvested, remainingAfter: r.remainingAfter,
    }))];
  }, [plan]);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 glass-overlay" onClick={onClose}>
      <div
        className="relative w-full max-w-5xl max-h-[90vh] overflow-y-auto glass-panel rounded-2xl p-6 sm:p-7 animate-in fade-in zoom-in duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 pb-4 mb-5 border-b border-[#11310C]/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-2xl bg-[#11310C] flex items-center justify-center text-[#C4C240]">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-[#11310C] leading-tight truncate capitalize">{plan?.base || transaction.description}</h3>
              <p className="text-xs text-[#11310C]/60">
                {transaction.paymentMethod} · compra em {plan ? fmtDate(plan.purchaseDate) : '—'} ·{' '}
                {plan ? `${plan.rows.length}x de ${formatCurrency(plan.rows[0].amount)}` : ''}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 text-[#11310C]/60 hover:text-[#11310C] cursor-pointer" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!plan ? (
          <p className="text-sm text-[#11310C]/60 py-10 text-center">Carregando o CDI…</p>
        ) : (
          <div className="space-y-6">
            {/* Resumo */}
            <div className="grid grid-cols-2 sm:grid-cols-4 rounded-2xl border border-[#11310C]/10 bg-white/55 overflow-hidden divide-x divide-y sm:divide-y-0 divide-[#11310C]/10">
              <div className="p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#11310C]/55">Valor da compra</p>
                <p className="font-serif text-xl font-semibold text-[#11310C] mt-1">{formatCurrency(plan.amount)}</p>
                <p className="text-[11px] text-[#11310C]/55">{paidCount} de {plan.rows.length} pagas</p>
              </div>
              <div className="p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#11310C]/55">Rendeu por parcelar</p>
                <p className="font-serif text-xl font-semibold text-[#11310C] mt-1">{formatCurrency(plan.yieldTotal)}</p>
                <p className="text-[11px] text-[#11310C]/55">{formatCurrency(plan.yieldToDate)} até hoje</p>
              </div>
              <div className="p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#11310C]/55">Cashback das faturas</p>
                <p className="font-serif text-xl font-semibold text-[#11310C] mt-1">{formatCurrency(plan.cashbackTotal)}</p>
                <p className="text-[11px] text-[#11310C]/55">{card?.cashbackPct ? `${String(card.cashbackPct).replace('.', ',')}% por fatura` : 'sem cashback'}</p>
              </div>
              <div className="p-4 bg-[#11310C] text-[#FAFBF6]">
                <p className="text-[10px] uppercase tracking-wider text-[#C4C240]">Ganho total</p>
                <p className="font-serif text-xl font-semibold mt-1">{formatCurrency(plan.gainTotal)}</p>
                <p className="text-[11px] text-white/70">= {plan.gainPct.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% de desconto</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#11310C]/70">
              <span>Dinheiro rendendo até cada vencimento em:</span>
              <CustomSelect value={accountName} onChange={setAccountName} options={yieldAccounts.map((a) => a.name)} buttonClassName="h-8 text-xs" />
            </div>

            {/* Linha do tempo em cascata: a compra cheia e cada parcela descendo até zerar */}
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 34, right: 4, left: 4, bottom: 0 }} barCategoryGap="18%">
                  <defs>
                    <pattern id="parcelaFutura" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width="6" height="6" fill="#11310C" fillOpacity={0.06} />
                      <line x1="0" y1="0" x2="0" y2="6" stroke="#11310C" strokeOpacity={0.35} strokeWidth={2} />
                    </pattern>
                  </defs>
                  <XAxis dataKey="key" axisLine={{ stroke: '#11310C', strokeOpacity: 0.15 }} tickLine={false} interval={0} height={44} tick={<TimelineTick data={chartData} />} />
                  <YAxis hide domain={[0, plan.amount * 1.02]} />
                  <Tooltip cursor={{ fill: '#11310C', fillOpacity: 0.04 }} content={<TimelineTooltip />} />
                  <Bar dataKey="base" stackId="w" fill="transparent" isAnimationActive={false} />
                  <Bar dataKey="value" stackId="w" radius={[6, 6, 6, 6]} isAnimationActive={false}>
                    {chartData.map((d) => (
                      <Cell
                        key={d.key}
                        fill={d.kind === 'compra' ? '#C4C240' : d.kind === 'paga' ? '#11310C' : 'url(#parcelaFutura)'}
                        stroke={d.kind === 'futura' ? '#11310C' : undefined}
                        strokeOpacity={0.35}
                        strokeDasharray={d.kind === 'futura' ? '3 3' : undefined}
                      />
                    ))}
                    <LabelList dataKey="top" position="top" content={<TopLabel data={chartData} />} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#11310C]/60 border-t border-[#11310C]/10 pt-3">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#C4C240]" /> compra</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#11310C]" /> parcela paga</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm border border-dashed border-[#11310C]/50" /> parcela futura</span>
              <span>em cima: rendimento + cashback de cada parcela</span>
              <span className="sm:ml-auto">
                Comparado a pagar tudo à vista em {fmtDate(plan.purchaseDate)}. CDI real até hoje; depois, a taxa atual.
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
