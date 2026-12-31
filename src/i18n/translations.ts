/**
 * CircuitLoft — Complete Bilingual Translations (Persian FA RTL default + English EN LTR)
 * Includes Phase 1 + Phase 2 (15 Factors, 3-Level Fidelity, FLIR, PSU/AC/DMM, Burnout & Repair)
 */

import type { DeviceCategory } from '../core/catalog';
import type { BurnReason, FidelityMode, ObstacleType, Param15GroupId, RigolMeasurementId } from '../core/contracts';
import type { EngineeringDiscipline, LabDifficulty, LabTrack } from '../core/labs';
import type { McuProgramMode } from '../core/simulation';
import type { StudioLang } from '../core/types';

export interface StudioTranslations {
  appName: string;
  appSubtitle: string;

  // TopBar File & Edit
  newProject: string;
  openProject: string;
  saveProject: string;
  undo: string;
  redo: string;

  // Tools
  toolSelect: string;
  toolPickDevices: string;
  toolWire: string;
  toolProbe: string;
  wireArched: string;
  wireRouted: string;
  showPins: string;
  muteAudio: string;
  unmuteAudio: string;
  themeDark: string;
  themeLight: string;
  langSwitch: string;

  // Phase 2 TopBar Controls
  simPlay: string;
  simPause: string;
  simRunning: string;
  simPaused: string;
  fidelityLabel: string;
  fidelityInherit: string;
  fidelityModes: Record<FidelityMode, string>;
  flirToggle: string;
  flirTitle: string;
  rfWaveToggle: string;
  rfWaveTitle: string;
  rfWaveNoSignal: string;
  rfWaveChannelEm: string;
  rfWaveChannelE: string;
  rfWaveChannelH: string;
  repairAll: string;

  // Phase 2.5 Settings Popover, Show V/I, Datasheet & RIGOL Screen/Measure
  settingsTitle: string;
  settingsCustomizeBtn: string;
  settingsTheme: string;
  settingsPresets: string;
  settingsAccent: string;
  settingsFont: string;
  settingsFontIndustrial: string;
  settingsFontModern: string;
  settingsFontMono: string;
  settingsMotion: string;
  settingsMotionOn: string;
  settingsMotionOff: string;
  settingsMotionDesc: string;
  settingsHeaderLayout: string;
  settingsHeaderRibbon: string;
  settingsHeaderCompact: string;
  settingsResetAppearance: string;
  settingsSound: string;
  settingsLanguage: string;
  settingsQuality: string;
  settingsCrispEdges: string;
  settingsCrispEdgesDesc: string;
  showViOverlay: string;
  showViOverlayTooltip: string;
  pickViewDatasheet: string;
  datasheetIdealBadge: string;
  datasheetRealBadge: string;
  datasheetIdealNotice: string;
  inspectorDatasheetShow: string;
  inspectorDatasheetHide: string;
  rigolViewPanel: string;
  rigolViewScreen: string;
  rigolMeasureSetup: string;
  rigolMeasureLimitHint: string;
  rigolMeasurements: Record<RigolMeasurementId, string>;
  rigolAutoSet: string;
  rigolAllMeasure: string;
  rigolMeasureVoltageGroup: string;
  rigolMeasureTimeGroup: string;
  psuCoarseLabel: string;
  psuFineLabel: string;
  acWaveSine: string;
  acWaveSquare: string;
  acWaveTriangle: string;
  acFineMode: string;
  acPreviewStandby: string;
  acPreviewLive: string;

  // Camera Presets
  camHome: string;
  camTop: string;
  camMacro: string;
  camRigol: string;
  camPsu: string;
  camAc: string;
  camDmm: string;

  // Pick Devices Modal (Proteus / PSpice)
  pickModalTitle: string;
  pickSearchPlaceholder: string;
  pickColumnPart: string;
  pickColumnCategory: string;
  pickColumnPackage: string;
  pickColumnDescription: string;
  pickNoResults: string;
  pickSchematicPreview: string;
  pickPhysicalPreview: string;
  pickView2D: string;
  pickView3D: string;
  pickAddToList: string;
  pickAndPlaceNow: string;
  pickClose: string;
  pickKeyboardHint: string;

  // Categories
  categories: Record<DeviceCategory | 'all', string>;

  // Picked Devices Left Dock
  pickedDockTitle: string;
  pickedDockEmpty: string;
  pickedQuickStarters: string;
  pickedStarterBb830: string;
  pickedStarterCore630: string;
  pickedStarterPowerRail: string;
  pickedStarterRigol: string;
  pickedStarterPsu: string;
  pickedStarterAc: string;
  pickedStarterDmm: string;
  pickedStarterArduino: string;
  pickedStarterEsp32: string;
  pickedOpenLibrary: string;

  // Phase 5: Embedded & IoT Catalog Groups + Inspector Controls
  pickGroupElectronics: string;
  pickGroupIot: string;
  iotUsbPower: string;
  iotProgram: string;
  iotPrograms: Record<McuProgramMode, string>;
  iotResetBtn: string;
  iotManualGpio: string;
  iotTempC: string;
  iotHumidityPct: string;
  iotDistanceCm: string;
  iotObstacleLabel: string;
  iotObstacleShow: string;
  iotObstacleDragHint: string;
  iotObstacleTypes: Record<ObstacleType, string>;
  iotMotionToggle: string;
  iotMoisturePct: string;
  iotThresholdPct: string;
  iotRfidNone: string;
  iotRfidAuth: string;
  iotRfidUnknown: string;
  iotBacklight: string;
  iotAutoSync: string;
  iotCustomLines: string;
  iotManualTest: string;
  iotServoAngle: string;
  iotBenchComponentHint: string;

  // Inspector Panel (Phase 1 + Phase 2 15-Factor & Thermal/Burnout)
  inspectorTitle: string;
  inspectorDesignator: string;
  inspectorPart: string;
  inspectorPackage: string;
  inspectorValue: string;
  inspectorValueInvalid: string;
  inspectorColorBands: string;
  inspectorBands4: string;
  inspectorBands5: string;
  inspectorPinsAndNets: string;
  inspectorRotate90: string;
  inspectorMacroZoom: string;
  inspectorMoveUnplug: string;
  inspectorDelete: string;
  inspectorWireStyle: string;
  inspectorWireColor: string;
  inspectorClearBends: string;
  inspectorAddPowerRail: string;
  inspectorDetachRails: string;
  inspectorFocusTop: string;
  inspectorFocusFrontPanel: string;
  inspectorTelemetry: string;
  inspectorHealthOk: string;
  inspectorHealthHot: string;
  inspectorHealthShort: string;
  inspectorHealthBurned: string;
  inspectorRepairPart: string;
  inspectorFidelityOverride: string;
  inspectorWiper: string;
  inspectorSwitchToggle: string;
  inspectorSwitchClosed: string;
  inspectorSwitchOpen: string;
  inspectorLedColor: string;
  inspectorTurnsRatio: string;
  inspectorParam15Title: string;
  param15Tabs: Record<Param15GroupId, string>;
  burnReasons: Record<BurnReason, string>;

  // RIGOL Mini-HUD
  rigolTitle: string;
  rigolPower: string;
  rigolRun: string;
  rigolStop: string;
  rigolAuto: string;
  rigolSingle: string;
  rigolVPerDiv: string;
  rigolOffset: string;
  rigolTimePerDiv: string;
  rigolTrigLevel: string;
  rigolTrigMode: string;
  rigolMeasure: string;
  rigolCursor: string;
  rigolCalLug: string;
  rigolCalConnected: string;
  rigolConnectProbe: string;
  rigolDisconnectProbe: string;
  rigolExitFocus: string;
  rigolDawHint: string;

  // Phase 2 PSU / AC / DMM Mini-HUDs
  psuTitle: string;
  psuOutputOn: string;
  psuOutputOff: string;
  psuSetV: string;
  psuLimitI: string;
  psuConnectPos: string;
  psuConnectNeg: string;
  psuDisconnectLeads: string;
  acTitle: string;
  acVrms: string;
  acFreq: string;
  acWaveform: string;
  acConnectHot: string;
  acConnectNeutral: string;
  dmmTitle: string;
  dmmConnectRed: string;
  dmmConnectBlack: string;
  dmmHold: string;

  // Viewport HUD & Contextual Prompts
  emptyBenchTitle: string;
  emptyBenchHint: string;
  hudHole: string;
  hudNet: string;
  hudShortWarning: string;
  hudPowerShortWarning: string;
  hudBurnoutToast: string;
  hudTwoPinStep1: string;
  hudTwoPinStep2: string;
  hudTwoPinShortWarn: string;
  hudRigidHint: string;
  hudModuleHint: string;
  hudWireArchedHint: string;
  hudWireRoutedHint: string;
  hudProbeHint: string;
  hudLeadConnectHint: string;
  hudMovingHint: string;
  hudMovingBenchHint: string;

  // Toasts / File status
  fileSaved: string;
  fileLoaded: string;
  fileInvalid: string;
  confirmNewProject: string;

  // Phase 3: 20 Progressive Circuit Labs & Paper Engineering Worksheet
  labsBtn: string;
  labsModalTitle: string;
  labsProgress: string;
  labsAllTracks: string;
  labTracks: Record<LabTrack, string>;
  labDifficulties: Record<LabDifficulty, string>;
  labSheetHeader: string;
  labBomTitle: string;
  labTheoryTitle: string;
  labStepsTitle: string;
  labExpectedTitle: string;
  labSchematicTitle: string;
  labStartBtn: string;
  labAutoBuildBtn: string;
  labPaperSheetBtn: string;
  labVerifyBtn: string;
  labExitBtn: string;
  labCompletedBadge: string;
  labPassedToast: string;
  labNotYetPassed: string;
  labCriteriaTitle: string;
  labMeasured: string;
  labTarget: string;
  labNextLabBtn: string;

  // Phase 4: Interactive 3D Learning Studio
  learnBtn: string;
  learnBackToWorkbench: string;
  learnTabComponents: string;
  learnTabInstruments: string;
  learnGalleryHint: string;
  learnAllComponentsBtn: string;
  learnCutawayLabel: string;
  learnCutawaySolid: string;
  learnCutawayXray: string;
  learnShowCallouts: string;
  learnControlsTitle: string;
  learnTelemetryTitle: string;
  learnAnalogyTitle: string;
  learnResetBurnoutBtn: string;
  learnBurnoutBanner: string;
  learnInstStepCounter: string;
  learnInstPrevBtn: string;
  learnInstNextBtn: string;
  learnInstProTip: string;
  learnInstPracticeBenchBtn: string;

  // Phase 7: Corner Hub Menu, Arduino C++ Code IDE, Serial Monitor & Physical MCU Power
  hubBtn: string;
  hubTitle: string;
  hubLabsTitle: string;
  hubLabsDesc: string;
  hubLearnTitle: string;
  hubLearnDesc: string;
  hubCodeTitle: string;
  hubCodeDesc: string;

  codeEditorTitle: string;
  codeTargetMcu: string;
  codeNoMcuHint: string;
  codeAddArduinoBtn: string;
  codeTemplatesLabel: string;
  codeUploadRun: string;
  codeStop: string;
  codeStatusRunning: string;
  codeStatusStopped: string;
  codeStatusError: string;
  codeCompileErrorLine: string;
  codeSerialMonitor: string;
  codeSerialClear: string;
  codeSerialEmpty: string;
  codeToggleSerial: string;
  codeCloseSerial: string;
  codeShowSerial: string;
  codeShortcutHint: string;
  inspectorOpenCodeBtn: string;

  mcuPowerSourceLabel: string;
  mcuPowerUsb: string;
  mcuPowerVin: string;
  mcuPower5v: string;
  mcuPower3v3: string;
  mcuPowerNone: string;
  mcuUsbConnectBtn: string;
  mcuUsbDisconnectBtn: string;

  // Phase 9: Bidirectional 2D Schematic CAD Studio (3D Breadboard <-> 2D Schematic)
  modeWorkbench: string;
  modeSchematic: string;
  modePcb: string;
  hubSchematicTitle: string;
  hubSchematicDesc: string;
  schBackTo3D: string;
  schSyncFrom3D: string;
  schBuildTo3D: string;
  schToolSelect: string;
  schToolWire: string;
  schRotate: string;
  schDelete: string;
  schAutoLayout: string;
  schOverlayToggle: string;
  schZoomFit: string;
  schClear: string;
  schPaletteTitle: string;
  schPaletteSearch: string;
  schGroupSources: string;
  schGroupPassives: string;
  schGroupSemis: string;
  schGroupIot: string;
  schPropsTitle: string;
  schPropValue: string;
  schPropFreq: string;
  schPropLedColor: string;
  schPropFirmware: string;
  schEmptyTitle: string;
  schEmptyHint: string;
  schWireHint: string;
  schPlaceHint: string;

  // Phase 10: PSpice Pro Multi-Domain Analysis, Probes & Compact Schematic Menu
  schMenuTitle: string;
  schBuildTo3DShort: string;
  pspiceRun: string;
  pspiceProbeV: string;
  pspiceProbeI: string;
  pspiceProbeW: string;
  pspiceBiasV: string;
  pspiceBiasI: string;
  pspiceBiasW: string;
  pspiceRestoreBadges: string;
  pspiceTabBias: string;
  pspiceTabDcSweep: string;
  pspiceTabTransient: string;
  pspiceTabAcBode: string;
  pspiceDrawerTitle: string;
  pspiceCursorA: string;
  pspiceCursorB: string;
  pspiceDeltaX: string;
  pspiceDeltaY: string;
  pspiceCutoff: string;
  pspiceStart: string;
  pspiceStop: string;
  pspicePoints: string;
  pspiceHintProbeV: string;
  pspiceHintProbeI: string;
  pspiceHintProbeW: string;
  pspiceNodesTable: string;
  pspicePartsTable: string;
  pspiceMagnitude: string;
  pspicePhase: string;
  pspiceSweepSource: string;
  pspiceDeleteBadge: string;
  pspiceDeleteProbe: string;
  pspiceNoTraces: string;

  // Phase 11: Dedicated 2D Oscilloscope & Multimeter Instrument Pages + Click-Anywhere Probing
  schOpenScope: string;
  schOpenDmm: string;
  schScopeTitle: string;
  schDmmTitle: string;
  schBackToSchematic: string;
  schDmmSelectPos: string;
  schDmmSelectNeg: string;
  schDmmModeDcv: string;
  schDmmModeAcv: string;
  schDmmModeOhm: string;
  schDmmModeCont: string;
  schDmmModeDca: string;
  schProbeClickAnyHint: string;

  // Phase 12: Pure 2D RIGOL/ROLLS Front Panels, Free-Form Wire Drawing & Proteus/PSpice Hotkeys
  schHotkeysTitle: string;
  schHotkeysBtn: string;
  schScopeTabRigol: string;
  schScopeTabPspice: string;
  schFreeWireHint: string;
  schOpenPinLabel: string;
  schUndo: string;
  schRedo: string;
  schScopeAuto: string;
  schScopeSingle: string;
  schScopeRun: string;
  schScopeStop: string;
  schScopeTimeDiv: string;
  schScopeVoltDiv: string;
  schScopeTrigger: string;
  schDmmHold: string;
  schDmmContinuityBeep: string;
  schDmmOpenLoop: string;
  schClickToOpenInst: string;

  // Phase 18–19: Ultra Projects, Universal Black-Box IC Packager, Difficulty Boxes & Global 3D Collision
  ultraProjectsTitle: string;
  bbxPackageBtn: string;
  bbxModalTitle: string;
  bbxPartCodeLabel: string;
  bbxNameLabel: string;
  bbxPackageLabel: string;
  bbxAccentLabel: string;
  bbxCharacterizeBtn: string;
  bbxSaveToLibraryBtn: string;
  bbxLibraryTitle: string;
  bbxEmptyLibrary: string;
  bbxDeleteBtn: string;
  bbxTruthTableTitle: string;
  labsDifficultyTitle: string;
  labsDifficultyBoxes: {
    all: string;
    easy: string;
    medium: string;
    hard: string;
    expert: string;
  };
  collisionBlockedTitle: string;
  collisionBlockedTemplate: string;
  collisionOutOfBounds: string;

  // Phase 20: 6-Discipline Labs Hub, 1-Click Global Wire Converter, Covered-Hole Guard & Parametric Passives
  labsDisciplinesTitle: string;
  labsDisciplineAll: string;
  labsDisciplineComingSoon: string;
  labsDisciplineBack: string;
  labsDisciplines: Record<EngineeringDiscipline, string>;
  wireConvertAllRouted: string;
  wireConvertAllArched: string;
  wireConvertAllHint: string;
  coveredHoleBlockedWarning: string;
  pickParametricValueLabel: string;
  pickParametricCustomPlaceholder: string;
  pickParametricPresetsLabel: string;
  pickRealDatasheetBadge: string;

  // Phase 34: CircuitLoft PCB Studio (2D Layout + 2-Layer Autorouter + 3D Guided Assembly)
  pcbStudioTitle: string;
  pcbTab2D: string;
  pcbTab3D: string;
  pcbSyncFromBench: string;
  pcbAutoPlace: string;
  pcbAutoRoute: string;
  pcbClearTraces: string;
  pcbGndPour: string;
  pcbDrcClean: string;
  pcbSoldermask: string;
  pcbCopperXray: string;
  pcbStepBare: string;
  pcbStepPrev: string;
  pcbStepPlay: string;
  pcbStepPause: string;
  pcbStepNext: string;
  pcbStepAll: string;
  pcbCamHero: string;
  pcbCamTop: string;
  pcbCamBottom: string;
  pcbCamSide: string;
  pcbAssemblyPanelTitle: string;
  pcbWhyThisStep: string;
  pcbPolarityWarning: string;
  pcbSolderTip: string;
  pcbEmptyTitle: string;
  pcbEmptyDesc: string;
  pcbSampleLedDriver: string;
  pcbSampleZenerReg: string;
  pcbSampleNe555: string;
  pcbToolSelect: string;
  pcbToolRoute: string;
  pcbRotatePart: string;
  pcbLayersTitle: string;
  pcbOptimalScore: string;
  pcbSizeArea: string;
  pcbCopperLength: string;
  pcbViasParts: string;

  // Phase 38: CST Studio Suite 2026 Ribbon Shell, Quick Search & Circuit Tree
  ribbonTabHome: string;
  ribbonTabBuild: string;
  ribbonTabSimulation: string;
  ribbonTabInstruments: string;
  ribbonTabView: string;
  ribbonQuickSearch: string;
  ribbonQuickSearchPlaceholder: string;
  ribbonCollapse: string;
  ribbonExpand: string;
  ribbonGrpEdit: string;
  ribbonGrpBuild: string;
  ribbonGrpSim: string;
  ribbonGrpBench: string;
  ribbonGrpTools: string;
  ribbonGrpLibrary: string;
  ribbonGrpWiring: string;
  ribbonGrpEngineering: string;
  ribbonGrpProject: string;
  ribbonGrpSolver: string;
  ribbonGrpFidelity: string;
  ribbonGrpDiagnostics: string;
  ribbonGrpAnalysis: string;
  ribbonGrpBenchInstruments: string;
  ribbonGrpUnivLabs: string;
  ribbonGrpAcademy: string;
  ribbonGrpCamera: string;
  ribbonGrpOverlays: string;
  ribbonGrpGraphics: string;
  ribbonGrpWorkspace: string;
  dockTabPicked: string;
  dockTabTree: string;
  treeFilterPlaceholder: string;
  treeBreadboards: string;
  treeComponents: string;
  treeInstruments: string;
  treeWires: string;
  treeNets: string;
  treeEmptyBranch: string;

  // Phase 40: Ribbon Object Actions, Lean Inspector, CST Context Menu & Lazy Datasheet Modal
  ribbonDatasheetBtn: string;
  inspectorOpenDatasheet: string;
  inspectorOpenPinout: string;
  inspectorRightClickHint: string;
  ctxOpenDatasheet: string;
  ctxOpenPinout: string;
  ctxOpenCodeIde: string;
  ctxRepairPart: string;
  ctxRotate90: string;
  ctxRotate45: string;
  ctxMacroZoom: string;
  ctxUnplugMove: string;
  ctxMoveElement: string;
  ctxDeletePart: string;
  ctxTopView: string;
  ctxFocusFrontPanel: string;
  ctxWireToArched: string;
  ctxWireToRouted: string;
  dsTabDatasheet: string;
  dsTabPinout: string;
  dsPackageLabel: string;
  dsRotationLabel: string;
  dsPinsCountLabel: string;
  dsLiveTelemetryTitle: string;
  dsStatusSafe: string;
  dsStatusShort: string;
  dsStatusBurned: string;
  dsTelemetryVoltage: string;
  dsTelemetryCurrent: string;
  dsTelemetryPower: string;
  dsTelemetryTemp: string;
  dsSpecsTitle: string;
  dsSummaryTitle: string;
  dsParamsTitle: string;
  dsParams10Title: string;
  dsResetDefaults: string;
  dsResetFactory: string;
  dsEditedBadge: string;
  dsFactorySessionHint: string;
  dsBlankBadge: string;
  dsBlankHint: string;
  dsBlankPlaceholder: string;
  dsPolarityLabel: string;
  pickBlankDatasheetTag: string;
  dsParamAll: string;
  dsPinSearchPlaceholder: string;
  dsPinFilterAll: string;
  dsPinFilterConnected: string;
  dsPinFilterUnconnected: string;
  dsColPinId: string;
  dsColFunction: string;
  dsColHoleSocket: string;
  dsColNet: string;
  dsColLiveVoltage: string;
  dsPinNoMatch: string;
  dsPinUnconnected: string;
  dsElecTableTitle: string;
  dsColParam: string;
  dsColSymbol: string;
  dsColValue: string;
  dsColFactory: string;
  dsColRange: string;
  dsColDirection: string;
  dsResetField: string;
  dsInputHint: string;
  dsOutOfRange: string;
  dsRatingsTitle: string;
  dsPinConfigTitle: string;
  dsSchematicTitle: string;
  dsPackageViewTitle: string;
  dsCatalogPlaceBtn: string;
  dsCatalogModeHint: string;
  dsChangedCount: string;
  dsPlacementCardTitle: string;
  dsBackToLibrary: string;
  dsFullPageBadge: string;

  // Phase 41: Pro Arduino C++ IDE, IntelliSense, Live Hardware Watch & Bidirectional Serial Monitor/Plotter
  codeResizeHint: string;
  codeUnsavedDraft: string;
  codeVerifiedOk: string;
  codeVerifyBtn: string;
  codeVerifyTooltip: string;
  codeResetMcuBtn: string;
  codeResetMcuShort: string;
  codeResetLabBtn: string;
  codeResetLabShort: string;
  codeFormatBtn: string;
  codeFindBtn: string;
  codeFindPlaceholder: string;
  codeReplacePlaceholder: string;
  codeReplaceBtn: string;
  codeReplaceAllBtn: string;
  codeCopyBtn: string;
  codeImportInoBtn: string;
  codeExportInoBtn: string;
  codeToggleExecLine: string;
  codeConfirmOverwriteMsg: string;
  codeConfirmYes: string;
  codeConfirmCancel: string;
  codeWiringHintPrefix: string;
  codeWiringHintSuffix: string;
  codeLiveWatchTitle: string;
  codeWatchPinsShort: string;
  codeWatchVarsShort: string;
  codeWatchIdleHint: string;
  codeWatchPinsHeader: string;
  codeWatchVarsHeader: string;
  codeSerialTabMonitor: string;
  codeSerialTabPlotter: string;
  codeSerialTimestamps: string;
  codeSerialAutoScroll: string;
  codeSerialInputPlaceholder: string;
  codeSerialSendBtn: string;
  codeSerialJumpBottom: string;
  codePlotterWaiting: string;
  codePlotterPause: string;
  codePlotterResume: string;
  codePlotterClear: string;
  codePlotterEmptyHint: string;

  // Phase 45: CST Studio Suite 2026 Overhaul, Context Menu Inline Controls, Datasheet Controls, Save Split-Button & CST View Tab
  ctxPinLabels: string;
  ctxStateOn: string;
  ctxStateOff: string;
  ctxDeleteWire: string;
  dsControlsTitle: string;
  bbxExportFileBtn: string;
  bbxImportFileBtn: string;
  bbxImportInvalid: string;
  ribbonSaveShort: string;
  ribbonSaveMenuLabel: string;
  ribbonSaveVclab: string;
  ribbonSaveVclabDesc: string;
  ribbonSaveBlackBox: string;
  ribbonSaveBlackBoxDesc: string;
  ribbonGrpCode: string;
  ribbonGrpPartsBoard: string;
  viewGrpExchange: string;
  viewCopyView: string;
  viewCopyViewDesc: string;
  viewExportImage: string;
  viewExportImageDesc: string;
  viewGrpVisibility: string;
  viewAxes: string;
  viewPinLabels: string;
  viewViValues: string;
  viewBoundingBox: string;
  viewWireframe: string;
  viewWorkingPlane: string;
  viewFlirTile: string;
  viewGrpMouseControl: string;
  viewMouseZoom: string;
  viewMousePan: string;
  viewMouseOrbit: string;
  viewMouseMacro: string;
  viewMouseFit: string;
  viewGrpChangeView: string;
  viewResetView: string;
  viewOrthographic: string;
  viewSelectAngle: string;
  viewAngleTop: string;
  viewAngleFront: string;
  viewAngleIso: string;
  viewAngleMacro: string;
  viewGrpGraphicsWindow: string;
  viewCopiedToast: string;
  viewCopyFallbackToast: string;
  viewExportedToast: string;
  viewCaptureFailed: string;
  ribbonCodeMcuLabel: string;
}

export const TRANSLATIONS: Record<StudioLang, StudioTranslations> = {
  fa: {
    appName: 'CircuitLoft',
    appSubtitle: 'آزمایشگاه مهندسی الکترونیک سه‌بعدی',

    newProject: 'پروژه جدید',
    openProject: 'باز کردن .vclab',
    saveProject: 'ذخیره .vclab',
    undo: 'واگرد',
    redo: 'از نو',

    toolSelect: 'انتخاب / جابه‌جایی',
    toolPickDevices: 'انتخاب قطعات (P)',
    toolWire: 'سیم‌کشی',
    toolProbe: 'پراب / سیم اتصال',
    wireArched: 'سیم قوسی DuPont',
    wireRouted: 'سیم گوشه‌دار CRUMB',
    showPins: 'نمایش پایه‌ها',
    muteAudio: 'قطع صدا',
    unmuteAudio: 'وصل صدا',
    themeDark: 'تم تاریک استودیو',
    themeLight: 'تم روشن روز',
    langSwitch: 'EN',

    simPlay: 'اجرای شبیه‌سازی',
    simPause: 'توقف شبیه‌سازی',
    simRunning: 'زنده',
    simPaused: 'متوقف',
    fidelityLabel: 'سطح دقت فیزیکی',
    fidelityInherit: 'ارث‌بری سراسری',
    fidelityModes: {
      ideal: 'آرمانی',
      'semi-ideal': 'نیمه‌آرمانی',
      realistic: 'واقعی',
    },
    flirToggle: 'دوربین حرارتی FLIR',
    flirTitle: 'مقیاس حرارتی FLIR Ironbow',
    rfWaveToggle: 'دوربین موج RF',
    rfWaveTitle: 'مقیاس میدان الکترومغناطیسی و موج RF',
    rfWaveNoSignal: 'بدون تابش فعال — آنتن، سیم‌پیچ AC یا ماژول بی‌سیم را تغذیه کنید',
    rfWaveChannelEm: 'هر دو (EM)',
    rfWaveChannelE: 'میدان الکتریکی',
    rfWaveChannelH: 'میدان مغناطیسی',
    repairAll: 'تعمیر قطعات سوخته',

    settingsTitle: 'تنظیمات و شخصی‌سازی',
    settingsCustomizeBtn: 'شخصی‌سازی',
    settingsTheme: 'تم محیط کار',
    settingsPresets: 'پالت‌های آماده',
    settingsAccent: 'رنگ اصلی (Accent)',
    settingsFont: 'تایپوگرافی',
    settingsFontIndustrial: 'صنعتی',
    settingsFontModern: 'مدرن',
    settingsFontMono: 'مونواسپیس',
    settingsMotion: 'انیمیشن رابط کاربری',
    settingsMotionOn: 'روشن (روان)',
    settingsMotionOff: 'خاموش (حداکثر FPS)',
    settingsMotionDesc: 'در حالت خاموش بار پردازشی انیمیشن UI صفر است',
    settingsHeaderLayout: 'نوار ابزار بالا',
    settingsHeaderRibbon: 'ریبون ۲ ردیفه',
    settingsHeaderCompact: 'جمع‌وجور ۱ ردیفه',
    settingsResetAppearance: 'بازنشانی ظاهر',
    settingsSound: 'افکت‌های صوتی',
    settingsLanguage: 'زبان رابط کاربری',
    settingsQuality: 'کیفیت گرافیکی',
    settingsCrispEdges: 'وضوح لبه و بازتاب (تیزتر)',
    settingsCrispEdgesDesc: 'بدون مه نزدیک، بازتاب شیشه‌ای و سایه دقیق',
    showViOverlay: 'نمایش V/I',
    showViOverlayTooltip: 'نمایش شناور ولتاژ و جریان زنده روی قطعات بردبورد',
    pickViewDatasheet: 'دیتاشیت',
    datasheetIdealBadge: 'آرمانی (Ideal)',
    datasheetRealBadge: 'واقعی (۱۵ فاکتور)',
    datasheetIdealNotice: 'قطعه آرمانی تئوری — فقط مقدار نامی اعمال می‌شود؛ بدون تلرانس، بدون نویز، بدون افت حرارتی و بدون سوختن.',
    inspectorDatasheetShow: 'مشاهده / ویرایش دیتاشیت',
    inspectorDatasheetHide: 'بستن دیتاشیت',
    rigolViewPanel: 'نمای پنل جلو',
    rigolViewScreen: 'نمای صفحه‌نمایش',
    rigolMeasureSetup: 'تنظیمات اندازه‌گیری',
    rigolMeasureLimitHint: 'حداکثر ۶ کمیت هم‌زمان روی صفحه نمایش داده می‌شود',
    rigolMeasurements: {
      vpp: 'ولتاژ پیک تا پیک (Vpp)',
      vmax: 'حداکثر ولتاژ (Vmax)',
      vmin: 'حداقل ولتاژ (Vmin)',
      vamp: 'دامنه (Vamp)',
      vtop: 'سطح بالا (Vtop)',
      vbase: 'سطح پایین (Vbase)',
      vavg: 'میانگین (Vavg)',
      vrms: 'ولتاژ مؤثر (Vrms)',
      freq: 'فرکانس (Freq)',
      period: 'دوره تناوب (Period)',
      duty: 'دیوتی سایکل مثبت (Duty+)',
      negDuty: 'دیوتی سایکل منفی (Duty-)',
      posWidth: 'پهنای پالس مثبت (+Width)',
      rise: 'زمان صعود (Rise)',
      fall: 'زمان سقوط (Fall)',
    },
    rigolAutoSet: 'اتوست',
    rigolAllMeasure: 'نمایش همه',
    rigolMeasureVoltageGroup: 'کمیت‌های ولتاژ (۸)',
    rigolMeasureTimeGroup: 'زمان و لبه (۷)',
    psuCoarseLabel: 'درشت ±1V',
    psuFineLabel: 'دقیق ±0.1V',
    acWaveSine: 'سینوسی',
    acWaveSquare: 'مربعی',
    acWaveTriangle: 'مثلثی',
    acFineMode: 'دقیق',
    acPreviewStandby: 'پیش‌نمایش',
    acPreviewLive: 'خروجی فعال',

    camHome: 'نمای اصلی',
    camTop: 'نمای از بالا',
    camMacro: 'زوم ماکرو',
    camRigol: 'پنل RIGOL',
    camPsu: 'منبع DC',
    camAc: 'منبع AC',
    camDmm: 'مولتی‌متر',

    pickModalTitle: 'انتخاب قطعات و تجهیزات — Pick Devices',
    pickSearchPlaceholder: 'جستجو',
    pickColumnPart: 'کد قطعه',
    pickColumnCategory: 'دسته',
    pickColumnPackage: 'پکیج',
    pickColumnDescription: 'توضیحات',
    pickNoResults: 'هیچ قطعه‌ای با این عبارت یافت نشد.',
    pickSchematicPreview: 'نماد شماتیک ۲بعدی (IEEE)',
    pickPhysicalPreview: 'نمای فیزیکی و پین‌اوت',
    pickView2D: 'پین‌اوت ۲بعدی',
    pickView3D: 'مدل ۳بعدی GLB',
    pickAddToList: 'افزودن به لیست',
    pickAndPlaceNow: 'انتخاب و قرارگیری روی میز',
    pickClose: 'بستن',
    pickKeyboardHint: '↑↓ جابه‌جایی • Enter انتخاب و قرارگیری • Esc بستن',

    categories: {
      all: 'همه قطعات',
      structure: 'ساختار و بردبورد',
      resistors: 'مقاومت‌ها',
      capacitors: 'خازن‌ها',
      inductors: 'سلف‌ها',
      diodes: 'دیود و LED',
      transistors: 'ترانزیستور و ماسفت',
      transformers: 'ترانسفورماتورها',
      ics: 'آی‌سی آنالوگ و رگولاتور',
      logic: 'مدار منطقی و دیجیتال',
      electromechanical: 'کلید، باتری و فیوز',
      instruments: 'منابع تغذیه و تجهیزات',
      mcu: 'میکروکنترلرها (MCU)',
      sensors: 'سنسورها (Sensors)',
      displays: 'نمایشگرها (Displays)',
      actuators: 'عملگرها، موتور و رله',
      blackbox: 'بلک‌باکس‌های من (Black Boxes)',
      'scene-objects': 'اجسام فیزیکی سه‌بعدی',
    },

    pickedDockTitle: 'قطعات انتخاب‌شده',
    pickedDockEmpty: 'میز کار خالی است. از دکمه P یا میانبرهای زیر شروع کنید.',
    pickedQuickStarters: 'شروع سریع میز ماژولار',
    pickedStarterBb830: 'بردبورد کامل ۸۳۰',
    pickedStarterCore630: 'هسته بردبورد ۶۳۰',
    pickedStarterPowerRail: 'ریل تغذیه +/-',
    pickedStarterRigol: 'اسیلوسکوپ RIGOL',
    pickedStarterPsu: 'منبع تغذیه DC (MATRIX)',
    pickedStarterAc: 'منبع متناوب AC (APS)',
    pickedStarterDmm: 'مولتی‌متر (MU118)',
    pickedStarterArduino: 'آردوینو Uno R3',
    pickedStarterEsp32: 'برد ESP32 DevKit',
    pickedOpenLibrary: 'کتابخانه قطعات (P)',

    pickGroupElectronics: 'قطعات الکترونیک (۶۸)',
    pickGroupIot: 'میکروکنترلر و IoT (۱۲)',
    iotUsbPower: 'تغذیه USB فعال',
    iotProgram: 'برنامه داخلی (Firmware)',
    iotPrograms: {
      blink: 'چشمک‌زن پایه D13 (Blink 2Hz)',
      'pwm-servo': 'جاروب سروو PWM 50Hz',
      'sensor-display': 'خوانش سنسور و نمایشگر زنده',
      'motion-alarm': 'دزدگیر حرکتی PIR → رله + بوزر',
      'ultrasonic-lcd': 'رادار اولتراسونیک HC-SR04 → LCD',
      'soil-irrigation': 'آبیاری هوشمند خاک → رله + پمپ',
      'rfid-lock': 'قفل هوشمند RFID → سروو + OLED',
      'ultrasonic-alarm': 'هشدار نزدیکی مانع (<25cm)',
      'weather-lcd': 'ایستگاه هواشناسی DHT22 → LCD',
      'custom-code': 'کد سفارشی آردوینو (C++)',
      manual: 'کنترل دستی پایه‌های GPIO',
    },
    iotResetBtn: 'دکمه ریست (RESET)',
    iotManualGpio: 'وضعیت دستی GPIO',
    iotTempC: 'دما (°C)',
    iotHumidityPct: 'رطوبت نسبی (%)',
    iotDistanceCm: 'فاصله جسم (cm)',
    iotObstacleLabel: 'مانع سه‌بعدی',
    iotObstacleShow: 'نمایش مانع سه‌بعدی',
    iotObstacleDragHint: 'می‌توانید مانع سه‌بعدی را مستقیماً با موس جلو و عقب بکشید',
    iotObstacleTypes: {
      block: 'مکعب چوبی',
      cylinder: 'استوانه فلزی',
      sphere: 'گوی',
      wall: 'دیواره تخت',
    },
    iotMotionToggle: 'شبیه‌سازی حرکت (PIR)',
    iotMoisturePct: 'رطوبت خاک (%)',
    iotThresholdPct: 'آستانه پتانسیومتر (%)',
    iotRfidNone: 'بدون کارت',
    iotRfidAuth: 'کارت مجاز',
    iotRfidUnknown: 'کارت نامعتبر',
    iotBacklight: 'نور پس‌زمینه (Backlight)',
    iotAutoSync: 'همگام‌سازی خودکار با MCU/سنسور',
    iotCustomLines: 'متن دلخواه نمایشگر',
    iotManualTest: 'تست دستی فعال‌سازی',
    iotServoAngle: 'زاویه شفت سروو (°)',
    iotBenchComponentHint: 'کلیک روی میز برای قرارگیری ماژول • R چرخش ۹۰° • با ابزار سیم به پین‌ها وصل کنید • Esc لغو',

    inspectorTitle: 'مشخصات قطعه',
    inspectorDesignator: 'شناسه',
    inspectorPart: 'مدل قطعه',
    inspectorPackage: 'پکیج',
    inspectorValue: 'مقدار الکتریکی',
    inspectorValueInvalid: 'فرمت نامعتبر (مثلاً 4.7k، 220، 100nF)',
    inspectorColorBands: 'کد رنگی زنده ۳بعدی',
    inspectorBands4: '۴ نواره (±5%)',
    inspectorBands5: '۵ نواره (±1%)',
    inspectorPinsAndNets: 'اتصال پایه‌ها و گره‌ها',
    inspectorRotate90: 'چرخش ۹۰° (R)',
    inspectorMacroZoom: 'زوم ماکرو',
    inspectorMoveUnplug: 'بیرون کشیدن / جابه‌جایی',
    inspectorDelete: 'حذف (Del)',
    inspectorWireStyle: 'سبک سیم',
    inspectorWireColor: 'رنگ روکش سیم',
    inspectorClearBends: 'حذف خم‌ها',
    inspectorAddPowerRail: 'اتصال ریل تغذیه (+/-)',
    inspectorDetachRails: 'جدا کردن ریل‌های متصل',
    inspectorFocusTop: 'نمای عمود از بالا',
    inspectorFocusFrontPanel: 'فوکوس روی پنل جلو',
    inspectorTelemetry: 'تله‌متری زنده الکتریکی و حرارتی',
    inspectorHealthOk: 'سالم',
    inspectorHealthHot: 'داغ',
    inspectorHealthShort: 'اتصال کوتاه',
    inspectorHealthBurned: 'سوخته!',
    inspectorRepairPart: 'تعمیر / تعویض قطعه',
    inspectorFidelityOverride: 'سطح دقت این قطعه',
    inspectorWiper: 'موقعیت ولوم (Wiper)',
    inspectorSwitchToggle: 'وضعیت کلید فشاری',
    inspectorSwitchClosed: 'وصل (CLOSED)',
    inspectorSwitchOpen: 'قطع (OPEN)',
    inspectorLedColor: 'رنگ LED',
    inspectorTurnsRatio: 'نسبت تبدیل سیم‌پیچ',
    inspectorParam15Title: '۱۵ فاکتور استاندارد مهندسی',
    param15Tabs: {
      electrical: 'الکتریکی (۵)',
      parasitics: 'پارازیتیک (۳)',
      thermal: 'حرارتی (۴)',
      noise: 'نویز (۳)',
    },
    burnReasons: {
      overtemp: 'افزایش دمای بیش از حد مجاز (Over-Temp)',
      overcurrent: 'جریان بیش از حد مجاز (Over-Current)',
      overvoltage: 'ولتاژ بیش از حد شکست (Over-Voltage)',
      reverse_polarity: 'اتصال معکوس قطبیت خازن الکترولیتی!',
      fuse_blown: 'ذوب شدن رشته فیوز در اثر اضافه‌جریان!',
      short_circuit: 'اتصال کوتاه مستقیم!',
    },

    rigolTitle: 'کنترل دقیق RIGOL DS1054Z',
    rigolPower: 'پاور',
    rigolRun: 'اجرا',
    rigolStop: 'توقف',
    rigolAuto: 'تنظیم خودکار',
    rigolSingle: 'تک‌ضرب',
    rigolVPerDiv: 'ولتاژ / خانه',
    rigolOffset: 'آفست عمودی',
    rigolTimePerDiv: 'زمان / خانه',
    rigolTrigLevel: 'سطح تریگر',
    rigolTrigMode: 'مد تریگر',
    rigolMeasure: 'اندازه‌گیری',
    rigolCursor: 'نشانگرها',
    rigolCalLug: 'اتصال به خروجی کالیبراسیون 1 kHz',
    rigolCalConnected: 'متصل به 1 kHz CAL',
    rigolConnectProbe: 'اتصال پراب روی بردبورد',
    rigolDisconnectProbe: 'جدا کردن پراب',
    rigolExitFocus: 'خروج از فوکوس (Esc)',
    rigolDawHint: 'اسکرول روی ولوم (پله ۱-۲-۵) • درگ عمودی • دابل‌کلیک برای عدد دقیق',

    psuTitle: 'منبع تغذیه DC — MATRIX MPS-3005H-3',
    psuOutputOn: 'خروجی روشن (OUT ON)',
    psuOutputOff: 'خروجی خاموش (OUT OFF)',
    psuSetV: 'ولتاژ تنظیم‌شده',
    psuLimitI: 'محدودیت جریان',
    psuConnectPos: 'اتصال سیم قرمز (+) به بردبورد',
    psuConnectNeg: 'اتصال سیم مشکی (−) به بردبورد',
    psuDisconnectLeads: 'قطع سیم‌ها',
    acTitle: 'منبع توان متناوب — APS-500X',
    acVrms: 'ولتاژ مؤثر (Vrms)',
    acFreq: 'فرکانس (Hz)',
    acWaveform: 'شکل موج',
    acConnectHot: 'اتصال فاز (L) به بردبورد',
    acConnectNeutral: 'اتصال نول (N) به بردبورد',
    dmmTitle: 'مولتی‌متر دیجیتال — ROLLS MU118',
    dmmConnectRed: 'اتصال پراب قرمز (VΩ)',
    dmmConnectBlack: 'اتصال پراب مشکی (COM)',
    dmmHold: 'تثبیت عدد (HOLD)',

    emptyBenchTitle: 'میز کار خالی و ماژولار است',
    emptyBenchHint: 'کلید P را بزنید تا بردبورد MB-102، منبع تغذیه، قطعات یا اسیلوسکوپ RIGOL را روی میز بچینید.',
    hudHole: 'سوراخ',
    hudNet: 'گره الکتریکی',
    hudShortWarning: 'هشدار اتصال کوتاه بردبورد',
    hudPowerShortWarning: 'اتصال کوتاه الکتریکی روی منبع توان!',
    hudBurnoutToast: 'سوختن قطعه',
    hudTwoPinStep1: 'کلیک اول روی سوراخ پایه ۱ • Esc لغو',
    hudTwoPinStep2: 'موس را حرکت دهید تا پایه‌ها خم شوند ← کلیک دوم روی سوراخ پایه ۲ • Esc لغو',
    hudTwoPinShortWarn: 'هر دو پایه روی یک ردیف متصل (اتصال کوتاه) هستند!',
    hudRigidHint: 'کلیک روی بردبورد برای جا انداختن • کلید R چرخش ۹۰° • Esc لغو',
    hudModuleHint: 'نزدیک لبه بردبورد ببرید تا قفل مغناطیسی شود • کلید R چرخش • Esc لغو',
    hudWireArchedHint: 'کلیک روی سوراخ شروع ← کلیک روی سوراخ پایان • Esc لغو',
    hudWireRoutedHint: 'کلیک چپ: سوراخ شروع/پایان • کلیک راست: ایجاد گوشه خم • Esc لغو',
    hudProbeHint: 'روی هر سوراخ بردبورد کلیک کنید تا پراب اسیلوسکوپ وصل شود • Esc لغو',
    hudLeadConnectHint: 'روی سوراخ مقصد روی بردبورد کلیک کنید تا سیم دستگاه وصل شود • Esc لغو',
    hudMovingHint: 'محل جدید را روی بردبورد انتخاب کنید • R چرخش • Esc لغو',
    hudMovingBenchHint: 'محل جدید را روی میز کار انتخاب کنید • R چرخش • Esc لغو',

    fileSaved: 'پروژه با فرمت .vclab ذخیره شد.',
    fileLoaded: 'پروژه .vclab با موفقیت بارگذاری شد.',
    fileInvalid: 'ساختار فایل .vclab معتبر نیست.',
    confirmNewProject: 'میز کار پاک شود و پروژه جدید شروع شود؟',

    labsBtn: 'آزمایش‌ها',
    labsModalTitle: 'آزمایشگاه‌های دانشگاهی و پروژه‌های اولترا CircuitLoft — ۹۰ آزمایش در ۵ گرایش',
    labsProgress: 'پیشرفت تکمیل‌شده',
    labsAllTracks: 'همه گرایش‌ها (۴۰)',
    labTracks: {
      analog: 'آنالوگ و قدرت (۱–۱۰)',
      modules: 'ماژول و میکروکنترلر (۱۱–۲۰)',
      logic: 'مدار منطقی و دیجیتال (۲۱–۲۹)',
      hybrid: 'پروژه‌های ترکیبی جامع (۳۰–۳۹)',
      ultra: 'پروژه‌های الترا (ساعت دیجیتال ۶رقمی)',
    },
    labDifficulties: {
      easy: 'آسان',
      medium: 'متوسط',
      hard: 'پیشرفته',
      expert: 'حرفه‌ای',
    },
    labSheetHeader: 'برگه دستور کار آزمایشگاه مهندسی برق',
    labBomTitle: 'لیست قطعات و تجهیزات مورد نیاز (BOM)',
    labTheoryTitle: 'مبانی نظری و تحلیل مهندسی',
    labStepsTitle: 'مراحل بستن و اجرای مدار',
    labExpectedTitle: 'خروجی مورد انتظار',
    labSchematicTitle: 'نقشه شماتیک استاندارد مدار',
    labStartBtn: 'شروع بستن دستی',
    labAutoBuildBtn: 'ساخت خودکار روی میز',
    labPaperSheetBtn: 'برگه آزمایش',
    labVerifyBtn: 'بررسی مدار',
    labExitBtn: 'خروج از آزمایش',
    labCompletedBadge: 'تکمیل شده',
    labPassedToast: 'آفرین! آزمایش با موفقیت کامل پاس شد.',
    labNotYetPassed: 'هنوز برخی شروط مهندسی برقرار نیستند — جدول زیر را بررسی کنید.',
    labCriteriaTitle: 'نتیجه ارزیابی زنده MNA',
    labMeasured: 'مقدار اندازه‌گیری‌شده',
    labTarget: 'محدوده هدف',
    labNextLabBtn: 'آزمایش بعدی',

    learnBtn: 'آموزش',
    learnBackToWorkbench: 'بازگشت به میز کار',
    learnTabComponents: 'کالبدشکافی قطعات (۱۲)',
    learnTabInstruments: 'آموزش تجهیزات آزمایشگاهی (۴)',
    learnGalleryHint: 'روی هر قطعه سه‌بعدی کلیک کنید تا ساختار داخلی، جنس مواد، حرکت جریان و سوختن آن را زنده تجربه کنید',
    learnAllComponentsBtn: 'همه ۳۲ قطعه',
    learnCutawayLabel: 'برش شفاف X-Ray',
    learnCutawaySolid: 'بدنه کامل',
    learnCutawayXray: 'نمای داخلی',
    learnShowCallouts: 'نمایش فلش‌های معرفی مواد',
    learnControlsTitle: 'کنترل زنده فیزیک قطعه',
    learnTelemetryTitle: 'تله‌متری لحظه‌ای',
    learnAnalogyTitle: 'تشبیه شهودی',
    learnResetBurnoutBtn: 'تعمیر / ریست قطعه',
    learnBurnoutBanner: 'قطعه سوخت! وضعیت زغال‌شدگی و دود را بررسی کنید و برای ادامه ریست بزنید.',
    learnInstStepCounter: 'گام',
    learnInstPrevBtn: 'گام قبلی',
    learnInstNextBtn: 'گام بعدی',
    learnInstProTip: 'نکته مهندسی',
    learnInstPracticeBenchBtn: 'تمرین آزاد روی میز کار',

    hubBtn: 'مرکز استودیو',
    hubTitle: 'ابزارهای استودیو و آموزش',
    hubLabsTitle: 'آزمایشگاه‌های دانشگاهی (۴۰)',
    hubLabsDesc: 'پنج گرایش مهندسی برق با ساخت خودکار و ارزیابی زنده MNA',
    hubLearnTitle: 'آکادمی تعاملی سه‌بعدی',
    hubLearnDesc: 'کالبدشکافی ۳۲ قطعه و آموزش گام‌به‌گام ۴ تجهیز آزمایشگاهی',
    hubCodeTitle: 'ویرایشگر کد آردوینو (C++)',
    hubCodeDesc: 'نوشتن و آپلود زنده اسکچ C++ روی Arduino/ESP32 + مانیتور سریال',

    codeEditorTitle: 'ویرایشگر کد آردوینو (C++)',
    codeTargetMcu: 'برد هدف',
    codeNoMcuHint: 'هنوز هیچ برد آردوینو یا ESP32 روی میز کار قرار نگرفته است.',
    codeAddArduinoBtn: 'افزودن Arduino Uno R3 روی میز',
    codeTemplatesLabel: 'قالب آماده (Template)',
    codeUploadRun: 'آپلود و اجرا',
    codeStop: 'توقف',
    codeStatusRunning: 'در حال اجرا',
    codeStatusStopped: 'متوقف',
    codeStatusError: 'خطای کامپایل',
    codeCompileErrorLine: 'خطای خط',
    codeSerialMonitor: 'مانیتور سریال (9600 baud)',
    codeSerialClear: 'پاک کردن',
    codeSerialEmpty: 'خروجی سریال خالی است — با Serial.println() پیام ارسال کنید.',
    codeToggleSerial: 'ترمینال سریال',
    codeCloseSerial: 'بستن ترمینال',
    codeShowSerial: 'نمایش ترمینال',
    codeShortcutHint: 'Ctrl+Enter آپلود و اجرا • Esc بستن',
    inspectorOpenCodeBtn: 'باز کردن ویرایشگر کد C++',

    mcuPowerSourceLabel: 'منبع تغذیه فعلی',
    mcuPowerUsb: 'کابل USB (5.0V)',
    mcuPowerVin: 'تغذیه خارجی VIN',
    mcuPower5v: 'ریل خارجی 5V',
    mcuPower3v3: 'ریل خارجی 3.3V',
    mcuPowerNone: 'خاموش — بدون تغذیه',
    mcuUsbConnectBtn: 'اتصال کابل USB',
    mcuUsbDisconnectBtn: 'قطع کابل USB',

    modeWorkbench: 'بردبورد ۳بعدی',
    modeSchematic: 'شماتیک ۲بعدی',
    modePcb: 'طراحی PCB',
    hubSchematicTitle: 'استودیوی شماتیک ۲بعدی (CAD)',
    hubSchematicDesc: 'رسم شماتیک IEEE، شبیه‌سازی زنده ولتاژ و انتقال خودکار به بردبورد ۳بعدی',
    schBackTo3D: 'بردبورد ۳بعدی',
    schSyncFrom3D: 'دریافت از بردبورد ۳بعدی',
    schBuildTo3D: 'انتقال به بردبورد ۳بعدی',
    schToolSelect: 'انتخاب / جابه‌جایی (V)',
    schToolWire: 'رسم سیم (W)',
    schRotate: 'چرخش ۹۰° (R)',
    schDelete: 'حذف (Del)',
    schAutoLayout: 'چیدمان خودکار',
    schOverlayToggle: 'ولتاژ / جریان زنده',
    schZoomFit: 'نمای کامل',
    schClear: 'پاک کردن بوم',
    schPaletteTitle: 'کتابخانه نمادهای IEEE',
    schPaletteSearch: 'جستجوی نماد...',
    schGroupSources: 'منابع تغذیه و زمین',
    schGroupPassives: 'قطعات پسیو',
    schGroupSemis: 'نیمه‌هادی و آی‌سی',
    schGroupIot: 'میکروکنترلر و IoT',
    schPropsTitle: 'ویژگی‌های نماد',
    schPropValue: 'مقدار / ولتاژ',
    schPropFreq: 'فرکانس (Hz)',
    schPropLedColor: 'رنگ LED',
    schPropFirmware: 'برنامه میکروکنترلر',
    schEmptyTitle: 'بوم شماتیک خالی است',
    schEmptyHint: 'نمادی از ستون کناری انتخاب کنید یا مدار بردبورد ۳بعدی را وارد نمایید.',
    schWireHint: 'روی پایه اول و سپس پایه دوم کلیک کنید • Esc لغو',
    schPlaceHint: 'کلیک روی بوم برای قرارگیری • R چرخش ۹۰° • Esc لغو',

    schMenuTitle: 'ابزارها و تنظیمات شماتیک',
    schBuildTo3DShort: 'انتقال به ۳بعدی',
    pspiceRun: 'اجرای تحلیل',
    pspiceProbeV: 'پراب ولتاژ (V)',
    pspiceProbeI: 'پراب جریان (I)',
    pspiceProbeW: 'پراب توان (W)',
    pspiceBiasV: 'نمایش ولتاژ گره‌ها (V)',
    pspiceBiasI: 'نمایش جریان قطعات (I)',
    pspiceBiasW: 'نمایش توان تلف‌شده (W)',
    pspiceRestoreBadges: 'بازیابی برچسب‌های حذف‌شده',
    pspiceTabBias: 'نقطه کار DC',
    pspiceTabDcSweep: 'جاروب DC',
    pspiceTabTransient: 'حوزه زمان (Transient)',
    pspiceTabAcBode: 'پاسخ فرکانسی (AC Bode)',
    pspiceDrawerTitle: 'تحلیلگر شکل‌موج و ماشین‌حساب نمودار',
    pspiceCursorA: 'نشانگر A',
    pspiceCursorB: 'نشانگر B',
    pspiceDeltaX: 'ΔX',
    pspiceDeltaY: 'ΔY',
    pspiceCutoff: 'فرکانس قطع (\u2066-3 dB\u2069)',
    pspiceStart: 'شروع',
    pspiceStop: 'پایان',
    pspicePoints: 'نقاط',
    pspiceHintProbeV: 'روی هر گره یا پایه کلیک کنید تا پراب ولتاژ نصب شود • Esc لغو',
    pspiceHintProbeI: 'روی هر قطعه کلیک کنید تا پراب جریان نصب شود • Esc لغو',
    pspiceHintProbeW: 'روی هر قطعه کلیک کنید تا پراب توان نصب شود • Esc لغو',
    pspiceNodesTable: 'ولتاژ گره‌ها (Bias Nodes)',
    pspicePartsTable: 'نقطه کار قطعات (V / I / W)',
    pspiceMagnitude: 'بهره (dB)',
    pspicePhase: 'فاز (°)',
    pspiceSweepSource: 'منبع جاروب',
    pspiceDeleteBadge: 'حذف این برچسب',
    pspiceDeleteProbe: 'حذف پراب',
    pspiceNoTraces: 'هیچ سیگنالی انتخاب نشده است — پراب بگذارید یا اجرا بزنید.',

    schOpenScope: 'اسیلوسکوپ',
    schOpenDmm: 'مولتی‌متر',
    schScopeTitle: 'اسیلوسکوپ دیجیتال ۲بعدی RIGOL',
    schDmmTitle: 'مولتی‌متر دیجیتال ۲بعدی (DMM)',
    schBackToSchematic: 'بازگشت به شماتیک',
    schDmmSelectPos: 'پراب قرمز (+)',
    schDmmSelectNeg: 'پراب مشکی (−)',
    schDmmModeDcv: 'ولتاژ DC',
    schDmmModeAcv: 'ولتاژ AC',
    schDmmModeOhm: 'مقاومت (Ω)',
    schDmmModeCont: 'بوق اتصال',
    schDmmModeDca: 'جریان (mA)',
    schProbeClickAnyHint: 'پراب طوسی است — روی سیم، پایه یا قطعه کلیک کنید تا متصل و روشن شود • Esc لغو',

    schHotkeysTitle: 'میانبرهای صفحه‌کلید شماتیک',
    schHotkeysBtn: 'میانبرها (?)',
    schScopeTabRigol: 'اسیلوسکوپ ۲بعدی RIGOL',
    schScopeTabPspice: 'نمودار و ماشین‌حساب موج',
    schFreeWireHint: 'کلیک در هر نقطه، سیم یا پایه برای شروع/اتصال T • دابل‌کلیک یا Enter پایان • Esc لغو',
    schOpenPinLabel: 'مدار باز (آزاد)',
    schUndo: 'واگرد (Ctrl+Z)',
    schRedo: 'از نو (Ctrl+Y)',
    schScopeAuto: 'AUTO',
    schScopeSingle: 'SINGLE',
    schScopeRun: 'RUN',
    schScopeStop: 'STOP',
    schScopeTimeDiv: 'زمان / خانه',
    schScopeVoltDiv: 'ولتاژ / خانه',
    schScopeTrigger: 'سطح تریگر',
    schDmmHold: 'تثبیت (HOLD)',
    schDmmContinuityBeep: 'بوق اتصال برقرار',
    schDmmOpenLoop: 'مدار باز (OL)',
    schClickToOpenInst: 'کلیک برای باز کردن دستگاه',

    ultraProjectsTitle: 'پروژه‌های الترا (Ultra Projects)',
    bbxPackageBtn: 'بسته‌بندی بلک‌باکس',
    bbxModalTitle: 'سازنده آی‌سی بلک‌باکس اختصاصی (Black-Box IC)',
    bbxPartCodeLabel: 'کد قطعه (Part Code)',
    bbxNameLabel: 'نام ماژول',
    bbxPackageLabel: 'پکیج فیزیکی DIP',
    bbxAccentLabel: 'رنگ نوار فلزی بدنه',
    bbxCharacterizeBtn: 'استخراج جدول درستی از مدار زنده (MNA)',
    bbxSaveToLibraryBtn: 'ذخیره در کتابخانه بلک‌باکس‌ها',
    bbxLibraryTitle: 'کتابخانه بلک‌باکس‌های من',
    bbxEmptyLibrary: 'هنوز بلک‌باکسی نساخته‌اید. هر مداری را روی میز کار ببندید و روی «بسته‌بندی بلک‌باکس» کلیک کنید.',
    bbxDeleteBtn: 'حذف بلک‌باکس',
    bbxTruthTableTitle: 'جدول درستی استخراج‌شده با شبیه‌ساز واقعی MNA',
    labsDifficultyTitle: 'دسته‌بندی سطح دشواری',
    labsDifficultyBoxes: {
      all: 'همه سطوح',
      easy: 'آسان',
      medium: 'متوسط',
      hard: 'سخت',
      expert: 'حرفه‌ای / اولترا',
    },
    collisionBlockedTitle: 'تداخل فیزیکی مسدود شد',
    collisionBlockedTemplate: 'تداخل فیزیکی: امکان قرارگیری روی {name} وجود ندارد',
    collisionOutOfBounds: 'خارج از محدوده میز کار ESD — جسم را داخل تشک قرار دهید',

    labsDisciplinesTitle: 'گرایش‌های مهندسی برق و الکترونیک',
    labsDisciplineAll: 'همه گرایش‌ها (۹۰ آزمایش)',
    labsDisciplineComingSoon: 'به‌زودی',
    labsDisciplineBack: 'همه ۶ گرایش مهندسی',
    labsDisciplines: {
      electronics: 'الکترونیک (آنالوگ و پایه)',
      digital: 'الکترونیک دیجیتال و مدارهای منطقی',
      embedded: 'سیستم‌های نهفته، میکروکنترلر و IoT',
      telecom: 'مخابرات و RF',
      power: 'الکترونیک قدرت و کنترل',
      bioelectronics: 'مهندسی پزشکی و بیوالکترونیک',
    },
    wireConvertAllRouted: 'تبدیل همه به مفتولی',
    wireConvertAllArched: 'تبدیل همه به آرکی',
    wireConvertAllHint: 'تبدیل یک‌کلیکی همه سیم‌های میز کار بین سیم مفتولی تخت و سیم جامپر قوسی',
    coveredHoleBlockedWarning: 'این سوراخ زیر بدنه قطعه پوشیده شده است — از سوراخ آزاد ستون استفاده کنید',
    pickParametricValueLabel: 'تنظیم مقدار قطعه قبل از جای‌گذاری',
    pickParametricCustomPlaceholder: 'مثلاً 4.7k یا 100n یا 10m',
    pickParametricPresetsLabel: 'مقادیر پرکاربرد استاندارد',
    pickRealDatasheetBadge: 'دیتاشیت واقعی',

    pcbStudioTitle: 'استودیو طراحی PCB',
    pcbTab2D: 'طراحی ۲بعدی PCB',
    pcbTab3D: 'خروجی سه‌بعدی',
    pcbSyncFromBench: 'همگام‌سازی از مدار',
    pcbAutoPlace: 'بهینه‌سازی PCB',
    pcbAutoRoute: 'مسیریابی خودکار',
    pcbClearTraces: 'پاک کردن مسیرها',
    pcbGndPour: 'مس زمین',
    pcbDrcClean: 'DRC بدون خطا',
    pcbSoldermask: 'رنگ برد',
    pcbCopperXray: 'اشعه ایکس مس',
    pcbStepBare: 'PCB خالی',
    pcbStepPrev: 'قبلی',
    pcbStepPlay: 'پخش خودکار',
    pcbStepPause: 'توقف',
    pcbStepNext: 'بعدی',
    pcbStepAll: 'برد کامل',
    pcbCamHero: 'سه‌چهارم',
    pcbCamTop: 'بالا',
    pcbCamBottom: 'زیر برد (B.Cu)',
    pcbCamSide: 'بغل',
    pcbAssemblyPanelTitle: 'آموزش گام‌به‌گام مونتاژ PCB',
    pcbWhyThisStep: 'چرا در این مرحله؟',
    pcbPolarityWarning: 'هشدار قطبیت / جهت',
    pcbSolderTip: 'نکته لحیم‌کاری',
    pcbEmptyTitle: 'مدار فعالی روی بردبورد نیست',
    pcbEmptyDesc: 'یک مدار نمونه آماده انتخاب کنید تا از PCB کاملاً خالی (مرحله ۰) تا برد مونتاژشده و لحیم‌کاری‌شده را قدم‌به‌قدم ببینید:',
    pcbSampleLedDriver: 'درایور LED',
    pcbSampleZenerReg: 'رگولاتور ۵V با دیود زنر',
    pcbSampleNe555: 'چشمک‌زن NE555',
    pcbToolSelect: 'انتخاب / جابجایی',
    pcbToolRoute: 'رسم مسیر مس',
    pcbRotatePart: 'چرخش ۹۰°',
    pcbLayersTitle: 'لایه‌های برد',
    pcbOptimalScore: 'امتیاز بهینگی',
    pcbSizeArea: 'ابعاد و مساحت',
    pcbCopperLength: 'طول مسیر مس',
    pcbViasParts: 'ویا / قطعات',

    ribbonTabHome: 'خانه',
    ribbonTabBuild: 'ساخت',
    ribbonTabSimulation: 'شبیه‌سازی',
    ribbonTabInstruments: 'تجهیزات',
    ribbonTabView: 'نما',
    ribbonQuickSearch: 'جستجوی سریع',
    ribbonQuickSearchPlaceholder: 'جستجوی قطعه، آزمایشگاه، تجهیز یا دستور... (Alt+Q)',
    ribbonCollapse: 'جمع‌کردن ریبون',
    ribbonExpand: 'باز کردن ریبون',
    ribbonGrpEdit: 'ویرایش و قطعه',
    ribbonGrpBuild: 'قطعات و سیم',
    ribbonGrpSim: 'شبیه‌سازی',
    ribbonGrpBench: 'تجهیزات سریع',
    ribbonGrpTools: 'ابزارها',
    ribbonGrpLibrary: 'کتابخانه',
    ribbonGrpWiring: 'سیم‌کشی',
    ribbonGrpEngineering: 'ابزار مهندسی',
    ribbonGrpProject: 'پروژه',
    ribbonGrpSolver: 'موتور MNA',
    ribbonGrpFidelity: 'دقت فیزیک',
    ribbonGrpDiagnostics: 'تحلیل بصری',
    ribbonGrpAnalysis: 'تحلیل مدار',
    ribbonGrpBenchInstruments: 'تجهیزات میزکار',
    ribbonGrpUnivLabs: 'آزمایشگاه‌های دانشگاهی',
    ribbonGrpAcademy: 'آکادمی سه‌بعدی',
    ribbonGrpCamera: 'دوربین',
    ribbonGrpOverlays: 'نمایش اجزا',
    ribbonGrpGraphics: 'کیفیت و گرافیک',
    ribbonGrpWorkspace: 'ظاهر',
    dockTabPicked: 'قطعات',
    dockTabTree: 'درخت مدار',
    treeFilterPlaceholder: 'فیلتر قطعات، سیم‌ها و گره‌ها...',
    treeBreadboards: 'بردبوردها',
    treeComponents: 'قطعات مدار',
    treeInstruments: 'تجهیزات میزکار',
    treeWires: 'سیم‌ها',
    treeNets: 'گره‌ها (Nets)',
    treeEmptyBranch: 'موردی روی میز نیست',

    ribbonDatasheetBtn: 'دیتاشیت',
    inspectorOpenDatasheet: 'دیتاشیت',
    inspectorOpenPinout: 'پایه‌ها',
    inspectorRightClickHint: 'کلیک راست روی قطعه برای چرخش، زوم و دیتاشیت',
    ctxOpenDatasheet: 'مشخصات و دیتاشیت',
    ctxOpenPinout: 'پایه‌ها و گره‌ها',
    ctxOpenCodeIde: 'کدنویسی آردوینو (C++)',
    ctxRepairPart: 'تعمیر قطعه سوخته',
    ctxRotate90: 'چرخش ۹۰°',
    ctxRotate45: 'چرخش ۴۵°',
    ctxMacroZoom: 'زوم ماکرو',
    ctxUnplugMove: 'جابجایی قطعه',
    ctxMoveElement: 'جابه‌جایی',
    ctxDeletePart: 'حذف',
    ctxTopView: 'نمای از بالا',
    ctxFocusFrontPanel: 'کنترل و فوکوس کامل',
    ctxWireToArched: 'تبدیل به جامپر قوسی',
    ctxWireToRouted: 'تبدیل به مفتولی ۹۰°',
    dsTabDatasheet: 'دیتاشیت کامل قطعه',
    dsTabPinout: 'پایه‌ها و گره‌های مدار',
    dsPackageLabel: 'پکیج',
    dsRotationLabel: 'زاویه',
    dsPinsCountLabel: 'تعداد پایه',
    dsLiveTelemetryTitle: 'تله‌متری زنده الکتریکی',
    dsStatusSafe: 'ایمن',
    dsStatusShort: 'اتصال کوتاه',
    dsStatusBurned: 'سوخته',
    dsTelemetryVoltage: 'ولتاژ دو سر',
    dsTelemetryCurrent: 'جریان عبوری',
    dsTelemetryPower: 'توان تلف‌شده',
    dsTelemetryTemp: 'دمای بدنه',
    dsSpecsTitle: 'مشخصات فنی کلیدی',
    dsSummaryTitle: 'خلاصه مهندسی و دیتاشیت',
    dsParamsTitle: 'پارامترهای ۱۵-فاکتور قابل ویرایش',
    dsParams10Title: 'پارامترهای مهندسی دیتاشیت (۱۰ فاکتور)',
    dsResetDefaults: 'بازنشانی پیش‌فرض',
    dsResetFactory: 'بازگردانی به دیتاشیت کارخانه',
    dsEditedBadge: 'ویرایش‌شده',
    dsFactorySessionHint: 'ویرایش روی قطعات واقعی فقط برای همین نشست است؛ پس از بارگذاری مجدد یا قطعه جدید، دیتاشیت کارخانه ثابت می‌ماند.',
    dsBlankBadge: 'دیتاشیت خالی',
    dsBlankHint: 'مقادیر دلخواه دیتاشیت را وارد کنید (ذخیره دائمی در پروژه). فیلدهای خالی از مقدار امن پایه در شبیه‌ساز استفاده می‌کنند.',
    dsBlankPlaceholder: 'وارد کنید...',
    dsPolarityLabel: 'نوع / پلاریته ترانزیستور',
    pickBlankDatasheetTag: 'دیتاشیت خالی',
    dsParamAll: 'همه ۱۵ فاکتور',
    dsPinSearchPlaceholder: 'جستجوی شماره پایه، عملکرد، سوراخ یا گره...',
    dsPinFilterAll: 'همه',
    dsPinFilterConnected: 'متصل',
    dsPinFilterUnconnected: 'آزاد',
    dsColPinId: 'پایه',
    dsColFunction: 'عملکرد / نام پایه',
    dsColHoleSocket: 'سوراخ / سوکت',
    dsColNet: 'گره مدار',
    dsColLiveVoltage: 'ولتاژ زنده',
    dsPinNoMatch: 'هیچ پایه‌ای با این فیلتر پیدا نشد.',
    dsPinUnconnected: 'آزاد',
    dsElecTableTitle: 'مشخصات الکتریکی — ویرایش مستقیم در همین جدول',
    dsColParam: 'پارامتر',
    dsColSymbol: 'نماد',
    dsColValue: 'مقدار فعلی (قابل ویرایش)',
    dsColFactory: 'دیتاشیت کارخانه',
    dsColRange: 'بازه مجاز',
    dsColDirection: 'جهت',
    dsResetField: 'بازگردانی این پارامتر به مقدار کارخانه',
    dsInputHint: 'روی هر مقدار کلیک کنید و عدد جدید بنویسید؛ پیشوندها هم پشتیبانی می‌شوند: 4.7k ، 100n ، 10m ، 2.2u ، 1e-6 — با Enter ثبت می‌شود.',
    dsOutOfRange: 'خارج از بازه مجاز',
    dsRatingsTitle: 'حداکثر مقادیر مجاز (Absolute Maximum Ratings)',
    dsPinConfigTitle: 'پیکربندی و عملکرد پایه‌ها',
    dsSchematicTitle: 'نماد شماتیک IEEE',
    dsPackageViewTitle: 'نمای پکیج فیزیکی',
    dsCatalogPlaceBtn: 'قرار دادن روی میز با همین مقادیر',
    dsCatalogModeHint: 'پیش از جای‌گذاری، مقادیر را همین‌جا تنظیم کنید؛ تغییرات فقط روی همان قطعه‌ای که روی میز می‌گذارید اعمال می‌شود و دیتاشیت کارخانه دست‌نخورده می‌ماند.',
    dsChangedCount: '{n} پارامتر نسبت به کارخانه تغییر کرده',
    dsPlacementCardTitle: 'جای‌گذاری روی میز کار',
    dsBackToLibrary: 'بازگشت به کتابخانه',
    dsFullPageBadge: 'دیتاشیت کامل',

    codeResizeHint: 'برای تغییر عرض پنجره IDE بکشید',
    codeUnsavedDraft: 'تغییرات آپلود نشده (پیش‌نویس ذخیره شد)',
    codeVerifiedOk: 'کامپایل بدون خطا',
    codeVerifyBtn: 'بررسی کد',
    codeVerifyTooltip: 'بررسی خطاهای کامپایل بدون توقف برد',
    codeResetMcuBtn: 'ریست سخت‌افزاری میکروکنترلر',
    codeResetMcuShort: 'ریست',
    codeResetLabBtn: 'بازنشانی به کد پیش‌فرض آزمایش فعلی',
    codeResetLabShort: 'کد آزمایش',
    codeFormatBtn: 'مرتب‌سازی خودکار کد (Format)',
    codeFindBtn: 'جستجو و جایگزینی',
    codeFindPlaceholder: 'جستجو در کد...',
    codeReplacePlaceholder: 'جایگزینی با...',
    codeReplaceBtn: 'جایگزینی',
    codeReplaceAllBtn: 'همه',
    codeCopyBtn: 'کپی کد',
    codeImportInoBtn: 'ورود فایل .ino',
    codeExportInoBtn: 'خروجی فایل .ino',
    codeToggleExecLine: 'نمایش خط در حال اجرا',
    codeConfirmOverwriteMsg: 'کد فعلی شما آپلود نشده است. آیا جایگزین شود؟',
    codeConfirmYes: 'بله، جایگزین شود',
    codeConfirmCancel: 'انصراف',
    codeWiringHintPrefix: 'نکته سیم‌کشی: پایه‌های استفاده‌شده در کد بدون سیم خارجی هستند:',
    codeWiringHintSuffix: 'در صورت نیاز سیم را به بردبورد وصل کنید.',
    codeLiveWatchTitle: 'مانیتور زنده سخت‌افزار و متغیرها',
    codeWatchPinsShort: 'پایه',
    codeWatchVarsShort: 'متغیر',
    codeWatchIdleHint: 'برای مشاهده وضعیت زنده پایه‌ها و متغیرها، کد را آپلود و اجرا کنید.',
    codeWatchPinsHeader: 'وضعیت زنده پایه‌ها (MNA)',
    codeWatchVarsHeader: 'متغیرهای سراسری (Globals)',
    codeSerialTabMonitor: 'مانیتور سریال',
    codeSerialTabPlotter: 'نمودار سریال (Plotter)',
    codeSerialTimestamps: 'نمایش زمان [MM:SS.mmm]',
    codeSerialAutoScroll: 'اسکرول خودکار به آخرین خط',
    codeSerialInputPlaceholder: 'ارسال پیام یا دستور به Serial (مثلاً ON / 128)...',
    codeSerialSendBtn: 'ارسال',
    codeSerialJumpBottom: 'پرش به آخرین خط',
    codePlotterWaiting: 'در انتظار داده عددی...',
    codePlotterPause: 'مکث',
    codePlotterResume: 'ادامه',
    codePlotterClear: 'پاک‌سازی',
    codePlotterEmptyHint: 'برای رسم نمودار زنده، اعداد را با Serial.println() ارسال کنید (مانند Temp:25.4 RH:48 یا 512, 128).',

    ctxPinLabels: 'برچسب پایه‌ها',
    ctxStateOn: 'روشن',
    ctxStateOff: 'خاموش',
    ctxDeleteWire: 'حذف سیم',
    dsControlsTitle: 'تنظیمات و مقدار قطعه',
    bbxExportFileBtn: 'دانلود فایل .vcbbx.json',
    bbxImportFileBtn: 'ورود فایل .vcbbx.json',
    bbxImportInvalid: 'فایل بلک‌باکس (.vcbbx.json) نامعتبر است.',
    ribbonSaveShort: 'ذخیره',
    ribbonSaveMenuLabel: 'گزینه‌های ذخیره',
    ribbonSaveVclab: 'ذخیره پروژه (.vclab)',
    ribbonSaveVclabDesc: 'ذخیره کل میز کار، قطعات، سیم‌ها و کدهای مدار',
    ribbonSaveBlackBox: 'ذخیره به‌عنوان آی‌سی جعبه‌سیاه',
    ribbonSaveBlackBoxDesc: 'تبدیل مدار فعلی به آی‌سی DIP سفارشی (Black-Box IC)',
    ribbonGrpCode: 'برنامه‌نویسی',
    ribbonGrpPartsBoard: 'قطعات و بردبورد',
    viewGrpExchange: 'خروجی نما',
    viewCopyView: 'کپی نما',
    viewCopyViewDesc: 'کپی تصویر PNG نمای ۳بعدی به کلیپ‌بورد',
    viewExportImage: 'خروجی تصویر',
    viewExportImageDesc: 'ذخیره فایل تصویر باکیفیت PNG از میز کار',
    viewGrpVisibility: 'نمایش‌ها',
    viewAxes: 'محورها (Axes)',
    viewPinLabels: 'برچسب پایه‌ها',
    viewViValues: 'مقادیر V/I',
    viewBoundingBox: 'کادر مرزی',
    viewWireframe: 'نمای مش',
    viewWorkingPlane: 'صفحه کار',
    viewFlirTile: 'حالت FLIR',
    viewGrpMouseControl: 'کنترل ماوس',
    viewMouseZoom: 'زوم',
    viewMousePan: 'جابجایی',
    viewMouseOrbit: 'چرخش آزاد',
    viewMouseMacro: 'زوم ماکرو',
    viewMouseFit: 'تراز کامل',
    viewGrpChangeView: 'تغییر نما',
    viewResetView: 'ریست نما (H)',
    viewOrthographic: 'ارتوگرافیک',
    viewSelectAngle: 'انتخاب زاویه',
    viewAngleTop: 'نمای از بالا (میز کار)',
    viewAngleFront: 'نمای روبرو (Front)',
    viewAngleIso: 'نمای ایزومتریک (Iso)',
    viewAngleMacro: 'نمای ماکرو (Macro)',
    viewGrpGraphicsWindow: 'گرافیک و فضا',
    viewCopiedToast: 'نمای ۳بعدی در کلیپ‌بورد کپی شد.',
    viewCopyFallbackToast: 'کلیپ‌بورد در دسترس نبود — تصویر circuitloft-view.png ذخیره شد.',
    viewExportedToast: 'تصویر circuitloft-view.png ذخیره شد.',
    viewCaptureFailed: 'ثبت تصویر از نمای ۳بعدی ناموفق بود.',
    ribbonCodeMcuLabel: 'کدنویسی Uno / ESP32',
  },

  en: {
    appName: 'CircuitLoft',
    appSubtitle: '3D Electronics Engineering Workbench',

    newProject: 'New',
    openProject: 'Open .vclab',
    saveProject: 'Save .vclab',
    undo: 'Undo',
    redo: 'Redo',

    toolSelect: 'Select / Move',
    toolPickDevices: 'Pick Devices (P)',
    toolWire: 'Wire',
    toolProbe: 'Probe / Lead',
    wireArched: 'Arched DuPont',
    wireRouted: 'CRUMB Routed',
    showPins: 'Show Pins',
    muteAudio: 'Mute Audio',
    unmuteAudio: 'Unmute Audio',
    themeDark: 'Dark Studio',
    themeLight: 'Light Studio',
    langSwitch: 'فارسی',

    simPlay: 'Run Simulation',
    simPause: 'Pause Simulation',
    simRunning: 'LIVE',
    simPaused: 'PAUSED',
    fidelityLabel: 'Physics Fidelity',
    fidelityInherit: 'Inherit Global',
    fidelityModes: {
      ideal: 'Ideal',
      'semi-ideal': 'Semi-Ideal',
      realistic: 'Realistic',
    },
    flirToggle: 'FLIR Thermal',
    flirTitle: 'FLIR Ironbow Thermal Scale',
    rfWaveToggle: 'RF Wave Camera',
    rfWaveTitle: 'Electromagnetic RF Field & Wavefront Scale',
    rfWaveNoSignal: 'No active EM radiation — energize an antenna, AC coil, or wireless module',
    rfWaveChannelEm: 'EM (E+H)',
    rfWaveChannelE: 'E-Field',
    rfWaveChannelH: 'H-Field',
    repairAll: 'Repair Burned',

    settingsTitle: 'Appearance & Settings',
    settingsCustomizeBtn: 'Customize',
    settingsTheme: 'Theme',
    settingsPresets: 'Theme Presets',
    settingsAccent: 'Accent Color',
    settingsFont: 'Typography',
    settingsFontIndustrial: 'Industrial',
    settingsFontModern: 'Modern',
    settingsFontMono: 'Mono',
    settingsMotion: 'UI Animations',
    settingsMotionOn: 'On (Smooth)',
    settingsMotionOff: 'Off (Max FPS)',
    settingsMotionDesc: 'Off disables all UI transitions for zero render overhead',
    settingsHeaderLayout: 'Header Layout',
    settingsHeaderRibbon: '2-Row Ribbon',
    settingsHeaderCompact: '1-Row Compact',
    settingsResetAppearance: 'Reset Appearance',
    settingsSound: 'Sound Effects',
    settingsLanguage: 'Language',
    settingsQuality: 'Render Quality',
    settingsCrispEdges: 'Crisp Edges & Reflections',
    settingsCrispEdgesDesc: 'Zero near-fog, specular clearcoat & sharp shadows',
    showViOverlay: 'Show V/I',
    showViOverlayTooltip: 'Display floating live voltage & current badges above breadboard components',
    pickViewDatasheet: 'Datasheet',
    datasheetIdealBadge: 'Ideal (Theoretical)',
    datasheetRealBadge: 'Real (15-Factor)',
    datasheetIdealNotice: 'Theoretical Ideal part — exact nominal behavior only; infinite voltage/current/power limits, zero drift, never burns out.',
    inspectorDatasheetShow: 'View / Edit Datasheet',
    inspectorDatasheetHide: 'Hide Datasheet',
    rigolViewPanel: 'Front Panel',
    rigolViewScreen: 'Screen View',
    rigolMeasureSetup: 'Measure Setup',
    rigolMeasureLimitHint: 'Up to 6 live measurements shown on screen',
    rigolMeasurements: {
      vpp: 'Peak-to-Peak (Vpp)',
      vmax: 'Maximum (Vmax)',
      vmin: 'Minimum (Vmin)',
      vamp: 'Amplitude (Vamp)',
      vtop: 'Top Level (Vtop)',
      vbase: 'Base Level (Vbase)',
      vavg: 'Average (Vavg)',
      vrms: 'True RMS (Vrms)',
      freq: 'Frequency (Freq)',
      period: 'Period (Period)',
      duty: 'Positive Duty (Duty+)',
      negDuty: 'Negative Duty (Duty-)',
      posWidth: 'Positive Width (+Width)',
      rise: 'Rise Time (Rise)',
      fall: 'Fall Time (Fall)',
    },
    rigolAutoSet: 'AUTO',
    rigolAllMeasure: 'ALL MEASURE',
    rigolMeasureVoltageGroup: 'Voltage (8)',
    rigolMeasureTimeGroup: 'Time / Edge (7)',
    psuCoarseLabel: 'COARSE ±1V',
    psuFineLabel: 'FINE ±0.1V',
    acWaveSine: 'Sine',
    acWaveSquare: 'Square',
    acWaveTriangle: 'Triangle',
    acFineMode: 'FINE',
    acPreviewStandby: 'PREVIEW',
    acPreviewLive: 'LIVE OUT',

    camHome: 'Home',
    camTop: 'Top-Down',
    camMacro: 'Macro',
    camRigol: 'RIGOL',
    camPsu: 'DC PSU',
    camAc: 'AC Source',
    camDmm: 'DMM',

    pickModalTitle: 'Pick Devices — Component & Bench Library',
    pickSearchPlaceholder: 'Search',
    pickColumnPart: 'Part Code',
    pickColumnCategory: 'Category',
    pickColumnPackage: 'Package',
    pickColumnDescription: 'Description',
    pickNoResults: 'No matching components found.',
    pickSchematicPreview: '2D IEEE Schematic Symbol',
    pickPhysicalPreview: 'Physical Package & Pinout',
    pickView2D: '2D Pinout',
    pickView3D: '3D GLB Model',
    pickAddToList: 'Add to Picked List',
    pickAndPlaceNow: 'Pick & Place Now',
    pickClose: 'Close',
    pickKeyboardHint: '↑↓ Navigate • Enter Pick & Place • Esc Close',

    categories: {
      all: 'All Devices',
      structure: 'Breadboards & Rails',
      resistors: 'Resistors',
      capacitors: 'Capacitors',
      inductors: 'Inductors',
      diodes: 'Diodes & LEDs',
      transistors: 'Transistors & MOSFETs',
      transformers: 'Transformers',
      ics: 'Analog ICs & Regulators',
      logic: 'Digital Logic & MSI ICs',
      electromechanical: 'Switches, Batteries & Fuses',
      instruments: 'Sources & Instruments',
      mcu: 'Microcontrollers (MCU)',
      sensors: 'Sensors',
      displays: 'Displays (7-Seg / LCD / OLED)',
      actuators: 'Motors, Servos & Relays',
      blackbox: 'My Black Boxes (Custom ICs)',
      'scene-objects': 'Physical 3D Objects',
    },

    pickedDockTitle: 'Picked Devices',
    pickedDockEmpty: 'Workbench is empty. Press P or use quick starters below.',
    pickedQuickStarters: 'Modular Bench Starters',
    pickedStarterBb830: 'Breadboard 830',
    pickedStarterCore630: 'Core 630 (A–J)',
    pickedStarterPowerRail: 'Power Rail (+/-)',
    pickedStarterRigol: 'RIGOL DS1054Z',
    pickedStarterPsu: 'MATRIX DC PSU',
    pickedStarterAc: 'APS-500X AC Source',
    pickedStarterDmm: 'ROLLS MU118 DMM',
    pickedStarterArduino: 'Arduino Uno R3',
    pickedStarterEsp32: 'ESP32 DevKit V1',
    pickedOpenLibrary: 'Device Library (P)',

    pickGroupElectronics: 'Electronics (68)',
    pickGroupIot: 'Embedded & IoT (12)',
    iotUsbPower: 'USB Power Enabled',
    iotProgram: 'Built-in Firmware',
    iotPrograms: {
      blink: 'LED Blink (D13 2Hz)',
      'pwm-servo': 'Servo Sweep (50Hz PWM)',
      'sensor-display': 'Live Sensor → Display Sync',
      'motion-alarm': 'PIR Motion → Relay + Buzzer',
      'ultrasonic-lcd': 'HC-SR04 Radar → LCD 16×4',
      'soil-irrigation': 'Soil Auto-Irrigation → Relay',
      'rfid-lock': 'RFID Smart Lock → Servo + OLED',
      'ultrasonic-alarm': 'Proximity Alarm (<25cm)',
      'weather-lcd': 'DHT22 Weather Station → LCD',
      'custom-code': 'Custom Arduino C++ Sketch',
      manual: 'Manual GPIO Control',
    },
    iotResetBtn: 'Press RESET Button',
    iotManualGpio: 'Manual GPIO Outputs',
    iotTempC: 'Temperature (°C)',
    iotHumidityPct: 'Humidity (%)',
    iotDistanceCm: 'Object Distance (cm)',
    iotObstacleLabel: '3D Obstacle Shape',
    iotObstacleShow: 'Show 3D Obstacle',
    iotObstacleDragHint: 'Drag the 3D obstacle directly in the viewport to change distance live',
    iotObstacleTypes: {
      block: 'Wooden Block',
      cylinder: 'Metal Cylinder',
      sphere: 'Sphere',
      wall: 'Flat Wall',
    },
    iotMotionToggle: 'Simulate Motion (PIR)',
    iotMoisturePct: 'Soil Moisture (%)',
    iotThresholdPct: 'Threshold Trimpot (%)',
    iotRfidNone: 'No Card',
    iotRfidAuth: 'Authorized Tag',
    iotRfidUnknown: 'Unknown Tag',
    iotBacklight: 'Backlight Enabled',
    iotAutoSync: 'Auto-Sync MCU/Sensors',
    iotCustomLines: 'Custom Display Lines',
    iotManualTest: 'Manual Trigger Test',
    iotServoAngle: 'Servo Shaft Angle (°)',
    iotBenchComponentHint: 'Click workbench to place module • R Rotate 90° • Wire directly to module sockets • Esc Cancel',

    inspectorTitle: 'Inspector',
    inspectorDesignator: 'Designator',
    inspectorPart: 'Part Number',
    inspectorPackage: 'Package',
    inspectorValue: 'Value',
    inspectorValueInvalid: 'Invalid value (e.g. 4.7k, 220, 100nF)',
    inspectorColorBands: 'Live 3D Color Bands',
    inspectorBands4: '4-Band (±5%)',
    inspectorBands5: '5-Band (±1%)',
    inspectorPinsAndNets: 'Pin Mapping & Nets',
    inspectorRotate90: 'Rotate 90° (R)',
    inspectorMacroZoom: 'Macro Zoom',
    inspectorMoveUnplug: 'Unplug / Move',
    inspectorDelete: 'Delete (Del)',
    inspectorWireStyle: 'Wire Style',
    inspectorWireColor: 'Jacket Color',
    inspectorClearBends: 'Clear Bends',
    inspectorAddPowerRail: 'Attach Power Rail (+/-)',
    inspectorDetachRails: 'Detach Power Rails',
    inspectorFocusTop: 'Focus Top-Down',
    inspectorFocusFrontPanel: 'Focus Front Panel',
    inspectorTelemetry: 'Live Electrical & Thermal Telemetry',
    inspectorHealthOk: 'OK',
    inspectorHealthHot: 'HOT',
    inspectorHealthShort: 'SHORT',
    inspectorHealthBurned: 'BURNED!',
    inspectorRepairPart: 'Repair / Replace Part',
    inspectorFidelityOverride: 'Component Fidelity',
    inspectorWiper: 'Wiper Position',
    inspectorSwitchToggle: 'Tactile Switch State',
    inspectorSwitchClosed: 'CLOSED',
    inspectorSwitchOpen: 'OPEN',
    inspectorLedColor: 'LED Color',
    inspectorTurnsRatio: 'Turns Ratio',
    inspectorParam15Title: '15 Standard Engineering Factors',
    param15Tabs: {
      electrical: 'Electrical (5)',
      parasitics: 'Parasitics (3)',
      thermal: 'Thermal (4)',
      noise: 'Noise (3)',
    },
    burnReasons: {
      overtemp: 'Thermal limit exceeded (Over-Temp)',
      overcurrent: 'Maximum current exceeded (Over-Current)',
      overvoltage: 'Breakdown voltage exceeded (Over-Voltage)',
      reverse_polarity: 'Reverse polarity on electrolytic capacitor!',
      fuse_blown: 'Fuse filament blown by over-current!',
      short_circuit: 'Direct electrical short circuit!',
    },

    rigolTitle: 'RIGOL DS1054Z DAW Control',
    rigolPower: 'Power',
    rigolRun: 'RUN',
    rigolStop: 'STOP',
    rigolAuto: 'AUTO',
    rigolSingle: 'SINGLE',
    rigolVPerDiv: 'V / div',
    rigolOffset: 'Offset (div)',
    rigolTimePerDiv: 'Time / div',
    rigolTrigLevel: 'Trigger Level',
    rigolTrigMode: 'Trig Mode',
    rigolMeasure: 'Measure',
    rigolCursor: 'Cursor',
    rigolCalLug: 'Probe 1 kHz CAL Lug',
    rigolCalConnected: 'Probing 1 kHz CAL',
    rigolConnectProbe: 'Probe Breadboard Hole',
    rigolDisconnectProbe: 'Disconnect Probe',
    rigolExitFocus: 'Exit Focus (Esc)',
    rigolDawHint: 'Scroll knob (1-2-5) • Drag vertically • Double-click for exact entry',

    psuTitle: 'MATRIX MPS-3005H-3 DC PSU',
    psuOutputOn: 'OUTPUT ON',
    psuOutputOff: 'OUTPUT OFF',
    psuSetV: 'V Set',
    psuLimitI: 'I Limit',
    psuConnectPos: 'Connect + Lead to Board',
    psuConnectNeg: 'Connect − Lead to Board',
    psuDisconnectLeads: 'Disconnect Leads',
    acTitle: 'APS-500X Programmable AC Source',
    acVrms: 'Voltage (Vrms)',
    acFreq: 'Frequency (Hz)',
    acWaveform: 'Waveform',
    acConnectHot: 'Connect L (Hot) to Board',
    acConnectNeutral: 'Connect N (Neutral) to Board',
    dmmTitle: 'ROLLS MU118 Digital Multimeter',
    dmmConnectRed: 'Connect Red (VΩ) Probe',
    dmmConnectBlack: 'Connect Black (COM) Probe',
    dmmHold: 'HOLD',

    emptyBenchTitle: 'Empty Modular Workbench',
    emptyBenchHint: 'Press P to pick an MB-102 breadboard, DC/AC sources, components, or the RIGOL oscilloscope.',
    hudHole: 'Hole',
    hudNet: 'Electrical Net',
    hudShortWarning: 'Breadboard Short Alert',
    hudPowerShortWarning: 'ELECTRICAL POWER SHORT CIRCUIT!',
    hudBurnoutToast: 'Component Burned Out',
    hudTwoPinStep1: 'Click Hole 1 to anchor Lead 1 • Esc Cancel',
    hudTwoPinStep2: 'Move cursor to bend leads -> Click Hole 2 to plunge • Esc Cancel',
    hudTwoPinShortWarn: 'Both pins sit on the same connected strip (Short)!',
    hudRigidHint: 'Click breadboard to insert • R Rotate 90° • Esc Cancel',
    hudModuleHint: 'Move near a board edge for magnetic dovetail snap • R Rotate • Esc Cancel',
    hudWireArchedHint: 'Click Start Hole -> Click End Hole • Esc Cancel',
    hudWireRoutedHint: 'Left-Click Start/End Hole • Right-Click Bend Corner • Esc Cancel',
    hudProbeHint: 'Click any breadboard hole to attach scope BNC probe • Esc Cancel',
    hudLeadConnectHint: 'Click destination breadboard hole to connect instrument lead • Esc Cancel',
    hudMovingHint: 'Click new destination on breadboard • R Rotate • Esc Cancel',
    hudMovingBenchHint: 'Click new destination on bench • R Rotate • Esc Cancel',

    fileSaved: 'Project saved as .vclab.',
    fileLoaded: 'Project loaded from .vclab.',
    fileInvalid: 'Invalid .vclab project file.',
    confirmNewProject: 'Clear workbench and start a new empty project?',

    labsBtn: 'Labs',
    labsModalTitle: 'CircuitLoft University & Ultra Labs — 90 Experiments (5 Tracks)',
    labsProgress: 'Completed Progress',
    labsAllTracks: 'All Tracks (40)',
    labTracks: {
      analog: 'Analog & Power (1–10)',
      modules: 'Modules & MCU (11–20)',
      logic: 'Digital Logic (21–29)',
      hybrid: 'Hybrid Capstones (30–39)',
      ultra: 'Ultra Projects (6-Digit Digital Clock)',
    },
    labDifficulties: {
      easy: 'Easy',
      medium: 'Medium',
      hard: 'Hard',
      expert: 'Expert',
    },
    labSheetHeader: 'Electrical Engineering Lab Worksheet',
    labBomTitle: 'Bill of Materials (BOM)',
    labTheoryTitle: 'Engineering Theory & Analysis',
    labStepsTitle: 'Assembly & Measurement Steps',
    labExpectedTitle: 'Expected Output',
    labSchematicTitle: 'Reference Circuit Schematic',
    labStartBtn: 'Start Manual Build',
    labAutoBuildBtn: 'Auto-Build on Bench',
    labPaperSheetBtn: 'Lab Sheet',
    labVerifyBtn: 'Verify Circuit',
    labExitBtn: 'Exit Lab',
    labCompletedBadge: 'Completed',
    labPassedToast: 'Lab Passed! All live engineering checks verified.',
    labNotYetPassed: 'Some criteria are not met yet — check highlighted items below.',
    labCriteriaTitle: 'Live MNA Verification Results',
    labMeasured: 'Measured',
    labTarget: 'Target',
    labNextLabBtn: 'Next Lab',

    learnBtn: 'Learn',
    learnBackToWorkbench: 'Back to Workbench',
    learnTabComponents: 'Component Cutaways (12)',
    learnTabInstruments: 'Bench Instruments (4)',
    learnGalleryHint: 'Click any 3D component to inspect its internal anatomy, materials, live current flow & burnout physics',
    learnAllComponentsBtn: 'All 32 Parts',
    learnCutawayLabel: 'X-Ray Cutaway',
    learnCutawaySolid: 'Solid Shell',
    learnCutawayXray: 'X-Ray View',
    learnShowCallouts: 'Show Material Arrows',
    learnControlsTitle: 'Interactive Physics Controls',
    learnTelemetryTitle: 'Live Telemetry',
    learnAnalogyTitle: 'Intuitive Analogy',
    learnResetBurnoutBtn: 'Repair / Reset Part',
    learnBurnoutBanner: 'Component burned out! Inspect charring & smoke, then reset to continue.',
    learnInstStepCounter: 'Step',
    learnInstPrevBtn: 'Previous',
    learnInstNextBtn: 'Next Step',
    learnInstProTip: 'Engineering Tip',
    learnInstPracticeBenchBtn: 'Practice on Workbench',

    hubBtn: 'Studio Hub',
    hubTitle: 'Learning, Labs & Code IDE',
    hubLabsTitle: 'Guided Circuit Labs (29)',
    hubLabsDesc: '5 electrical engineering tracks with auto-build & live MNA verification',
    hubLearnTitle: '3D Interactive Academy',
    hubLearnDesc: '32 component X-ray cutaways & 4 step-by-step instrument tutorials',
    hubCodeTitle: 'Arduino C++ Code IDE',
    hubCodeDesc: 'Write & upload live C++ sketches to Arduino/ESP32 + Serial Monitor',

    codeEditorTitle: 'Arduino C++ Code IDE',
    codeTargetMcu: 'Target Board',
    codeNoMcuHint: 'No Arduino Uno or ESP32 board is on the workbench yet.',
    codeAddArduinoBtn: 'Add Arduino Uno R3 to Bench',
    codeTemplatesLabel: 'Starter Template',
    codeUploadRun: 'Upload & Run',
    codeStop: 'Stop',
    codeStatusRunning: 'Running',
    codeStatusStopped: 'Stopped',
    codeStatusError: 'Compile Error',
    codeCompileErrorLine: 'Error on Line',
    codeSerialMonitor: 'Serial Monitor (9600 baud)',
    codeSerialClear: 'Clear',
    codeSerialEmpty: 'Serial output is empty — use Serial.println() to print live telemetry.',
    codeToggleSerial: 'Serial Terminal',
    codeCloseSerial: 'Hide Terminal',
    codeShowSerial: 'Show Terminal',
    codeShortcutHint: 'Ctrl+Enter Upload & Run • Esc Close',
    inspectorOpenCodeBtn: 'Open C++ Code Editor',

    mcuPowerSourceLabel: 'Power Source',
    mcuPowerUsb: 'USB Cable (5.0V)',
    mcuPowerVin: 'External VIN Supply',
    mcuPower5v: 'External 5V Rail',
    mcuPower3v3: 'External 3.3V Rail',
    mcuPowerNone: 'OFF — No Power',
    mcuUsbConnectBtn: 'Plug USB Cable',
    mcuUsbDisconnectBtn: 'Unplug USB Cable',

    modeWorkbench: '3D Breadboard',
    modeSchematic: '2D Schematic',
    modePcb: 'PCB',
    hubSchematicTitle: '2D Schematic Studio (CAD)',
    hubSchematicDesc: 'Draw IEEE schematics, live voltage overlay & auto-build onto 3D breadboard',
    schBackTo3D: '3D Breadboard',
    schSyncFrom3D: 'Import from 3D Board',
    schBuildTo3D: 'Build on 3D Breadboard',
    schToolSelect: 'Select / Move (V)',
    schToolWire: 'Wire Tool (W)',
    schRotate: 'Rotate 90° (R)',
    schDelete: 'Delete (Del)',
    schAutoLayout: 'Auto-Layout',
    schOverlayToggle: 'Live V/I Badges',
    schZoomFit: 'Fit View',
    schClear: 'Clear Canvas',
    schPaletteTitle: 'IEEE Symbol Palette',
    schPaletteSearch: 'Search symbols...',
    schGroupSources: 'Sources & Ground',
    schGroupPassives: 'Passives',
    schGroupSemis: 'Semiconductors & ICs',
    schGroupIot: 'MCU & IoT',
    schPropsTitle: 'Symbol Properties',
    schPropValue: 'Value / Voltage',
    schPropFreq: 'Frequency (Hz)',
    schPropLedColor: 'LED Color',
    schPropFirmware: 'MCU Firmware',
    schEmptyTitle: 'Empty Schematic Canvas',
    schEmptyHint: 'Pick a symbol from the palette or import your 3D breadboard circuit.',
    schWireHint: 'Click start pin, then destination pin • Esc Cancel',
    schPlaceHint: 'Click canvas to place • R Rotate 90° • Esc Cancel',

    schMenuTitle: 'Schematic Tools & Settings',
    schBuildTo3DShort: 'Build in 3D',
    pspiceRun: 'Run Analysis',
    pspiceProbeV: 'Voltage Probe (V)',
    pspiceProbeI: 'Current Probe (I)',
    pspiceProbeW: 'Power Probe (W)',
    pspiceBiasV: 'Toggle Node Voltages (V)',
    pspiceBiasI: 'Toggle Component Currents (I)',
    pspiceBiasW: 'Toggle Component Power (W)',
    pspiceRestoreBadges: 'Restore Hidden Badges',
    pspiceTabBias: 'DC Bias Point',
    pspiceTabDcSweep: 'DC Sweep',
    pspiceTabTransient: 'Time Domain (Transient)',
    pspiceTabAcBode: 'AC Sweep (Bode)',
    pspiceDrawerTitle: 'Waveform Analyzer & Math Calculator',
    pspiceCursorA: 'Cursor A',
    pspiceCursorB: 'Cursor B',
    pspiceDeltaX: 'ΔX',
    pspiceDeltaY: 'ΔY',
    pspiceCutoff: 'Cutoff (-3 dB)',
    pspiceStart: 'Start',
    pspiceStop: 'Stop',
    pspicePoints: 'Points',
    pspiceHintProbeV: 'Click any node or pin to place a Voltage Probe • Esc Cancel',
    pspiceHintProbeI: 'Click any component to place a Current Probe • Esc Cancel',
    pspiceHintProbeW: 'Click any component to place a Power Probe • Esc Cancel',
    pspiceNodesTable: 'Node Voltages (DC Bias)',
    pspicePartsTable: 'Component Operating Points (V / I / W)',
    pspiceMagnitude: 'Magnitude (dB)',
    pspicePhase: 'Phase (°)',
    pspiceSweepSource: 'Sweep Source',
    pspiceDeleteBadge: 'Dismiss badge',
    pspiceDeleteProbe: 'Remove probe',
    pspiceNoTraces: 'No connected probes — place a probe on a wire/pin or run analysis.',

    schOpenScope: 'Oscilloscope',
    schOpenDmm: 'Multimeter',
    schScopeTitle: '2D Digital Oscilloscope — RIGOL',
    schDmmTitle: '2D Digital Multimeter (DMM)',
    schBackToSchematic: 'Back to Schematic',
    schDmmSelectPos: 'Red Probe (+)',
    schDmmSelectNeg: 'Black Probe (−)',
    schDmmModeDcv: 'DC Voltage',
    schDmmModeAcv: 'AC Voltage',
    schDmmModeOhm: 'Resistance (Ω)',
    schDmmModeCont: 'Continuity',
    schDmmModeDca: 'Current (mA)',
    schProbeClickAnyHint: 'Probe is gray until connected — click a wire, pin, or part to snap & illuminate • Esc Cancel',

    schHotkeysTitle: 'Schematic Keyboard Shortcuts',
    schHotkeysBtn: 'Shortcuts (?)',
    schScopeTabRigol: '2D RIGOL Oscilloscope',
    schScopeTabPspice: 'Waveform Analyzer & Calculator',
    schFreeWireHint: 'Click any pin, wire (T-junction), or grid point • Double-click / Enter finish • Esc Cancel',
    schOpenPinLabel: 'OPEN',
    schUndo: 'Undo (Ctrl+Z)',
    schRedo: 'Redo (Ctrl+Y)',
    schScopeAuto: 'AUTO',
    schScopeSingle: 'SINGLE',
    schScopeRun: 'RUN',
    schScopeStop: 'STOP',
    schScopeTimeDiv: 'Time / Div',
    schScopeVoltDiv: 'Volts / Div',
    schScopeTrigger: 'Trigger',
    schDmmHold: 'HOLD',
    schDmmContinuityBeep: 'CONTINUITY BEEP',
    schDmmOpenLoop: 'OPEN (OL)',
    schClickToOpenInst: 'Click to open instrument',

    ultraProjectsTitle: 'Ultra Projects',
    bbxPackageBtn: 'Package as Black Box',
    bbxModalTitle: 'Custom Black-Box DIP IC Packager',
    bbxPartCodeLabel: 'Part Code',
    bbxNameLabel: 'Module Name',
    bbxPackageLabel: 'DIP Package',
    bbxAccentLabel: 'Metallic Accent Trim',
    bbxCharacterizeBtn: 'Characterize Live Circuit (MNA)',
    bbxSaveToLibraryBtn: 'Save to Black-Box Library',
    bbxLibraryTitle: 'My Black Boxes',
    bbxEmptyLibrary: 'No custom Black Boxes yet. Build any circuit and click Package as Black Box.',
    bbxDeleteBtn: 'Delete Black Box',
    bbxTruthTableTitle: 'Real-MNA Characterized Truth Table',
    labsDifficultyTitle: 'Difficulty Level',
    labsDifficultyBoxes: {
      all: 'All Levels',
      easy: 'Easy',
      medium: 'Medium',
      hard: 'Hard',
      expert: 'Expert / Ultra',
    },
    collisionBlockedTitle: 'Physical Collision Blocked',
    collisionBlockedTemplate: 'Collision blocked: overlaps {name}',
    collisionOutOfBounds: 'Out of ESD workbench mat bounds',

    labsDisciplinesTitle: 'University Engineering Disciplines',
    labsDisciplineAll: 'All Disciplines (90 Labs)',
    labsDisciplineComingSoon: 'Coming Soon',
    labsDisciplineBack: 'All 6 Engineering Disciplines',
    labsDisciplines: {
      electronics: 'Electronics & Analog',
      digital: 'Digital Logic & Systems',
      embedded: 'Embedded Systems & IoT',
      telecom: 'Telecommunications & RF',
      power: 'Power Electronics & Control',
      bioelectronics: 'Bioelectronics & Medical',
    },
    wireConvertAllRouted: 'All Solid-Core',
    wireConvertAllArched: 'All Arched',
    wireConvertAllHint: 'One-click convert every wire on the bench between flat solid-core and arched DuPont jumper style',
    coveredHoleBlockedWarning: 'Hole is covered by a component body — pick an exposed hole on the same strip',
    pickParametricValueLabel: 'Set Component Value Before Placement',
    pickParametricCustomPlaceholder: 'e.g. 4.7k, 100n, 10m',
    pickParametricPresetsLabel: 'Standard Quick Presets',
    pickRealDatasheetBadge: 'Real Datasheet',

    pcbStudioTitle: 'PCB Designer Studio',
    pcbTab2D: '2D PCB Layout',
    pcbTab3D: '3D Output',
    pcbSyncFromBench: 'Sync from Circuit',
    pcbAutoPlace: 'Optimize PCB',
    pcbAutoRoute: 'Auto-Route',
    pcbClearTraces: 'Clear Traces',
    pcbGndPour: 'GND Pour',
    pcbDrcClean: 'DRC Clean',
    pcbSoldermask: 'Soldermask',
    pcbCopperXray: 'Copper X-Ray',
    pcbStepBare: 'Bare PCB',
    pcbStepPrev: 'Prev',
    pcbStepPlay: 'Auto-Play',
    pcbStepPause: 'Pause',
    pcbStepNext: 'Next',
    pcbStepAll: 'Full Board',
    pcbCamHero: 'Hero',
    pcbCamTop: 'Top',
    pcbCamBottom: 'Bottom (B.Cu)',
    pcbCamSide: 'Side',
    pcbAssemblyPanelTitle: 'Guided PCB Assembly',
    pcbWhyThisStep: 'Why this step? (IPC Order)',
    pcbPolarityWarning: 'Polarity / Orientation Warning',
    pcbSolderTip: 'Soldering Tip',
    pcbEmptyTitle: 'No Active Circuit on Workbench',
    pcbEmptyDesc: 'Pick an instant sample circuit below to inspect a 2-layer routed PCB and watch it populate step-by-step from a bare FR-4 board:',
    pcbSampleLedDriver: 'LED Driver',
    pcbSampleZenerReg: '5V Zener Regulator',
    pcbSampleNe555: 'NE555 Blinker',
    pcbToolSelect: 'Select / Move',
    pcbToolRoute: 'Route Trace',
    pcbRotatePart: 'Rotate 90°',
    pcbLayersTitle: 'Board Layers',
    pcbOptimalScore: 'Optimal Score',
    pcbSizeArea: 'Size & Area',
    pcbCopperLength: 'Copper Length',
    pcbViasParts: 'Vias / Parts',

    ribbonTabHome: 'Home',
    ribbonTabBuild: 'Build',
    ribbonTabSimulation: 'Simulation',
    ribbonTabInstruments: 'Equipment',
    ribbonTabView: 'View',
    ribbonQuickSearch: 'Quick Search',
    ribbonQuickSearchPlaceholder: 'Jump to part, lab, instrument, or action... (Alt+Q)',
    ribbonCollapse: 'Collapse Ribbon',
    ribbonExpand: 'Expand Ribbon',
    ribbonGrpEdit: 'Edit & Object',
    ribbonGrpBuild: 'Build & Wire',
    ribbonGrpSim: 'Simulation',
    ribbonGrpBench: 'Quick Bench',
    ribbonGrpTools: 'Tools',
    ribbonGrpLibrary: 'Library',
    ribbonGrpWiring: 'Wiring',
    ribbonGrpEngineering: 'Engineering',
    ribbonGrpProject: 'Project',
    ribbonGrpSolver: 'MNA Solver',
    ribbonGrpFidelity: 'Physics Fidelity',
    ribbonGrpDiagnostics: 'Diagnostics',
    ribbonGrpAnalysis: 'Analysis',
    ribbonGrpBenchInstruments: 'Bench Instruments',
    ribbonGrpUnivLabs: 'University Labs',
    ribbonGrpAcademy: '3D Academy',
    ribbonGrpCamera: 'Camera',
    ribbonGrpOverlays: 'Overlays',
    ribbonGrpGraphics: 'Graphics',
    ribbonGrpWorkspace: 'Workspace',
    dockTabPicked: 'Picked',
    dockTabTree: 'Circuit Tree',
    treeFilterPlaceholder: 'Filter parts, wires, nets...',
    treeBreadboards: 'Breadboards',
    treeComponents: 'Components',
    treeInstruments: 'Instruments',
    treeWires: 'Wires',
    treeNets: 'Nets',
    treeEmptyBranch: 'Empty',

    ribbonDatasheetBtn: 'Datasheet',
    inspectorOpenDatasheet: 'Datasheet',
    inspectorOpenPinout: 'Pinout',
    inspectorRightClickHint: 'Right-click object for Rotate, Zoom & Datasheet',
    ctxOpenDatasheet: 'Properties & Datasheet',
    ctxOpenPinout: 'Pinout & Nets',
    ctxOpenCodeIde: 'Arduino C++ IDE',
    ctxRepairPart: 'Repair Burned Part',
    ctxRotate90: 'Rotate 90°',
    ctxRotate45: 'Rotate 45°',
    ctxMacroZoom: 'Macro Zoom',
    ctxUnplugMove: 'Unplug & Move',
    ctxMoveElement: 'Move',
    ctxDeletePart: 'Delete',
    ctxTopView: 'Top View',
    ctxFocusFrontPanel: 'Focus & Full Control',
    ctxWireToArched: 'Switch to Arched Jumper',
    ctxWireToRouted: 'Switch to Flat 90° Wire',
    dsTabDatasheet: 'Full Component Datasheet',
    dsTabPinout: 'Pinout & Circuit Nets',
    dsPackageLabel: 'Package',
    dsRotationLabel: 'Rotation',
    dsPinsCountLabel: 'Pins',
    dsLiveTelemetryTitle: 'Live Electrical Telemetry',
    dsStatusSafe: 'Safe',
    dsStatusShort: 'Shorted',
    dsStatusBurned: 'Burned Out',
    dsTelemetryVoltage: 'Voltage',
    dsTelemetryCurrent: 'Current',
    dsTelemetryPower: 'Power',
    dsTelemetryTemp: 'Temp',
    dsSpecsTitle: 'Engineering Specifications',
    dsSummaryTitle: 'Datasheet Summary',
    dsParamsTitle: 'Editable 15-Factor Parameters',
    dsParams10Title: 'Family Datasheet Parameters (10 Factors)',
    dsResetDefaults: 'Reset Defaults',
    dsResetFactory: 'Reset to Factory Datasheet',
    dsEditedBadge: 'Edited',
    dsFactorySessionHint: 'Edits on factory parts are session-only; factory datasheet defaults stay immutable on reload or new parts.',
    dsBlankBadge: 'Blank Datasheet',
    dsBlankHint: 'Enter your custom datasheet parameters (saved permanently with the project). Empty fields fall back safely in MNA.',
    dsBlankPlaceholder: 'Enter...',
    dsPolarityLabel: 'Transistor Type / Channel',
    pickBlankDatasheetTag: 'Blank Datasheet',
    dsParamAll: 'All 15',
    dsPinSearchPlaceholder: 'Search pin ID, function, hole, or net...',
    dsPinFilterAll: 'All',
    dsPinFilterConnected: 'Connected',
    dsPinFilterUnconnected: 'Unconnected',
    dsColPinId: 'Pin ID',
    dsColFunction: 'Function / Pin Name',
    dsColHoleSocket: 'Hole / Socket',
    dsColNet: 'Circuit Net',
    dsColLiveVoltage: 'Live Voltage',
    dsPinNoMatch: 'No pins match the current filter.',
    dsPinUnconnected: 'Unconnected',
    dsElecTableTitle: 'Electrical Characteristics — Edit Directly in This Table',
    dsColParam: 'Parameter',
    dsColSymbol: 'Symbol',
    dsColValue: 'Current Value (Editable)',
    dsColFactory: 'Factory Datasheet',
    dsColRange: 'Allowed Range',
    dsColDirection: 'Direction',
    dsResetField: 'Restore this parameter to its factory value',
    dsInputHint: 'Click any value and type a new number; SI prefixes work too: 4.7k, 100n, 10m, 2.2u, 1e-6 — press Enter to apply.',
    dsOutOfRange: 'Out of allowed range',
    dsRatingsTitle: 'Absolute Maximum Ratings',
    dsPinConfigTitle: 'Pin Configuration & Functions',
    dsSchematicTitle: 'IEEE Schematic Symbol',
    dsPackageViewTitle: 'Physical Package View',
    dsCatalogPlaceBtn: 'Place on Bench with These Values',
    dsCatalogModeHint: 'Tune values here before placement; changes apply only to the part you place on the bench, while the factory datasheet stays untouched.',
    dsChangedCount: '{n} parameter(s) differ from factory',
    dsPlacementCardTitle: 'Place on Workbench',
    dsBackToLibrary: 'Back to Library',
    dsFullPageBadge: 'Full Datasheet',

    codeResizeHint: 'Drag to resize IDE width',
    codeUnsavedDraft: 'Unuploaded changes (draft preserved)',
    codeVerifiedOk: 'Verified OK',
    codeVerifyBtn: 'Verify',
    codeVerifyTooltip: 'Compile & check syntax without stopping running board',
    codeResetMcuBtn: 'Hardware Reset MCU',
    codeResetMcuShort: 'Reset',
    codeResetLabBtn: 'Reset to current lab default sketch',
    codeResetLabShort: 'Lab Code',
    codeFormatBtn: 'Auto-Format Code',
    codeFindBtn: 'Find & Replace',
    codeFindPlaceholder: 'Find in sketch...',
    codeReplacePlaceholder: 'Replace with...',
    codeReplaceBtn: 'Replace',
    codeReplaceAllBtn: 'All',
    codeCopyBtn: 'Copy',
    codeImportInoBtn: 'Import .ino file',
    codeExportInoBtn: 'Export .ino file',
    codeToggleExecLine: 'Toggle executing-line highlight',
    codeConfirmOverwriteMsg: 'You have unuploaded edits. Replace current draft?',
    codeConfirmYes: 'Replace',
    codeConfirmCancel: 'Cancel',
    codeWiringHintPrefix: 'Wiring hint: sketch pins have no external wire:',
    codeWiringHintSuffix: 'connect wires to your circuit if needed.',
    codeLiveWatchTitle: 'Live Hardware Pins & Variables Watch',
    codeWatchPinsShort: 'pins',
    codeWatchVarsShort: 'vars',
    codeWatchIdleHint: 'Upload & Run your sketch to inspect live pins, MNA voltages, and variables.',
    codeWatchPinsHeader: 'Live Pins & MNA Voltage',
    codeWatchVarsHeader: 'Global Variables',
    codeSerialTabMonitor: 'Serial Monitor',
    codeSerialTabPlotter: 'Serial Plotter',
    codeSerialTimestamps: 'Toggle [MM:SS.mmm] timestamps',
    codeSerialAutoScroll: 'Toggle Auto-Scroll',
    codeSerialInputPlaceholder: 'Send command to Serial RX (e.g. ON, 128)...',
    codeSerialSendBtn: 'Send',
    codeSerialJumpBottom: 'Jump to bottom',
    codePlotterWaiting: 'Waiting for numeric telemetry...',
    codePlotterPause: 'Pause',
    codePlotterResume: 'Resume',
    codePlotterClear: 'Clear',
    codePlotterEmptyHint: 'Print numbers via Serial.println() (e.g. Temp:25.4 RH:48 or 512, 128) to plot live waveforms.',

    ctxPinLabels: 'Pin Labels',
    ctxStateOn: 'On',
    ctxStateOff: 'Off',
    ctxDeleteWire: 'Delete Wire',
    dsControlsTitle: 'Component Controls & Value',
    bbxExportFileBtn: 'Download .vcbbx.json',
    bbxImportFileBtn: 'Import .vcbbx.json',
    bbxImportInvalid: 'Invalid Black-Box (.vcbbx.json) file.',
    ribbonSaveShort: 'Save',
    ribbonSaveMenuLabel: 'Save Options',
    ribbonSaveVclab: 'Save Project (.vclab)',
    ribbonSaveVclabDesc: 'Save complete bench, parts, wires & sketches',
    ribbonSaveBlackBox: 'Save as Black-Box IC',
    ribbonSaveBlackBoxDesc: 'Package current circuit into reusable DIP IC',
    ribbonGrpCode: 'Code',
    ribbonGrpPartsBoard: 'Parts & Board',
    viewGrpExchange: 'Exchange',
    viewCopyView: 'Copy View',
    viewCopyViewDesc: 'Copy 3D viewport PNG image to clipboard',
    viewExportImage: 'Export Image',
    viewExportImageDesc: 'Download high-resolution PNG of 3D bench',
    viewGrpVisibility: 'Visibility',
    viewAxes: 'Axes',
    viewPinLabels: 'Pin Labels',
    viewViValues: 'V/I Values',
    viewBoundingBox: 'Bounding Box',
    viewWireframe: 'Wireframe',
    viewWorkingPlane: 'Working Plane',
    viewFlirTile: 'FLIR Mode',
    viewGrpMouseControl: 'Mouse Control',
    viewMouseZoom: 'Zoom',
    viewMousePan: 'Pan',
    viewMouseOrbit: 'Orbit',
    viewMouseMacro: 'Macro Zoom',
    viewMouseFit: 'Fit View',
    viewGrpChangeView: 'Change View',
    viewResetView: 'Reset View (H)',
    viewOrthographic: 'Orthographic',
    viewSelectAngle: 'Select View',
    viewAngleTop: 'Top View (Workspace)',
    viewAngleFront: 'Front View',
    viewAngleIso: 'Isometric View',
    viewAngleMacro: 'Macro Zoom',
    viewGrpGraphicsWindow: 'Graphics & Window',
    viewCopiedToast: '3D viewport copied to clipboard.',
    viewCopyFallbackToast: 'Clipboard unavailable — saved circuitloft-view.png instead.',
    viewExportedToast: 'Exported circuitloft-view.png.',
    viewCaptureFailed: 'Failed to capture 3D viewport image.',
    ribbonCodeMcuLabel: 'Code (Uno / ESP32)',
  },
};

export function getTranslations(lang: StudioLang): StudioTranslations {
  return TRANSLATIONS[lang];
}
