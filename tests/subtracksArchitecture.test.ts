import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_SUBTRACK_LABS,
  CROSS_STUDIO_HANDOFF_STORAGE_KEY,
  ELECTRONICS_SUBTRACKS,
  LABS_BY_SUBTRACK,
  LAB_CATALOG,
  PRIMARY_SUBTRACKS,
  SUPPLEMENTAL_SUBTRACKS,
  buildCrossStudioHandoffUrl,
  buildStudioSwitchUrl,
  checkComponentFootprintOverlap,
  checkWorkbenchEntityCollision,
  clearCrossStudioBlackBoxHandoff,
  getAllCatalogDevices,
  getAutoSaveKeyForSubTrack,
  getLabById,
  getLabsBySubTrack,
  getModuleHoles,
  getSubTrackSpec,
  parseStudioUrlQuery,
  publishCrossStudioBlackBoxHandoff,
  readCrossStudioBlackBoxHandoff,
  type BlackBoxDefinition,
  type ElectronicsSubTrackId,
} from '../src/core';
import {
  COMPONENT_LESSONS,
  getComponentLessonsBySubTrack,
  getInstrumentTutorialsBySubTrack,
  type LearningComponentId,
} from '../src/core/learning';
import { useStudioStore } from '../src/store/useStudioStore';

const CORE_LAB_IDS = new Set(LAB_CATALOG.map((l) => l.id));
const ALL_NEW_SUBTRACK_LABS = ALL_SUBTRACK_LABS.filter((l) => !CORE_LAB_IDS.has(l.id));

function installMemoryLocalStorage() {
  const map = new Map<string, string>();
  const storage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, val: string) => {
      map.set(key, val);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => map.clear(),
    key: (idx: number) => Array.from(map.keys())[idx] ?? null,
    get length() {
      return map.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
  return storage;
}

function createTestBlackBox(id = 'bbx-test-filter'): BlackBoxDefinition {
  return {
    id,
    partCode: 'RF-LPF-1K',
    nameFa: 'بلوک فیلتر پایین‌گذر مخابراتی',
    nameEn: 'Test RF Low-Pass Filter Block',
    descriptionFa: 'بلوک آزمایشی برای انتقال به استودیو مخابرات',
    descriptionEn: 'Unit test black-box handoff payload',
    packageKind: 'dip-8',
    accent: 'violet',
    behaviorKind: 'analog-transfer',
    pins: [
      { id: 'IN', label: 'IN', dir: 'in', pinNumber: 1 },
      { id: 'OUT', label: 'OUT', dir: 'out', pinNumber: 2 },
      { id: 'GND', label: 'GND', dir: 'gnd', pinNumber: 4 },
      { id: 'VCC', label: 'VCC', dir: 'vcc', pinNumber: 8 },
    ],
    analogCurve: [
      { vinV: 0, voutV: 0 },
      { vinV: 2.5, voutV: 2.45 },
      { vinV: 5, voutV: 4.9 },
    ],
    sourceSummary: {
      componentCount: 3,
      wireCount: 4,
      sourceLabId: 'tel-17-blackbox-rc-lpf-block',
    },
    createdAt: '2026-12-08T00:00:00.000Z',
  };
}

describe('Phase 49 — 6 Isolated Electronics Sub-Tracks, Cross-Studio Black-Box Bridge & 38 New Labs', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
    useStudioStore.setState({
      activeSubTrack: 'analog',
      returnStudio: null,
      activeLabId: null,
      completedLabIds: [],
      labProgressById: {},
      labModalOpen: false,
      labSheetOpen: false,
      labDrawerOpen: true,
      lastLabEval: null,
    });
    useStudioStore.getState().newProject();
  });

  it('defines 6 sub-tracks (4 primary active + 2 supplemental) and parses URL deep-link queries accurately', () => {
    expect(ELECTRONICS_SUBTRACKS).toHaveLength(6);
    expect(PRIMARY_SUBTRACKS.map((s) => s.id)).toEqual(['analog', 'telecom', 'power', 'digital']);
    expect(SUPPLEMENTAL_SUBTRACKS.map((s) => s.id)).toEqual(['embedded', 'bioelectronics']);
    expect(getSubTrackSpec('analog').titleFa).toBe('الکترونیک (آنالوگ و پایه)');
    expect(getSubTrackSpec('analog').shortTitleFa).toBe('آنالوگ');
    expect(getSubTrackSpec('bioelectronics').status).toBe('comingSoon');
    expect(getSubTrackSpec('digital').emphasizePcb).toBe(true);
    expect(getSubTrackSpec('telecom').targetStudio).toBe('telecom');
    expect(getSubTrackSpec('power').targetStudio).toBe('power');
    expect(getSubTrackSpec('digital').targetStudio).toBe('digital');

    const q1 = parseStudioUrlQuery('?track=telecom&lab=tel-01&lang=fa&theme=dark&returnStudio=telecom');
    expect(q1).toEqual({
      track: 'telecom',
      initialViewMode: null,
      labId: 'tel-01',
      lang: 'fa',
      theme: 'dark',
      returnStudio: 'telecom',
    });

    const q2 = parseStudioUrlQuery('?track=digital&mode=pcb&lang=en&theme=light&returnStudio=digital');
    expect(q2).toEqual({
      track: 'digital',
      initialViewMode: 'pcb',
      labId: null,
      lang: 'en',
      theme: 'light',
      returnStudio: 'digital',
    });

    const q3 = parseStudioUrlQuery('?mode=power');
    expect(q3.track).toBe('power');
    expect(q3.initialViewMode).toBeNull();

    const qInvalid = parseStudioUrlQuery('?track=unknown&mode=invalid&returnStudio=mars');
    expect(qInvalid.track).toBeNull();
    expect(qInvalid.initialViewMode).toBeNull();
    expect(qInvalid.returnStudio).toBeNull();
  });

  it('enforces 100% isolated labs across all 6 sub-tracks with zero cross-contamination and preserves 40-lab LAB_CATALOG', () => {
    expect(LAB_CATALOG).toHaveLength(40);
    expect(ALL_SUBTRACK_LABS).toHaveLength(90);

    const analogLabs = getLabsBySubTrack('analog');
    expect(analogLabs).toHaveLength(20);
    expect(analogLabs.filter((l) => l.difficulty === 'easy')).toHaveLength(5);
    expect(analogLabs.filter((l) => l.difficulty === 'medium')).toHaveLength(5);
    expect(analogLabs.filter((l) => l.difficulty === 'hard')).toHaveLength(5);
    expect(analogLabs.filter((l) => l.difficulty === 'expert')).toHaveLength(5);
    expect(getLabsBySubTrack('telecom')).toHaveLength(22);
    expect(getLabsBySubTrack('power')).toHaveLength(18);
    expect(getLabsBySubTrack('digital')).toHaveLength(15);
    expect(getLabsBySubTrack('embedded')).toHaveLength(15);
    expect(getLabsBySubTrack('bioelectronics')).toHaveLength(0);

    // Every sub-track list must be pairwise disjoint and match each lab's declared subTrack
    const seenIds = new Set<string>();
    const allTracks: ElectronicsSubTrackId[] = [
      'analog',
      'telecom',
      'power',
      'digital',
      'embedded',
      'bioelectronics',
    ];
    for (const track of allTracks) {
      const list = LABS_BY_SUBTRACK[track];
      for (const lab of list) {
        expect(lab.subTrack, `Lab ${lab.id} subTrack mismatch`).toBe(track);
        expect(seenIds.has(lab.id), `Duplicate lab ${lab.id} across sub-tracks`).toBe(false);
        seenIds.add(lab.id);
        expect(getLabById(lab.id)?.id).toBe(lab.id);
      }
    }
    expect(seenIds.size).toBe(ALL_SUBTRACK_LABS.length);

    // Zero Arduino / ESP32 labs may leak into analog, telecom, power, or digital
    for (const track of ['analog', 'telecom', 'power', 'digital'] as ElectronicsSubTrackId[]) {
      for (const lab of getLabsBySubTrack(track)) {
        const hasMcuBom = lab.bom.some(
          (b) => b.catalogId === 'mcu-arduino-uno' || b.catalogId === 'mcu-esp32'
        );
        expect(hasMcuBom, `MCU lab ${lab.id} leaked into ${track}`).toBe(false);
      }
    }

    // Digital labs must all carry PCB focus, and capstone tasks must carry cross-studio Black-Box targets
    for (const lab of getLabsBySubTrack('digital')) {
      expect(lab.pcbFocused, `Digital lab ${lab.id} missing pcbFocused`).toBe(true);
    }
    const telecomBbxLabs = getLabsBySubTrack('telecom').filter((l) => l.targetBlackBoxStudio === 'telecom');
    const powerBbxLabs = getLabsBySubTrack('power').filter((l) => l.targetBlackBoxStudio === 'power');
    const digitalBbxLabs = getLabsBySubTrack('digital').filter((l) => l.targetBlackBoxStudio === 'digital');
    expect(telecomBbxLabs.length).toBeGreaterThanOrEqual(4);
    expect(powerBbxLabs.length).toBeGreaterThanOrEqual(4);
    expect(digitalBbxLabs.length).toBeGreaterThanOrEqual(2);
  });

  it('isolates 3D Learning Studio component lessons & instrument tutorials per sub-track while preserving all 32 lessons', () => {
    expect(COMPONENT_LESSONS).toHaveLength(32);

    const analogLessons = getComponentLessonsBySubTrack('analog');
    const telecomLessons = getComponentLessonsBySubTrack('telecom');
    const powerLessons = getComponentLessonsBySubTrack('power');
    const digitalLessons = getComponentLessonsBySubTrack('digital');
    const embeddedLessons = getComponentLessonsBySubTrack('embedded');
    const bioLessons = getComponentLessonsBySubTrack('bioelectronics');

    expect(analogLessons.length).toBeGreaterThanOrEqual(10);
    expect(telecomLessons.length).toBeGreaterThanOrEqual(8);
    expect(powerLessons.length).toBeGreaterThanOrEqual(8);
    expect(digitalLessons.length).toBeGreaterThanOrEqual(8);
    expect(embeddedLessons.length).toBeGreaterThanOrEqual(8);
    expect(bioLessons.length).toBeGreaterThanOrEqual(4);

    // Every returned lesson must explicitly declare membership in that sub-track
    for (const track of ['analog', 'telecom', 'power', 'digital', 'embedded', 'bioelectronics'] as ElectronicsSubTrackId[]) {
      for (const lesson of getComponentLessonsBySubTrack(track)) {
        expect(lesson.subTracks.includes(track)).toBe(true);
      }
      const instTutorials = getInstrumentTutorialsBySubTrack(track);
      expect(instTutorials.length).toBeGreaterThanOrEqual(2);
      for (const tut of instTutorials) {
        expect(tut.subTracks.includes(track)).toBe(true);
      }
    }

    // MCU / IoT sensors must NOT leak into analog, telecom, or power learning galleries
    const mcuOnlyIds: LearningComponentId[] = [
      'arduino-uno',
      'esp32-devkit',
      'hcsr04',
      'dht22-soil-pir',
      'rfid-rc522',
    ];
    for (const track of ['analog', 'telecom', 'power'] as ElectronicsSubTrackId[]) {
      const ids = getComponentLessonsBySubTrack(track).map((l) => l.id);
      for (const forbidden of mcuOnlyIds) {
        expect(ids.includes(forbidden), `${forbidden} leaked into ${track} academy`).toBe(false);
      }
    }

    // Digital learning gallery must contain logic ICs & displays
    const digitalIds = new Set<LearningComponentId>(digitalLessons.map((l) => l.id));
    expect(digitalIds.has('logic-gates')).toBe(true);
    expect(digitalIds.has('flipflop-74hc74')).toBe(true);
    expect(digitalIds.has('seven-seg-5161as')).toBe(true);
  });

  it('maintains isolated per-sub-track localStorage auto-save snapshots when switching sub-tracks', () => {
    const store = useStudioStore.getState();
    expect(store.activeSubTrack).toBe('analog');

    // Build an analog lab circuit and verify it saves under voltcraft_autosave_v2_analog
    expect(store.autoBuildLab('lab-01-ohms-law')).toBe(true);
    const analogCompCount = useStudioStore.getState().components.length;
    expect(analogCompCount).toBeGreaterThan(0);

    // Switch to telecom -> saves analog, opens clean telecom bench, clears cross-track activeLabId
    useStudioStore.getState().setActiveSubTrack('telecom');
    expect(useStudioStore.getState().activeSubTrack).toBe('telecom');
    expect(useStudioStore.getState().activeLabId).toBeNull();
    expect(globalThis.localStorage.getItem(getAutoSaveKeyForSubTrack('analog'))).toBeTruthy();

    // Build a telecom lab circuit on telecom track
    expect(useStudioStore.getState().autoBuildLab('tel-01-rc-lowpass-audio')).toBe(true);
    const telecomFirstCatalog = useStudioStore.getState().components[0]?.catalogId;
    expect(telecomFirstCatalog).toBeTruthy();

    // Switch back to analog -> telecom is saved, analog circuit is restored identically!
    useStudioStore.getState().setActiveSubTrack('analog');
    expect(useStudioStore.getState().activeSubTrack).toBe('analog');
    expect(useStudioStore.getState().components.length).toBe(analogCompCount);
    expect(globalThis.localStorage.getItem(getAutoSaveKeyForSubTrack('telecom'))).toBeTruthy();

    // Switch back to telecom -> telecom circuit is restored cleanly!
    useStudioStore.getState().setActiveSubTrack('telecom');
    expect(useStudioStore.getState().components[0]?.catalogId).toBe(telecomFirstCatalog);
  });

  it('publishes, reads, and clears Cross-Studio Black-Box handoff payloads and generates valid deep-link URLs', () => {
    const bbx = createTestBlackBox('bbx-rf-lpf-test');
    const result = publishCrossStudioBlackBoxHandoff({
      targetStudio: 'telecom',
      sourceSubTrack: 'telecom',
      definition: bbx,
    });

    expect(result.persisted).toBe(true);
    expect(result.targetUrl).toContain('importBbx=bbx-rf-lpf-test');
    expect(result.targetUrl).toContain('from=electronics');
    expect(result.targetUrl).toContain('subtrack=telecom');

    const storedRaw = globalThis.localStorage.getItem(CROSS_STUDIO_HANDOFF_STORAGE_KEY);
    expect(storedRaw).toBeTruthy();

    const parsed = readCrossStudioBlackBoxHandoff();
    expect(parsed).not.toBeNull();
    expect(parsed?.version).toBe(1);
    expect(parsed?.sourceSubTrack).toBe('telecom');
    expect(parsed?.targetStudio).toBe('telecom');
    expect(parsed?.definition.id).toBe('bbx-rf-lpf-test');
    expect(parsed?.definition.sourceSummary?.sourceLabId).toBe('tel-17-blackbox-rc-lpf-block');
    expect(parsed?.returnUrl).toContain('track=telecom');

    // Verify URL builders for all 3 partner studios
    expect(buildCrossStudioHandoffUrl('power', 'bbx-pwr-1', 'power')).toContain('importBbx=bbx-pwr-1');
    expect(buildCrossStudioHandoffUrl('digital', 'bbx-dig-1', 'digital')).toContain('importBbx=bbx-dig-1');
    expect(buildStudioSwitchUrl('telecom', 'telecom')).toContain('from=electronics');
    expect(buildStudioSwitchUrl('power', 'power')).toContain('subtrack=power');
    expect(buildStudioSwitchUrl('digital', 'digital')).toContain('subtrack=digital');

    clearCrossStudioBlackBoxHandoff();
    expect(readCrossStudioBlackBoxHandoff()).toBeNull();
  });

  it('validates clean bilingual metadata, valid BOM catalog references, and zero raw backticks across all 50 new labs', () => {
    expect(ALL_NEW_SUBTRACK_LABS).toHaveLength(50);
    const catalogIds = new Set(getAllCatalogDevices().map((d) => d.id));

    for (const lab of ALL_NEW_SUBTRACK_LABS) {
      expect(lab.titleFa.length).toBeGreaterThan(4);
      expect(lab.titleEn.length).toBeGreaterThan(4);
      expect(lab.theoryFa.length).toBeGreaterThan(20);
      expect(lab.theoryEn.length).toBeGreaterThan(20);
      expect(lab.stepsFa.length).toBeGreaterThanOrEqual(3);
      expect(lab.stepsEn.length).toBeGreaterThanOrEqual(3);
      expect(lab.bom.length).toBeGreaterThanOrEqual(2);

      // Zero raw markdown backticks in bilingual prose
      const allText = [
        lab.titleFa,
        lab.titleEn,
        lab.theoryFa,
        lab.theoryEn,
        lab.expectedOutputFa,
        lab.expectedOutputEn,
        ...lab.stepsFa,
        ...lab.stepsEn,
      ].join('\n');
      expect(allText.includes('`'), `Raw backtick found in ${lab.id}`).toBe(false);

      // Balanced $ math delimiters
      const dollarCount = (allText.match(/\$/g) || []).length;
      expect(dollarCount % 2, `Unbalanced $ math delimiter in ${lab.id}`).toBe(0);

      for (const item of lab.bom) {
        expect(catalogIds.has(item.catalogId), `Unknown BOM part ${item.catalogId} in ${lab.id}`).toBe(true);
      }
    }
  });

  it.each(ALL_NEW_SUBTRACK_LABS.map((lab) => [lab.subTrack, lab.id, lab.titleEn]))(
    'New Lab [%s] %s (%s): Auto-Build + live MNA passes 100% with 0 pin collisions, 0 body overlaps, and 0 burnouts',
    (_track, labId) => {
      const store = useStudioStore.getState();
      const built = store.autoBuildLab(labId);
      expect(built, `autoBuildLab failed for ${labId}`).toBe(true);

      for (let tick = 0; tick < 10; tick++) {
        useStudioStore.getState().stepSimulation(0.05);
      }

      const state = useStudioStore.getState();

      // Verify valid breadboard holes & zero pin collisions
      const validByBoard = new Map<string, Set<string>>();
      for (const m of state.modules) {
        validByBoard.set(m.id, new Set(getModuleHoles(m.kind).map((h) => h.holeId)));
      }
      const occupiedHoles = new Set<string>();
      for (const comp of state.components) {
        expect(comp.pins.length, `${labId} ${comp.designator} has 0 pins`).toBeGreaterThan(0);
        for (const p of comp.pins) {
          if (p.boardId === '__comp__') continue;
          const validSet = validByBoard.get(p.boardId);
          expect(validSet?.has(p.holeId), `${labId} ${comp.designator} invalid hole ${p.holeId}`).toBe(true);
          const key = `${p.boardId}:${p.holeId}`;
          expect(occupiedHoles.has(key), `${labId} pin collision at ${key} (${comp.designator})`).toBe(false);
          occupiedHoles.add(key);
        }
      }
      for (const w of state.wires) {
        if (w.start.boardId !== '__comp__') {
          expect(validByBoard.get(w.start.boardId)?.has(w.start.holeId), `${labId} invalid wire start ${w.start.holeId}`).toBe(true);
        }
        if (w.end.boardId !== '__comp__') {
          expect(validByBoard.get(w.end.boardId)?.has(w.end.holeId), `${labId} invalid wire end ${w.end.holeId}`).toBe(true);
        }
      }

      // Verify zero 3D footprint overlaps
      for (let i = 0; i < state.components.length; i++) {
        const comp = state.components[i];
        const ov = checkComponentFootprintOverlap(
          comp.pins,
          comp.catalogId,
          state.components.slice(i + 1),
          state.modules,
          comp.id,
          comp.rotationDeg
        );
        expect(
          ov.overlaps,
          `${labId} physical overlap: ${comp.designator} (${comp.catalogId}) vs ${ov.conflictingDesignator} (${ov.conflictingCatalogId}) [${ov.reason}]`
        ).toBe(false);
      }

      // Verify zero global workbench collisions
      const colScene = {
        modules: state.modules,
        components: state.components,
        instruments: state.instruments,
        sceneObjects: state.sceneObjects,
      };
      for (const mod of state.modules) {
        const col = checkWorkbenchEntityCollision(
          {
            kind: 'module',
            moduleKind: mod.kind,
            x: mod.x,
            z: mod.z,
            rotationY: mod.rotationY,
            excludeId: mod.id,
            snappedToModuleId: mod.attachedToId,
          },
          colScene
        );
        expect(
          col.blocked,
          `${labId} module ${mod.label} collision: ${col.reasonEn}`
        ).toBe(false);
      }

      // Zero burnouts
      const burned = state.components.filter((c) => c.burnedOut);
      expect(
        burned.map((c) => `${c.designator}(${c.catalogId})`),
        `${labId} had burned components`
      ).toHaveLength(0);

      // Live MNA verification must pass 100%
      const evalRes = useStudioStore.getState().evaluateActiveLab();
      expect(evalRes).not.toBeNull();
      const failedChecks = (evalRes?.criteria ?? [])
        .filter((c) => !c.passed)
        .map((c) => `${c.id}: ${c.labelEn} [${c.measuredText} vs ${c.targetText}]`);
      expect(failedChecks, `${labId} failed criteria: ${failedChecks.join(' | ')}`).toHaveLength(0);
      expect(evalRes?.passed, `${labId} did not pass live verification`).toBe(true);
    }
  );
});
