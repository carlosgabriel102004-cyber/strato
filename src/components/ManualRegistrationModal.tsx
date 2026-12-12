import React, { useState } from 'react';
import { X, CheckCircle2, ArrowUpRight, ArrowDownRight, FileSpreadsheet, Sparkles } from 'lucide-react';
import { Transaction, TransactionType } from '../types';
import { CustomSelect } from './CustomSelect';

interface ManualRegistrationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddTransaction: (transaction: Omit<Transaction, 'id'>) => Promise<void>;
  selectedMonth: string;
  accountOptions?: string[];
  paymentOptions?: string[];
}

export const ManualRegistrationModal: React.FC<ManualRegistrationModalProps> = ({
  isOpen,
  onClose,
  onAddTransaction,
  selectedMonth,
  accountOptions = [],
  paymentOptions = ['PIX'],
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
  const [dueDate, setDueDate] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('PIX');
  const [account, setAccount] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccessToast, setShowSuccessToast] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = parseFloat(amount.replace(',', '.'));
    if (!description || isNaN(numAmount) || numAmount <= 0) return;

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onAddTransaction({
        date,
        description,
        category: type === 'cashback' ? 'Cashback' : category,
        amount: numAmount,
        type: type === 'cashback' ? 'reembolso' : type,
        paymentMethod,
        account: account.trim() || undefined,
        invoiceDueDateStr: dueDate ? dueDate : undefined,
        sourceSheet: 'Supabase',
        status: 'concluido',
        notes,
      });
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
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 glass-overlay transition-all">
      <div className="relative w-full max-w-lg glass-panel rounded-2xl p-6 sm:p-7 animate-in fade-in zoom-in duration-200">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 mb-5 border-b border-line">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand flex items-center justify-center text-accent">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-fg leading-tight">
                Novo <span className="font-serif italic font-bold text-xl text-accent">Lançamento</span> Manual
              </h3>
              <p className="text-xs text-fg-3">
                Salvo no seu banco de dados · {selectedMonth}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-black/5 text-fg-3 hover:text-fg transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {showSuccessToast ? (
          <div className="py-12 flex flex-col items-center text-center space-y-3">
            <div className="w-16 h-16 rounded-full bg-ok-soft flex items-center justify-center text-ok animate-bounce">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h4 className="text-lg font-bold text-fg">Lançamento Registrado!</h4>
            <p className="text-xs text-fg-2 max-w-xs">
              Lançamento salvo no banco de dados.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-xs font-semibold text-fg">
            {/* Type selector toggle */}
            <div>
              <label className="block text-[11px] font-bold text-fg-2 uppercase tracking-wider mb-2">
                Tipo de Operação
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 p-1 bg-surface-2 rounded-2xl border border-line">
                <button
                  type="button"
                  onClick={() => setType('income')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold transition-all cursor-pointer ${
                    type === 'income'
                      ? 'bg-brand text-brand-fg shadow-xs'
                      : 'text-fg-2 hover:text-fg'
                  }`}
                >
                  <ArrowUpRight className="w-4 h-4 text-accent" />
                  <span>Entrada</span>
                </button>

                <button
                  type="button"
                  onClick={() => setType('expense')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold transition-all cursor-pointer ${
                    type === 'expense'
                      ? 'bg-brand text-brand-fg shadow-xs'
                      : 'text-fg-2 hover:text-fg'
                  }`}
                >
                  <ArrowDownRight className="w-4 h-4 text-danger" />
                  <span>Saída</span>
                </button>

                <button
                  type="button"
                  onClick={() => setType('investment')}
                  className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold transition-all cursor-pointer ${
                    type === 'investment'
                      ? 'bg-accent text-on-accent shadow-xs'
                      : 'text-fg-2 hover:text-fg'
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
                      ? 'bg-surface text-fg shadow-xs'
                      : 'text-fg-2 hover:text-fg'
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
                      ? 'bg-accent text-on-accent shadow-xs'
                      : 'text-fg-2 hover:text-fg'
                  }`}
                >
                  <span>Cashback</span>
                </button>
              </div>
            </div>

            {/* Description & Amount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-fg-2 uppercase mb-1">
                  Descrição
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Mercado St. Marche, Pro-Labore..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl glass-field text-xs font-medium text-fg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-fg-2 uppercase mb-1">
                  Valor (R$)
                </label>
                <input
                  type="text"
                  required
                  placeholder="0,00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl glass-field text-xs font-bold text-fg"
                />
              </div>
            </div>

            {/* Category & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-fg-2 uppercase mb-1">
                  Categoria
                </label>
                <CustomSelect
                  value={category}
                  onChange={setCategory}
                  className="w-full"
                  buttonClassName="w-full"
                  options={[
                    'Alimentação',
                    'Moradia',
                    'Salário & Renda',
                    'Investimentos',
                    'Lazer & Viagens',
                    'Assinaturas',
                    'Transporte',
                    'Saúde',
                    'Dívidas & Habitação',
                    'Cashback',
                  ]}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-fg-2 uppercase mb-1">
                  Data Compra
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl glass-field text-xs font-semibold text-fg"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-fg-2 uppercase mb-1 flex items-center justify-between">
                  <span>Vencimento</span>
                  <span className="text-[9px] text-fg-4 lowercase">(opcional)</span>
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  placeholder="Data de Vencimento"
                  className="w-full px-3 py-2.5 rounded-xl glass-field text-xs font-semibold text-fg"
                />
              </div>
            </div>

            {/* Payment Method & Target Sheet */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-fg-2 uppercase mb-1">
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
              </div>

              <div>
                <label className="block text-[11px] font-bold text-fg-2 uppercase mb-1 flex items-center gap-1">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-accent" />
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
            </div>

            {/* Submit CTA */}
            <div className="pt-3">
              {submitError && (
                <p className="mb-2 text-[11px] font-semibold text-danger">{submitError}</p>
              )}
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-11 rounded-lg bg-brand hover:bg-brand-hover font-semibold text-[13px] text-brand-fg flex items-center justify-center gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <span>Salvando...</span>
                ) : (
                  <>
                    <FileSpreadsheet className="w-4 h-4 text-brand-fg" />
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
