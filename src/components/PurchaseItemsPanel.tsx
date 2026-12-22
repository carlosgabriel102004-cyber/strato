import React, { useMemo, useState } from 'react';
import { X, Plus, Trash2, ListChecks } from 'lucide-react';
import { Transaction, TransactionItem } from '../types';
import { CustomSelect } from './CustomSelect';
import { EXPENSE_CATEGORIES } from '../lib/categories';
import { formatCurrency } from '../utils/formatters';

interface PurchaseItemsPanelProps {
  tx: Transaction;
  onClose: () => void;
  onSave: (items: TransactionItem[]) => Promise<void>;
}

interface Row {
  key: number;
  description: string;
  amount: string;
  category: string;
}

/** "12,50", "12.50" e "1.234,56" viram número. */
const parseMoney = (raw: string) => {
  const s = (raw || '').replace(/\s|R\$/g, '');
  if (!s) return 0;
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : 0;
};

const toInput = (n: number) => (n ? n.toFixed(2).replace('.', ',') : '');

const categoryOptions = EXPENSE_CATEGORIES;

/** Sub-aba de uma compra: separa o que foi cada coisa, com valor e categoria. */
export const PurchaseItemsPanel: React.FC<PurchaseItemsPanelProps> = ({ tx, onClose, onSave }) => {
  const total = Math.abs(tx.amount);
  const fallbackCategory = EXPENSE_CATEGORIES.includes(tx.category) ? tx.category : 'Outros';
  const [nextKey, setNextKey] = useState(1000);
  const [rows, setRows] = useState<Row[]>(() =>
    tx.items && tx.items.length > 0
      ? tx.items.map((it, i) => ({ key: i, description: it.description, amount: toInput(it.amount), category: it.category || fallbackCategory }))
      : [{ key: 0, description: '', amount: '', category: fallbackCategory }]
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sum = useMemo(() => rows.reduce((acc, r) => acc + parseMoney(r.amount), 0), [rows]);
  const remaining = Math.round((total - sum) * 100) / 100;
  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) {
      const v = parseMoney(r.amount);
      if (v > 0) m.set(r.category, (m.get(r.category) || 0) + v);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const update = (key: number, patch: Partial<Row>) => setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const remove = (key: number) => setRows((prev) => prev.filter((r) => r.key !== key));
  const add = () => {
    // O novo item já vem com o que falta para fechar o total.
    setRows((prev) => [...prev, { key: nextKey, description: '', amount: remaining > 0 ? toInput(remaining) : '', category: prev[prev.length - 1]?.category || fallbackCategory }]);
    setNextKey((k) => k + 1);
  };

  const filled = rows.filter((r) => r.description.trim() || parseMoney(r.amount) > 0);
  const overTotal = remaining < -0.004;
  const missingAmount = filled.some((r) => parseMoney(r.amount) <= 0);
  const hadItems = (tx.items?.length || 0) > 0;
  const canSave = !saving && !overTotal && !missingAmount && (filled.length > 0 || hadItems);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await onSave(
        filled.map((r) => ({ description: r.description.trim() || 'Item', amount: Math.round(parseMoney(r.amount) * 100) / 100, category: r.category }))
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Não foi possível salvar os itens.');
      setSaving(false);
    }
  };

  const dateBr = (tx.date || '').match(/^\d{4}-\d{2}-\d{2}/) ? tx.date.slice(0, 10).split('-').reverse().join('/') : tx.date;

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center sm:p-4 glass-overlay" onClick={onClose}>
      <div
        className="relative w-full max-w-xl glass-panel rounded-t-3xl sm:rounded-2xl p-5 sm:p-7 max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="flex items-start justify-between gap-3 pb-4 mb-4 border-b border-[#11310C]/10">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#11310C] flex items-center justify-center text-[#C4C240] shrink-0">
              <ListChecks className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#11310C]/60">
                Itens da <span className="font-serif italic normal-case text-[13px] text-[#C4C240]">compra</span>
              </p>
              <h3 className="text-base font-bold text-[#11310C] leading-tight truncate">{tx.description}</h3>
              <p className="text-[11px] text-[#11310C]/60 mt-0.5">
                {dateBr} · {tx.paymentMethod || 'PIX'} · <span className="font-bold text-[#11310C]">{formatCurrency(total)}</span>
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-black/5 text-[#11310C]/60 hover:text-[#11310C] cursor-pointer shrink-0" aria-label="Fechar">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Itens */}
        <div className="space-y-2.5">
          <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_170px_96px_32px] gap-2 px-1 text-[10px] font-bold uppercase tracking-wider text-[#11310C]/50">
            <span>O que foi</span>
            <span>Categoria</span>
            <span className="text-right">Valor</span>
            <span />
          </div>
          {rows.map((r, i) => (
            <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_96px_32px] sm:grid-cols-[minmax(0,1fr)_170px_96px_32px] gap-2 items-center p-2 sm:p-0 rounded-xl bg-[#11310C]/[0.03] sm:bg-transparent">
              <input
                type="text"
                value={r.description}
                autoFocus={i === rows.length - 1 && !r.description}
                onChange={(e) => update(r.key, { description: e.target.value })}
                placeholder={i === 0 ? 'Ex: Barbie para a Catarina' : 'Outro item'}
                className="col-span-3 sm:col-span-1 w-full px-3 py-2.5 rounded-xl glass-field text-xs font-medium text-[#11310C]"
              />
              <CustomSelect value={r.category} onChange={(v) => update(r.key, { category: v })} options={categoryOptions} className="w-full min-w-0" buttonClassName="w-full" />
              <input
                type="text"
                inputMode="decimal"
                value={r.amount}
                onChange={(e) => update(r.key, { amount: e.target.value })}
                placeholder="0,00"
                className="w-full px-3 py-2.5 rounded-xl glass-field text-xs font-bold text-[#11310C] text-right"
              />
              <button
                type="button"
                onClick={() => remove(r.key)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#11310C]/40 hover:text-[#E13513] hover:bg-[#E13513]/10 cursor-pointer"
                aria-label="Remover item"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={add}
            className="w-full py-2.5 rounded-xl border border-dashed border-[#11310C]/20 text-xs font-bold text-[#11310C]/70 hover:text-[#11310C] hover:border-[#11310C]/40 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Adicionar item
          </button>
        </div>

        {/* Conferência com o total */}
        <div className="mt-4 p-3.5 rounded-2xl bg-[#11310C]/[0.04] border border-[#11310C]/10 space-y-2">
          <div className="flex items-baseline justify-between text-xs">
            <span className="font-semibold text-[#11310C]/70">Soma dos itens</span>
            <span className="font-bold text-[#11310C]">
              {formatCurrency(sum)} <span className="font-medium text-[#11310C]/50">de {formatCurrency(total)}</span>
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#11310C]/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${overTotal ? 'bg-[#E13513]' : Math.abs(remaining) < 0.005 ? 'bg-emerald-600' : 'bg-[#C4C240]'}`}
              style={{ width: `${Math.min(100, total > 0 ? (sum / total) * 100 : 0)}%` }}
            />
          </div>
          <p className={`text-[11px] font-semibold ${overTotal ? 'text-[#E13513]' : Math.abs(remaining) < 0.005 ? 'text-emerald-700' : 'text-[#11310C]/60'}`}>
            {overTotal
              ? `Os itens passaram ${formatCurrency(-remaining)} do total da compra.`
              : Math.abs(remaining) < 0.005
              ? 'Bateu certinho com o total da compra.'
              : sum > 0
              ? `Faltam ${formatCurrency(remaining)}. O que sobrar fica como ${tx.category || 'sem categoria'}.`
              : 'Separe o que foi cada coisa da compra. O total do extrato não muda.'}
          </p>
          {byCategory.length > 1 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {byCategory.map(([cat, v]) => (
                <span key={cat} className="text-[10px] font-bold text-[#11310C] bg-[#C4C240]/25 px-2 py-0.5 rounded-full">
                  {cat} {formatCurrency(v)}
                </span>
              ))}
            </div>
          )}
        </div>

        {error && <p className="mt-3 text-[11px] font-semibold text-[#E13513]">{error}</p>}
        {missingAmount && <p className="mt-3 text-[11px] font-semibold text-[#E13513]">Coloque o valor de cada item.</p>}

        <div className="flex items-center gap-2 pt-4">
          <button type="button" onClick={onClose} className="flex-1 h-11 rounded-lg bg-[#11310C]/5 hover:bg-[#11310C]/10 font-semibold text-[13px] text-[#11310C] cursor-pointer">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="flex-1 h-11 rounded-lg bg-[#11310C] hover:bg-[#11310C]/90 disabled:opacity-40 disabled:cursor-not-allowed font-semibold text-[13px] text-[#FAFBF6] cursor-pointer"
          >
            {saving ? 'Salvando…' : 'Salvar itens'}
          </button>
        </div>
      </div>
    </div>
  );
};
