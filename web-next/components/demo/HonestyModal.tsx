"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import type { BackendKind, HonestyRow } from "@/lib/types";
import { BasisChip } from "./BasisChip";

interface HonestyModalProps {
  honesty: HonestyRow[];
  backend: BackendKind;
  fogSeason?: string;
  region?: string;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Honesty panel: claim | basis | source, plus badge legend and limits. */
export function HonestyModal({ honesty, backend, fogSeason, region, onClose }: HonestyModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (element) => element.offsetParent !== null
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="honesty-title" ref={dialogRef}>
        <div className="modal__header">
          <div>
            <p className="eyebrow">Provenance</p>
            <h2 id="honesty-title" className="modal__title">
              Honesty
            </h2>
          </div>
          <button ref={closeRef} type="button" className="icon-button" onClick={onClose} aria-label="Close honesty panel">
            <span aria-hidden="true">✕</span>
          </button>
        </div>

        <p className="modal__intro">
          Every claim carries its basis: <strong>measured</strong>, <strong>inferred</strong> or{" "}
          <strong>guessed</strong>. Here is what we know, what we estimate, and what we are guessing.
        </p>

        {backend === "mock" && (
          <p className="modal__note">
            You are viewing the built-in offline demo. Presets are synthetic fixtures replaying through the same
            decision model — not live data.
          </p>
        )}

        {honesty.length > 0 ? (
          <table className="honesty-table">
            <thead>
              <tr>
                <th scope="col">Claim</th>
                <th scope="col">Basis</th>
                <th scope="col">Source</th>
              </tr>
            </thead>
            <tbody>
              {honesty.map((row, index) => (
                <tr key={`${row.claim}-${index}`}>
                  <td data-label="Claim">{row.claim}</td>
                  <td data-label="Basis">
                    <BasisChip basis={row.basis} />
                  </td>
                  <td data-label="Source">{row.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No honesty rows were returned by the API.</p>
        )}

        <div className="modal__section">
          <h3 className="modal__subtitle">What the badges mean</h3>
          <ul className="modal__list">
            <li>
              <strong>LIVE ●</strong> — real feed from the API.
            </li>
            <li>
              <strong>REPLAY ◐</strong> — same engine, recorded data.
            </li>
            <li>
              <strong>SIMULATED ○</strong> — same engine, synthetic fixtures.
            </li>
          </ul>
        </div>

        <div className="modal__section">
          <h3 className="modal__subtitle">Limits</h3>
          <ul className="modal__list">
            <li>
              Fog Mode is a decision aid, not a guarantee. Data can be late or missing; platforms change. Always check
              station displays.
            </li>
            <li>
              Stale feed data never raises AT_RISK, and AT_RISK clears only on fresh evidence — a stale AT_RISK stays
              sticky; stale data alone is capped at WATCH, never UNKNOWN.
            </li>
            <li>
              UNKNOWN is reserved for missing data (no feed, null delay, cancelled leg), never for staleness alone.
            </li>
            <li>
              Platform chips show <strong>(PF 12)</strong> or <strong>(PF 12*)</strong> only when the feed reports a
              platform; tentative platforms are starred. Platforms are never cached.
            </li>
            <li>
              Fog priors are airport-proxy METAR estimates; fog constants are uncalibrated. Platform-change formula
              constants are inferred from a 15-station fixture.
            </li>
            <li>
              Fog protocol {fogSeason ?? "Dec 1 – Feb 28"} · region {region ?? "ap-south-1"} · sources: RailRadar
              (live, credited) · Open-Meteo (CC-BY-4.0) · railgrid-india (MIT) · pjay-in (CC-BY-4.0).
            </li>
          </ul>
        </div>

        <p className="modal__more">
          <Link href="/honesty/">Full honesty page: sources, licences, limitations and invariants →</Link>
        </p>
      </div>
    </div>
  );
}
