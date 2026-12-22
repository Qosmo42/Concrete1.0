import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_EXPERIENCE_DATA,
  loadExperienceData,
  loadProgress,
  saveExperienceData,
  saveProgress,
  type DestinationId,
  type ExperienceData,
  type ProgressState,
} from './lib/store';
import {
  DEFAULT_EXPANSION_DATA,
  DEFAULT_EXPANSION_PROGRESS,
  loadExpansionData,
  loadExpansionProgress,
  saveExpansionData,
  saveExpansionProgress,
  type ClueSectionId,
  type ExpansionData,
  type ExpansionId,
  type ExpansionProgress,
  type TreasureClue,
} from './lib/expansions';
import { loadAllPhotos, saveAllPhotos, type StoredPhoto } from './lib/imageDb';
import { BUNDLED_PHOTOS } from './lib/defaultPhotos';
import { audioEngine } from './lib/audio';
import { ConfettiCanvas } from './components/ConfettiCanvas';
import { GrandEntrance } from './components/GrandEntrance';
import { TopBar, type NavTarget } from './components/TopBar';
import { AudioDock } from './components/AudioDock';
import { FriendshipPassport } from './components/FriendshipPassport';
import { ExperienceHub } from './components/ExperienceHub';
import { TreasureClueBeacon } from './components/TreasureClueBeacon';
import { MemoryVault } from './components/MemoryVault';
import { DreamGarage } from './components/DreamGarage';
import { TeddyWonderland } from './components/TeddyWonderland';
import { PerfectPair } from './components/PerfectPair';
import { AppreciationRoom } from './components/AppreciationRoom';
import { LaughFactory } from './components/LaughFactory';
import { SecretEnvelopes } from './components/SecretEnvelopes';
import { FriendshipArcade } from './components/FriendshipArcade';
import { TreasureHunt } from './components/TreasureHunt';
import { PhotoBooth } from './components/PhotoBooth';
import { FortuneCookie } from './components/FortuneCookie';
import { TimeCapsule } from './components/TimeCapsule';
import { InsideJokeSuite } from './components/InsideJokeSuite';
import { RewindPartyNight } from './components/RewindPartyNight';
import { PartyOriginLetter } from './components/PartyOriginLetter';
import { SurpriseVault } from './components/SurpriseVault';
import { BirthdayCelebration } from './components/BirthdayCelebration';
import { FinaleChapter } from './components/FinaleChapter';
import { PersonalizeDrawer } from './components/PersonalizeDrawer';
import { KeyRound, X } from 'lucide-react';

export default function App() {
  const [data, setData] = useState<ExperienceData>(() => loadExperienceData());
  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const [expansionData, setExpansionData] = useState<ExpansionData>(() => loadExpansionData());
  const [expansionProgress, setExpansionProgress] = useState<ExpansionProgress>(() =>
    loadExpansionProgress()
  );
  const [photos, setPhotos] = useState<StoredPhoto[]>(() => BUNDLED_PHOTOS);
  const [showEntrance, setShowEntrance] = useState<boolean>(() => !loadProgress().entered);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [clueToast, setClueToast] = useState<TreasureClue | null>(null);
  const [activeSection, setActiveSection] = useState<string>('passport');
  const [selectedCarId, setSelectedCarId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('jeridah_favorite_car_v1');
    } catch {
      return null;
    }
  });
  const [selectedTeddyId, setSelectedTeddyId] = useState<string | null>(() => {
    try {
      return localStorage.getItem('jeridah_favorite_teddy_v1');
    } catch {
      return null;
    }
  });

  // Confetti state
  const [confettiTrigger, setConfettiTrigger] = useState(0);
  const [confettiIntensity, setConfettiIntensity] = useState<'light' | 'medium' | 'grand'>('grand');

  // Audio state
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);
  const [audioVolume, setAudioVolume] = useState(audioEngine.volume);

  useEffect(() => {
    loadAllPhotos().then((saved) => {
      if (saved.length > 0) setPhotos(saved);
    });
  }, []);

  const updateData = useCallback((next: ExperienceData) => {
    setData(next);
    saveExperienceData(next);
  }, []);

  const updateExpansionData = useCallback((next: ExpansionData) => {
    setExpansionData(next);
    saveExpansionData(next);
  }, []);

  const updateProgress = useCallback((updater: (prev: ProgressState) => ProgressState) => {
    setProgress((prev) => {
      const next = updater(prev);
      saveProgress(next);
      return next;
    });
  }, []);

  const updateExpansionProgress = useCallback(
    (updater: (prev: ExpansionProgress) => ExpansionProgress) => {
      setExpansionProgress((prev) => {
        const next = updater(prev);
        saveExpansionProgress(next);
        return next;
      });
    },
    []
  );

  const markVisited = useCallback(
    (id: DestinationId) => {
      updateProgress((prev) => {
        if (prev.visited.includes(id)) return prev;
        return { ...prev, visited: [...prev.visited, id] };
      });
    },
    [updateProgress]
  );

  const triggerConfetti = useCallback((intensity: 'light' | 'medium' | 'grand' = 'grand') => {
    setConfettiIntensity(intensity);
    setConfettiTrigger((c) => c + 1);
  }, []);

  const handlePhotosChange = useCallback((nextPhotos: StoredPhoto[]) => {
    setPhotos(nextPhotos);
    saveAllPhotos(nextPhotos);
  }, []);

  const handleSelectCar = useCallback((id: string | null) => {
    setSelectedCarId(id);
    try {
      if (id) localStorage.setItem('jeridah_favorite_car_v1', id);
      else localStorage.removeItem('jeridah_favorite_car_v1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleSelectTeddy = useCallback((id: string | null) => {
    setSelectedTeddyId(id);
    try {
      if (id) localStorage.setItem('jeridah_favorite_teddy_v1', id);
      else localStorage.removeItem('jeridah_favorite_teddy_v1');
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleNavigate = useCallback(
    (
      target:
        | NavTarget
        | ExpansionId
        | ClueSectionId
        | 'dream-garage'
        | 'teddy-wonderland'
        | 'perfect-pair'
    ) => {
      const el = document.getElementById(target);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (
        target === 'memories' ||
        target === 'appreciation' ||
        target === 'laugh-factory' ||
        target === 'secret-messages' ||
        target === 'surprise-vault' ||
        target === 'finale'
      ) {
        audioEngine.playSfx('stamp');
        markVisited(target);
      } else {
        audioEngine.playSfx('pop');
      }
      if (target === 'time-capsule') {
        updateExpansionProgress((prev) => ({ ...prev, capsuleVisited: true }));
      }
    },
    [markVisited, updateExpansionProgress]
  );

  const handleDiscoverClue = useCallback(
    (clue: TreasureClue) => {
      updateExpansionProgress((prev) => {
        if (prev.discoveredClues.includes(clue.id)) return prev;
        return {
          ...prev,
          huntStarted: true,
          discoveredClues: [...prev.discoveredClues, clue.id],
        };
      });
      setClueToast(clue);
      triggerConfetti('light');
      window.setTimeout(() => setClueToast(null), 5500);
    },
    [triggerConfetti, updateExpansionProgress]
  );

  const getClueForSection = (sectionId: ClueSectionId) =>
    expansionData.treasureClues.find((c) => c.sectionId === sectionId);

  const handleEnter = useCallback(
    (withCelebration: boolean) => {
      setShowEntrance(false);
      updateProgress((prev) => ({ ...prev, entered: true }));
      if (withCelebration) {
        audioEngine.playSfx('fanfare');
        triggerConfetti('grand');
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [triggerConfetti, updateProgress]
  );

  const handleTogglePlay = () => {
    const playing = audioEngine.toggleMusic();
    setAudioPlaying(playing);
    if (playing && audioMuted) {
      audioEngine.setMuted(false);
      setAudioMuted(false);
    }
  };

  const handleToggleMute = () => {
    const nextMuted = !audioMuted;
    audioEngine.setMuted(nextMuted);
    setAudioMuted(nextMuted);
  };

  useEffect(() => {
    if (showEntrance) return;
    const visitIds: DestinationId[] = [
      'memories',
      'appreciation',
      'laugh-factory',
      'secret-messages',
      'surprise-vault',
      'finale',
    ];
    const navIds = ['passport', 'rewind', 'memories', 'experiences', 'party-letter'];
    const allIds = Array.from(new Set([...visitIds, ...navIds]));
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const id = entry.target.id;
            if (visitIds.includes(id as DestinationId)) {
              markVisited(id as DestinationId);
            }
            if (navIds.includes(id)) {
              setActiveSection(id);
            }
          }
        });
      },
      { threshold: 0.2, rootMargin: '-80px 0px -35% 0px' }
    );
    allIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [showEntrance, markVisited]);

  const featuredPhoto =
    photos.find((p) => p.id === data.featuredPhotoId) ??
    photos.find((p) => p.category === 'together') ??
    photos[0] ??
    null;

  const passportClue = getClueForSection('passport');
  const memoriesClue = getClueForSection('memories');
  const appreciationClue = getClueForSection('appreciation');
  const envelopesClue = getClueForSection('secret-messages');
  const finaleClue = getClueForSection('finale');

  return (
    <div className="min-h-screen bg-alabaster text-plum-ink selection:bg-rose-soft selection:text-plum-ink">
      <ConfettiCanvas trigger={confettiTrigger} intensity={confettiIntensity} />

      {showEntrance && (
        <GrandEntrance
          recipientName={data.recipientName}
          editionLabel={data.editionLabel}
          onEnter={handleEnter}
        />
      )}

      {/* Subtle floating Treasure Clue discovery toast */}
      {clueToast && (
        <div
          role="status"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md bg-plum-velvet text-alabaster border border-gold-champagne shadow-2xl px-4 py-3 rounded-sm flex items-center justify-between gap-3 card-reveal"
        >
          <div className="flex items-center gap-3 min-w-0">
            <KeyRound className="w-5 h-5 text-gold-soft shrink-0" />
            <div className="min-w-0">
              <div className="font-mono text-[11px] text-gold-soft">
                Clue found · Key &ldquo;{clueToast.secretPiece}&rdquo; ({expansionProgress.discoveredClues.length}/{expansionData.treasureClues.length})
              </div>
              <p className="text-xs text-alabaster/85 truncate">{clueToast.discoveryMessage}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setClueToast(null);
                handleNavigate('treasure-hunt');
              }}
              className="text-[11px] font-mono text-gold-soft underline underline-offset-2"
            >
              Chest
            </button>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setClueToast(null)}
              className="text-alabaster/60 hover:text-alabaster"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <TopBar
        recipientName={data.recipientName}
        activeSection={activeSection}
        onNavigate={handleNavigate}
        onOpenPersonalize={() => setDrawerOpen(true)}
      />

      <main>
        {/* Clue 1 beacon tucked inside Passport zone */}
        {passportClue && (
          <div className="bg-alabaster">
            <TreasureClueBeacon
              clue={passportClue}
              active={expansionProgress.huntStarted}
              discovered={expansionProgress.discoveredClues.includes(passportClue.id)}
              onDiscover={handleDiscoverClue}
            />
          </div>
        )}

        <FriendshipPassport
          recipientName={data.recipientName}
          senderName={data.senderName}
          visited={progress.visited}
          onVisit={(id) => handleNavigate(id)}
        />

        {/* NEW: Discovery Hub for the Five Expanded Interactive Experiences */}
        <ExperienceHub
          recipientName={data.recipientName}
          progress={expansionProgress}
          totalClues={expansionData.treasureClues.length}
          photoCount={photos.length}
          onSelect={(id) => handleNavigate(id)}
          onJumpToInterest={(id) => handleNavigate(id)}
        />

        {/* Cinematic Origin Story: REWIND – The Night We First Vibed */}
        <RewindPartyNight
          recipientName={data.recipientName}
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
        />

        {/* Clue 2 beacon nestled above Memory Vault */}
        {memoriesClue && (
          <div className="bg-linen/60">
            <TreasureClueBeacon
              clue={memoriesClue}
              active={expansionProgress.huntStarted}
              discovered={expansionProgress.discoveredClues.includes(memoriesClue.id)}
              onDiscover={handleDiscoverClue}
            />
          </div>
        )}

        <MemoryVault
          photos={photos}
          featuredPhotoId={data.featuredPhotoId}
          onChangePhotos={handlePhotosChange}
          onSetFeatured={(id) => updateData({ ...data, featuredPhotoId: id })}
          onInteract={() => markVisited('memories')}
        />

        {/* Special Interest Gifts: Her Dream Garage, Teddy Bear Wonderland & Perfect Pair */}
        <DreamGarage
          recipientName={data.recipientName}
          selectedCarId={selectedCarId}
          onSelectCar={handleSelectCar}
          onJumpToPair={() => handleNavigate('perfect-pair')}
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
        />

        <TeddyWonderland
          recipientName={data.recipientName}
          selectedTeddyId={selectedTeddyId}
          onSelectTeddy={handleSelectTeddy}
          onJumpToPair={() => handleNavigate('perfect-pair')}
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
        />

        <PerfectPair
          recipientName={data.recipientName}
          selectedCarId={selectedCarId}
          selectedTeddyId={selectedTeddyId}
          onSelectCar={handleSelectCar}
          onSelectTeddy={handleSelectTeddy}
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
        />

        {/* Clue 3 beacon nestled above Appreciation Room */}
        {appreciationClue && (
          <div className="bg-alabaster">
            <TreasureClueBeacon
              clue={appreciationClue}
              active={expansionProgress.huntStarted}
              discovered={expansionProgress.discoveredClues.includes(appreciationClue.id)}
              onDiscover={handleDiscoverClue}
            />
          </div>
        )}

        <AppreciationRoom
          items={data.appreciationItems}
          openedIds={progress.openedAppreciations}
          onToggleOpen={(id) => {
            markVisited('appreciation');
            updateProgress((prev) => ({
              ...prev,
              openedAppreciations: prev.openedAppreciations.includes(id)
                ? prev.openedAppreciations.filter((item) => item !== id)
                : [...prev.openedAppreciations, id],
            }));
          }}
          onOpenPersonalize={() => setDrawerOpen(true)}
        />

        <LaughFactory
          recipientName={data.recipientName}
          quizQuestions={data.quizQuestions}
          compliments={data.compliments}
          wishTemplates={data.wishTemplates}
          selectedMood={progress.moodSelected}
          onSelectMood={(moodId) => {
            markVisited('laugh-factory');
            updateProgress((prev) => ({ ...prev, moodSelected: moodId }));
          }}
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
          onOpenPersonalize={() => setDrawerOpen(true)}
        />

        {/* Clue 4 beacon nestled above Secret Envelopes */}
        {envelopesClue && (
          <div className="bg-alabaster">
            <TreasureClueBeacon
              clue={envelopesClue}
              active={expansionProgress.huntStarted}
              discovered={expansionProgress.discoveredClues.includes(envelopesClue.id)}
              onDiscover={handleDiscoverClue}
            />
          </div>
        )}

        <SecretEnvelopes
          envelopes={data.secretEnvelopes}
          openedIds={progress.openedEnvelopes}
          recipientName={data.recipientName}
          onOpenEnvelope={(id) => {
            markVisited('secret-messages');
            updateProgress((prev) => ({
              ...prev,
              openedEnvelopes: prev.openedEnvelopes.includes(id)
                ? prev.openedEnvelopes
                : [...prev.openedEnvelopes, id],
            }));
          }}
          onOpenPersonalize={() => setDrawerOpen(true)}
        />

        {/* === FIVE NEW PREMIUM INTERACTIVE EXPERIENCES === */}

        {/* 1. Friendship Arcade (Retro 8-bit/16-bit 10-question quiz) */}
        <FriendshipArcade
          recipientName={data.recipientName}
          questions={expansionData.arcadeQuestions}
          finalMessage={expansionData.arcadeFinalMessage}
          bestScore={expansionProgress.arcadeBestScore}
          onComplete={(score) =>
            updateExpansionProgress((prev) => ({
              ...prev,
              arcadeCompleted: true,
              arcadeBestScore: Math.max(prev.arcadeBestScore, score),
            }))
          }
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
          onBackToHub={() => handleNavigate('experiences')}
          onOpenPersonalize={() => setDrawerOpen(true)}
        />

        {/* 2. Mystery Treasure Hunt */}
        <TreasureHunt
          recipientName={data.recipientName}
          clues={expansionData.treasureClues}
          finalLetter={expansionData.treasureFinalLetter}
          huntStarted={expansionProgress.huntStarted}
          discoveredClues={expansionProgress.discoveredClues}
          chestOpened={expansionProgress.chestOpened}
          onStartHunt={() =>
            updateExpansionProgress((prev) => ({ ...prev, huntStarted: true }))
          }
          onSolveClue={handleDiscoverClue}
          onJumpToSection={(sectionId) => handleNavigate(sectionId)}
          onOpenChest={() =>
            updateExpansionProgress((prev) => ({ ...prev, chestOpened: true }))
          }
          onReplayHunt={() =>
            updateExpansionProgress((prev) => ({
              ...prev,
              huntStarted: true,
              discoveredClues: [],
              chestOpened: false,
            }))
          }
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
          onBackToHub={() => handleNavigate('experiences')}
          onOpenPersonalize={() => setDrawerOpen(true)}
        />

        {/* 3. Digital Photo Booth (Real uploaded photos, 5 layouts, PNG collage export) */}
        <PhotoBooth
          recipientName={data.recipientName}
          photos={photos}
          magazineTitle={expansionData.magazineTitle}
          magazineHeadline={expansionData.magazineHeadline}
          magazineIssue={expansionData.magazineIssue}
          onAddPhotos={handlePhotosChange}
          onBackToHub={() => handleNavigate('experiences')}
          onOpenPersonalize={() => setDrawerOpen(true)}
        />

        {/* 4. Fortune Cookie */}
        <FortuneCookie
          recipientName={data.recipientName}
          messages={expansionData.fortuneMessages}
          cookiesCracked={expansionProgress.cookiesCracked}
          onCrack={(msgId) =>
            updateExpansionProgress((prev) => ({
              ...prev,
              cookiesCracked: prev.cookiesCracked + 1,
              seenFortunes: prev.seenFortunes.includes(msgId)
                ? prev.seenFortunes
                : [...prev.seenFortunes, msgId],
            }))
          }
          onBackToHub={() => handleNavigate('experiences')}
          onOpenPersonalize={() => setDrawerOpen(true)}
        />

        {/* Bonus Inside-Joke Suite: Court, Romance Dept., Jeridah Awards & Breaking News */}
        <InsideJokeSuite
          recipientName={data.recipientName}
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
          onBackToHub={() => handleNavigate('experiences')}
        />

        {/* 5. Friendship Time Capsule */}
        <TimeCapsule
          recipientName={data.recipientName}
          senderName={data.senderName}
          todayMessage={expansionData.capsuleTodayMessage}
          wishes={expansionData.capsuleWishes}
          promises={expansionData.capsulePromises}
          futureLetter={expansionData.capsuleFutureLetter}
          unlockDate={expansionData.capsuleUnlockDate}
          photos={photos}
          onBackToHub={() => handleNavigate('experiences')}
          onOpenPersonalize={() => setDrawerOpen(true)}
          onJumpToMemories={() => handleNavigate('memories')}
        />

        {/* === ORIGINAL GRAND SURPRISES & FINALE === */}

        <SurpriseVault
          vaultOpened={progress.vaultOpened}
          letterTitle={data.vaultLetterTitle}
          letterBody={data.vaultLetterBody}
          blessing={data.vaultBlessing}
          hiddenMessage={data.vaultHiddenMessage}
          photos={photos}
          onOpenVault={() => {
            markVisited('surprise-vault');
            updateProgress((prev) => ({ ...prev, vaultOpened: true }));
          }}
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
          onJumpToMemories={() => handleNavigate('memories')}
        />

        <BirthdayCelebration
          recipientName={data.recipientName}
          candlesBlown={progress.candlesBlown}
          onAllBlown={() => {
            markVisited('finale');
            updateProgress((prev) => ({ ...prev, candlesBlown: true }));
          }}
          onRelight={() => updateProgress((prev) => ({ ...prev, candlesBlown: false }))}
          onTriggerConfetti={(intensity) => triggerConfetti(intensity)}
        />

        {/* Emotional Highlight: Exact Personal Message (placed after all games & surprises) */}
        <PartyOriginLetter featuredPhoto={featuredPhoto} />

        {/* Clue 5 beacon nestled above Final Chapter */}
        {finaleClue && (
          <div className="bg-alabaster">
            <TreasureClueBeacon
              clue={finaleClue}
              active={expansionProgress.huntStarted}
              discovered={expansionProgress.discoveredClues.includes(finaleClue.id)}
              onDiscover={handleDiscoverClue}
            />
          </div>
        )}

        <FinaleChapter
          recipientName={data.recipientName}
          senderName={data.senderName}
          letter={data.finaleLetter}
          featuredPhoto={featuredPhoto}
          onOpenPersonalize={() => setDrawerOpen(true)}
          onBackToTop={() => handleNavigate('passport')}
        />
      </main>

      <AudioDock
        isPlaying={audioPlaying}
        isMuted={audioMuted}
        volume={audioVolume}
        onTogglePlay={handleTogglePlay}
        onToggleMute={handleToggleMute}
        onChangeVolume={(v) => {
          setAudioVolume(v);
          if (v > 0 && audioMuted) {
            audioEngine.setMuted(false);
            setAudioMuted(false);
          }
        }}
      />

      <PersonalizeDrawer
        open={drawerOpen}
        data={data}
        expansionData={expansionData}
        onClose={() => setDrawerOpen(false)}
        onChange={updateData}
        onChangeExpansion={updateExpansionData}
        onReplayIntro={() => setShowEntrance(true)}
        onResetDefaults={() => {
          updateData(DEFAULT_EXPERIENCE_DATA);
          updateExpansionData(DEFAULT_EXPANSION_DATA);
          updateExpansionProgress(() => DEFAULT_EXPANSION_PROGRESS);
        }}
      />
    </div>
  );
}
