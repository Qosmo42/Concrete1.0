import React, { useEffect, useRef, useState } from 'react';
import { Plus, RotateCcw, Save, Upload, X } from 'lucide-react';
import { DivisionId, MatchResult, Team } from '../types/football';
import { getTeamPoints, sortDivisionStandings } from '../utils/analytics';
import { processLogoFile } from '../utils/logoUpload';
import { ClubCrest } from './ClubCrest';

interface DataEditorViewProps {
  teams: Team[];
  onUpdateTeam: (updated: Team) => void;
  onAddTeam: (created: Team) => void;
  onResetAll: () => void;
}

export const DataEditorView: React.FC<DataEditorViewProps> = ({
  teams,
  onUpdateTeam,
  onAddTeam,
  onResetAll,
}) => {
  const [selectedId, setSelectedId] = useState<string>(teams[0]?.id ?? '');
  const [draft, setDraft] = useState<Team | null>(teams[0] ?? null);
  const [showNewForm, setShowNewForm] = useState(false);

  const [newName, setNewName] = useState('');
  const [newDivision, setNewDivision] = useState<DivisionId>('P4-D');
  const [newMunicipality, setNewMunicipality] = useState('');
  const [newColor, setNewColor] = useState('#0F766E');
  const [newLogoDataUrl, setNewLogoDataUrl] = useState<string | undefined>(undefined);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  const editLogoInputRef = useRef<HTMLInputElement | null>(null);
  const newLogoInputRef = useRef<HTMLInputElement | null>(null);

  const selectedTeam = teams.find((t) => t.id === selectedId) ?? teams[0];

  useEffect(() => {
    if (selectedTeam) {
      setDraft({
        ...selectedTeam,
        form: [...selectedTeam.form],
        home: { ...selectedTeam.home },
        away: { ...selectedTeam.away },
      });
      setLogoError(null);
    }
  }, [selectedId, selectedTeam]);

  const handleEditLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !draft) return;
    setLogoError(null);
    setIsUploadingLogo(true);
    try {
      const dataUrl = await processLogoFile(file);
      const updated: Team = { ...draft, logoDataUrl: dataUrl };
      setDraft(updated);
      onUpdateTeam(updated);
    } catch (err) {
      setLogoError(
        err instanceof Error ? err.message : "Erreur lors de l'importation du logo."
      );
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleRemoveEditLogo = () => {
    if (!draft) return;
    const updated: Team = { ...draft, logoDataUrl: undefined };
    setDraft(updated);
    onUpdateTeam(updated);
    setLogoError(null);
  };

  const handleNewLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoError(null);
    try {
      const dataUrl = await processLogoFile(file);
      setNewLogoDataUrl(dataUrl);
    } catch (err) {
      setLogoError(
        err instanceof Error ? err.message : "Erreur lors de l'importation du logo."
      );
    }
  };

  const p2b = sortDivisionStandings(teams, 'P2-B');
  const p4d = sortDivisionStandings(teams, 'P4-D');

  const updateSplit = (
    side: 'home' | 'away',
    field: 'wins' | 'draws' | 'losses' | 'goalsFor' | 'goalsAgainst',
    value: number
  ) => {
    if (!draft) return;
    const safeVal = Math.max(0, Math.floor(value || 0));
    const nextSide = {
      ...draft[side],
      [field]: safeVal,
    };
    nextSide.played = nextSide.wins + nextSide.draws + nextSide.losses;

    const otherSide = side === 'home' ? draft.away : draft.home;
    const home = side === 'home' ? nextSide : otherSide;
    const away = side === 'away' ? nextSide : otherSide;

    setDraft({
      ...draft,
      home,
      away,
      played: home.played + away.played,
      wins: home.wins + away.wins,
      draws: home.draws + away.draws,
      losses: home.losses + away.losses,
      goalsFor: home.goalsFor + away.goalsFor,
      goalsAgainst: home.goalsAgainst + away.goalsAgainst,
    });
  };

  const toggleFormResult = (index: number) => {
    if (!draft) return;
    const cycle: MatchResult[] = ['V', 'N', 'D'];
    const current = draft.form[index] ?? 'V';
    const next = cycle[(cycle.indexOf(current) + 1) % cycle.length];
    const nextForm = [...draft.form];
    nextForm[index] = next;
    setDraft({ ...draft, form: nextForm, recentMatches: undefined });
  };

  const handleSaveDraft = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const cleanName = draft.name.trim() || selectedTeam?.name || 'Club';
    const cleanShort =
      draft.shortName.trim() ||
      (cleanName.length > 16 ? cleanName.slice(0, 16) : cleanName);
    const cleanCode =
      draft.code
        .trim()
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 3)
        .toUpperCase() ||
      cleanName
        .replace(/[^A-Za-z]/g, '')
        .slice(0, 3)
        .toUpperCase() ||
      'CLB';

    onUpdateTeam({
      ...draft,
      name: cleanName,
      shortName: cleanShort,
      code: cleanCode,
      municipality: draft.municipality.trim() || 'West-Vlaanderen',
      stadium: draft.stadium.trim() || `Terrein ${cleanShort}`,
    });
  };

  const handleCreateClub = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const id = `custom-${Date.now()}`;
    const code = trimmed
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 3)
      .toUpperCase() || 'CLB';

    const created: Team = {
      id,
      name: trimmed,
      shortName: trimmed.length > 16 ? trimmed.slice(0, 16) : trimmed,
      code,
      division: newDivision,
      municipality: newMunicipality.trim() || 'West-Vlaanderen',
      stadium: `Terrein ${trimmed}`,
      primaryColor: newColor,
      secondaryColor: '#FFFFFF',
      played: 10,
      wins: 5,
      draws: 2,
      losses: 3,
      goalsFor: 20,
      goalsAgainst: 16,
      cleanSheets: 3,
      failedToScore: 2,
      form: ['V', 'N', 'V', 'D', 'V'],
      home: { played: 5, wins: 3, draws: 1, losses: 1, goalsFor: 12, goalsAgainst: 7 },
      away: { played: 5, wins: 2, draws: 1, losses: 2, goalsFor: 8, goalsAgainst: 9 },
      logoDataUrl: newLogoDataUrl,
      isCustom: true,
    };

    onAddTeam(created);
    setSelectedId(created.id);
    setNewName('');
    setNewMunicipality('');
    setNewLogoDataUrl(undefined);
    setShowNewForm(false);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-5 lg:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Éditeur de clubs &amp; statistiques
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Renommez un club, importez son logo officiel, personnalisez ses couleurs ou actualisez les résultats (sauvegarde locale).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Ajouter un club</span>
            </button>
            <button
              type="button"
              onClick={onResetAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Réinitialiser 2025–2026</span>
            </button>
          </div>
        </div>

        {/* Optional New Team Form */}
        {showNewForm && (
          <form
            onSubmit={handleCreateClub}
            className="mt-5 p-4 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-4">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nom du club
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex : K.S.K. Elverdinge"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Série
              </label>
              <select
                value={newDivision}
                onChange={(e) => setNewDivision(e.target.value as DivisionId)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-md"
              >
                <option value="P2-B">P2-B</option>
                <option value="P4-D">P4-D</option>
              </select>
            </div>
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Commune
              </label>
              <input
                type="text"
                value={newMunicipality}
                onChange={(e) => setNewMunicipality(e.target.value)}
                placeholder="Ex : Ieper"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md"
              />
            </div>
            <div className="md:col-span-3 flex items-center gap-2">
              <input
                ref={newLogoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleNewLogoChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => newLogoInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-md cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{newLogoDataUrl ? 'Logo prêt' : 'Logo'}</span>
              </button>
              <input
                type="color"
                aria-label="Couleur principale"
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                className="w-10 h-9 p-0.5 bg-white border border-slate-300 rounded-md cursor-pointer shrink-0"
              />
              <button
                type="submit"
                className="flex-1 h-9 px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer whitespace-nowrap"
              >
                Créer
              </button>
            </div>
          </form>
        )}

        {/* Team Picker + Editor Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5">
          {/* Left Club Selector List */}
          <div className="lg:col-span-4 border border-slate-200 rounded-md overflow-hidden max-h-[540px] overflow-y-auto">
            <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
              2e Provinciale B ({p2b.length})
            </div>
            <div className="divide-y divide-slate-100">
              {p2b.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                    selectedId === t.id
                      ? 'bg-slate-900 text-white'
                      : 'hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <span className="font-medium truncate">{t.name}</span>
                  <span className="font-mono tabular-nums opacity-80 shrink-0">
                    {getTeamPoints(t)} pts
                  </span>
                </button>
              ))}
            </div>
            <div className="px-3 py-2 bg-slate-50 border-y border-slate-200 text-xs font-semibold text-slate-600">
              4e Provinciale D ({p4d.length})
            </div>
            <div className="divide-y divide-slate-100">
              {p4d.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedId(t.id)}
                  className={`w-full px-3 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                    selectedId === t.id
                      ? 'bg-slate-900 text-white'
                      : 'hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <span className="font-medium truncate">{t.name}</span>
                  <span className="font-mono tabular-nums opacity-80 shrink-0">
                    {getTeamPoints(t)} pts
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Right Editor Form */}
          {draft && (
            <form onSubmit={handleSaveDraft} className="lg:col-span-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <ClubCrest team={draft} size="md" />
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">{draft.name}</h2>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">
                      {draft.division} · Total calculé : {draft.played} J ·{' '}
                      {getTeamPoints(draft)} pts · {draft.goalsFor} BP / {draft.goalsAgainst} BC
                    </p>
                  </div>
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Enregistrer les modifications</span>
                </button>
              </div>

              {/* Club Identity */}
              <div className="pb-4 border-b border-slate-100 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-xs font-semibold text-slate-800">
                    Identité &amp; logo du club
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={editLogoInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleEditLogoChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isUploadingLogo}
                      onClick={() => editLogoInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {isUploadingLogo
                          ? 'Importation…'
                          : draft.logoDataUrl
                          ? 'Remplacer le logo'
                          : 'Importer un logo'}
                      </span>
                    </button>
                    {draft.logoDataUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveEditLogo}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-white hover:bg-red-50 border border-red-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Retirer</span>
                      </button>
                    )}
                  </div>
                </div>

                {logoError && (
                  <p role="alert" className="text-xs text-red-700">
                    {logoError}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-5">
                    <label
                      htmlFor="edit-club-name"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Nom complet du club
                    </label>
                    <input
                      id="edit-club-name"
                      type="text"
                      required
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      className="w-full h-9 px-2.5 text-xs font-medium bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor="edit-club-short"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Nom court (graphiques)
                    </label>
                    <input
                      id="edit-club-short"
                      type="text"
                      value={draft.shortName}
                      onChange={(e) => setDraft({ ...draft, shortName: e.target.value })}
                      className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="edit-club-code"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Code (3 car.)
                    </label>
                    <input
                      id="edit-club-code"
                      type="text"
                      maxLength={3}
                      value={draft.code}
                      onChange={(e) =>
                        setDraft({ ...draft, code: e.target.value.toUpperCase() })
                      }
                      className="w-full h-9 px-2.5 text-xs font-mono uppercase bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="edit-club-div"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Série
                    </label>
                    <select
                      id="edit-club-div"
                      value={draft.division}
                      onChange={(e) =>
                        setDraft({ ...draft, division: e.target.value as DivisionId })
                      }
                      className="w-full h-9 px-2 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                    >
                      <option value="P2-B">P2-B</option>
                      <option value="P4-D">P4-D</option>
                    </select>
                  </div>

                  <div className="sm:col-span-4">
                    <label
                      htmlFor="edit-club-city"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Commune
                    </label>
                    <input
                      id="edit-club-city"
                      type="text"
                      value={draft.municipality}
                      onChange={(e) => setDraft({ ...draft, municipality: e.target.value })}
                      className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label
                      htmlFor="edit-club-stadium"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Terrain / Stade
                    </label>
                    <input
                      id="edit-club-stadium"
                      type="text"
                      value={draft.stadium}
                      onChange={(e) => setDraft({ ...draft, stadium: e.target.value })}
                      className="w-full h-9 px-2.5 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="edit-club-color1"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Couleur 1
                    </label>
                    <input
                      id="edit-club-color1"
                      type="color"
                      value={draft.primaryColor}
                      onChange={(e) => setDraft({ ...draft, primaryColor: e.target.value })}
                      className="w-full h-9 p-0.5 bg-slate-50 border border-slate-300 rounded-md cursor-pointer"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="edit-club-color2"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Couleur 2
                    </label>
                    <input
                      id="edit-club-color2"
                      type="color"
                      value={draft.secondaryColor}
                      onChange={(e) => setDraft({ ...draft, secondaryColor: e.target.value })}
                      className="w-full h-9 p-0.5 bg-slate-50 border border-slate-300 rounded-md cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Home Stats */}
              <div>
                <h3 className="text-xs font-semibold text-slate-800 mb-2.5">
                  Bilan à domicile ({draft.home.played} matchs)
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <NumField
                    label="Victoires"
                    value={draft.home.wins}
                    onChange={(v) => updateSplit('home', 'wins', v)}
                  />
                  <NumField
                    label="Nuls"
                    value={draft.home.draws}
                    onChange={(v) => updateSplit('home', 'draws', v)}
                  />
                  <NumField
                    label="Défaites"
                    value={draft.home.losses}
                    onChange={(v) => updateSplit('home', 'losses', v)}
                  />
                  <NumField
                    label="Buts pour"
                    value={draft.home.goalsFor}
                    onChange={(v) => updateSplit('home', 'goalsFor', v)}
                  />
                  <NumField
                    label="Buts contre"
                    value={draft.home.goalsAgainst}
                    onChange={(v) => updateSplit('home', 'goalsAgainst', v)}
                  />
                </div>
              </div>

              {/* Away Stats */}
              <div>
                <h3 className="text-xs font-semibold text-slate-800 mb-2.5">
                  Bilan à l&apos;extérieur ({draft.away.played} matchs)
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <NumField
                    label="Victoires"
                    value={draft.away.wins}
                    onChange={(v) => updateSplit('away', 'wins', v)}
                  />
                  <NumField
                    label="Nuls"
                    value={draft.away.draws}
                    onChange={(v) => updateSplit('away', 'draws', v)}
                  />
                  <NumField
                    label="Défaites"
                    value={draft.away.losses}
                    onChange={(v) => updateSplit('away', 'losses', v)}
                  />
                  <NumField
                    label="Buts pour"
                    value={draft.away.goalsFor}
                    onChange={(v) => updateSplit('away', 'goalsFor', v)}
                  />
                  <NumField
                    label="Buts contre"
                    value={draft.away.goalsAgainst}
                    onChange={(v) => updateSplit('away', 'goalsAgainst', v)}
                  />
                </div>
              </div>

              {/* Secondary Indicators + Form */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
                <NumField
                  label="Clean sheets (total)"
                  value={draft.cleanSheets}
                  onChange={(v) =>
                    setDraft({ ...draft, cleanSheets: Math.min(draft.played, Math.max(0, v)) })
                  }
                />
                <NumField
                  label="Matchs sans marquer"
                  value={draft.failedToScore}
                  onChange={(v) =>
                    setDraft({ ...draft, failedToScore: Math.min(draft.played, Math.max(0, v)) })
                  }
                />
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1.5">
                    Série récente (cliquer pour basculer)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {draft.form.map((res, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => toggleFormResult(idx)}
                        className={`w-9 h-9 font-mono text-xs font-bold rounded border cursor-pointer transition-colors ${
                          res === 'V'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : res === 'N'
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : 'bg-red-50 text-red-800 border-red-300'
                        }`}
                      >
                        {res}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </form>
          )}
        </div>
      </section>
    </div>
  );
};

interface NumFieldProps {
  label: string;
  value: number;
  onChange: (val: number) => void;
}

const NumField: React.FC<NumFieldProps> = ({ label, value, onChange }) => (
  <div>
    <label className="block text-[11px] font-medium text-slate-600 mb-1">{label}</label>
    <input
      type="number"
      min={0}
      max={200}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full h-9 px-2.5 text-sm font-mono tabular-nums bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-slate-900/20 focus:border-slate-900"
    />
  </div>
);
