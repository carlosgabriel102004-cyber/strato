import React, { useState } from 'react';
import { X, CheckCircle2, ArrowUpRight, ArrowDownRight, FileSpreadsheet, Sparkles, Users, Plus } from 'lucide-react';
import { Transaction, TransactionType } from '../types';
import { CustomSelect } from './CustomSelect';
import { TRANSACTION_CATEGORIES } from '../lib/categories';

export interface SharedDebtInput {
  borrowerName: string;
  amount: number;
  description: string;
  /** Data da compra e forma de pagamento: dão o vencimento da fatura, quando cobrar a pessoa. */
  purchaseDate: string;
  paymentMethod: string;
  account?: string;
}

interface ManualRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddTransaction: (transaction: Omit<Transaction, 'id'> | Omit<Transaction, 'id'>[]) => Promise<void>;
  selectedMonth: string;
  accountOptions?: string[];
  paymentOptions?: string[];
  /** Conta de cada forma de pagamento já conhecida (ex.: Cartão Picpay PJ -> Picpay PJ). */
  accountByPayment?: Record<string, string>;
  /** Pessoas que já aparecem na aba Devedores. */
  debtorNames?: string[];
  /** Grava a parte de cada pessoa como dívida na aba Devedores. */
  onAddDebts?: (entries: SharedDebtInput[]) => Promise<void>;
}

const parseMoney = (raw: string) => {
  const s = (raw || '').replace(/\s|R\$/g, '');
  if (!s) return 0;
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return Number.isFinite(n) ? n : 0;
};
const toInput = (n: number) => (n > 0 ? n.toFixed(2).replace('.', ',') : '');
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** Mesma data N meses depois (dia 31 vira o último dia do mês). */
const addMonths = (iso: string, n: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  const target = new Date(y, m - 1 + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
};

export const ManualRegistrationModal: React.FC<ManualRegistrationModalProps> = ({
  isOpen,
  onClose,
  onAddTransaction,
  selectedMonth,
  accountOptions = [],
  paymentOptions = ['PIX'],
  accountByPayment = {},
  debtorNames = [],
  onAddDebts,
}) => {
  const [description, setDescription] = useState('');
  // 'cashback' é um tipo só da tela: salva como reembolso na categoria Cashback (abate o gasto).
  const [type, setTypeState] = useState<TransactionType | 'cashback'>('expense');
  const setType = (next: TransactionType | 'cashback') => {
    setTypeState(next);
    if (next === 'cashback') setCategory('Cashback');
    else if (category === 'Cashback') setCategory('Alimentação');
  };
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Alimentação');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [paymentMethod, setPaymentMethod] = useState('PIX');
  const [account, setAccount] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [installments, setInstallments] = useState('1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  // Pessoas que vão pagar parte da compra (viram dívida na aba Devedores)
  const [shares, setShares] = useState<{ key: number; name: string; amount: string }[]>([]);
  const [shareKey, setShareKey] = useState(1);

  // Parcelas só para saída no cartão
  const canSplit = type === 'expense' && /cart[aã]o/i.test(paymentMethod);
  const parcelCount = Math.max(1, Math.min(48, parseInt(installments, 10) || 1));
  const amountNumber = parseMoney(amount);
  // Cartão já usado antes: a conta sai do próprio cartão, sem perguntar.
  const derivedAccount = accountByPayment[paymentMethod];
  const showAccountField = !derivedAccount;
  const canShare = type === 'expense' && Boolean(onAddDebts);
  const sharesTotal = shares.reduce((acc, sh) => acc + parseMoney(sh.amount), 0);
  const sharesInvalid = canShare && shares.some((sh) => !sh.name.trim() || parseMoney(sh.amount) <= 0);
  const sharesOver = canShare && amountNumber > 0 && sharesTotal > amountNumber + 0.004;
  const addShare = () => {
    setShares((prev) => [...prev, { key: shareKey, name: '', amount: prev.length === 0 && amountNumber > 0 ? toInput(Math.round(amountNumber * 50) / 100) : '' }]);
    setShareKey((k) => k + 1);
  };

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseMoney(amount);
    if (!description || isNaN(numAmount) || numAmount <= 0) return;
    if (canShare && (sharesInvalid || sharesOver)) return;

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const base = {
        date,
        description,
        category: type === 'cashback' ? 'Cashback' : category,
        amount: numAmount,
        type: (type === 'cashback' ? 'reembolso' : type) as TransactionType,
        paymentMethod,
        account: (derivedAccount || account).trim() || undefined,
        sourceSheet: 'Supabase',
        status: 'concluido' as const,
        notes,
      };
      const n = canSplit ? parcelCount : 1;
      if (n > 1) {
        // Compra parcelada: uma parcela por mês, "nome (1/12)", "(2/12)"... O centavo que sobra vai na 1ª.
        const cents = Math.round(numAmount * 100);
        const each = Math.floor(cents / n);
        await onAddTransaction(
          Array.from({ length: n }, (_, i) => ({
            ...base,
            description: `${description.trim()} (${i + 1}/${n})`,
            amount: (each + (i === 0 ? cents - each * n : 0)) / 100,
            date: addMonths(date, i),
          }))
        );
      } else {
        await onAddTransaction(base);
      }
      if (canShare && shares.length > 0 && onAddDebts) {
        await onAddDebts(
          shares.map((sh) => ({
            borrowerName: sh.name.trim(),
            amount: Math.round(parseMoney(sh.amount) * 100) / 100,
            description: description.trim(),
            purchaseDate: date,
            paymentMethod,
            account: (derivedAccount || account).trim() || undefined,
          }))
        );
      }
    } catch (err: any) {
      setSubmitError(err?.message || 'Não foi possível salvar o lançamento.');
      setIsSubmitting(false);
      return;
    }

    setIsSubmitting(false);
    setShowSuccessToast(true);
    setTimeout(() => {
      setShowSuccessToast(false);
      onClose();
      // reset form
      setDescription('');
      setAmount('');
      setNotes('');
      setInstallments('1');
      setShares([]);
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 glass-overlay transition-all">
      <div className="relative w-full max-w-lg glass-panel rounded-2xl p-6 sm:p-7 animate-in fade-in zoom-in duration-200">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 mb-5 border-b border-[#11310C]/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#11310C] flex items-center justify-center text-[#C4C240]">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-[#11310C] leading-tight">
                Novo <span className="font-serif italic font-bold text-xl text-[#C4C240]">Lançamento</span> Manual
              </h3>
              <p className="text-xs text-[#11310C]/60">
                Salvo no seu banco de dados · {selectedMonth}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-black/5 text-[#11310C]/60 hover:text-[#11310C] transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {showSuccessToast ? (
          <div className="py-12 flex flex-col items-center text-center space-y-3">
            <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-600 animate-bounce">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h4 className="text-lg font-bold text-[#11310C]">Lançamento Registrado!</h4>
            <p className="text-xs text-[#11310C]/70 max-w-xs">
              Lançamento salvo no banco de dados.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs font-semibold text-[#11310C]">
            {/* Type selector toggle */}
            <div>
              <label className="block text-[11px] font-bold text-[#11310C]/70 uppercase tracking-wider mb-2">
                Tipo de Operação
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 p-1 bg-[#11310C]/5 rounded-2xl border border-[#11310C]/10">
                <button
                  type="button"
                  onClick={() => setType('income')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold transition-all cursor-pointer ${
                    type === 'income'
                      ? 'bg-[#11310C] text-[#FAFBF6] shadow-xs'
                      : 'text-[#11310C]/70 hover:text-[#11310C]'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4 text-[#C4C240]" />
                  <span>Entrada</span>
                </button>

                <button
                  type="button"
                  onClick={() => setType('expense')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold transition-all cursor-pointer ${
                    type === 'expense'
                      ? 'bg-[#11310C] text-[#FAFBF6] shadow-xs'
                      : 'text-[#11310C]/70 hover:text-[#11310C]'
                  }`}
                >
                  <ArrowDownRight className="w-4 h-4 text-[#E8402A]" />
                  <span>Saída</span>
                </button>

                <button
                  type="button"
                  onClick={() => setType('investment')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold transition-all cursor-pointer ${
                    type === 'investment'
                      ? 'bg-[#C4C240] text-[#11310C] shadow-xs'
                      : 'text-[#11310C]/70 hover:text-[#11310C]'
                  }`}
                >
                  <span>Aporte</span>
                </button>
                <button
                  type="button"
                  onClick={() => setType('reembolso')}
                  title="Dinheiro que só devolve parte de um custo (não conta como ganho)"
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold transition-all cursor-pointer ${
                    type === 'reembolso'
                      ? 'bg-white text-[#11310C] shadow-xs'
                      : 'text-[#11310C]/70 hover:text-[#11310C]'
                  }`}
                >
                  <span>Reembolso</span>
                </button>
                <button
                  type="button"
                  onClick={() => setType('cashback')}
                  title="Dinheiro devolvido de compras (cashback, desconto na fatura): abate o gasto"
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold transition-all cursor-pointer ${
                    type === 'cashback'
                      ? 'bg-[#C4C240] text-[#11310C] shadow-xs'
                      : 'text-[#11310C]/70 hover:text-[#11310C]'
                  }`}
                >
                  <span>Cashback</span>
                </button>
              </div>
            </div>

            {/* Description & Amount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#11310C]/70 uppercase mb-1">
                  Descrição
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Mercado St. Marche, Pro-Labore..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl glass-field text-xs font-medium text-[#11310C]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#11310C]/70 uppercase mb-1">
                  Valor (R$)
                </label>
                <input
                  type="text"
                  required
                  placeholder="0,00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl glass-field text-xs font-bold text-[#11310C]"
                />
              </div>
            </div>

            {/* Categoria e data */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#11310C]/70 uppercase mb-1">
                  Categoria
                </label>
                <CustomSelect
                  value={category}
                  onChange={setCategory}
                  className="w-full"
                  buttonClassName="w-full"
                  options={TRANSACTION_CATEGORIES}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#11310C]/70 uppercase mb-1">
                  Data da compra
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl glass-field text-xs font-semibold text-[#11310C]"
                />
              </div>
            </div>

            {/* Forma de pagamento + conta (só quando não dá para saber pelo cartão) ou parcelas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-[#11310C]/70 uppercase mb-1">
                  Forma de Pagamento
                </label>
                <CustomSelect
                  creatable
                  className="w-full"
                  buttonClassName="w-full"
                  value={paymentMethod}
                  onChange={setPaymentMethod}
                  placeholder="PIX, cartão…"
                  options={paymentOptions}
                />
                {derivedAccount && (
                  <p className="mt-1 text-[10px] font-medium text-[#11310C]/50">Conta {derivedAccount}</p>
                )}
              </div>

              {showAccountField ? (
                <div>
                  <label className="block text-[11px] font-bold text-[#11310C]/70 uppercase mb-1 flex items-center gap-1">
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#C4C240]" />
                    Conta
                  </label>
                  <CustomSelect
                    creatable
                    className="w-full"
                    buttonClassName="w-full"
                    value={account}
                    onChange={setAccount}
                    placeholder="Nubank PJ, Picpay PJ…"
                    options={accountOptions}
                  />
                </div>
              ) : canSplit ? (
                <div>
                  <label className="block text-[11px] font-bold text-[#11310C]/70 uppercase mb-1">
                    Parcelas
                  </label>
                  <CustomSelect
                    className="w-full"
                    buttonClassName="w-full"
                    value={installments}
                    onChange={setInstallments}
                    options={Array.from({ length: 24 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? 'À vista (1x)' : `${i + 1}x` }))}
                  />
                </div>
              ) : null}
            </div>

            {/* Parcelas numa linha própria quando a conta precisou ser perguntada */}
            {canSplit && showAccountField && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#11310C]/70 uppercase mb-1">
                    Parcelas
                  </label>
                  <CustomSelect
                    className="w-full"
                    buttonClassName="w-full"
                    value={installments}
                    onChange={setInstallments}
                    options={Array.from({ length: 24 }, (_, i) => ({ value: String(i + 1), label: i === 0 ? 'À vista (1x)' : `${i + 1}x` }))}
                  />
                </div>
              </div>
            )}
            {canSplit && parcelCount > 1 && (
              <p className="-mt-1 text-[11px] text-[#11310C]/60">
                {amountNumber > 0
                  ? `${parcelCount}x de ${brl(Math.floor((amountNumber * 100) / parcelCount) / 100)}, uma por mês a partir da data da compra. O valor acima é o total da compra.`
                  : 'Digite o valor total da compra; o app divide nas parcelas.'}
              </p>
            )}

            {/* Dividir com alguém: a parte da pessoa vira dívida na aba Devedores */}
            {canShare && (
              shares.length === 0 ? (
                <button
                  type="button"
                  onClick={addShare}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-[#11310C]/70 hover:text-[#11310C] hover:bg-[#11310C]/5 cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-[#C4C240]" />
                  Dividir com alguém
                </button>
              ) : (
                <div className="p-3 rounded-2xl bg-[#11310C]/[0.04] border border-[#11310C]/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#11310C]/70 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#C4C240]" />
                      Quem vai pagar junto
                    </span>
                    <button type="button" onClick={() => setShares([])} className="text-[10px] font-bold text-[#11310C]/50 hover:text-[#E13513] cursor-pointer">
                      Remover
                    </button>
                  </div>
                  {shares.map((sh) => (
                    <div key={sh.key} className="grid grid-cols-[minmax(0,1fr)_96px_28px] gap-2 items-center">
                      <CustomSelect
                        creatable
                        className="w-full"
                        buttonClassName="w-full"
                        value={sh.name}
                        onChange={(v) => setShares((prev) => prev.map((x) => (x.key === sh.key ? { ...x, name: v } : x)))}
                        placeholder="Nome da pessoa"
                        options={debtorNames}
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        value={sh.amount}
                        onChange={(e) => setShares((prev) => prev.map((x) => (x.key === sh.key ? { ...x, amount: e.target.value } : x)))}
                        className="w-full px-3 py-2.5 rounded-xl glass-field text-xs font-bold text-[#11310C] text-right"
                      />
                      <button
                        type="button"
                        onClick={() => setShares((prev) => prev.filter((x) => x.key !== sh.key))}
                        className="w-7 h-7 rounded-lg flex items-center justify-center text-[#11310C]/40 hover:text-[#E13513] hover:bg-[#E13513]/10 cursor-pointer"
                        aria-label="Remover pessoa"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" onClick={addShare} className="inline-flex items-center gap-1 text-[11px] font-bold text-[#11310C]/70 hover:text-[#11310C] cursor-pointer">
                      <Plus className="w-3.5 h-3.5" /> Outra pessoa
                    </button>
                    <span className={`text-[10px] font-medium ${sharesOver ? 'text-[#E13513] font-bold' : 'text-[#11310C]/55'}`}>
                      {sharesOver
                        ? 'A parte das pessoas passou do valor da compra.'
                        : amountNumber > 0
                        ? `Sua parte: ${brl(Math.max(0, amountNumber - sharesTotal))} · vira dívida em Devedores`
                        : 'Vira dívida na aba Devedores'}
                    </span>
                  </div>
                </div>
              )
            )}

            {/* Submit CTA */}
            <div className="pt-3">
              {submitError && (
                <p className="mb-2 text-[11px] font-semibold text-[#E8402A]">{submitError}</p>
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-11 rounded-lg bg-[#11310C] hover:bg-[#11310C]/90 font-semibold text-[13px] text-[#FAFBF6] flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <span>Salvando...</span>
                ) : (
                  <>
                    <FileSpreadsheet className="w-4 h-4 text-[#FAFBF6]" />
                    <span>Salvar Lançamento</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
