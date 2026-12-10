import React, { useMemo, useState } from 'react';
import { X, CreditCard, Check } from 'lucide-react';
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
  const maxYield = Math.max(1, ...(plan?.rows.map((r) => r.yieldConta + r.cashback) || [1]));

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 glass-overlay" onClick={onClose}>
      <div
        className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto glass-panel rounded-2xl p-6 sm:p-7 animate-in fade-in zoom-in duration-200"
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

            {/* Linha do tempo */}
            <ol className="relative">
              <li className="flex items-start gap-3 pb-4">
                <div className="flex flex-col items-center">
                  <span className="w-3 h-3 rounded-full bg-[#C4C240] ring-4 ring-[#C4C240]/20 mt-1" />
                  <span className="w-px flex-1 min-h-6 bg-[#11310C]/15" />
                </div>
                <div className="pb-1">
                  <p className="text-xs font-semibold text-[#11310C]">{fmtDate(plan.purchaseDate)} · Compra</p>
                  <p className="text-[11px] text-[#11310C]/60">{formatCurrency(plan.amount)} ficam na caixinha e começam a render</p>
                </div>
              </li>
              {plan.rows.map((r, idx) => {
                const isNext = !r.paid && (idx === 0 || plan.rows[idx - 1].paid);
                return (
                  <li key={r.n} className="flex items-start gap-3">
                    <div className="flex flex-col items-center self-stretch">
                      <span
                        className={`w-3 h-3 rounded-full mt-1.5 flex items-center justify-center ${
                          r.paid ? 'bg-[#11310C]' : isNext ? 'bg-white border-2 border-[#11310C]' : 'bg-white border border-[#11310C]/30'
                        }`}
                      >
                        {r.paid && <Check className="w-2 h-2 text-[#C4C240]" strokeWidth={4} />}
                      </span>
                      {idx < plan.rows.length - 1 && <span className={`w-px flex-1 ${r.paid ? 'bg-[#11310C]/40' : 'bg-[#11310C]/15'}`} />}
                    </div>
                    <div className={`flex-1 grid grid-cols-[1fr_auto] gap-x-3 pb-3 ${r.paid ? '' : 'opacity-70'}`}>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#11310C]">
                          {fmtDate(r.dueDate)} · Parcela {r.n}/{r.total}
                          {isNext && <span className="ml-1.5 text-[9px] font-bold uppercase tracking-wider text-[#11310C] bg-[#C4C240]/40 px-1.5 py-0.5 rounded">próxima</span>}
                        </p>
                        <p className="text-[11px] text-[#11310C]/60">
                          {formatCurrency(r.amount)} · rendeu {r.daysInvested} dias · ainda rendendo depois: {formatCurrency(r.remainingAfter)}
                        </p>
                        <div className="mt-1.5 h-1.5 rounded-full bg-[#11310C]/6 overflow-hidden flex" title="Rendimento + cashback desta parcela">
                          <span className="h-full bg-[#54A6C9]" style={{ width: `${(r.yieldConta / maxYield) * 100}%` }} />
                          <span className="h-full bg-[#C4C240]" style={{ width: `${(r.cashback / maxYield) * 100}%` }} />
                        </div>
                      </div>
                      <div className="text-right text-[11px] leading-5">
                        <p className="font-semibold text-[#11310C] tabular-nums">+{formatCurrency(r.yieldConta)}</p>
                        {r.cashback > 0 && <p className="text-[#11310C]/60 tabular-nums">+{formatCurrency(r.cashback)} cashback</p>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#11310C]/60 border-t border-[#11310C]/10 pt-3">
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#54A6C9]" /> rendimento</span>
              <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full bg-[#C4C240]" /> cashback</span>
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
