import { useState } from 'react';
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Check, FolderHeart, Grid3X3, HardDrive, LayoutDashboard,
  LibraryBig, Menu, Plus, Sparkles, WandSparkles, X,
} from 'lucide-react';
import type { View } from '../types';
import { useApp } from '../lib/AppContext';
import { Brand, LogoMark } from './Brand';

const navigation: Array<{ id: View; label: string; icon: LucideIcon }> = [
  { id: 'dashboard', label: 'Vue d’ensemble', icon: LayoutDashboard },
  { id: 'projects', label: 'Mes projets', icon: FolderHeart },
  { id: 'generator', label: 'Générateur', icon: WandSparkles },
  { id: 'grid', label: 'Éditeur de grille', icon: Grid3X3 },
  { id: 'library', label: 'Bibliothèque', icon: LibraryBig },
];

const viewLabels: Record<View, string> = {
  dashboard: 'Vue d’ensemble',
  projects: 'Mes projets',
  generator: 'Générateur de patron',
  grid: 'Éditeur de grille',
  library: 'Bibliothèque de points',
  pattern: 'Détail du patron',
};

export function Layout({ currentView, onNavigate, onNewPattern, children }: {
  currentView: View;
  onNavigate: (view: View) => void;
  onNewPattern: () => void;
  children: ReactNode;
}) {
  const { data, setGuidedMode } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const activeNavigation = currentView === 'pattern' ? 'projects' : currentView;

  const navigate = (view: View) => {
    onNavigate(view);
    setMenuOpen(false);
  };

  return (
    <div className="app-shell">
      {menuOpen && <button className="sidebar-scrim" onClick={() => setMenuOpen(false)} aria-label="Fermer le menu" />}
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <Brand />
          <button className="mobile-close icon-button" onClick={() => setMenuOpen(false)} aria-label="Fermer">
            <X size={19} />
          </button>
        </div>

        <button className="button button-primary sidebar-create" onClick={() => { onNewPattern(); setMenuOpen(false); }}>
          <Plus size={18} /> Nouveau patron
        </button>

        <nav className="main-nav" aria-label="Navigation principale">
          <span className="nav-section-label">VOTRE STUDIO</span>
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className={`nav-item ${activeNavigation === id ? 'active' : ''}`}
              onClick={() => navigate(id)}
              aria-current={activeNavigation === id ? 'page' : undefined}
            >
              <Icon size={19} strokeWidth={1.8} />
              <span>{label}</span>
              {id === 'projects' && data.projects.length > 0 && <small>{data.projects.length}</small>}
            </button>
          ))}
        </nav>

        <div className="sidebar-spacer" />
        <div className="guided-card">
          <div className="guided-title"><Sparkles size={16} /><strong>Mode guidé</strong></div>
          <p>Des explications et des conseils à chaque étape.</p>
          <button
            className={`switch ${data.guidedMode ? 'switch-on' : ''}`}
            role="switch"
            aria-checked={data.guidedMode}
            aria-label="Activer le mode guidé"
            onClick={() => setGuidedMode(!data.guidedMode)}
          >
            <span />
          </button>
        </div>
        <div className="local-status"><HardDrive size={14} /><span>Sauvegarde locale active</span><Check size={14} /></div>
        <span className="sidebar-version">MAELIA · VERSION 0.1</span>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu icon-button" onClick={() => setMenuOpen(true)} aria-label="Ouvrir le menu"><Menu size={21} /></button>
            <div className="mobile-logo"><LogoMark size={30} /></div>
            <span className="breadcrumb">Mon studio <b>/</b> <strong>{viewLabels[currentView]}</strong></span>
          </div>
          <div className="topbar-right">
            <span className="save-hint"><span /> Tout est enregistré</span>
            <button className="button button-secondary topbar-new" onClick={onNewPattern}><Plus size={17} /> Créer</button>
          </div>
        </header>
        <main className="main-content">{children}</main>
      </div>
    </div>
  );
}
