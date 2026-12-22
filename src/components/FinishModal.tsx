import React, { useState } from 'react';
import { Award, Check, Download, Image as ImageIcon, Map, RotateCcw } from 'lucide-react';
import {
  buildLapCardDataFromHud,
  downloadBlob,
  exportLapCardPng,
  loadDriverTag,
} from '../brand/lapCard';
import { BrandMark } from './BrandMark';
import { formatTime } from '../game/storage';
import type { HudSnapshot } from '../game/types';

interface FinishModalProps {
  hud: HudSnapshot;
  onRaceAgain: () => void;
  onChangeTrack: () => void;
  onOpenShareCard: () => void;
}

function ordinal(n: number): string {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
}

export const FinishModal: React.FC<FinishModalProps> = ({
  hud,
  onRaceAgain,
  onChangeTrack,
  onOpenShareCard,
}) => {
  const isNewRecord = hud.newRaceRecord || hud.newLapRecord;
  const [downloading, setDownloading] = useState(false);
  const [quickSaved, setQuickSaved] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const handleQuickDownload = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      const data = buildLapCardDataFromHud(hud, loadDriverTag());
      const { blob, filename } = await exportLapCardPng(data, 'card');
      downloadBlob(blob, filename);
      setQuickSaved(true);
      window.setTimeout(() => setQuickSaved(false), 2000);
    } catch {
      setDownloadError('Could not export lap card PNG.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#171A21]/38 p-4 backdrop-blur-[2px]">
      <div className="ceramic-card-solid my-auto w-full max-w-md rounded-3xl p-5 sm:p-6">
        {/* Official Rally Timing Slip Header */}
        <div className="flex items-start justify-between gap-2 border-b border-dashed border-[#171A21]/20 pb-4">
          <div className="flex items-start gap-3">
            <BrandMark variant="badge" size={42} className="mt-0.5 h-10 w-10 shrink-0" />
            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] text-[#5A6170] uppercase">
                Official Timing Slip · {hud.mode === 'timetrial' ? 'Time Trial' : 'Grand Prix'}
              </div>
              <h2 className="font-display mt-1 text-3xl font-extrabold leading-none text-[#171A21] sm:text-4xl">
                {hud.mode === 'timetrial' ? 'FINISH' : `${ordinal(hud.position)} PLACE`}
              </h2>
              <p className="mt-1 text-xs font-semibold text-[#5A6170]">{hud.trackName}</p>
            </div>
          </div>

          {isNewRecord && (
            <div className="flex items-center gap-1 rounded-full border border-[#C99600]/40 bg-[#F2B705] px-3 py-1 text-[10px] font-extrabold text-[#171A21] uppercase shadow-sm">
              <Award className="h-3.5 w-3.5" aria-hidden="true" />
              New Record
            </div>
          )}
        </div>

        {/* Summary stat wells */}
        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <div className="ceramic-well rounded-2xl p-3">
            <div className="text-[10px] font-bold tracking-[0.12em] text-[#5A6170] uppercase">
              Total Time
            </div>
            <div className="font-mono-tab mt-0.5 text-xl font-bold text-[#171A21]">
              {formatTime(hud.raceTime)}
            </div>
          </div>
          <div className="ceramic-well rounded-2xl p-3">
            <div className="text-[10px] font-bold tracking-[0.12em] text-[#5A6170] uppercase">
              Best Lap
            </div>
            <div className="font-mono-tab mt-0.5 text-xl font-bold text-[#E6392E]">
              {formatTime(hud.bestLapTime)}
            </div>
          </div>
        </div>

        {/* Standings slip with dotted leaders */}
        {hud.mode === 'race' && (
          <div className="mt-4 rounded-2xl border border-[#171A21]/10 bg-white/85 px-3.5 py-2">
            {hud.standings.map((row) => (
              <div
                key={row.id}
                className={`flex items-center gap-2 py-2 ${
                  row.isPlayer ? 'font-extrabold text-[#171A21]' : 'text-[#171A21]/85'
                }`}
              >
                <span className="font-display w-8 text-xs font-extrabold">
                  {ordinal(row.position)}
                </span>
                <span
                  className="h-3 w-3 shrink-0 rounded-full border border-[#171A21]/20"
                  style={{ backgroundColor: row.livery.body }}
                />
                <span className="text-xs font-bold whitespace-nowrap">{row.name}</span>
                <span className="timing-leader h-2 flex-1" aria-hidden="true" />
                <span className="font-mono-tab text-xs font-bold whitespace-nowrap">
                  {row.finished
                    ? formatTime(row.finishTime)
                    : row.position === 1
                    ? 'LEADER'
                    : `+${row.gapSeconds.toFixed(1)}s`}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* 4 Sector splits for Time Trial */}
        {hud.mode === 'timetrial' && (
          <div className="mt-4 rounded-2xl border border-[#171A21]/10 bg-white/85 p-3">
            <div className="mb-2 text-[10px] font-bold tracking-[0.14em] text-[#5A6170] uppercase">
              Best Sector Splits
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="ceramic-well rounded-xl p-2 text-center">
                  <div className="text-[10px] font-bold text-[#5A6170]">S{idx + 1}</div>
                  <div className="font-mono-tab text-xs font-bold text-[#171A21]">
                    {hud.bestSectorSplits[idx] ? `${hud.bestSectorSplits[idx].toFixed(2)}s` : '--'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Compact Share Card + One-Click PNG Download row */}
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenShareCard}
            className="ceramic-btn flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-white px-4 py-2.5 text-xs font-extrabold tracking-wide text-[#171A21] uppercase"
          >
            <ImageIcon className="h-3.5 w-3.5 text-[#1E4ED8]" aria-hidden="true" />
            SHARE CARD
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleQuickDownload()}
            aria-label="Download lap card PNG"
            title="Download 1200×630 lap card PNG"
            className="ceramic-btn flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#171A21] disabled:opacity-60"
          >
            {quickSaved ? (
              <Check className="h-4 w-4 text-[#1C9B68]" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4 text-[#E6392E]" aria-hidden="true" />
            )}
          </button>
        </div>

        {downloadError && (
          <p className="mt-2 text-center text-[11px] font-bold text-[#9B1C14]" role="alert">
            {downloadError}
          </p>
        )}

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            data-start="true"
            onClick={onRaceAgain}
            className="enamel-cta flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-4 py-3 font-display text-lg font-extrabold"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            RACE AGAIN
          </button>
          <button
            type="button"
            onClick={onChangeTrack}
            className="ceramic-btn flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#ECE5D6] px-4 py-3 font-display text-lg font-bold text-[#171A21]"
          >
            <Map className="h-4 w-4" aria-hidden="true" />
            TRACKS
          </button>
        </div>
      </div>
    </div>
  );
};
