import React, { useState, useRef, useEffect } from 'react';
import { Plus, Calendar, ChevronDown, Search, X, Check, RefreshCw, Menu, Sun, Moon, CreditCard, Wallet, Settings } from 'lucide-react';
import { Transaction, Investment, CreditCardSheet, Debtor, UserProfile } from '../types';
import { formatCurrency } from '../utils/formatters';
import { getCurrentMonthLabel } from '../utils/sheetParser';
import { PaymentReminder } from '../utils/paymentReminders';
import { useTheme } from '../lib/theme';

interface HeaderProps {
  pageTitle: string;
  selectedMonth: string;
  onMonthChange: (month: string) => void;
  monthsList: string[];
  onOpenManualModal: () => void;
  onNavigateToTab: (tabId: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  transactions?: Transaction[];
  investments?: Investment[];
  creditCards?: CreditCardSheet[];
  debtors?: Debtor[];
  googleUser?: UserProfile | null;
  isLoggingIn?: boolean;
  onGoogleLogin?: () => void;
  onRefreshSheets?: () => void;
  addOptions?: { label: string; hint?: string; onClick: () => void }[];
  reminders?: PaymentReminder[];
  onOpenMobileNav?: () => void;
}

/** Fecha um menu ao clicar fora dele. */
const useClickOutside = (ref: React.RefObject<HTMLElement | null>, onOutside: () => void) => {
  useEffect(() => {
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [ref, onOutside]);
};

const dueLabel = (days: number) =>
  days < 0 ? `atrasada há ${Math.abs(days)} ${Math.abs(days) === 1 ? 'dia' : 'dias'}` : days === 0 ? 'vence hoje' : `vence em ${days} ${days === 1 ? 'dia' : 'dias'}`;

const iconBtn =
  'h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg border border-line bg-surface text-fg-2 hover:bg-surface-2 hover:text-fg active:bg-surface-3 transition-colors duration-150 cursor-pointer disabled:opacity-50';

export const Header: React.FC<HeaderProps> = ({
  pageTitle,
  selectedMonth,
  onMonthChange,
  monthsList,
  onOpenManualModal,
  onNavigateToTab,
  searchQuery,
  onSearchChange,
  transactions = [],
  investments = [],
  creditCards = [],
  debtors = [],
  googleUser,
  onRefreshSheets,
  addOptions,
  reminders = [],
  onOpenMobileNav,
}) => {
  const { theme, toggle } = useTheme();
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isMonthOpen, setIsMonthOpen] = useState(false);
  const [isHealthOpen, setIsHealthOpen] = useState(false);
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const monthRef = useRef<HTMLDivElement>(null);
  const healthRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchMobileRef = useRef<HTMLDivElement>(null);
  const monthMobileRef = useRef<HTMLDivElement>(null);
  // o seletor de mês existe duas vezes (topo e linha do celular): fecha só se o clique foi fora dos dois
  useEffect(() => {
    const handle = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!monthRef.current?.contains(t) && !monthMobileRef.current?.contains(t)) setIsMonthOpen(false);
    };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, []);
  useClickOutside(healthRef, () => setIsHealthOpen(false));
  useClickOutside(accountRef, () => setIsAccountOpen(false));

  const handleHeaderSync = () => {
    if (isSyncing) return;
    setIsSyncing(true);
    onRefreshSheets?.();
    setTimeout(() => setIsSyncing(false), 1200);
  };

  // Saúde: atrasada (vermelho), vence em até 3 dias (âmbar), ou tudo certo (verde)
  const overdue = reminders.filter((r) => r.daysUntilDue < 0);
  const soon = reminders.filter((r) => r.daysUntilDue >= 0 && r.daysUntilDue <= 3);
  const health = overdue.length
    ? { tone: 'danger' as const, label: `Atrasada ${overdue.length}` }
    : soon.length
    ? { tone: 'warn' as const, label: `Atenção ${soon.length}` }
    : { tone: 'ok' as const, label: 'Tudo certo' };
  const dot = { danger: 'bg-danger-solid', warn: 'bg-warn', ok: 'bg-ok' }[health.tone];

  // Busca em tudo
  const query = searchQuery.trim().toLowerCase();
  const matchedTransactions = query
    ? transactions.filter(
        (t) => t.description.toLowerCase().includes(query) || t.category.toLowerCase().includes(query) || t.paymentMethod.toLowerCase().includes(query)
      )
    : [];
  const matchedInvestments = query ? investments.filter((i) => i.name.toLowerCase().includes(query) || i.category.toLowerCase().includes(query)) : [];
  const matchedCards = query ? creditCards.filter((c) => c.name.toLowerCase().includes(query) || c.bank.toLowerCase().includes(query)) : [];
  const matchedDebtors = query ? debtors.filter((d) => d.borrowerName.toLowerCase().includes(query) || d.description.toLowerCase().includes(query)) : [];
  const hasResults = matchedTransactions.length + matchedInvestments.length + matchedCards.length + matchedDebtors.length > 0;

  const go = (tab: string) => {
    onNavigateToTab(tab);
    setIsSearchFocused(false);
  };
  const resultRow = 'w-full px-2 h-8 hover:bg-surface-2 rounded-md flex items-center justify-between gap-3 cursor-pointer text-[13px] text-left';
  const groupTitle = 'text-[11px] font-medium text-fg-3 px-2 pt-1.5 pb-0.5 block';

  const initial = (googleUser?.displayName || googleUser?.email || '?').trim().charAt(0).toUpperCase();

  const renderSearch = (ref: React.RefObject<HTMLDivElement | null>) => (
    <div
      ref={ref}
      className="relative flex-1 min-w-0 md:flex-none md:w-40 lg:w-52 xl:w-72"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setIsSearchFocused(false);
      }}
    >
      <Search className="w-4 h-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-4 pointer-events-none" />
      <input
        type="search"
        placeholder="Buscar no extrato, cartões, ativos"
        aria-label="Buscar"
        value={searchQuery}
        onFocus={() => setIsSearchFocused(true)}
        onChange={(e) => onSearchChange(e.target.value)}
        className="w-full h-8 pl-8 pr-8 rounded-lg text-[13px] glass-field placeholder-fg-4"
      />
      {searchQuery && (
        <button type="button" aria-label="Limpar busca" onClick={() => onSearchChange('')} className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-4 hover:text-fg cursor-pointer">
          <X className="w-3.5 h-3.5" />
        </button>
      )}
      {isSearchFocused && query && (
        <div className="absolute top-10 left-0 w-full min-w-[300px] glass-panel rounded-xl p-1.5 z-50 max-h-80 overflow-y-auto">
          {!hasResults ? (
            <p className="text-[13px] text-fg-3 text-center py-4">Nada encontrado para "{searchQuery}"</p>
          ) : (
            <>
              {matchedTransactions.length > 0 && (
                <div>
                  <span className={groupTitle}>Extrato · {matchedTransactions.length}</span>
                  {matchedTransactions.slice(0, 4).map((t) => (
                    <button type="button" key={t.id} onClick={() => go('extrato')} className={resultRow}>
                      <span className="text-fg truncate">{t.description}</span>
                      <span className={`num shrink-0 ${t.type === 'income' ? 'text-ok' : 'text-fg-2'}`}>{formatCurrency(t.amount)}</span>
                    </button>
                  ))}
                </div>
              )}
              {matchedInvestments.length > 0 && (
                <div>
                  <span className={groupTitle}>Investimentos · {matchedInvestments.length}</span>
                  {matchedInvestments.slice(0, 3).map((i) => (
                    <button type="button" key={i.id} onClick={() => go('investimentos')} className={resultRow}>
                      <span className="text-fg truncate">{i.name}</span>
                      <span className="num shrink-0 text-fg-2">{formatCurrency(i.currentValue)}</span>
                    </button>
                  ))}
                </div>
              )}
              {matchedCards.length > 0 && (
                <div>
                  <span className={groupTitle}>Cartões · {matchedCards.length}</span>
                  {matchedCards.map((c) => (
                    <button type="button" key={c.id} onClick={() => go('cartoes')} className={resultRow}>
                      <span className="text-fg truncate">{c.name}</span>
                      <span className="num shrink-0 text-fg-2">{formatCurrency(c.currentInvoice)}</span>
                    </button>
                  ))}
                </div>
              )}
              {matchedDebtors.length > 0 && (
                <div>
                  <span className={groupTitle}>Devedores · {matchedDebtors.length}</span>
                  {matchedDebtors.slice(0, 3).map((d) => (
                    <button type="button" key={d.id} onClick={() => go('dividas')} className={resultRow}>
                      <span className="text-fg truncate">{d.borrowerName}</span>
                      <span className="text-fg-3 truncate">{d.description}</span>
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );

  const renderMonth = (ref: React.RefObject<HTMLDivElement | null>) => (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setIsMonthOpen(!isMonthOpen)}
        aria-haspopup="listbox"
        aria-expanded={isMonthOpen}
        className="flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-line bg-surface text-fg text-[13px] font-medium hover:bg-surface-2 cursor-pointer transition-colors duration-150"
      >
        <Calendar className="w-4 h-4 text-fg-3" />
        <span className="num whitespace-nowrap">{selectedMonth}</span>
        <ChevronDown className={`w-3.5 h-3.5 text-fg-3 transition-transform duration-150 ${isMonthOpen ? 'rotate-180' : ''}`} />
      </button>
      {isMonthOpen && (
        <div role="listbox" className="absolute top-full right-0 mt-1.5 w-52 glass-panel rounded-xl p-1 z-50 max-h-80 overflow-y-auto">
          {monthsList.map((m) => {
            const isSelected = m === selectedMonth;
            const isCurrent = m === getCurrentMonthLabel();
            return (
              <button
                key={m}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onMonthChange(m);
                  setIsMonthOpen(false);
                }}
                className={`w-full text-left px-2.5 h-8 rounded-md text-[13px] flex items-center justify-between cursor-pointer transition-colors duration-150 ${
                  isSelected ? 'bg-brand-soft text-fg font-medium' : 'text-fg-2 hover:bg-surface-2 hover:text-fg'
                }`}
              >
                <span className="flex items-center gap-2">
                  {m}
                  {isCurrent && <span className="text-[11px] text-fg-3">atual</span>}
                </span>
                {isSelected && <Check className="w-4 h-4 text-brand-text" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <header className="sticky top-0 z-50 bg-bg/95 backdrop-blur-sm border-b border-line">
      {/* Linha principal: 52px */}
      <div className="h-[52px] px-4 lg:px-6 flex items-center gap-2">
        <button type="button" onClick={onOpenMobileNav} className={`${iconBtn} md:hidden`} aria-label="Abrir menu">
          <Menu className="w-4 h-4" />
        </button>
        <div className="text-[14px] font-semibold text-fg truncate min-w-0">{pageTitle}</div>

        <div className="ml-auto flex items-center gap-2">
          <div className="hidden md:flex items-center gap-2">
            {renderSearch(searchRef)}
            {renderMonth(monthRef)}
            <button type="button" onClick={handleHeaderSync} disabled={isSyncing} className={iconBtn} title="Atualizar os dados" aria-label="Atualizar os dados">
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Indicador de saúde */}
          <div className="relative" ref={healthRef}>
            <button
              type="button"
              onClick={() => setIsHealthOpen((v) => !v)}
              aria-expanded={isHealthOpen}
              className="h-8 px-2.5 inline-flex items-center gap-2 rounded-lg border border-line bg-surface text-[13px] text-fg-2 hover:bg-surface-2 hover:text-fg cursor-pointer transition-colors duration-150"
              title="Contas e faturas do mês"
            >
              <span className={`w-2 h-2 rounded-full ${dot}`} />
              <span className="hidden lg:inline whitespace-nowrap">{health.label}</span>
            </button>
            {isHealthOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-[min(20rem,calc(100vw-2rem))] glass-panel rounded-xl z-50">
                <div className="px-3.5 pt-3 pb-2 border-b border-line">
                  <p className="text-[13px] font-semibold text-fg">{health.label}</p>
                  <p className="text-[12px] text-fg-3">
                    {reminders.length ? 'Contas e faturas ainda não pagas neste mês.' : 'Nenhuma conta ou fatura pendente neste mês.'}
                  </p>
                </div>
                {reminders.length > 0 && (
                  <div className="max-h-72 overflow-y-auto p-1">
                    {reminders.map((r) => (
                      <div key={r.id} className="flex items-center gap-3 px-2.5 h-11 rounded-md">
                        {r.kind === 'Fatura de cartão' ? <CreditCard className="w-4 h-4 text-fg-3 shrink-0" /> : <Wallet className="w-4 h-4 text-fg-3 shrink-0" />}
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] text-fg truncate">{r.name}</p>
                          <p className={`text-[12px] ${r.daysUntilDue < 0 ? 'text-danger' : r.daysUntilDue <= 3 ? 'text-warn' : 'text-fg-3'}`}>{dueLabel(r.daysUntilDue)}</p>
                        </div>
                        <span className="num text-[13px] font-medium text-fg">{formatCurrency(r.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <div className="p-1 border-t border-line">
                  <button
                    type="button"
                    onClick={() => {
                      setIsHealthOpen(false);
                      onNavigateToTab('cartoes');
                    }}
                    className="w-full h-8 px-2.5 rounded-md text-left text-[13px] text-fg-2 hover:bg-surface-2 hover:text-fg cursor-pointer"
                  >
                    Abrir cartões e assinaturas
                  </button>
                </div>
              </div>
            )}
          </div>

          <button type="button" onClick={toggle} className={iconBtn} title={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'} aria-label={theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'}>
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Novo lançamento: as opções mudam conforme a página */}
          <div className="relative">
            <button
              type="button"
              onClick={() => (addOptions && addOptions.length > 1 ? setIsAddMenuOpen((v) => !v) : (addOptions?.[0]?.onClick ?? onOpenManualModal)())}
              className="flex items-center gap-1.5 h-8 px-2.5 xl:px-3 rounded-lg bg-brand hover:bg-brand-hover active:opacity-90 text-[13px] font-medium text-brand-fg cursor-pointer transition-colors duration-150"
              aria-label="Novo lançamento"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden xl:inline">{addOptions && addOptions.length === 1 ? addOptions[0].label : 'Novo lançamento'}</span>
              {addOptions && addOptions.length > 1 && <ChevronDown className="w-3.5 h-3.5 hidden xl:block" />}
            </button>
            {isAddMenuOpen && addOptions && addOptions.length > 1 && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setIsAddMenuOpen(false)} />
                <div role="menu" className="absolute right-0 mt-1.5 w-64 z-50 rounded-xl glass-panel p-1">
                  {addOptions.map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setIsAddMenuOpen(false);
                        opt.onClick();
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-md hover:bg-surface-2 cursor-pointer"
                    >
                      <span className="block text-[13px] font-medium text-fg">{opt.label}</span>
                      {opt.hint && <span className="block text-[12px] text-fg-3">{opt.hint}</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Conta */}
          <div className="relative" ref={accountRef}>
            <button
              type="button"
              onClick={() => setIsAccountOpen((v) => !v)}
              className="h-8 w-8 rounded-full overflow-hidden bg-surface-3 text-fg text-[13px] font-semibold flex items-center justify-center cursor-pointer ring-1 ring-line hover:ring-line-strong"
              aria-label="Sua conta"
            >
              {googleUser?.photoURL ? <img src={googleUser.photoURL} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" /> : initial}
            </button>
            {isAccountOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-60 glass-panel rounded-xl z-50 p-1">
                <div className="px-2.5 py-2 border-b border-line mb-1">
                  <p className="text-[13px] font-medium text-fg truncate">{googleUser?.displayName || 'Sua conta'}</p>
                  {googleUser?.email && <p className="text-[12px] text-fg-3 truncate">{googleUser.email}</p>}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsAccountOpen(false);
                    onNavigateToTab('configuracoes');
                  }}
                  className="w-full h-8 px-2.5 rounded-md flex items-center gap-2 text-[13px] text-fg-2 hover:bg-surface-2 hover:text-fg cursor-pointer"
                >
                  <Settings className="w-4 h-4" /> Configurações e sair
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* No celular: busca, mês e atualizar numa segunda linha */}
      <div className="md:hidden flex items-center gap-2 px-4 pb-2.5">
        {renderSearch(searchMobileRef)}
        {renderMonth(monthMobileRef)}
        <button type="button" onClick={handleHeaderSync} disabled={isSyncing} className={iconBtn} aria-label="Atualizar os dados">
          <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </header>
  );
};
