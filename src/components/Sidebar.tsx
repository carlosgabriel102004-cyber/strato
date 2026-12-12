import React, { useState } from 'react';
import { Settings, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { TABS } from './NavTabs';
import { TomatoIcon } from './TomatoIcon';

interface SidebarProps {
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  pinned: boolean;
  onTogglePin: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

/**
 * Menu lateral na cor da casa. Recolhido é um trilho de 64px só com ícones; aberto tem 224px
 * (abre ao passar o mouse, ou fica fixo). O item ativo fica "encaixado" na cor da página, como uma aba.
 */
export const Sidebar: React.FC<SidebarProps> = ({ activeTab, onSelectTab, pinned, onTogglePin, mobileOpen, onCloseMobile }) => {
  const [hover, setHover] = useState(false);
  const open = pinned || hover || mobileOpen;
  const floating = (hover && !pinned) || mobileOpen;
  const items = [...TABS, { id: 'configuracoes', label: 'Configurações', icon: Settings }];

  const go = (id: string) => {
    onSelectTab(id);
    setHover(false);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-[55] glass-overlay md:hidden" onClick={onCloseMobile} />}
      <aside
        onMouseEnter={() => setHover(true)}
        onMouseLeave={() => setHover(false)}
        aria-label="Menu principal"
        className={`fixed left-0 top-0 bottom-0 z-[60] flex-col overflow-hidden text-nav-fg transition-[width] duration-200 ease-out ${
          mobileOpen ? 'flex' : 'hidden md:flex'
        } ${open ? 'w-56' : 'w-16'} ${floating ? 'shadow-[var(--shadow-float)]' : ''}`}
        style={{ background: 'linear-gradient(180deg, var(--nav-bg) 0%, var(--nav-bg-2) 100%)' }}
      >
        <button
          type="button"
          onClick={() => go('dashboard')}
          className="flex items-center gap-3 h-[52px] px-[18px] shrink-0 cursor-pointer"
          title="Strato"
        >
          <TomatoIcon className="w-7 h-7 shrink-0" />
          <span className={`font-serif font-semibold text-[19px] tracking-tight text-white whitespace-nowrap transition-opacity duration-150 ${open ? 'opacity-100' : 'opacity-0'}`}>
            Strato
          </span>
        </button>

        <nav className="flex-1 flex flex-col gap-0.5 pt-3 pb-2 pl-2">
          {items.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const isSettings = tab.id === 'configuracoes';
            return (
              <a
                key={tab.id}
                href={`#/${tab.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  go(tab.id);
                }}
                title={open ? undefined : tab.label}
                aria-current={active ? 'page' : undefined}
                className={`relative flex items-center gap-3 h-9 pl-[14px] text-[13px] whitespace-nowrap transition-colors duration-150 ${
                  isSettings ? 'mt-auto' : ''
                } ${
                  active
                    ? 'bg-bg text-fg font-semibold rounded-l-lg'
                    : 'mr-2 rounded-lg hover:bg-white/8 hover:text-white'
                }`}
              >
                {active && (
                  <>
                    {/* cantos côncavos que "encaixam" o item na página */}
                    <span aria-hidden className="absolute right-0 -top-2 w-2 h-2" style={{ background: 'radial-gradient(circle at 0 0, transparent 7.5px, var(--bg) 8px)' }} />
                    <span aria-hidden className="absolute right-0 -bottom-2 w-2 h-2" style={{ background: 'radial-gradient(circle at 0 100%, transparent 7.5px, var(--bg) 8px)' }} />
                  </>
                )}
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-brand-text' : ''}`} />
                <span className={`transition-opacity duration-150 ${open ? 'opacity-100' : 'opacity-0'}`}>
                  {tab.label}
                  {'italicWord' in tab && tab.italicWord ? <span className="font-serif italic ml-1">{tab.italicWord}</span> : null}
                </span>
                {'badge' in tab && tab.badge && open && (
                  <span className={`ml-auto mr-2 text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded ${active ? 'bg-accent text-on-accent' : 'bg-white/10 text-white/70'}`}>
                    {tab.badge}
                  </span>
                )}
              </a>
            );
          })}
        </nav>

        <div className="hidden md:block shrink-0 border-t border-white/10 p-2">
          <button
            type="button"
            onClick={onTogglePin}
            className="w-full flex items-center gap-3 h-9 pl-[14px] rounded-lg text-[13px] whitespace-nowrap hover:bg-white/8 hover:text-white cursor-pointer transition-colors duration-150"
            title={pinned ? 'Recolher menu' : 'Fixar menu aberto'}
          >
            {pinned ? <PanelLeftClose className="w-4 h-4 shrink-0" /> : <PanelLeftOpen className="w-4 h-4 shrink-0" />}
            <span className={`transition-opacity duration-150 ${open ? 'opacity-100' : 'opacity-0'}`}>{pinned ? 'Recolher menu' : 'Fixar menu aberto'}</span>
          </button>
        </div>
      </aside>
    </>
  );
};
