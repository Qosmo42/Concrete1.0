import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calculator,
  Download,
  LayoutPanelTop,
  Menu,
  Printer,
  SlidersHorizontal,
  Trophy,
  X,
} from 'lucide-react';
import { INITIAL_TEAMS, PRESET_MATCHUPS } from './data/westVlaanderenData';
import {
  AppView,
  SavedComparison,
  SimulationConfig,
  Team,
} from './types/football';
import {
  computeDerivedMetrics,
  exportComparisonCsv,
} from './utils/analytics';
import { DuelView } from './components/DuelView';
import { InfographicView } from './components/InfographicView';
import { SimulatorView } from './components/SimulatorView';
import { StandingsView } from './components/StandingsView';
import { DataEditorView } from './components/DataEditorView';
import { TeamSelectorBar } from './components/TeamSelectorBar';

const STORAGE_TEAMS_KEY = 'wv_scout_teams_v2';
const LEGACY_STORAGE_TEAMS_KEY = 'wv_scout_teams_v1';
const STORAGE_SAVED_KEY = 'wv_scout_saved_v1';

const NAV_ITEMS: { id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'duel', label: 'Duel comparatif', icon: BarChart3 },
  { id: 'infographic', label: 'Infographie', icon: LayoutPanelTop },
  { id: 'simulator', label: 'Simulateur Poisson', icon: Calculator },
  { id: 'standings', label: 'Classements', icon: Trophy },
  { id: 'editor', label: 'Clubs & stats', icon: SlidersHorizontal },
];

export default function App() {
  const [published, setPublished] = useState<Team[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    fetch('./clubs-data.json', { cache: 'no-cache', signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        const list = data?.teams;
        if (!Array.isArray(list) || list.length < 2 ||
            !list.every(t => t?.id && t.name && t.home && t.away && Array.isArray(t.form))) {
          throw new Error('Données clubs indisponibles');
        }
        setPublished(list);
      })
      .catch(() => setPublished(INITIAL_TEAMS))
      .finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort(); };
  }, []);

  return published ? <Scout published={published} /> : <p>Chargement des clubs…</p>;
}

const OVERRIDES_KEY = 'wv_scout_edits_v3';

function changes(rows: Team[], base: Team[]) {
  return rows.filter(row => JSON.stringify(row) !== JSON.stringify(base.find(t => t.id === row.id)));
}

function mergeTeams(base: Team[], edits: Team[]) {
  const byId = new Map(base.map(t => [t.id, t]));
  for (const team of edits) {
    const logo = byId.get(team.id)?.logoDataUrl;
    byId.set(team.id, logo && !team.logoDataUrl ? { ...team, logoDataUrl: logo } : team);
  }
  return Array.from(byId.values());
}

function Scout({ published }: { published: Team[] }) {
  const [teams, setTeams] = useState<Team[]>(() => {
    try {
      const edits = localStorage.getItem(OVERRIDES_KEY);
      if (edits) return mergeTeams(published, JSON.parse(edits));
      const rawV2 = localStorage.getItem(STORAGE_TEAMS_KEY);
      if (rawV2) {
        const parsed = JSON.parse(rawV2);
        if (Array.isArray(parsed) && parsed.length > 0) return mergeTeams(published, changes(parsed, INITIAL_TEAMS));
      }

      // Migrate v1 user edits/logos while applying verified Comines A & B 5-match records
      const rawV1 = localStorage.getItem(LEGACY_STORAGE_TEAMS_KEY);
      if (rawV1) {
        const parsedV1 = JSON.parse(rawV1) as Team[];
        if (Array.isArray(parsedV1) && parsedV1.length > 0) {
          const verifiedIds = new Set(['p2b-comines-a', 'p4d-comines-b']);
          return mergeTeams(published, changes(parsedV1.map((stored) => {
            if (!verifiedIds.has(stored.id)) return stored;
            const fresh = INITIAL_TEAMS.find((t) => t.id === stored.id);
            if (!fresh) return stored;
            return {
              ...stored,
              stadium:
                stored.stadium === 'Stade Rémy Vandeweghe'
                  ? fresh.stadium
                  : stored.stadium,
              form: fresh.form,
              recentMatches: fresh.recentMatches,
            };
          }), INITIAL_TEAMS));
        }
      }
    } catch {
      // Fallback to default dataset
    }
    return published;
  });

  const [savedComparisons, setSavedComparisons] = useState<SavedComparison[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SAVED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });

  const [activeView, setActiveView] = useState<AppView>('duel');
  const [teamAId, setTeamAId] = useState<string>('p2b-poperinge');
  const [teamBId, setTeamBId] = useState<string>('p4d-hollebeke');
  const [adjustedMode, setAdjustedMode] = useState<boolean>(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  const [simConfig, setSimConfig] = useState<SimulationConfig>({
    venue: 'homeA',
    tierGapPercent: 28,
    formWeightPercent: 15,
  });

  useEffect(() => {
    try {
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(changes(teams, published)));
    } catch {
      // Ignore storage quota errors
    }
  }, [teams, published]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SAVED_KEY, JSON.stringify(savedComparisons));
    } catch {
      // Ignore storage quota errors
    }
  }, [savedComparisons]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3000);
  };

  const teamA = useMemo(
    () => teams.find((t) => t.id === teamAId) ?? teams[0],
    [teams, teamAId]
  );
  const teamB = useMemo(
    () => teams.find((t) => t.id === teamBId) ?? teams[1] ?? teams[0],
    [teams, teamBId]
  );

  const metricsA = useMemo(
    () => computeDerivedMetrics(teamA, teams, simConfig.tierGapPercent),
    [teamA, teams, simConfig.tierGapPercent]
  );
  const metricsB = useMemo(
    () => computeDerivedMetrics(teamB, teams, simConfig.tierGapPercent),
    [teamB, teams, simConfig.tierGapPercent]
  );

  const handleSwap = () => {
    setTeamAId(teamB.id);
    setTeamBId(teamA.id);
  };

  const handleApplyPreset = (aId: string, bId: string) => {
    setTeamAId(aId);
    setTeamBId(bId);
    if (activeView === 'standings' || activeView === 'editor') {
      setActiveView('duel');
    }
    setMobileMenuOpen(false);
  };

  const handleSaveComparison = (note: string) => {
    const newEntry: SavedComparison = {
      id: `cmp-${Date.now()}`,
      teamAId: teamA.id,
      teamBId: teamB.id,
      note,
      adjustedMode,
      createdAt: new Date().toLocaleDateString('fr-BE', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }),
    };
    setSavedComparisons((prev) => [newEntry, ...prev].slice(0, 12));
    showToast('Analyse enregistrée localement.');
  };

  const handleLoadComparison = (saved: SavedComparison) => {
    setTeamAId(saved.teamAId);
    setTeamBId(saved.teamBId);
    setAdjustedMode(saved.adjustedMode);
    setActiveView('duel');
    showToast('Duel chargé.');
  };

  const handleDeleteComparison = (id: string) => {
    setSavedComparisons((prev) => prev.filter((item) => item.id !== id));
    showToast('Analyse supprimée.');
  };

  const handleUpdateTeam = (updated: Team) => {
    setTeams((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    showToast(`Statistiques mises à jour pour ${updated.name}.`);
  };

  const handleAddTeam = (created: Team) => {
    setTeams((prev) => [...prev, created]);
    showToast(`Club ajouté : ${created.name} (${created.division}).`);
  };

  const handleResetAll = () => {
    setTeams(published);
    localStorage.removeItem(OVERRIDES_KEY);
    setTeamAId('p2b-poperinge');
    setTeamBId('p4d-hollebeke');
    localStorage.removeItem(STORAGE_TEAMS_KEY);
    localStorage.removeItem(LEGACY_STORAGE_TEAMS_KEY);
    showToast('Données West-Vlaanderen réinitialisées.');
  };

  const handleExportCsv = () => {
    const csv = exportComparisonCsv(teamA, metricsA, teamB, metricsB);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `analyse-${teamA.code.toLowerCase()}-vs-${teamB.code.toLowerCase()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Fichier CSV exporté.');
  };

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label ?? 'Duel comparatif';

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen no-print">
        <div className="h-16 px-5 flex items-center border-b border-slate-200">
          <span className="font-display text-2xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
            WestVlaanderen Scout
          </span>
        </div>

        <nav className="p-3 space-y-1" aria-label="Navigation principale">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Curated West-Vlaanderen Matchup Presets */}
        <div className="mt-4 px-4 pt-4 border-t border-slate-200 flex-1 overflow-y-auto">
          <div className="text-xs font-semibold text-slate-500 mb-2.5">
            Affiches P2-B &amp; P4-D
          </div>
          <div className="space-y-1">
            {PRESET_MATCHUPS.map((preset) => {
              const isCurrent =
                preset.teamAId === teamA.id && preset.teamBId === teamB.id;
              const pA = teams.find((t) => t.id === preset.teamAId);
              const pB = teams.find((t) => t.id === preset.teamBId);
              const label =
                pA && pB ? `${pA.shortName} vs ${pB.shortName}` : preset.title;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleApplyPreset(preset.teamAId, preset.teamBId)}
                  className={`w-full text-left px-2.5 py-2 rounded-md transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-slate-100 text-slate-900'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold truncate">{label}</div>
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    {preset.subtitle}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-4 border-t border-slate-200 text-[11px] text-slate-500">
          <div>Voetbal Vlaanderen · West-Vlaanderen</div>
          <div className="mt-0.5">Séries 2e Prov. B &amp; 4e Prov. D</div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-xl font-bold tracking-tight text-slate-900">
                WestVlaanderen Scout
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Fermer le menu"
                className="p-2 text-slate-600 hover:text-slate-900 rounded-md"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveView(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="px-4 pt-4 border-t border-slate-200 flex-1 overflow-y-auto">
              <div className="text-xs font-semibold text-slate-500 mb-2">
                Affiches P2-B &amp; P4-D
              </div>
              <div className="space-y-1">
                {PRESET_MATCHUPS.map((preset) => {
                  const pA = teams.find((t) => t.id === preset.teamAId);
                  const pB = teams.find((t) => t.id === preset.teamBId);
                  const label =
                    pA && pB ? `${pA.shortName} vs ${pB.shortName}` : preset.title;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset.teamAId, preset.teamBId)}
                      className="w-full text-left px-2.5 py-2 rounded-md hover:bg-slate-50"
                    >
                      <div className="text-xs font-semibold text-slate-900">
                        {label}
                      </div>
                      <div className="text-[11px] text-slate-500">{preset.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Actions on Right */}
        <header className="h-14 lg:h-16 px-4 lg:px-8 bg-white border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir la navigation"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 hidden sm:inline">West-Vlaanderen</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate">
                {currentNavLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Imprimer</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Exporter CSV</span>
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 lg:px-8 py-6 space-y-6">
          {(activeView === 'duel' || activeView === 'infographic' || activeView === 'simulator') && (
            <TeamSelectorBar
              teams={teams}
              teamA={teamA}
              teamB={teamB}
              onSelectTeamA={setTeamAId}
              onSelectTeamB={setTeamBId}
              onSwap={handleSwap}
            />
          )}

          {activeView === 'duel' && (
            <DuelView
              teamA={teamA}
              teamB={teamB}
              metricsA={metricsA}
              metricsB={metricsB}
              adjustedMode={adjustedMode}
              onToggleAdjustedMode={setAdjustedMode}
              savedComparisons={savedComparisons}
              allTeams={teams}
              onSaveComparison={handleSaveComparison}
              onLoadComparison={handleLoadComparison}
              onDeleteComparison={handleDeleteComparison}
              onOpenInfographic={() => setActiveView('infographic')}
              onOpenSimulator={() => setActiveView('simulator')}
            />
          )}

          {activeView === 'infographic' && (
            <InfographicView
              teamA={teamA}
              teamB={teamB}
              metricsA={metricsA}
              metricsB={metricsB}
              allTeams={teams}
              adjustedMode={adjustedMode}
              onToggleAdjustedMode={setAdjustedMode}
              simConfig={simConfig}
              onNotify={showToast}
            />
          )}

          {activeView === 'simulator' && (
            <SimulatorView
              teamA={teamA}
              teamB={teamB}
              allTeams={teams}
              config={simConfig}
              onChangeConfig={setSimConfig}
            />
          )}

          {activeView === 'standings' && (
            <StandingsView
              teams={teams}
              teamAId={teamA.id}
              teamBId={teamB.id}
              onAssignTeamA={(id) => {
                setTeamAId(id);
                setActiveView('duel');
                showToast('Équipe A mise à jour.');
              }}
              onAssignTeamB={(id) => {
                setTeamBId(id);
                setActiveView('duel');
                showToast('Équipe B mise à jour.');
              }}
            />
          )}

          {activeView === 'editor' && (
            <DataEditorView
              teams={teams}
              onUpdateTeam={handleUpdateTeam}
              onAddTeam={handleAddTeam}
              onResetAll={handleResetAll}
            />
          )}
        </main>
      </div>

      {/* Quiet Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-md shadow-md no-print"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
