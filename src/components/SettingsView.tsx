import React from 'react';
import {
  Ban,
  Bell,
  ChevronRight,
  EyeOff,
  Info,
  LogOut,
  Moon,
  Shield,
  SlidersHorizontal,
  Sun,
  User,
} from 'lucide-react';
import type { ThemeMode, UserPreferences } from '../types/app';

interface SettingsViewProps {
  theme: ThemeMode;
  prefs: UserPreferences;
  blockedCount: number;
  onToggleTheme: () => void;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onOpenMatchSettings: () => void;
  onOpenRules: () => void;
  onReturnLanding: () => void;
  onToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  theme,
  prefs,
  blockedCount,
  onToggleTheme,
  onUpdatePrefs,
  onOpenMatchSettings,
  onOpenRules,
  onReturnLanding,
  onToast,
}) => {
  return (
    <>
      <header className="panel-header">
        <h2 className="panel-title">Settings</h2>
      </header>

      <div className="panel-scroll settings-scroll">
        <div className="settings-section-label">Matching</div>
        <div className="settings-card">
          <button
            type="button"
            id="btn-settings-open-match"
            className="settings-row"
            onClick={onOpenMatchSettings}
          >
            <div className="settings-row-left">
              <SlidersHorizontal size={18} />
              <div>
                <div className="settings-row-title">Match Settings</div>
                <div className="settings-row-desc">
                  {prefs.matchScope === 'local'
                    ? `Local · ${prefs.detectedCountry}`
                    : 'International · Global matching'}
                </div>
              </div>
            </div>
            <ChevronRight size={16} className="muted-icon" />
          </button>

          <button
            type="button"
            id="btn-toggle-theme"
            className="settings-row"
            onClick={onToggleTheme}
          >
            <div className="settings-row-left">
              {theme === 'dark' ? <Moon size={18} /> : <Sun size={18} />}
              <div>
                <div className="settings-row-title">Appearance</div>
                <div className="settings-row-desc">
                  {theme === 'dark' ? 'Dark Mode' : 'Light Mode'}
                </div>
              </div>
            </div>
            <span className={`toggle-switch ${theme === 'dark' ? 'is-on' : ''}`} />
          </button>
        </div>

        <div className="settings-section-label">Preferences &amp; Privacy</div>
        <div className="settings-card">
          <button
            type="button"
            className="settings-row"
            onClick={() =>
              onToast('Guest session active · Trust Score 98/100')
            }
          >
            <div className="settings-row-left">
              <User size={18} />
              <div>
                <div className="settings-row-title">Account</div>
                <div className="settings-row-desc">Anonymous Guest · Trust 98/100</div>
              </div>
            </div>
            <ChevronRight size={16} className="muted-icon" />
          </button>

          <button
            type="button"
            className="settings-row"
            onClick={() =>
              onUpdatePrefs({ notifications: !prefs.notifications })
            }
          >
            <div className="settings-row-left">
              <Bell size={18} />
              <div>
                <div className="settings-row-title">Notifications</div>
                <div className="settings-row-desc">Incoming calls and friend messages</div>
              </div>
            </div>
            <span
              className={`toggle-switch ${prefs.notifications ? 'is-on' : ''}`}
            />
          </button>

          <button
            type="button"
            className="settings-row"
            onClick={() =>
              onUpdatePrefs({ hideIpRelay: !prefs.hideIpRelay })
            }
          >
            <div className="settings-row-left">
              <Shield size={18} />
              <div>
                <div className="settings-row-title">Hide IP Relay</div>
                <div className="settings-row-desc">
                  Route voice audio through encrypted TURN relay
                </div>
              </div>
            </div>
            <span
              className={`toggle-switch ${prefs.hideIpRelay ? 'is-on' : ''}`}
            />
          </button>

          <button
            type="button"
            className="settings-row"
            onClick={() =>
              onUpdatePrefs({
                anonymousAvatarMode: !prefs.anonymousAvatarMode,
              })
            }
          >
            <div className="settings-row-left">
              <EyeOff size={18} />
              <div>
                <div className="settings-row-title">Anonymous Silhouette Calls</div>
                <div className="settings-row-desc">
                  Hide portrait photos during stranger calls
                </div>
              </div>
            </div>
            <span
              className={`toggle-switch ${
                prefs.anonymousAvatarMode ? 'is-on' : ''
              }`}
            />
          </button>

          <button
            type="button"
            className="settings-row"
            onClick={() =>
              onToast(
                blockedCount === 0
                  ? 'No blocked users yet'
                  : `${blockedCount} user(s) blocked`
              )
            }
          >
            <div className="settings-row-left">
              <Ban size={18} />
              <div>
                <div className="settings-row-title">Blocked Users</div>
                <div className="settings-row-desc">{blockedCount} blocked</div>
              </div>
            </div>
            <ChevronRight size={16} className="muted-icon" />
          </button>
        </div>

        <div className="settings-section-label">Support</div>
        <div className="settings-card">
          <button type="button" className="settings-row" onClick={onOpenRules}>
            <div className="settings-row-left">
              <Info size={18} />
              <div>
                <div className="settings-row-title">Safety &amp; Guidelines</div>
                <div className="settings-row-desc">Talk2Stranger v1.0</div>
              </div>
            </div>
            <ChevronRight size={16} className="muted-icon" />
          </button>

          <button
            type="button"
            className="settings-row is-danger"
            onClick={onReturnLanding}
          >
            <div className="settings-row-left">
              <LogOut size={18} />
              <span className="settings-row-title">Return to Landing Page</span>
            </div>
          </button>
        </div>
      </div>
    </>
  );
};
