import React, { useState } from 'react';
import { ArrowLeftRight } from 'lucide-react';
import { DivisionId, Team } from '../types/football';
import { getTeamPoints, sortDivisionStandings } from '../utils/analytics';
import { ClubCrest } from './ClubCrest';

interface TeamSelectorBarProps {
  teams: Team[];
  teamA: Team;
  teamB: Team;
  onSelectTeamA: (id: string) => void;
  onSelectTeamB: (id: string) => void;
  onSwap: () => void;
}

type DivFilter = 'ALL' | DivisionId;

export const TeamSelectorBar: React.FC<TeamSelectorBarProps> = ({
  teams,
  teamA,
  teamB,
  onSelectTeamA,
  onSelectTeamB,
  onSwap,
}) => {
  const [filterA, setFilterA] = useState<DivFilter>('ALL');
  const [filterB, setFilterB] = useState<DivFilter>('ALL');

  const p2bTeams = sortDivisionStandings(teams, 'P2-B');
  const p4dTeams = sortDivisionStandings(teams, 'P4-D');

  const renderOptions = (filter: DivFilter) => {
    const showP2 = filter === 'ALL' || filter === 'P2-B';
    const showP4 = filter === 'ALL' || filter === 'P4-D';
    return (
      <>
        {showP2 && (
          <optgroup label="2e Provinciale B — West-Vlaanderen">
            {p2bTeams.map((t, idx) => (
              <option key={t.id} value={t.id}>
                #{idx + 1} · {t.name} ({getTeamPoints(t)} pts)
              </option>
            ))}
          </optgroup>
        )}
        {showP4 && (
          <optgroup label="4e Provinciale D — West-Vlaanderen">
            {p4dTeams.map((t, idx) => (
              <option key={t.id} value={t.id}>
                #{idx + 1} · {t.name} ({getTeamPoints(t)} pts)
              </option>
            ))}
          </optgroup>
        )}
      </>
    );
  };

  return (
    <section
      aria-label="Sélection des deux équipes"
      className="bg-white border border-slate-200 rounded-lg p-4 lg:p-5 no-print"
    >
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-4 items-center">
        {/* Team A Selector */}
        <div className="space-y-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded text-xs font-mono font-semibold bg-teal-700 text-white shrink-0">
                A
              </span>
              <span className="text-xs font-semibold text-slate-700 truncate">
                Équipe A · {teamA.division}
              </span>
            </div>
            <div
              className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md shrink-0"
              role="group"
              aria-label="Filtrer la division de l'équipe A"
            >
              {(['ALL', 'P2-B', 'P4-D'] as DivFilter[]).map((div) => (
                <button
                  key={div}
                  type="button"
                  onClick={() => setFilterA(div)}
                  className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterA === div
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {div === 'ALL' ? 'Toutes' : div}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ClubCrest team={teamA} size="sm" />
            <select
              aria-label="Choisir l'équipe A"
              value={teamA.id}
              onChange={(e) => onSelectTeamA(e.target.value)}
              className="w-full min-w-0 h-10 px-3 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/30 focus:border-teal-700"
            >
              {renderOptions(filterA)}
            </select>
          </div>
        </div>

        {/* Swap Button */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onSwap}
            title="Inverser l'équipe A et l'équipe B"
            className="inline-flex items-center justify-center gap-2 h-10 px-3.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            <ArrowLeftRight className="w-4 h-4 text-slate-600" aria-hidden="true" />
            <span>Inverser</span>
          </button>
        </div>

        {/* Team B Selector */}
        <div className="space-y-2.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded text-xs font-mono font-semibold bg-blue-700 text-white shrink-0">
                B
              </span>
              <span className="text-xs font-semibold text-slate-700 truncate">
                Équipe B · {teamB.division}
              </span>
            </div>
            <div
              className="flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-md shrink-0"
              role="group"
              aria-label="Filtrer la division de l'équipe B"
            >
              {(['ALL', 'P2-B', 'P4-D'] as DivFilter[]).map((div) => (
                <button
                  key={div}
                  type="button"
                  onClick={() => setFilterB(div)}
                  className={`px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filterB === div
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {div === 'ALL' ? 'Toutes' : div}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ClubCrest team={teamB} size="sm" />
            <select
              aria-label="Choisir l'équipe B"
              value={teamB.id}
              onChange={(e) => onSelectTeamB(e.target.value)}
              className="w-full min-w-0 h-10 px-3 text-sm font-medium text-slate-900 bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-700/30 focus:border-blue-700"
            >
              {renderOptions(filterB)}
            </select>
          </div>
        </div>
      </div>
    </section>
  );
};
