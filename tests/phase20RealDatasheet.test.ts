import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEVICE_CATALOG,
  DISCIPLINE_SPECS,
  LAB_CATALOG,
  checkWireEndpointCollision,
  getCatalogDevice,
  getLabsByDiscipline,
  getLibraryCatalogDevices,
  getSchematicSymbolDef,
  isOpAmpCatalogId,
  searchCatalog,
} from '../src/core';
import { useStudioStore } from '../src/store/useStudioStore';

describe('Phase 20 — Covered-Hole Guard, 1-Click Wire Converter, 6 Disciplines & Real-Datasheet Library', () => {
  beforeEach(() => {
    useStudioStore.getState().newProject();
  });

  const setupPsu = (bbId: string, ch1V: number, ch2V?: number) => {
    const s = useStudioStore.getState();
    s.addInstrument('inst-matrix-psu');
    s.setPsuVoltage(1, ch1V);
    if (ch2V !== undefined) s.setPsuVoltage(2, ch2V);
    if (!useStudioStore.getState().psu.outputEnabled) {
      useStudioStore.getState().togglePsuOutput();
    }
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bbId, holeId: 'T+2' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bbId, holeId: 'B-2' });
    // Bridge MB-102 mid-rail split (25 <-> 26) so right-half circuits share PSU power & GND
    useStudioStore.getState().addWire({
      start: { boardId: bbId, holeId: 'T+25' },
      end: { boardId: bbId, holeId: 'T+26' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    useStudioStore.getState().addWire({
      start: { boardId: bbId, holeId: 'B-25' },
      end: { boardId: bbId, holeId: 'B-26' },
      style: 'arched',
      color: 'black',
      waypoints: [],
    });
  };

  it('blocks wire & probe endpoints on covered component body holes (5161AS C..H) while allowing exposed rows (A/B/I/J) and DIP-14 D/G', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    const disp = useStudioStore.getState().placeRigidComponent('display-7seg-5161as', bb.id, 'E20')!;
    const ic = useStudioStore.getState().placeRigidComponent('ic-74hc08', bb.id, 'E35')!;
    expect(disp && ic).toBeTruthy();

    const s = useStudioStore.getState();
    // 5161AS at E20 covers cols 20..24 across rows C, D, E, F, G, H!
    for (const coveredHole of ['C21', 'D22', 'E20', 'F20', 'G23', 'H21']) {
      const res = checkWireEndpointCollision(
        { boardId: bb.id, holeId: coveredHole },
        s.components,
        s.modules,
        'arched'
      );
      expect(res.blocked, `5161AS must block ${coveredHole}`).toBe(true);
    }

    // Exposed outer rows A, B, I, J on 5161AS MUST remain 100% open for wiring!
    for (const openHole of ['A20', 'B21', 'I23', 'J24']) {
      const res = checkWireEndpointCollision(
        { boardId: bb.id, holeId: openHole },
        s.components,
        s.modules,
        'arched'
      );
      expect(res.blocked, `5161AS must keep outer row ${openHole} open`).toBe(false);
    }

    // Standard DIP-14 IC at E35 (pins E35..E41 & F35..F41) MUST keep rows D & G open!
    expect(
      checkWireEndpointCollision({ boardId: bb.id, holeId: 'D36' }, s.components, s.modules, 'arched').blocked
    ).toBe(false);
    expect(
      checkWireEndpointCollision({ boardId: bb.id, holeId: 'G37' }, s.components, s.modules, 'arched').blocked
    ).toBe(false);
    // Occupied pin hole E35 IS strictly blocked!
    expect(
      checkWireEndpointCollision({ boardId: bb.id, holeId: 'E35' }, s.components, s.modules, 'arched').blocked
    ).toBe(true);

    // Store actions (startWireDraft, commitWireDraft, addWire, connectActiveLeadToHole) enforce hard block!
    useStudioStore.getState().startWireDraft({ boardId: bb.id, holeId: 'G21' });
    expect(useStudioStore.getState().wireDraft).toBeNull();
    expect(useStudioStore.getState().collisionWarning).not.toBeNull();

    // Valid start (I21) -> blocked end (C21) rejected cleanly!
    useStudioStore.getState().startWireDraft({ boardId: bb.id, holeId: 'I21' });
    expect(useStudioStore.getState().wireDraft?.start?.holeId).toBe('I21');
    const rejectedCommit = useStudioStore.getState().commitWireDraft({ boardId: bb.id, holeId: 'C21' });
    expect(rejectedCommit).toBeNull();
    expect(useStudioStore.getState().wires).toHaveLength(0);

    // Valid start (I21) -> valid end (D36) succeeds!
    const validCommit = useStudioStore.getState().commitWireDraft({ boardId: bb.id, holeId: 'D36' });
    expect(validCommit).not.toBeNull();
    expect(useStudioStore.getState().wires).toHaveLength(1);

    // addWire rejects covered holes
    const blockedDirect = useStudioStore.getState().addWire({
      start: { boardId: bb.id, holeId: 'T+10' },
      end: { boardId: bb.id, holeId: 'D21' },
      style: 'arched',
      color: 'red',
      waypoints: [],
    });
    expect(blockedDirect).toBeNull();

    // connectActiveLeadToHole rejects PSU/RIGOL/DMM probes on covered holes, allows exposed outer row A22
    useStudioStore.getState().startConnectingLead({ instrument: 'psu', channel: 1, polarity: 'pos' });
    useStudioStore.getState().connectActiveLeadToHole(bb.id, 'G22');
    expect(useStudioStore.getState().psu.posTarget).toBeNull();
    useStudioStore.getState().connectActiveLeadToHole(bb.id, 'A22');
    expect(useStudioStore.getState().psu.posTarget?.holeId).toBe('A22');
  });

  it('converts every wire on the bench in 1 click via convertAllWiresStyle with full Undo support', () => {
    const store = useStudioStore.getState();
    const bb = store.addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    const w1 = useStudioStore.getState().addWire({
      start: { boardId: bb.id, holeId: 'A5' },
      end: { boardId: bb.id, holeId: 'A12' },
      style: 'arched',
      color: 'red',
      waypoints: [{ x: 0.01, z: 0.02 }],
    });
    const w2 = useStudioStore.getState().addWire({
      start: { boardId: bb.id, holeId: 'J5' },
      end: { boardId: bb.id, holeId: 'J15' },
      style: 'arched',
      color: 'blue',
      waypoints: [],
    });
    expect(w1 && w2).toBeTruthy();

    useStudioStore.getState().convertAllWiresStyle('routed', true);
    let s = useStudioStore.getState();
    expect(s.wireStyle).toBe('routed');
    expect(s.wires.every((w) => w.style === 'routed')).toBe(true);
    expect(s.wires.every((w) => w.waypoints.length === 0)).toBe(true);

    // Undo cleanly restores prior arched styles & waypoints
    useStudioStore.getState().undo();
    s = useStudioStore.getState();
    expect(s.wires.every((w) => w.style === 'arched')).toBe(true);
    expect(s.wires[0].waypoints).toHaveLength(1);

    // Convert back to routed then arched
    useStudioStore.getState().convertAllWiresStyle('routed');
    useStudioStore.getState().convertAllWiresStyle('arched');
    expect(useStudioStore.getState().wireStyle).toBe('arched');
    expect(useStudioStore.getState().wires.every((w) => w.style === 'arched')).toBe(true);
  });

  it('exposes all 6 University Engineering Disciplines (3 active partitioning all 40 labs + 3 Coming Soon)', () => {
    expect(DISCIPLINE_SPECS).toHaveLength(6);
    expect(DISCIPLINE_SPECS.map((d) => d.id)).toEqual([
      'electronics',
      'digital',
      'embedded',
      'telecom',
      'power',
      'bioelectronics',
    ]);

    const activeSpecs = DISCIPLINE_SPECS.filter((d) => !d.comingSoon);
    const comingSoonSpecs = DISCIPLINE_SPECS.filter((d) => d.comingSoon);
    expect(activeSpecs.map((d) => d.id)).toEqual(['electronics', 'digital', 'embedded']);
    expect(comingSoonSpecs.map((d) => d.id)).toEqual(['telecom', 'power', 'bioelectronics']);

    for (const spec of comingSoonSpecs) {
      expect(getLabsByDiscipline(spec.id)).toHaveLength(0);
      expect(spec.comingSoonNoteFa?.length).toBeGreaterThan(10);
      expect(spec.comingSoonNoteEn?.length).toBeGreaterThan(10);
    }

    const elec = getLabsByDiscipline('electronics');
    const dig = getLabsByDiscipline('digital');
    const emb = getLabsByDiscipline('embedded');
    expect(elec.length).toBe(14);
    expect(dig.length).toBe(11);
    expect(emb.length).toBe(15);
    expect(elec.length + dig.length + emb.length).toBe(40);
    expect(getLabsByDiscipline('all')).toHaveLength(40);
    // Ben Eater 6-digit clock belongs to Digital discipline
    expect(dig.some((l) => l.id === 'lab-30-digital-clock-hhmmss')).toBe(true);
    // Every hybrid lab title matches its exact catalog number (30..39)
    for (const lab of LAB_CATALOG.filter((l) => l.track === 'hybrid')) {
      expect(lab.titleEn).toContain(`Lab ${lab.number}:`);
    }
  });

  it('curates a 100% Real-Datasheet picker library (0 ideal, 0 legacy fixed R/C/L, 9 parametric families, 10 iconic Op-Amps) while keeping legacy SKUs resolvable', () => {
    const library = getLibraryCatalogDevices();
    expect(library.some((d) => d.datasheetKind === 'ideal')).toBe(false);
    expect(library.some((d) => d.id === 'res-1k' || d.id === 'cap-cer-100n' || d.id === 'ind-drum-1m')).toBe(false);
    expect(searchCatalog('IDEAL', 'all', { libraryOnly: true }).some((d) => d.datasheetKind === 'ideal')).toBe(false);

    // Phase 48: All 21 core parametric passive families (7 real R + 7 real C + 7 real L) + Phase 52 SIP-9 Pull-Up Array = 22
    const paramFamilies = library.filter((d) => Boolean(d.parametricPassive));
    const coreParamFamilies = paramFamilies.filter(
      (d) => d.id.startsWith('res-family-') || d.id.startsWith('cap-family-') || d.id.startsWith('ind-family-')
    );
    expect(coreParamFamilies).toHaveLength(21);
    expect(paramFamilies).toHaveLength(22);

    // Phase 48: 7 curated real commercial Op-Amps + 1 custom blank visible; legacy extra Op-Amps remain resolvable!
    const visibleOpAmps = [
      'ic-lm741',
      'ic-lm358',
      'ic-tl072',
      'ic-opa2134',
      'ic-op07',
      'ic-mcp6002',
      'ic-ad8051',
      'opamp-custom-blank',
    ];
    for (const id of visibleOpAmps) {
      expect(isOpAmpCatalogId(id)).toBe(true);
      expect(library.some((d) => d.id === id), `Op-Amp ${id} must be library-visible`).toBe(true);
      expect(getSchematicSymbolDef(id).pins.length).toBeGreaterThanOrEqual(5);
    }
    for (const hiddenOpAmp of ['ic-tl081', 'ic-lm324', 'ic-ne5532']) {
      expect(isOpAmpCatalogId(hiddenOpAmp)).toBe(true);
      expect(getCatalogDevice(hiddenOpAmp)).toBeDefined();
      expect(getSchematicSymbolDef(hiddenOpAmp).pins.length).toBeGreaterThanOrEqual(5);
    }

    // Legacy fixed passive & ideal IDs remain 100% resolvable for labs & saved .vclab files
    expect(getCatalogDevice('res-1k')).toBeDefined();
    expect(getCatalogDevice('res-1k-ideal')).toBeDefined();
    expect(getCatalogDevice('opamp-ideal')).toBeDefined();
    expect(DEVICE_CATALOG.length).toBeGreaterThan(library.length);

    // Custom-value placement of parametric Metal Film resistor (4.7 kΩ) solves exact MNA current!
    const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
    useStudioStore.getState().startPlacingDevice('res-family-metal-025w', 4700);
    useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'E10' });
    const rCustom = useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'E14' })!;
    expect(rCustom).not.toBeNull();
    expect(rCustom.numericValue).toBe(4700);
    expect(rCustom.value).toContain('4.7');
    expect(rCustom.params15?.nominalValue).toBe(4700);
    setupPsu(bb.id, 5.0);
    useStudioStore.getState().connectPsuLead(1, 'pos', { boardId: bb.id, holeId: 'A10' });
    useStudioStore.getState().connectPsuLead(1, 'neg', { boardId: bb.id, holeId: 'A14' });
    const sim = useStudioStore.getState().stepSimulation(0.05);
    const iMa = Math.abs(sim.components[rCustom.id]?.currentA ?? 0) * 1000;
    expect(iMa).toBeGreaterThan(1.0);
    expect(iMa).toBeLessThan(1.13);
  });

  it('simulates new commercial ICs & semiconductors accurately in live MNA (LM358, LM324, LM393, INA128, LM7812, LM317T, TIP120, BC557B, IRLZ44N, IRF9540N, Zeners)', () => {
    const wire = (bbId: string, a: string, b: string) =>
      useStudioStore.getState().addWire({
        start: { boardId: bbId, holeId: a },
        end: { boardId: bbId, holeId: b },
        style: 'arched',
        color: 'yellow',
        waypoints: [],
      });
    const placeRes = (bbId: string, val: number, h1: string, h2: string) => {
      useStudioStore.getState().startPlacingDevice('res-family-metal-025w', val);
      useStudioStore.getState().setTwoPinPin1({ boardId: bbId, holeId: h1 });
      return useStudioStore.getState().commitTwoPinPlacement({ boardId: bbId, holeId: h2 })!;
    };
    const vAt = (bbId: string, holeId: string) => {
      const s = useStudioStore.getState();
      const net = s.netlist.holeToNet[`${bbId}:${holeId}`];
      return net ? (s.simResult.nodeVoltagesV[net] ?? 0) : 0;
    };

    // 1. LM358 Dual Op-Amp non-inverting amp (G = 1 + 2k/1k = 3.0x on 0..9V single supply, Vin = 1.5V -> Vout ≈ 4.5V)
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 9.0, 1.5);
      useStudioStore.getState().placeRigidComponent('ic-lm358', bb.id, 'E20');
      placeRes(bb.id, 2000, 'C20', 'C26'); // Rf = 2k (1OUT -> col 26)
      placeRes(bb.id, 1000, 'B21', 'B15'); // Rin = 1k (1IN- -> GND col 15)
      wire(bb.id, 'D26', 'D21');
      wire(bb.id, 'J20', 'T+20');
      wire(bb.id, 'A23', 'B-23');
      wire(bb.id, 'A15', 'B-15');
      useStudioStore.getState().connectPsuLead(2, 'pos', { boardId: bb.id, holeId: 'A22' });
      useStudioStore.getState().connectPsuLead(2, 'neg', { boardId: bb.id, holeId: 'B-5' });
      useStudioStore.getState().stepSimulation(0.05);
      expect(vAt(bb.id, 'A20')).toBeCloseTo(4.5, 1);
    }

    // 2. LM324N Quad Op-Amp Channel 3 (10=3IN+ F24, 9=3IN- F25, 8=3OUT F26; V+ E23, V- F23) voltage follower (Vin = 2.4V -> Vout = 2.4V)
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 9.0, 2.4);
      useStudioStore.getState().placeRigidComponent('ic-lm324', bb.id, 'E20');
      wire(bb.id, 'A23', 'T+23'); // Pin 4 = V+
      wire(bb.id, 'J23', 'B-23'); // Pin 11 = V- (GND)
      wire(bb.id, 'G25', 'G26'); // 3IN- tied to 3OUT (unity follower)
      useStudioStore.getState().connectPsuLead(2, 'pos', { boardId: bb.id, holeId: 'I24' }); // 3IN+ = 2.4V
      useStudioStore.getState().connectPsuLead(2, 'neg', { boardId: bb.id, holeId: 'B-5' });
      useStudioStore.getState().stepSimulation(0.05);
      expect(vAt(bb.id, 'I26')).toBeCloseTo(2.4, 1);
    }

    // 3. LM393P Open-Collector Comparator: IN+ > IN- pulls HIGH (+5V via pull-up), IN+ < IN- pulls LOW (< 0.1V)
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 5.0, 3.5);
      useStudioStore.getState().placeRigidComponent('ic-lm393', bb.id, 'E20');
      placeRes(bb.id, 10000, 'C20', 'C16'); // Pull-up on 1OUT
      placeRes(bb.id, 10000, 'B21', 'B14'); // Divider top -> 1IN-
      placeRes(bb.id, 10000, 'D21', 'D28'); // Divider bottom -> GND
      wire(bb.id, 'J20', 'T+20');
      wire(bb.id, 'A16', 'T+16');
      wire(bb.id, 'A14', 'T+14');
      wire(bb.id, 'A28', 'B-28');
      wire(bb.id, 'A23', 'B-23');
      useStudioStore.getState().connectPsuLead(2, 'pos', { boardId: bb.id, holeId: 'A22' }); // 1IN+ = 3.5V > 2.5V
      useStudioStore.getState().connectPsuLead(2, 'neg', { boardId: bb.id, holeId: 'B-5' });
      useStudioStore.getState().stepSimulation(0.05);
      expect(vAt(bb.id, 'A20')).toBeGreaterThan(4.8);

      // Drop 1IN+ to 1.0V (< 2.5V) -> open-collector transistor saturates LOW (< 0.1V)!
      useStudioStore.getState().setPsuVoltage(2, 1.0);
      useStudioStore.getState().stepSimulation(0.05);
      expect(vAt(bb.id, 'A20')).toBeLessThan(0.1);
    }

    // 4. INA128P Instrumentation Amp: external R_G = 1 kΩ (pins 1 & 8) -> G = 1 + 50k/1k = 51x!
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 12.0, 0.05);
      useStudioStore.getState().placeRigidComponent('ic-ina128', bb.id, 'E20');
      // Pin 1 = E20 (RG1), Pin 8 = F20 (RG2) -> place R_G = 1 kΩ cleanly across D20..G20
      placeRes(bb.id, 1000, 'C16', 'C20'); // col 16 <-> RG1 (col 20)
      wire(bb.id, 'A16', 'I20'); // tie col 16 to RG2 (F20)!
      wire(bb.id, 'J21', 'T+21'); // V+ = +12V
      wire(bb.id, 'A23', 'B-23'); // V- = GND
      wire(bb.id, 'J23', 'B-26'); // REF = GND
      wire(bb.id, 'A21', 'B-21'); // IN- = GND
      useStudioStore.getState().connectPsuLead(2, 'pos', { boardId: bb.id, holeId: 'A22' }); // IN+ = +0.05V
      useStudioStore.getState().connectPsuLead(2, 'neg', { boardId: bb.id, holeId: 'B-5' });
      useStudioStore.getState().stepSimulation(0.05);
      expect(vAt(bb.id, 'I22')).toBeCloseTo(2.55, 1);
    }

    // 5. LM7812CT (+12.0 V) & LM317T (V_out = 1.25 * (1 + 720/240) ≈ 5.036 V) Linear Regulators
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 18.0);
      useStudioStore.getState().placeRigidComponent('reg-lm7812', bb.id, 'E10'); // IN=9, GND=10, OUT=11
      useStudioStore.getState().placeRigidComponent('reg-lm317t', bb.id, 'E30'); // ADJ=29, OUT=30, IN=31
      placeRes(bb.id, 1000, 'C11', 'C15'); // LM7812 load
      placeRes(bb.id, 240, 'C30', 'C26'); // R1 = 240 Ω (OUT -> col 26 -> ADJ)
      placeRes(bb.id, 720, 'B29', 'B25'); // R2 = 720 Ω (ADJ -> GND col 25)
      placeRes(bb.id, 500, 'B30', 'B35'); // LM317 load
      expect(wire(bb.id, 'A26', 'A29')).not.toBeNull();
      expect(wire(bb.id, 'A9', 'T+9')).not.toBeNull();
      expect(wire(bb.id, 'A10', 'B-10')).not.toBeNull();
      expect(wire(bb.id, 'A15', 'B-15')).not.toBeNull();
      expect(wire(bb.id, 'A31', 'T+31')).not.toBeNull();
      expect(wire(bb.id, 'A25', 'B-25')).not.toBeNull();
      expect(wire(bb.id, 'A35', 'B-35')).not.toBeNull();
      useStudioStore.getState().stepSimulation(0.05);
      expect(vAt(bb.id, 'A11')).toBeCloseTo(12.0, 1);
      expect(vAt(bb.id, 'A30')).toBeCloseTo(5.04, 1);
    }

    // 6. IRLZ44N (5V Logic-Level), IRF9540N (P-Ch High-Side), TIP120 (Darlington), BC557B (PNP) & 3.3V/12V Zeners
    {
      useStudioStore.getState().newProject();
      useStudioStore.getState().setGlobalFidelity('ideal');
      const bb = useStudioStore.getState().addBenchModule('bb-830', { x: 0, z: 0.05 })!;
      setupPsu(bb.id, 5.0);
      // IRLZ44N at E10 (G=9, D=10, S=11): G=+5V, S=GND, 100Ω load T+ -> D -> V_D < 0.15V!
      useStudioStore.getState().placeRigidComponent('mosfet-irlz44n', bb.id, 'E10');
      placeRes(bb.id, 100, 'C10', 'C6');
      wire(bb.id, 'A6', 'T+6');
      wire(bb.id, 'A9', 'T+9');
      wire(bb.id, 'A11', 'B-11');

      // IRF9540N P-Ch at G10 (G=9, D=10, S=11 on top half): S=+5V, G=GND (Vgs=-5V < -3V), 100Ω load D->GND -> V_D > 4.5V!
      useStudioStore.getState().placeRigidComponent('mosfet-irf9540n', bb.id, 'G10');
      placeRes(bb.id, 100, 'I10', 'I14');
      wire(bb.id, 'J11', 'T+11');
      wire(bb.id, 'J9', 'B-9');
      wire(bb.id, 'J14', 'B-14');

      // 3.3V Zener (diode-zener-3v3) reverse-biased via 330 Ω from +5V -> cathode clamps near 3.3V!
      placeRes(bb.id, 330, 'E25', 'E29');
      useStudioStore.getState().startPlacingDevice('diode-zener-3v3');
      useStudioStore.getState().setTwoPinPin1({ boardId: bb.id, holeId: 'C33' }); // Anode -> GND
      useStudioStore.getState().commitTwoPinPlacement({ boardId: bb.id, holeId: 'C29' }); // Cathode -> col 29
      wire(bb.id, 'A25', 'T+25');
      wire(bb.id, 'A33', 'B-33');

      // TIP120 Darlington at E45 (B=44, C=45, E=46): 10k base resistor from 5V saturates 100Ω collector load!
      useStudioStore.getState().placeRigidComponent('bjt-tip120', bb.id, 'E45');
      placeRes(bb.id, 10000, 'C44', 'C40');
      placeRes(bb.id, 100, 'B45', 'B49');
      wire(bb.id, 'A40', 'T+36');
      wire(bb.id, 'A49', 'T+42');
      wire(bb.id, 'A46', 'B-42');

      // BC557B PNP at G45 (E=44, B=45, C=46 on top half): E=+5V, B via 10k to GND, C via 1k to GND -> V_C > 4.5V!
      useStudioStore.getState().placeRigidComponent('bjt-bc557b', bb.id, 'G45');
      placeRes(bb.id, 10000, 'I45', 'I41');
      placeRes(bb.id, 1000, 'H46', 'H50');
      wire(bb.id, 'J44', 'T+44');
      wire(bb.id, 'J41', 'B-38');
      wire(bb.id, 'J50', 'B-46');

      useStudioStore.getState().stepSimulation(0.05);

      expect(vAt(bb.id, 'A10')).toBeLessThan(0.15); // IRLZ44N fully ON at 5V!
      expect(vAt(bb.id, 'F10')).toBeGreaterThan(4.5); // IRF9540N P-Ch high-side ON!
      expect(vAt(bb.id, 'A29')).toBeGreaterThan(3.15);
      expect(vAt(bb.id, 'A29')).toBeLessThan(3.55); // 3.3V Zener clamps cleanly!
      expect(vAt(bb.id, 'A45')).toBeLessThan(0.95); // TIP120 Darlington saturates cleanly (V_CE(sat) ≈ 0.7V)!
      expect(vAt(bb.id, 'F46')).toBeGreaterThan(4.5); // BC557B PNP conducts cleanly!
    }
  });
});
