import { useCallback, useEffect, useRef, useState } from 'react';
import type { AllRules, GameId, MatchConfig } from './types';
import { HomeScreen } from './components/HomeScreen';
import { SetupScreen } from './components/SetupScreen';
import { RulesModal } from './components/RulesModal';
import { InGameSettingsModal } from './components/InGameSettingsModal';
import { ChessGame } from './games/ChessGame';
import { CheckersGame } from './games/CheckersGame';
import { LudoGame } from './games/LudoGame';
import { TrilhaGame } from './games/TrilhaGame';
import type { ChessGameState } from './engines/chess';
import type { CheckersGameState } from './engines/checkers';
import type { LudoGameState } from './engines/ludo';
import type { TrilhaGameState } from './engines/trilha';
import { isSoundEnabled, playWoodTap, setSoundEnabled } from './utils/sound';
import { clearSavedMatch, loadSavedMatch, saveMatch, type SavedMatch } from './utils/storage';

type Screen =
  | { view: 'home' }
  | { view: 'setup'; game: GameId; previousConfig?: MatchConfig | null }
  | { view: 'play'; config: MatchConfig; restoredState?: unknown; matchKey: number };

function isFinishedGameState(game: GameId, state: unknown): boolean {
  if (!state || typeof state !== 'object') return false;
  const s = state as Record<string, unknown>;
  if (game === 'chess' || game === 'checkers') {
    return s.status !== 'playing';
  }
  if (game === 'ludo' || game === 'trilha') {
    return s.phase === 'finished';
  }
  return false;
}

export function App() {
  const [screen, setScreen] = useState<Screen>({ view: 'home' });
  const [soundOn, setSoundOn] = useState<boolean>(() => isSoundEnabled());
  const [rulesModal, setRulesModal] = useState<{ game: GameId; allowTabs: boolean } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedMatch, setSavedMatch] = useState<SavedMatch | null>(() => loadSavedMatch());

  const activeConfigRef = useRef<MatchConfig | null>(null);
  const latestGameStateRef = useRef<unknown>(null);

  useEffect(() => {
    activeConfigRef.current = screen.view === 'play' ? screen.config : null;
  }, [screen]);

  function handleToggleSound() {
    const next = !soundOn;
    setSoundEnabled(next);
    setSoundOn(next);
    if (next) playWoodTap(1.15);
  }

  const handleStateChange = useCallback((gameState: unknown) => {
    latestGameStateRef.current = gameState;
    const cfg = activeConfigRef.current;
    if (!cfg) return;
    if (isFinishedGameState(cfg.game, gameState)) {
      clearSavedMatch();
    } else {
      saveMatch(cfg, gameState);
    }
  }, []);

  function handleUpdateLiveRules(nextRules: AllRules) {
    setScreen((prev) => {
      if (prev.view !== 'play') return prev;
      const nextConfig: MatchConfig = { ...prev.config, rules: nextRules };
      activeConfigRef.current = nextConfig;
      if (latestGameStateRef.current && !isFinishedGameState(nextConfig.game, latestGameStateRef.current)) {
        saveMatch(nextConfig, latestGameStateRef.current);
      }
      return { ...prev, config: nextConfig };
    });
  }

  function handleSelectGame(game: GameId) {
    playWoodTap(1.08);
    setSettingsOpen(false);
    setScreen({ view: 'setup', game });
  }

  function handleStartMatch(config: MatchConfig) {
    clearSavedMatch();
    setSavedMatch(null);
    setSettingsOpen(false);
    activeConfigRef.current = config;
    latestGameStateRef.current = null;
    setScreen({ view: 'play', config, restoredState: null, matchKey: Date.now() });
  }

  function handleResumeSaved() {
    if (!savedMatch) return;
    playWoodTap(1.1);
    setSettingsOpen(false);
    activeConfigRef.current = savedMatch.config;
    latestGameStateRef.current = savedMatch.gameState;
    setScreen({
      view: 'play',
      config: savedMatch.config,
      restoredState: savedMatch.gameState,
      matchKey: Date.now(),
    });
  }

  function handleDiscardSaved() {
    playWoodTap(0.85);
    clearSavedMatch();
    setSavedMatch(null);
  }

  function handleGoHome() {
    playWoodTap(0.95);
    setSettingsOpen(false);
    activeConfigRef.current = null;
    setSavedMatch(loadSavedMatch());
    setScreen({ view: 'home' });
  }

  return (
    <div className="tabletop-bg">
      {screen.view === 'home' && (
        <HomeScreen
          soundOn={soundOn}
          onToggleSound={handleToggleSound}
          onOpenRules={() => setRulesModal({ game: 'chess', allowTabs: true })}
          onSelectGame={handleSelectGame}
          savedMatch={savedMatch}
          onResumeSaved={handleResumeSaved}
          onDiscardSaved={handleDiscardSaved}
        />
      )}

      {screen.view === 'setup' && (
        <SetupScreen
          game={screen.game}
          initialConfig={screen.previousConfig}
          onBack={handleGoHome}
          onOpenRules={(g) => setRulesModal({ game: g, allowTabs: false })}
          onStartMatch={handleStartMatch}
        />
      )}

      {screen.view === 'play' && screen.config.game === 'chess' && (
        <ChessGame
          key={screen.matchKey}
          config={screen.config}
          initialState={(screen.restoredState as ChessGameState | null) ?? null}
          soundOn={soundOn}
          onStateChange={handleStateChange}
          onToggleSound={handleToggleSound}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenRules={() => setRulesModal({ game: 'chess', allowTabs: false })}
          onBack={handleGoHome}
          onChangeSetup={() =>
            setScreen({ view: 'setup', game: 'chess', previousConfig: screen.config })
          }
        />
      )}

      {screen.view === 'play' && screen.config.game === 'checkers' && (
        <CheckersGame
          key={screen.matchKey}
          config={screen.config}
          initialState={(screen.restoredState as CheckersGameState | null) ?? null}
          soundOn={soundOn}
          onStateChange={handleStateChange}
          onToggleSound={handleToggleSound}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenRules={() => setRulesModal({ game: 'checkers', allowTabs: false })}
          onBack={handleGoHome}
          onChangeSetup={() =>
            setScreen({ view: 'setup', game: 'checkers', previousConfig: screen.config })
          }
        />
      )}

      {screen.view === 'play' && screen.config.game === 'ludo' && (
        <LudoGame
          key={screen.matchKey}
          config={screen.config}
          initialState={(screen.restoredState as LudoGameState | null) ?? null}
          soundOn={soundOn}
          onStateChange={handleStateChange}
          onToggleSound={handleToggleSound}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenRules={() => setRulesModal({ game: 'ludo', allowTabs: false })}
          onBack={handleGoHome}
          onChangeSetup={() =>
            setScreen({ view: 'setup', game: 'ludo', previousConfig: screen.config })
          }
        />
      )}

      {screen.view === 'play' && screen.config.game === 'trilha' && (
        <TrilhaGame
          key={screen.matchKey}
          config={screen.config}
          initialState={(screen.restoredState as TrilhaGameState | null) ?? null}
          soundOn={soundOn}
          onStateChange={handleStateChange}
          onToggleSound={handleToggleSound}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenRules={() => setRulesModal({ game: 'trilha', allowTabs: false })}
          onBack={handleGoHome}
          onChangeSetup={() =>
            setScreen({ view: 'setup', game: 'trilha', previousConfig: screen.config })
          }
        />
      )}

      {settingsOpen && screen.view === 'play' && (
        <InGameSettingsModal
          game={screen.config.game}
          rules={screen.config.rules}
          onChangeRules={handleUpdateLiveRules}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {rulesModal && (
        <RulesModal
          initialGame={rulesModal.game}
          allowTabs={rulesModal.allowTabs}
          onClose={() => setRulesModal(null)}
        />
      )}
    </div>
  );
}

export default App;
