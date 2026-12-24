import type { CharacterStats, CustomClassSpec } from "../auth/types.ts";

export interface EngineInfo {
  name: string;
  version: string;
  tileSize: number;
  assetCount: number;
}

export type TileKind = "floor" | "path" | "wall";

export interface HazardPlacement {
  id: string;
  assetId: string;
  localX: number;
  localY: number;
  label: string;
}

export interface PoiPlacement {
  id: string;
  assetId: string;
  kind: string;
  localX: number;
  localY: number;
  label: string;
}

export interface WorldChunk {
  cx: number;
  cy: number;
  biomeId: string;
  size: number;
  tiles: TileKind[];
  hazards: HazardPlacement[];
  pois: PoiPlacement[];
}

export type DiceTriggerKind =
  | "true_crit"
  | "companion_contract"
  | "fate_breach"
  | "relic_awakening"
  | "cursed_bargain"
  | "last_stand";

export interface ScaledEnemySpec {
  assetId: string;
  label: string;
  maxHp: number;
  attack: number;
  armor: number;
  speedTenths: number;
  aggroRangeTenths: number;
  expReward: number;
  isElite: boolean;
}

export interface DiceRollRequest {
  trigger: DiceTriggerKind;
  seed: number;
  modifier: number;
  dc: number;
}

export interface DiceRollOutcome {
  trigger: DiceTriggerKind;
  dieAssetId: string;
  dieSides: number;
  rawRoll: number;
  bonusDieSides: number | null;
  bonusRoll: number | null;
  modifier: number;
  total: number;
  dc: number;
  success: boolean;
  tier: string;
  multiplierPct: number;
  effectCode: string;
  summary: string;
}

export interface BossEncounterSpec {
  bossId: string;
  name: string;
  raceLabel: string;
  biomeId: string;
  roleSummary: string;
  maxHp: number;
  attack: number;
  armor: number;
  armorPhase2: number;
  speedTenths: number;
  phase2ThresholdPct: number;
  expReward: number;
  abilities: string[];
}

interface WasmResponse<T> {
  ok: boolean;
  data: T | null;
  error: string | null;
}

interface EunioaWasmExports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  alloc(len: number): number;
  dealloc(ptr: number, len: number): void;
  engine_info_ptr(): number;
  engine_info_len(): number;
  manifest_ptr(): number;
  manifest_len(): number;
  dispatch_command(ptr: number, len: number): number;
  last_response_ptr(): number;
  last_response_len(): number;
}

export interface CredentialHasher {
  validateCredentials(
    username: string,
    password: string
  ): { ok: true; username: string } | { ok: false; error: string };
  hashPassword(
    username: string,
    password: string,
    salt: string
  ): { ok: true; hash: string } | { ok: false; error: string };
  verifyPassword(username: string, password: string, salt: string, expectedHash: string): boolean;
}

export interface BuildCalculator {
  computeBuildStats(
    raceId: string,
    classId: string,
    customClass: CustomClassSpec | null
  ): { ok: true; stats: CharacterStats } | { ok: false; error: string };
  validateCustomClass(spec: CustomClassSpec): { ok: true } | { ok: false; error: string };
}

export interface WorldGenerator {
  generateChunk(seed: number, startingBiome: string, cx: number, cy: number): WorldChunk;
}

export interface CombatOracle {
  generateEnemy(
    seed: number,
    biomeId: string,
    difficulty: string,
    playerLevel: number,
    spawnIndex: number
  ): ScaledEnemySpec;
  rollDiceTrigger(request: DiceRollRequest): DiceRollOutcome;
  getBossEncounter(biomeId: string, difficulty: string, playerLevel: number): BossEncounterSpec;
}

export interface EunioaWasmBridge
  extends CredentialHasher,
    BuildCalculator,
    WorldGenerator,
    CombatOracle {
  engineInfo: EngineInfo;
  rawManifestJson: string;
  dispatch<T>(command: Record<string, unknown>): WasmResponse<T>;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function readUtf8(memory: WebAssembly.Memory, ptr: number, len: number): string {
  const bytes = new Uint8Array(memory.buffer, ptr, len);
  return decoder.decode(bytes);
}

export async function loadWasmBridge(url = "/wasm/eunioa_wasm.wasm"): Promise<EunioaWasmBridge> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch WASM module (${response.status})`);
  }

  let instance: WebAssembly.Instance;
  if ("instantiateStreaming" in WebAssembly && response.headers.get("content-type")?.includes("wasm")) {
    const result = await WebAssembly.instantiateStreaming(response);
    instance = result.instance;
  } else {
    const bytes = await response.arrayBuffer();
    const result = await WebAssembly.instantiate(bytes);
    instance = result.instance;
  }

  const exports = instance.exports as EunioaWasmExports;
  const infoRaw = readUtf8(exports.memory, exports.engine_info_ptr(), exports.engine_info_len());
  const rawManifestJson = readUtf8(exports.memory, exports.manifest_ptr(), exports.manifest_len());

  const dispatch = <T>(command: Record<string, unknown>): WasmResponse<T> => {
    const payload = encoder.encode(JSON.stringify(command));
    const ptr = exports.alloc(payload.length);
    try {
      new Uint8Array(exports.memory.buffer, ptr, payload.length).set(payload);
      exports.dispatch_command(ptr, payload.length);
      const raw = readUtf8(exports.memory, exports.last_response_ptr(), exports.last_response_len());
      return JSON.parse(raw) as WasmResponse<T>;
    } finally {
      exports.dealloc(ptr, payload.length);
    }
  };

  return {
    engineInfo: JSON.parse(infoRaw) as EngineInfo,
    rawManifestJson,
    dispatch,
    validateCredentials(username: string, password: string) {
      const res = dispatch<string>({ op: "validateCredentials", username, password });
      if (res.ok && res.data !== null) {
        return { ok: true, username: res.data };
      }
      return { ok: false, error: res.error ?? "invalid_credentials" };
    },
    hashPassword(username: string, password: string, salt: string) {
      const res = dispatch<string>({ op: "hashPassword", username, password, salt });
      if (res.ok && res.data !== null) {
        return { ok: true, hash: res.data };
      }
      return { ok: false, error: res.error ?? "hash_failed" };
    },
    verifyPassword(username: string, password: string, salt: string, expectedHash: string) {
      const res = dispatch<boolean>({
        op: "verifyPassword",
        username,
        password,
        salt,
        expectedHash
      });
      return res.ok && res.data === true;
    },
    computeBuildStats(raceId: string, classId: string, customClass: CustomClassSpec | null) {
      const res = dispatch<CharacterStats>({
        op: "computeBuildStats",
        raceId,
        classId,
        customClass
      });
      if (res.ok && res.data !== null) {
        return { ok: true, stats: res.data };
      }
      return { ok: false, error: res.error ?? "invalid_build" };
    },
    validateCustomClass(spec: CustomClassSpec) {
      const res = dispatch<boolean>({ op: "validateCustomClass", spec });
      if (res.ok && res.data === true) {
        return { ok: true };
      }
      return { ok: false, error: res.error ?? "invalid_custom_class" };
    },
    generateChunk(seed: number, startingBiome: string, cx: number, cy: number) {
      const res = dispatch<WorldChunk>({
        op: "generateChunk",
        seed,
        startingBiome,
        cx,
        cy
      });
      if (!res.ok || res.data === null) {
        throw new Error(res.error ?? "chunk_generation_failed");
      }
      return res.data;
    },
    generateEnemy(
      seed: number,
      biomeId: string,
      difficulty: string,
      playerLevel: number,
      spawnIndex: number
    ) {
      const res = dispatch<ScaledEnemySpec>({
        op: "generateEnemy",
        seed,
        biomeId,
        difficulty,
        playerLevel,
        spawnIndex
      });
      if (!res.ok || res.data === null) {
        throw new Error(res.error ?? "enemy_generation_failed");
      }
      return res.data;
    },
    rollDiceTrigger(request: DiceRollRequest) {
      const res = dispatch<DiceRollOutcome>({
        op: "rollDiceTrigger",
        request
      });
      if (!res.ok || res.data === null) {
        throw new Error(res.error ?? "dice_roll_failed");
      }
      return res.data;
    },
    getBossEncounter(biomeId: string, difficulty: string, playerLevel: number) {
      const res = dispatch<BossEncounterSpec>({
        op: "getBossEncounter",
        biomeId,
        difficulty,
        playerLevel
      });
      if (!res.ok || res.data === null) {
        throw new Error(res.error ?? "boss_encounter_failed");
      }
      return res.data;
    }
  };
}
