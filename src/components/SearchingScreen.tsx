import React, { useEffect, useState } from 'react';
import {
  Check,
  Clock,
  Heart,
  Lightbulb,
  MoreVertical,
  SlidersHorizontal,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import type { MatchMode, ThemeMode, UserPreferences } from '../types/app';
import { APP_IMAGES } from '../assets/images';
import { BrandLogo } from './BrandLogo';

interface SearchingScreenProps {
  mode: MatchMode;
  theme: ThemeMode;
  prefs: UserPreferences;
  queueHint?: string;
  showDemoFallback?: boolean;
  onInstantDemo?: () => void;
  onCancel: () => void;
  onOpenPrefs: () => void;
  onOpenSettings?: () => void;
}

export const SearchingScreen: React.FC<SearchingScreenProps> = ({
  mode,
  theme,
  prefs,
  queueHint,
  showDemoFallback = false,
  onInstantDemo,
  onCancel,
  onOpenPrefs,
  onOpenSettings,
}) => {
  const [filterStep, setFilterStep] = useState(3);

  useEffect(() => {
    setFilterStep(3);
    const t1 = window.setTimeout(() => setFilterStep(4), 1600);
    const t2 = window.setTimeout(() => setFilterStep(5), 3400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [mode, prefs.region, prefs.detectedCountry, prefs.matchScope]);

  const locationLabel =
    prefs.matchScope === 'local'
      ? `${prefs.localDivision && !prefs.localDivision.startsWith('Any') ? `${prefs.localDivision}, ` : ''}${prefs.detectedCountry}`
      : 'Worldwide';

  const openSettings = () => {
    if (onOpenSettings) {
      onOpenSettings();
    } else {
      onOpenPrefs();
    }
  };

  return (
    <div
      className={`searching-screen ${theme === 'dark' ? 'is-dark' : 'is-light'}`}
      id="searching-screen"
    >
      {/* Subtle Lakeside Backdrop (exact pasted_8.png) */}
      <img
        src={theme === 'dark' ? APP_IMAGES.lakeDark : APP_IMAGES.lakeLight}
        alt=""
        className="searching-bg"
      />
      <div className="searching-scrim" aria-hidden="true" />

      {/* Header */}
      <header className="searching-header">
        <BrandLogo greenWave />
        <button
          type="button"
          className="searching-more-btn"
          aria-label="Match settings"
          onClick={openSettings}
        >
          <MoreVertical size={18} />
        </button>
      </header>

      <div className="searching-content">
        {/* Concentric Emerald Radar */}
        <div className="searching-radar" aria-hidden="true">
          <div className="radar-arc-spin" />
          <div className="radar-circle radar-circle--outer" />
          <div className="radar-circle radar-circle--mid" />
          <div className="radar-core">
            <Users size={28} strokeWidth={2} />
          </div>
        </div>

        <h2 className="searching-title">Finding someone...</h2>
        <p className="searching-subtitle">
          <span>
            {queueHint ||
              (mode === 'voice'
                ? 'Matching you with a random stranger'
                : 'Matching you for a live text chat')}
          </span>
          <Heart size={14} className="text-emerald" strokeWidth={2.2} />
        </p>

        {/* 5-Column Filter Progress Card (exact pasted_8.png) */}
        <div className="filter-progress-card">
          <div className="filter-progress-head">
            <span className="filter-progress-left">
              <SlidersHorizontal size={14} />
              <span>Applying your filters...</span>
            </span>
            <span className="filter-count-badge">{filterStep} / 5</span>
          </div>

          <div className="filter-columns">
            <div className="filter-col">
              <span className="filter-dot is-done">
                <Check size={12} strokeWidth={3} />
              </span>
              <span className="filter-col-label">Online Users</span>
            </div>

            <div className="filter-col">
              <span className="filter-dot is-done">
                <Check size={12} strokeWidth={3} />
              </span>
              <span className="filter-col-label">{locationLabel}</span>
            </div>

            <div className="filter-col">
              <span className="filter-dot is-done">
                <Check size={12} strokeWidth={3} />
              </span>
              <span className="filter-col-label">18+</span>
            </div>

            <div className="filter-col">
              <span
                className={`filter-dot ${
                  filterStep >= 4 ? 'is-done' : 'is-checking'
                }`}
              >
                {filterStep >= 4 && <Check size={12} strokeWidth={3} />}
              </span>
              <span className="filter-col-label">
                {prefs.genderPref === 'any'
                  ? 'Gender'
                  : prefs.genderPref === 'male'
                    ? 'Male'
                    : 'Female'}
              </span>
            </div>

            <div className="filter-col">
              <span
                className={`filter-dot ${
                  filterStep >= 5
                    ? 'is-done'
                    : filterStep === 4
                      ? 'is-checking'
                      : 'is-pending'
                }`}
              >
                {filterStep >= 5 && <Check size={12} strokeWidth={3} />}
              </span>
              <span className="filter-col-label">Interests</span>
            </div>
          </div>
        </div>

        {/* 3D Circularly Orbiting Transparent Profile Cards (exact pasted_8.png) */}
        <div className="orbit-carousel-stage" aria-hidden="true">
          <div className="orbit-track-ring" />
          <div className="orbit-spinner">
            <div className="orbit-card orbit-card--1">
              <User size={40} strokeWidth={1.6} />
            </div>
            <div className="orbit-card orbit-card--2">
              <User size={40} strokeWidth={1.6} />
            </div>
            <div className="orbit-card orbit-card--3">
              <User size={40} strokeWidth={1.6} />
            </div>
          </div>
        </div>

        {/* Status Card (exact pasted_8.png) */}
        <div className="searching-status-card">
          <span className="searching-status-icon">
            <Sparkles size={16} />
          </span>
          <div className="searching-status-copy">
            <strong>Looking for a suitable person...</strong>
            <span>
              <Clock size={12} />
              This might take a few seconds
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="searching-actions">
          <button
            type="button"
            id="btn-cancel-search"
            className="btn-cancel-search"
            onClick={onCancel}
          >
            <X size={15} />
            <span>Cancel Search</span>
          </button>

          {showDemoFallback && onInstantDemo && (
            <button
              type="button"
              id="btn-try-demo-match"
              className="btn-primary btn-sm"
              onClick={onInstantDemo}
            >
              Connect Demo Partner Now
            </button>
          )}
        </div>

        {/* Tip Strip */}
        <div className="searching-tip">
          <Lightbulb size={13} className="text-emerald" />
          <span>
            Tip: You can adjust your search filters in{' '}
            <button type="button" className="tip-link" onClick={openSettings}>
              Settings
            </button>
          </span>
        </div>
      </div>
    </div>
  );
};
