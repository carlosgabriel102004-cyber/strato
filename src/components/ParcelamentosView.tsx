import React, { useMemo, useState } from 'react';
import { CreditCardSheet, Transaction } from '../types';
import { formatCurrency } from '../utils/formatters';
import { installmentInfo, installmentsOf } from '../lib/installments';
import { InstallmentEstimate } from './InstallmentEstimate';

interface Props {
  transactions: Transaction[];
  creditCards: CreditCardSheet[];
  balanceAccounts: { name: string; archived?: boolean }[];
}

interface Purchase {
  key: string;
  first: Transaction;
  name: string;
  card: string;
  total: number;
  count: number;
  paid: number;
  purchaseDate: string;
  lastDue: string;
}

const fmtDate = (iso: string) => iso.split('-').reverse().join('/');

/** Página só de estimativa: escolhe uma compra parcelada no cartão e vê quanto rendeu parcelar. */
export const ParcelamentosView: React.FC<Props> = ({ transactions, creditCards, balanceAccounts }) => {
  const todayIso = new Date().toLocaleDateString('sv-SE');

  const purchases: Purchase[] = useMemo(() => {
    const seen = new Map<string, Purchase>();
    for (const tx of transactions) {
      if (tx.type !== 'expense') continue;
      const info = installmentInfo(tx.description);
      if (!info) continue;
      const key = `${info.base.toLowerCase()}|${info.total}|${tx.paymentMethod || ''}`;
      if (seen.has(key)) continue;
      const parcels = installmentsOf(tx, transactions);
      if (!parcels.length) continue;
      const dues = parcels.map((t) => (t.effectiveExpenseDate || t.date).slice(0, 10));
      seen.set(key, {
        key,
        first: parcels[0],
        name: info.base,
        card: tx.paymentMethod || '',
        total: parcels.reduce((s, t) => s + t.amount, 0),
        count: parcels.length,
        paid: dues.filter((d) => d <= todayIso).length,
        purchaseDate: parcels[0].date.slice(0, 10),
        lastDue: dues[dues.length - 1],
      });
    }
    // Em andamento primeiro (mais caras antes), depois as já quitadas.
    return [...seen.values()].sort((a, b) => {
      const aDone = a.paid >= a.count;
      const bDone = b.paid >= b.count;
      if (aDone !== bDone) return aDone ? 1 : -1;
      return b.total - a.total;
    });
  }, [transactions, todayIso]);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = purchases.find((p) => p.key === selectedKey) || purchases[0];

  return (
    <div className="w-full max-w-7xl mx-auto px-4 lg:px-8 space-y-6 pb-12">
      <div>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-fg tracking-tight">
          Parcelamentos
        </h1>
        <p className="text-sm text-fg-2 mt-1">
          Estimativa de quanto rendeu parcelar no cartão em vez de pagar à vista: o dinheiro fica no cofrinho até cada fatura. Só para consulta, não muda nenhum número do app.
        </p>
      </div>

      {purchases.length === 0 ? (
        <p className="text-sm text-fg-3 py-10 text-center">Nenhuma compra parcelada no extrato ainda.</p>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {purchases.map((p) => {
              const active = p.key === selected?.key;
              const done = p.paid >= p.count;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setSelectedKey(p.key)}
                  aria-pressed={active}
                  className={`shrink-0 text-left rounded-xl border px-3.5 py-2.5 min-w-[190px] cursor-pointer transition-colors ${
                    active ? 'bg-brand border-brand text-brand-fg' : 'bg-surface border-line text-fg hover:border-line-strong'
                  }`}
                >
                  <span className="block text-[13px] font-semibold capitalize truncate max-w-[220px]">{p.name}</span>
                  <span className={`block text-[11px] ${active ? 'text-white/70' : 'text-fg-3'}`}>
                    {p.count}x de {formatCurrency(p.first.amount)} · {p.card.replace(/^Cartão\s+/i, '')}
                  </span>
                  <span className="mt-1.5 flex items-center gap-2">
                    <span className={`h-1 flex-1 rounded-full overflow-hidden ${active ? 'bg-white/20' : 'bg-surface-3'}`}>
                      <span className={`block h-full rounded-full ${active ? 'bg-accent' : 'bg-brand'}`} style={{ width: `${(p.paid / p.count) * 100}%` }} />
                    </span>
                    <span className={`text-[10px] tabular-nums ${active ? 'text-white/70' : 'text-fg-3'}`}>
                      {done ? `quitada em ${fmtDate(p.lastDue).slice(3)}` : `${p.paid}/${p.count}`}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {selected && (
            <InstallmentEstimate
              key={selected.key}
              transaction={selected.first}
              transactions={transactions}
              creditCards={creditCards}
              accounts={balanceAccounts}
            />
          )}
        </>
      )}
    </div>
  );
};
