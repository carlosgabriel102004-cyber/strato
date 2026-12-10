import React, { useMemo, useState } from 'react';
import { X, CreditCard } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from 'recharts';
import { CreditCardSheet, Transaction } from '../types';
import { formatCurrency } from '../utils/formatters';
import { useCdi } from '../lib/useCdi';
import { buildInstallmentTimeline, installmentInfo, installmentsOf, TimelineStep } from '../lib/installments';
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
const ddmm = (iso: string) => fmtDate(iso).slice(0, 5);
const num = (v: number) => Math.abs(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const COLOR: Record<TimelineStep['kind'], string> = {
  compra: '#C4C240',
  rendimento: '#54A6C9',
  parcela: '#E13513',
  cashback: '#C4C240',
  sobra: '#11310C',
};

// Geometria fixa do gráfico, para desenhar as linhas que ligam uma barra à outra.
const CHART_H = 340;
const MARGIN_TOP = 36;
const AXIS_H = 52;
const PLOT_H = CHART_H - MARGIN_TOP - AXIS_H;
const GAP = 0.14; // barCategoryGap: espaço de cada lado da barra, em fração da faixa

interface Point extends TimelineStep {
  base: number;
  value: number;
}

/** Caixinha onde o dinheiro do cartão fica rendendo: a do mesmo banco e PF/PJ do cartão, com maior % do CDI. */
const defaultAccountFor = (card: string, accounts: { name: string }[]) => {
  const c = norm(card);
  const bank = ['picpay', 'nubank', 'mercado pago'].find((b) => c.includes(b)) || '';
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
  const info = installmentInfo(transaction.description);
  const card = creditCards.find((c) => c.name === transaction.paymentMethod);
  const yieldAccounts = accounts.filter((a) => !a.archived && pctOf(a.name) > 0);
  const [accountName, setAccountName] = useState(() => defaultAccountFor(transaction.paymentMethod || '', yieldAccounts));
  const todayIso = new Date().toLocaleDateString('sv-SE');

  const tl = useMemo(
    () => (cdi ? buildInstallmentTimeline(parcels, cdi, { name: accountName, pct: pctOf(accountName) }, card?.cashbackPct || 0, todayIso) : null),
    [cdi, parcels, accountName, card, todayIso]
  );
  const amount = parcels.reduce((s, t) => s + t.amount, 0);
  const purchaseDate = parcels[0]?.date.slice(0, 10) || transaction.date;
  const paidCount = parcels.filter((t) => (t.effectiveExpenseDate || t.date).slice(0, 10) <= todayIso).length;

  const data: Point[] = useMemo(
    () =>
      (tl?.steps || []).map((s) => ({
        ...s,
        base: s.kind === 'compra' || s.kind === 'sobra' ? 0 : Math.min(s.balanceBefore, s.balanceAfter),
        value: s.kind === 'compra' || s.kind === 'sobra' ? s.balanceAfter : Math.abs(s.delta),
      })),
    [tl]
  );
  const yMax = Math.max(1, ...data.map((d) => d.balanceAfter)) * 1.04;
  const yOf = (level: number) => MARGIN_TOP + (1 - level / yMax) * PLOT_H;

  // Barra com rótulo em cima e a linha tracejada até a próxima barra, no nível do saldo depois do passo.
  const StepShape = (props: any) => {
    const { x, width, index } = props;
    const d: Point = data[index];
    if (!d) return null;
    const top = yOf(d.base + d.value);
    const bottom = yOf(d.base);
    const h = Math.max(2, bottom - top);
    const y = d.kind === 'rendimento' || d.kind === 'cashback' ? bottom - h : top;
    const color = COLOR[d.kind];
    const future = d.future && d.kind !== 'compra';
    const next = data[index + 1];
    const levelY = yOf(d.balanceAfter);
    const gapPx = (width * 2 * GAP) / (1 - 2 * GAP); // até a borda da próxima barra
    const label =
      d.kind === 'compra' ? num(d.value) : d.kind === 'sobra' ? num(d.value) : `${d.delta >= 0 ? '+' : '−'}${num(d.delta)}`;
    return (
      <g>
        <rect
          x={x}
          y={y}
          width={width}
          height={h}
          rx={3}
          fill={future ? `url(#hatch-${d.kind})` : color}
          stroke={future ? color : 'none'}
          strokeDasharray={future ? '3 2' : undefined}
        />
        {next && next.kind !== 'sobra' && (
          <line x1={x + width} x2={x + width + gapPx} y1={levelY} y2={levelY} stroke="#11310C" strokeOpacity={0.35} strokeDasharray="3 3" />
        )}
        <text
          x={x + width / 2}
          y={Math.min(y, top) - 6}
          textAnchor="middle"
          fontSize={d.kind === 'compra' || d.kind === 'sobra' ? 11 : 10}
          fontWeight={700}
          fill={d.kind === 'parcela' ? '#E13513' : '#11310C'}
          fillOpacity={future ? 0.6 : 1}
        >
          {label}
        </text>
      </g>
    );
  };

  const Tick = ({ x, y, index }: any) => {
    const d = data[index];
    if (!d) return null;
    const line1 = d.kind === 'compra' ? 'Compra' : d.kind === 'sobra' ? 'Sobrou' : d.kind === 'rendimento' ? 'rende' : d.kind === 'parcela' ? d.label : 'cashb.';
    const line2 = d.kind === 'compra' ? ddmm(d.date) : d.kind === 'parcela' ? ddmm(d.date) : d.kind === 'sobra' ? 'ganho' : '';
    return (
      <g transform={`translate(${x},${y + 6})`}>
        <text textAnchor="middle" fontSize={d.kind === 'parcela' || d.kind === 'compra' || d.kind === 'sobra' ? 11 : 9.5} fontWeight={d.kind === 'parcela' || d.kind === 'compra' || d.kind === 'sobra' ? 700 : 500} fill="#11310C" fillOpacity={d.kind === 'rendimento' || d.kind === 'cashback' ? 0.6 : 1} dy={8}>
          {line1}
        </text>
        {line2 && (
          <text textAnchor="middle" fontSize={10} fill="#11310C" fillOpacity={0.6} dy={22}>
            {line2}
          </text>
        )}
      </g>
    );
  };

  const Tip = ({ active, payload }: any) => {
    const d: Point | undefined = active && payload?.[0]?.payload;
    if (!d) return null;
    const title =
      d.kind === 'compra'
        ? `Compra · ${fmtDate(d.date)}`
        : d.kind === 'rendimento'
        ? `Rendimento · ${ddmm(d.from || d.date)} a ${ddmm(d.date)}`
        : d.kind === 'parcela'
        ? `Parcela ${d.label} · ${fmtDate(d.date)}`
        : d.kind === 'cashback'
        ? `Cashback da fatura · ${fmtDate(d.date)}`
        : 'O que sobrou no fim';
    const text =
      d.kind === 'compra'
        ? `${formatCurrency(d.value)} ficam no cofrinho rendendo`
        : d.kind === 'rendimento'
        ? `O saldo de ${formatCurrency(d.balanceBefore)} rendeu ${formatCurrency(d.delta)}`
        : d.kind === 'parcela'
        ? `Saiu ${formatCurrency(-d.delta)} do cofrinho para pagar a fatura`
        : d.kind === 'cashback'
        ? `${String(card?.cashbackPct || 0).replace('.', ',')}% da parcela volta: +${formatCurrency(d.delta)}`
        : `Depois da última parcela, sobram ${formatCurrency(d.value)}: é o que você ganhou por parcelar`;
    return (
      <div className="liquid-glass-tooltip p-3 rounded-xl text-[#FAFBF6] text-xs space-y-1 max-w-[260px]">
        <p className="font-bold text-[#C4C240]">{title}</p>
        <p className="text-white/85">{text}</p>
        {d.kind !== 'sobra' && <p className="text-white/60">Saldo depois: {formatCurrency(d.balanceAfter)}</p>}
        {d.future && <p className="text-[10px] text-white/55">previsão com o CDI de hoje</p>}
      </div>
    );
  };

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
              <h3 className="text-lg font-bold text-[#11310C] leading-tight truncate capitalize">{info?.base || transaction.description}</h3>
              <p className="text-xs text-[#11310C]/60">
                {transaction.paymentMethod} · compra em {fmtDate(purchaseDate)} · {parcels.length}x de {formatCurrency(parcels[0]?.amount || 0)}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 text-[#11310C]/60 hover:text-[#11310C] cursor-pointer" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!tl ? (
          <p className="text-sm text-[#11310C]/60 py-10 text-center">Carregando o CDI…</p>
        ) : (
          <div className="space-y-5">
            {/* Resumo */}
            <div className="grid grid-cols-2 sm:grid-cols-4 rounded-2xl border border-[#11310C]/10 bg-white/55 overflow-hidden divide-x divide-y sm:divide-y-0 divide-[#11310C]/10">
              <div className="p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#11310C]/55">Valor da compra</p>
                <p className="font-serif text-xl font-semibold text-[#11310C] mt-1">{formatCurrency(amount)}</p>
                <p className="text-[11px] text-[#11310C]/55">{paidCount} de {parcels.length} pagas</p>
              </div>
              <div className="p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#11310C]/55">Rendeu por parcelar</p>
                <p className="font-serif text-xl font-semibold text-[#11310C] mt-1">{formatCurrency(tl.yieldTotal)}</p>
                <p className="text-[11px] text-[#11310C]/55">{formatCurrency(tl.yieldToDate)} até hoje</p>
              </div>
              <div className="p-4">
                <p className="text-[10px] uppercase tracking-wider text-[#11310C]/55">Cashback das faturas</p>
                <p className="font-serif text-xl font-semibold text-[#11310C] mt-1">{formatCurrency(tl.cashbackTotal)}</p>
                <p className="text-[11px] text-[#11310C]/55">{card?.cashbackPct ? `${String(card.cashbackPct).replace('.', ',')}% por fatura · ${formatCurrency(tl.cashbackToDate)} até hoje` : 'sem cashback'}</p>
              </div>
              <div className="p-4 bg-[#11310C] text-[#FAFBF6]">
                <p className="text-[10px] uppercase tracking-wider text-[#C4C240]">Ganho total</p>
                <p className="font-serif text-xl font-semibold mt-1">{formatCurrency(tl.finalBalance)}</p>
                <p className="text-[11px] text-white/70">= {((tl.finalBalance / Math.max(1, amount)) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% de desconto</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#11310C]/70">
              <span>O saldo da compra no cofrinho, passo a passo:</span>
              <CustomSelect value={accountName} onChange={setAccountName} options={yieldAccounts.map((a) => a.name)} buttonClassName="h-8 text-xs" />
            </div>

            {/* Linha do tempo em cascata (rola para o lado) */}
            <div className="overflow-x-auto -mx-2 px-2 pb-1">
              <div style={{ minWidth: `${data.length * 46}px`, height: CHART_H }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data} margin={{ top: MARGIN_TOP, right: 4, left: 4, bottom: 0 }} barCategoryGap={`${GAP * 100}%`}>
                    <defs>
                      {(Object.keys(COLOR) as TimelineStep['kind'][]).map((k) => (
                        <pattern key={k} id={`hatch-${k}`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                          <rect width="5" height="5" fill={COLOR[k]} fillOpacity={0.12} />
                          <line x1="0" y1="0" x2="0" y2="5" stroke={COLOR[k]} strokeOpacity={0.6} strokeWidth={1.6} />
                        </pattern>
                      ))}
                    </defs>
                    <XAxis dataKey="key" axisLine={{ stroke: '#11310C', strokeOpacity: 0.15 }} tickLine={false} interval={0} height={AXIS_H} tick={<Tick />} />
                    <YAxis hide domain={[0, yMax]} />
                    <Tooltip cursor={{ fill: '#11310C', fillOpacity: 0.04 }} content={<Tip />} />
                    <Bar dataKey="value" isAnimationActive={false} shape={<StepShape />}>
                      {data.map((d) => (
                        <Cell key={d.key} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#11310C]/60 border-t border-[#11310C]/10 pt-3">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#C4C240]" /> compra / cashback</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#54A6C9]" /> rendimento</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#E13513]" /> parcela paga</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-[#11310C]" /> o que sobrou</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm border border-dashed border-[#11310C]/50" /> previsão</span>
              <span className="sm:ml-auto">Comparado a pagar tudo à vista em {fmtDate(purchaseDate)}. CDI real até hoje; depois, a taxa atual.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
