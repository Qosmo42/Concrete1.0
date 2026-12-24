import React, { useState } from 'react';
import {
  ArrowLeft,
  Ban,
  ChevronDown,
  ChevronUp,
  Globe,
  GraduationCap,
  Heart,
  Info,
  Languages,
  MapPin,
  MessageSquare,
  Phone,
  Star,
  Users,
} from 'lucide-react';
import type { UserPreferences } from '../types/app';
import {
  AGE_RANGE_OPTIONS,
  INTEREST_CATEGORIES,
  INTERNATIONAL_COUNTRIES,
  LOCAL_GEO_CONFIG,
} from '../data/matchData';
import { LANGUAGE_OPTIONS } from '../data/mockData';
import { CountryFlag } from './CountryFlag';

interface MatchSettingsViewProps {
  prefs: UserPreferences;
  onUpdate: (patch: Partial<UserPreferences>) => void;
  onSaveAndClose: () => void;
  onBack: () => void;
}

export const MatchSettingsView: React.FC<MatchSettingsViewProps> = ({
  prefs,
  onUpdate,
  onSaveAndClose,
  onBack,
}) => {
  const [interestsExpanded, setInterestsExpanded] = useState(false);
  const [intlPicker, setIntlPicker] = useState<'none' | 'priority' | 'avoid'>('none');

  const localConfig =
    LOCAL_GEO_CONFIG[prefs.detectedCountry] || LOCAL_GEO_CONFIG.Bangladesh;

  const districtOptions =
    (prefs.localDivision && localConfig.districtsByDivision[prefs.localDivision]) || [
      `Any ${localConfig.districtLabel}`,
    ];

  const toggleInterest = (tag: string) => {
    const exists = prefs.interests.includes(tag);
    const next = exists
      ? prefs.interests.filter((t) => t !== tag)
      : [...prefs.interests, tag].slice(0, 8);
    onUpdate({ interests: next });
  };

  const toggleCountryList = (field: 'priorityCountries' | 'avoidCountries', country: string) => {
    const list = prefs[field];
    const otherField =
      field === 'priorityCountries' ? 'avoidCountries' : 'priorityCountries';
    const exists = list.includes(country);
    const next = exists
      ? list.filter((c) => c !== country)
      : [...list, country];
    // Prevent same country from appearing in both Priority and Avoid
    const cleanedOther = prefs[otherField].filter((c) => c !== country);
    onUpdate({ [field]: next, [otherField]: cleanedOther });
  };

  const handleScopeSwitch = (scope: 'local' | 'international') => {
    onUpdate({
      matchScope: scope,
      region: scope === 'local' ? prefs.detectedCountry : 'Worldwide',
    });
  };

  return (
    <div className="match-settings-page" id="match-settings-view">
      {/* Header matching pasted_9.png */}
      <header className="ms-header">
        <button type="button" className="icon-btn-flat" onClick={onBack} aria-label="Back">
          <ArrowLeft size={19} />
        </button>
        <h2 className="ms-header-title">Match Settings</h2>
        <button
          type="button"
          className="icon-btn-flat"
          aria-label="Matching info"
          title="Priority countries are matched first; avoided countries are filtered out."
        >
          <Info size={18} />
        </button>
      </header>

      <div className="ms-scroll">
        <div className="ms-intro">
          <h3>Customize Your Match</h3>
          <p>Find someone who vibes with you.</p>
        </div>

        {/* Scope Selector Card (Auto-detected Local vs International) */}
        <div className="ms-card">
          <div className="ms-scope-row">
            <div className="ms-detected-badge">
              <CountryFlag country={prefs.detectedCountry} size="md" />
              <div>
                <div className="ms-detected-kicker">Auto-detected location</div>
                <div className="ms-detected-country">{prefs.detectedCountry}</div>
              </div>
            </div>

            <div className="segmented-control" role="tablist" aria-label="Matching scope">
              <button
                type="button"
                role="tab"
                aria-selected={prefs.matchScope === 'local'}
                className={`segmented-btn ${prefs.matchScope === 'local' ? 'is-active' : ''}`}
                onClick={() => handleScopeSwitch('local')}
              >
                Local
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={prefs.matchScope === 'international'}
                className={`segmented-btn ${prefs.matchScope === 'international' ? 'is-active' : ''}`}
                onClick={() => handleScopeSwitch('international')}
              >
                Global
              </button>
            </div>
          </div>

          {prefs.matchScope === 'local' ? (
            <div className="ms-local-grid">
              <label className="ms-field-row">
                <span className="ms-field-left">
                  <MapPin size={17} />
                  <span>{localConfig.divisionLabel}</span>
                </span>
                <select
                  className="inline-select"
                  value={prefs.localDivision}
                  onChange={(e) =>
                    onUpdate({
                      localDivision: e.target.value,
                      localDistrict: `Any ${localConfig.districtLabel}`,
                    })
                  }
                >
                  {localConfig.divisions.map((div) => (
                    <option key={div} value={div}>
                      {div}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ms-field-row">
                <span className="ms-field-left">
                  <Globe size={17} />
                  <span>{localConfig.districtLabel}</span>
                </span>
                <select
                  className="inline-select"
                  value={prefs.localDistrict}
                  onChange={(e) => onUpdate({ localDistrict: e.target.value })}
                >
                  {districtOptions.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </label>

              <label className="ms-field-row">
                <span className="ms-field-left">
                  <GraduationCap size={17} />
                  <span>University</span>
                </span>
                <select
                  className="inline-select"
                  value={prefs.localUniversity}
                  onChange={(e) => onUpdate({ localUniversity: e.target.value })}
                >
                  {localConfig.universities.map((uni) => (
                    <option key={uni} value={uni}>
                      {uni}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : (
            <div className="ms-intl-block">
              <button
                type="button"
                className="ms-field-row ms-field-row--btn"
                onClick={() =>
                  setIntlPicker((p) => (p === 'priority' ? 'none' : 'priority'))
                }
              >
                <span className="ms-field-left">
                  <Star size={17} className="text-emerald" />
                  <span>Priority Countries</span>
                </span>
                <span className="ms-field-val">
                  {prefs.priorityCountries.length > 0
                    ? `${prefs.priorityCountries.length} selected`
                    : 'Choose min 2'}
                  {intlPicker === 'priority' ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </span>
              </button>

              {prefs.priorityCountries.length > 0 && intlPicker !== 'priority' && (
                <div className="ms-selected-flags">
                  {prefs.priorityCountries.map((c) => (
                    <span key={c} className="flag-chip is-emerald">
                      <CountryFlag country={c} size="sm" />
                      <span>{c}</span>
                    </span>
                  ))}
                </div>
              )}

              {intlPicker === 'priority' && (
                <div className="ms-country-picker">
                  <p className="ms-picker-hint">
                    Pick at least 2 countries to match with first.
                  </p>
                  <div className="ms-country-grid">
                    {INTERNATIONAL_COUNTRIES.map((country) => {
                      const active = prefs.priorityCountries.includes(country);
                      return (
                        <button
                          key={country}
                          type="button"
                          className={`country-select-chip ${active ? 'is-priority' : ''}`}
                          onClick={() => toggleCountryList('priorityCountries', country)}
                        >
                          <CountryFlag country={country} size="sm" />
                          <span>{country}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button
                type="button"
                className="ms-field-row ms-field-row--btn"
                onClick={() =>
                  setIntlPicker((p) => (p === 'avoid' ? 'none' : 'avoid'))
                }
              >
                <span className="ms-field-left">
                  <Ban size={17} className="text-danger" />
                  <span>Avoid Countries</span>
                </span>
                <span className="ms-field-val">
                  {prefs.avoidCountries.length > 0
                    ? `${prefs.avoidCountries.length} avoided`
                    : 'Choose min 2'}
                  {intlPicker === 'avoid' ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                </span>
              </button>

              {prefs.avoidCountries.length > 0 && intlPicker !== 'avoid' && (
                <div className="ms-selected-flags">
                  {prefs.avoidCountries.map((c) => (
                    <span key={c} className="flag-chip is-danger">
                      <CountryFlag country={c} size="sm" />
                      <span>{c}</span>
                    </span>
                  ))}
                </div>
              )}

              {intlPicker === 'avoid' && (
                <div className="ms-country-picker">
                  <p className="ms-picker-hint">
                    Pick at least 2 countries you prefer not to match with.
                  </p>
                  <div className="ms-country-grid">
                    {INTERNATIONAL_COUNTRIES.map((country) => {
                      const active = prefs.avoidCountries.includes(country);
                      return (
                        <button
                          key={country}
                          type="button"
                          className={`country-select-chip ${active ? 'is-avoid' : ''}`}
                          onClick={() => toggleCountryList('avoidCountries', country)}
                        >
                          <CountryFlag country={country} size="sm" />
                          <span>{country}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Core Match Card (matches pasted_9.png rows) */}
        <div className="ms-card">
          <label className="ms-field-row">
            <span className="ms-field-left">
              <Languages size={17} />
              <span>Language</span>
            </span>
            <select
              className="inline-select"
              value={prefs.language}
              onChange={(e) => onUpdate({ language: e.target.value })}
            >
              {LANGUAGE_OPTIONS.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="ms-field-row ms-field-row--btn"
            onClick={() => setInterestsExpanded((v) => !v)}
          >
            <span className="ms-field-left">
              <Heart size={17} />
              <span>Interests &amp; Vibes</span>
            </span>
            <span className="ms-field-val">
              {prefs.interests.length > 0
                ? `${prefs.interests.length} selected`
                : 'Any Interest'}
              {interestsExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </span>
          </button>

          {interestsExpanded && (
            <div className="ms-categories-wrap">
              {INTEREST_CATEGORIES.map((cat) => (
                <div key={cat.id} className="ms-category-group">
                  <div className="ms-category-title">{cat.label}</div>
                  <div className="chip-wrap">
                    {cat.items.map((tag) => {
                      const active = prefs.interests.includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`chip-btn ${active ? 'is-active' : ''}`}
                          onClick={() => toggleInterest(tag)}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          <label className="ms-field-row">
            <span className="ms-field-left">
              <Users size={17} />
              <span>Age Range</span>
            </span>
            <select
              className="inline-select"
              value={prefs.ageRange}
              onChange={(e) => onUpdate({ ageRange: e.target.value })}
            >
              {AGE_RANGE_OPTIONS.map((age) => (
                <option key={age} value={age}>
                  {age}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Mode Toggles Card (matches pasted_9.png) */}
        <div className="ms-card">
          <button
            type="button"
            className="ms-field-row ms-field-row--btn"
            onClick={() =>
              onUpdate({
                onlyVoiceCall: !prefs.onlyVoiceCall,
                onlyChat: !prefs.onlyVoiceCall ? false : prefs.onlyChat,
              })
            }
          >
            <span className="ms-field-left">
              <Phone size={17} />
              <span>Only Voice Call</span>
            </span>
            <span className={`toggle-switch ${prefs.onlyVoiceCall ? 'is-on' : ''}`} />
          </button>

          <button
            type="button"
            className="ms-field-row ms-field-row--btn"
            onClick={() =>
              onUpdate({
                onlyChat: !prefs.onlyChat,
                onlyVoiceCall: !prefs.onlyChat ? false : prefs.onlyVoiceCall,
              })
            }
          >
            <span className="ms-field-left">
              <MessageSquare size={17} />
              <span>Only Chat</span>
            </span>
            <span className={`toggle-switch ${prefs.onlyChat ? 'is-on' : ''}`} />
          </button>
        </div>

        <button
          type="button"
          id="btn-save-match-settings"
          className="btn-dark-solid btn-block"
          onClick={onSaveAndClose}
        >
          Save Settings
        </button>
      </div>
    </div>
  );
};
