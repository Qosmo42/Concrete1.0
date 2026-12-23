#define COBJMACROS
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <d3d9.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <wchar.h>

/* ---- RE5 Steam (1.0.0.129, 0x63E9CE00) memory map ---- */
#define ADDR_IAT_ENTER_CS   0x00F4A0F8u
#define ADDR_P_MAIN         0x012340A4u
#define OFF_MAIN_TO_MERC    0x1042Cu
#define MERC_VTABLE         0x010413BCu
#define OFF_MERC_MODE       0x0058u
#define OFF_MERC_KILLS      0x058Cu
#define OFF_MERC_STATE      0x067Cu
#define OFF_MERC_TIMER      0x0680u
#define OFF_MERC_LAST_ADD   0x0688u
#define OFF_MERC_COMBO_CNT  0x069Cu
#define OFF_MERC_COMBO_TMR  0x06A4u
#define OFF_MERC_PENDING_BONUS 0x06B4u
#define OFF_MERC_SCORE      0x06B8u
#define MERC_PLAYER_STRIDE  0x0040u
#define OFF_MERC_NOMERCY    0x079Eu

#define ADDR_MAX_PATCH_SITE 0x007178EFu
#define ADDR_COMBO_MAX_TIME 0x010CBB4Cu

#define ADDR_P_RENDER       0x012345D4u
#define OFF_RENDER_TO_DEV   0x0034u

#define ADDR_P_UNIT         0x012340B0u
#define ADDR_P_ENEMY        0x011B1FCCu
#define ADDR_P_SCENARIO     0x011E8660u
#define ADDR_P_PLAYER       0x011B27DCu
#define ADDR_P_CAMERA       0x0123457Cu

#define VTBL_UFSMTASK       0x00F9DA80u
#define VTBL_CAIFSM_COND    0x010383E8u
#define VTBL_PARAM_PROP     0x010384B0u
#define VTBL_PARAM_PROPIDX  0x010384CCu
#define VTBL_PARAM_CONSTS32 0x010384E8u
#define VTBL_PARAM_SUBCOND  0x01038574u
#define VTBL_CAREAHIT       0x010391DCu
#define VTBL_BOOTFSM        0x010498F8u
#define VTBL_UOM0100        0x00FF0158u
#define VTBL_UIT0608        0x00FBA6A0u

#define VTABLE_IDX_RESET    16
#define VTABLE_IDX_PRESENT  17

#define HUD_W 372
#define HUD_H 48
#define MARKER_W 152
#define MARKER_H 24
#define BONUS_MARKER_W 92
#define BONUS_MARKER_H 20
#define MAX_ZONES 8
#define MAX_BONUSES 24

enum {
    BONUS_TIME = 0,
    BONUS_COMBO
};

enum {
    ANCHOR_TOP_RIGHT = 0,
    ANCHOR_TOP_LEFT,
    ANCHOR_TOP_CENTER,
    ANCHOR_BOTTOM_LEFT,
    ANCHOR_BOTTOM_RIGHT
};

enum {
    ZONE_READY = 0,
    ZONE_WAITING,
    ZONE_SPAWNING,
    ZONE_EXHAUSTED
};

typedef HRESULT (WINAPI *PFN_Reset)(IDirect3DDevice9*, D3DPRESENT_PARAMETERS*);
typedef HRESULT (WINAPI *PFN_Present)(IDirect3DDevice9*, CONST RECT*, CONST RECT*, HWND, CONST RGNDATA*);

typedef struct {
    float x, y, z, rhw;
    DWORD color;
    float u, v;
} HudVertex;

typedef struct {
    int32_t kills;
    int32_t maxKills;
    int32_t activeEnemies;
    int32_t liveBossCount;
    int32_t hasBossPos;
    float   bossPos[3];
    wchar_t bossName[24];

    int32_t bossFsmFound;
    int32_t bossTotal;
    int32_t bossIndex;       /* 1-based when in Boss1..BossN */
    int32_t bossActiveFlag;  /* 1 if BossEmSet says current boss alive */
    int32_t nextThreshold;   /* EnemyKillNum threshold for next boss */
    int32_t allBossesDone;   /* 1 if BossEmSet in Finish */

    int32_t comboCount;
    float   comboTimer;
    float   comboMaxTimer;

    float   remainingTime;
    int32_t lastAddedTime;
    int32_t totalScore;
    int32_t estFinalScore;
    int32_t meleeKills;
} MercsBossInfo;

typedef struct {
    int   type;       /* BONUS_TIME or BONUS_COMBO */
    int   seconds;    /* 30 / 60 / 90 for BONUS_TIME, 0 for BONUS_COMBO */
    float pos[3];
    float distMeters;
} BonusPickup;

typedef struct {
    int         count;
    int         timeCount;
    int         comboCount;
    BonusPickup items[MAX_BONUSES];
} BonusesInfo;

typedef struct {
    char    fsmName[32];
    int     zoneId;          /* 1-based for display */
    int     state;           /* ZONE_* */
    int     playerInside;
    float   pos[3];
    float   distMeters;
} SpawnZone;

typedef struct {
    int       count;
    SpawnZone zones[MAX_ZONES];
    int       needMove;
    int       targetZoneIdx; /* index into zones[] */
    int       hasPlayerPos;
    float     playerPos[3];
} ZonesInfo;

typedef struct {
    wchar_t text[48];
    int     highlight;
} MarkerCacheKey;

/* ---- Globals ---- */
static HMODULE g_hModule = NULL;
static char g_dllDir[MAX_PATH];
static char g_logPath[MAX_PATH];
static char g_iniPath[MAX_PATH];

static int   g_enabled         = 1;
static int   g_anchor          = ANCHOR_TOP_LEFT;
static int   g_offsetX         = 145;
static int   g_offsetY         = 246;
static float g_scale           = 1.0f;
static int   g_toggleKey       = VK_F8;
static int   g_zoneMarkerKey   = VK_F9;
static int   g_bonusMarkerKey  = VK_F10;
static int   g_showZoneMarkers = 1;
static int   g_showBonusMarkers = 1;
static int   g_showBossMarker  = 0;
static int   g_showComboBar    = 1;
static int   g_showBossInfo    = 1;
static int   g_showZoneInfo    = 1;
static int   g_showBonusInfo   = 1;
static int   g_showMeleeInfo   = 1;
static int   g_showEstScore    = 1;
static int   g_langPl          = 0; /* 0 = EN (default), 1 = PL */
static int   g_visible         = 1;
static FILETIME g_iniLastWrite = { 0, 0 };
static DWORD    g_nextIniCheckTick = 0;
static int   g_prevToggleDown  = 0;
static int   g_prevZoneKeyDown = 0;
static int   g_prevBonusKeyDown = 0;

static int32_t g_prevKills  = -1;
static float   g_prevTimer  = -1.0f;
static int32_t g_meleeKills = 0;

static volatile LONG g_inPresent = 0;
static uint32_t      g_hookedVtbl  = 0;
static PFN_Reset     g_origReset   = NULL;
static PFN_Present   g_origPresent = NULL;

static IDirect3DTexture9*    g_tex = NULL;
static IDirect3DStateBlock9* g_sb  = NULL;
static wchar_t g_lastHudSig[256];
static int     g_lastAccentKind = -1;

static IDirect3DTexture9* g_zoneTex[MAX_ZONES];
static MarkerCacheKey     g_zoneKey[MAX_ZONES];
static IDirect3DTexture9* g_bonusTex[MAX_BONUSES];
static MarkerCacheKey     g_bonusKey[MAX_BONUSES];
static IDirect3DTexture9* g_bossTex = NULL;
static MarkerCacheKey     g_bossKey;

/* ---- Logging ---- */
static void log_msg(const char* fmt, ...) {
    if (!g_logPath[0]) return;
    FILE* f = fopen(g_logPath, "a");
    if (!f) return;
    SYSTEMTIME st;
    GetLocalTime(&st);
    fprintf(f, "[%02u:%02u:%02u.%03u] ",
            st.wHour, st.wMinute, st.wSecond, st.wMilliseconds);
    va_list ap;
    va_start(ap, fmt);
    vfprintf(f, fmt, ap);
    va_end(ap);
    fputc('\n', f);
    fclose(f);
}

/* ---- Safe memory probing ---- */
static int is_readable(uintptr_t addr, size_t len) {
    if (addr < 0x10000u || addr >= 0x7FFF0000u) return 0;
    MEMORY_BASIC_INFORMATION mbi;
    if (VirtualQuery((LPCVOID)addr, &mbi, sizeof(mbi)) != sizeof(mbi)) return 0;
    if (mbi.State != MEM_COMMIT) return 0;
    if (mbi.Protect & (PAGE_NOACCESS | PAGE_GUARD)) return 0;
    DWORD p = mbi.Protect & 0xFFu;
    if (p != PAGE_READONLY && p != PAGE_READWRITE && p != PAGE_WRITECOPY &&
        p != PAGE_EXECUTE_READ && p != PAGE_EXECUTE_READWRITE && p != PAGE_EXECUTE_WRITECOPY) {
        return 0;
    }
    uintptr_t base = (uintptr_t)mbi.BaseAddress;
    uintptr_t end = base + (uintptr_t)mbi.RegionSize;
    return (addr >= base) && (addr + len <= end);
}

static int read_u32(uintptr_t addr, uint32_t* out) {
    if (!is_readable(addr, 4)) return 0;
    *out = *(volatile const uint32_t*)addr;
    return 1;
}

static int read_u8(uintptr_t addr, uint8_t* out) {
    if (!is_readable(addr, 1)) return 0;
    *out = *(volatile const uint8_t*)addr;
    return 1;
}

static int read_i16(uintptr_t addr, int16_t* out) {
    if (!is_readable(addr, 2)) return 0;
    *out = *(volatile const int16_t*)addr;
    return 1;
}

static int read_f32(uintptr_t addr, float* out) {
    if (!is_readable(addr, 4)) return 0;
    float v = *(volatile const float*)addr;
    if (v != v || v > 1e7f || v < -1e7f) return 0;
    *out = v;
    return 1;
}

static int read_vec3(uintptr_t addr, float out[3]) {
    return read_f32(addr, &out[0]) && read_f32(addr + 4, &out[1]) && read_f32(addr + 8, &out[2]);
}

static int read_cstr(uintptr_t addr, char* out, size_t maxLen) {
    if (!out || maxLen == 0) return 0;
    out[0] = '\0';
    if (addr < 0x10000u || addr >= 0x7FFF0000u) return 0;
    for (size_t i = 0; i < maxLen - 1; i++) {
        uint8_t ch = 0;
        if (!read_u8(addr + i, &ch)) return 0;
        if (ch == 0) {
            out[i] = '\0';
            return i > 0;
        }
        if (ch < 32 || ch >= 127) return 0;
        out[i] = (char)ch;
    }
    out[maxLen - 1] = '\0';
    return 1;
}

static int read_mtstr(uintptr_t mtStrAddr, char* out, size_t maxLen) {
    if (!mtStrAddr) return 0;
    return read_cstr(mtStrAddr + 8u, out, maxLen);
}

/* ---- Config ---- */
static void load_config(void) {
    char buf[128];
    g_enabled = GetPrivateProfileIntA("Overlay", "Enabled", 1, g_iniPath) ? 1 : 0;
    g_offsetX = (int)GetPrivateProfileIntA("Overlay", "OffsetX", 145, g_iniPath);
    g_offsetY = (int)GetPrivateProfileIntA("Overlay", "OffsetY", 246, g_iniPath);
    g_showZoneMarkers = GetPrivateProfileIntA("Overlay", "ShowZoneMarkers", 1, g_iniPath) ? 1 : 0;
    g_showBonusMarkers = GetPrivateProfileIntA("Overlay", "ShowBonusMarkers", 1, g_iniPath) ? 1 : 0;
    g_showBossMarker = GetPrivateProfileIntA("Overlay", "ShowBossMarker", 0, g_iniPath) ? 1 : 0;
    g_showComboBar = GetPrivateProfileIntA("Overlay", "ShowComboBar", 1, g_iniPath) ? 1 : 0;
    g_showBossInfo = GetPrivateProfileIntA("Overlay", "ShowBossInfo", 1, g_iniPath) ? 1 : 0;
    g_showZoneInfo = GetPrivateProfileIntA("Overlay", "ShowZoneInfo", 1, g_iniPath) ? 1 : 0;
    g_showBonusInfo = GetPrivateProfileIntA("Overlay", "ShowBonusInfo", 1, g_iniPath) ? 1 : 0;
    g_showMeleeInfo = GetPrivateProfileIntA("Overlay", "ShowMeleeInfo", 1, g_iniPath) ? 1 : 0;
    g_showEstScore = GetPrivateProfileIntA("Overlay", "ShowEstScore", 1, g_iniPath) ? 1 : 0;

    GetPrivateProfileStringA("Overlay", "Anchor", "TopLeft", buf, sizeof(buf), g_iniPath);
    if (_stricmp(buf, "TopLeft") == 0) g_anchor = ANCHOR_TOP_LEFT;
    else if (_stricmp(buf, "TopCenter") == 0) g_anchor = ANCHOR_TOP_CENTER;
    else if (_stricmp(buf, "BottomLeft") == 0) g_anchor = ANCHOR_BOTTOM_LEFT;
    else if (_stricmp(buf, "BottomRight") == 0) g_anchor = ANCHOR_BOTTOM_RIGHT;
    else g_anchor = ANCHOR_TOP_RIGHT;

    GetPrivateProfileStringA("Overlay", "Scale", "1.0", buf, sizeof(buf), g_iniPath);
    double sc = atof(buf);
    if (sc < 0.5) sc = 0.5;
    if (sc > 3.0) sc = 3.0;
    g_scale = (float)sc;

    GetPrivateProfileStringA("Overlay", "ToggleKey", "119", buf, sizeof(buf), g_iniPath);
    unsigned long vk = strtoul(buf, NULL, 0);
    if (vk >= 1 && vk <= 254) g_toggleKey = (int)vk;

    GetPrivateProfileStringA("Overlay", "ZoneMarkerKey", "120", buf, sizeof(buf), g_iniPath);
    unsigned long zvk = strtoul(buf, NULL, 0);
    if (zvk >= 1 && zvk <= 254) g_zoneMarkerKey = (int)zvk;

    GetPrivateProfileStringA("Overlay", "BonusMarkerKey", "121", buf, sizeof(buf), g_iniPath);
    unsigned long bvk = strtoul(buf, NULL, 0);
    if (bvk >= 1 && bvk <= 254) g_bonusMarkerKey = (int)bvk;

    GetPrivateProfileStringA("Overlay", "Language", "EN", buf, sizeof(buf), g_iniPath);
    g_langPl = (_stricmp(buf, "PL") == 0) ? 1 : 0;

    WIN32_FILE_ATTRIBUTE_DATA fad;
    if (GetFileAttributesExA(g_iniPath, GetFileExInfoStandard, &fad)) {
        g_iniLastWrite = fad.ftLastWriteTime;
    }
    g_lastHudSig[0] = L'\0';
    g_lastAccentKind = -1;
}

static void check_config_reload(void) {
    DWORD now = GetTickCount();
    if (now < g_nextIniCheckTick) return;
    g_nextIniCheckTick = now + 350u;

    WIN32_FILE_ATTRIBUTE_DATA fad;
    if (!GetFileAttributesExA(g_iniPath, GetFileExInfoStandard, &fad)) return;
    if (CompareFileTime(&fad.ftLastWriteTime, &g_iniLastWrite) != 0) {
        load_config();
        log_msg("Reloaded MercsKillCounter.ini (Enabled=%d Boss=%d Zone=%d Zone3D=%d Bonus=%d Bonus3D=%d ComboBar=%d Melee=%d Est=%d Boss3D=%d)",
                g_enabled, g_showBossInfo, g_showZoneInfo, g_showZoneMarkers,
                g_showBonusInfo, g_showBonusMarkers, g_showComboBar,
                g_showMeleeInfo, g_showEstScore, g_showBossMarker);
    }
}

/* ---- MT Framework Helpers ---- */
static int get_object_dti_name(uintptr_t obj, char* out, size_t maxLen) {
    uint32_t vt = 0;
    if (!read_u32(obj, &vt)) return 0;
    if (vt < 0x00F40000u || vt >= 0x011A0000u) return 0;
    for (int i = 0; i < 8; i++) {
        uint32_t fn = 0;
        if (!read_u32(vt + (uint32_t)i * 4u, &fn)) break;
        if (fn < 0x00401000u || fn >= 0x00E00000u) continue;
        if (!is_readable(fn, 6)) continue;
        const volatile uint8_t* code = (const volatile uint8_t*)fn;
        if (code[0] == 0xB8 && code[5] == 0xC3) {
            uint32_t dti = *(const volatile uint32_t*)(fn + 1);
            if (dti >= 0x01100000u && dti < 0x01300000u) {
                uint32_t namePtr = 0;
                if (read_u32(dti + 4u, &namePtr)) {
                    return read_cstr(namePtr, out, maxLen);
                }
            }
        }
    }
    return 0;
}

static const wchar_t* map_boss_class_pl(const char* cls) {
    if (strcmp(cls, "uEm20") == 0) return L"Kat";
    if (strcmp(cls, "uEm26") == 0) return L"Czerw. Kat";
    if (strcmp(cls, "uEm34") == 0) return L"Reaper";
    if (strcmp(cls, "uEm24") == 0) return L"Olbrzym";
    if (strcmp(cls, "uEm22") == 0) return L"Pi\u0142a";
    if (strcmp(cls, "uEm23") == 0) return L"Gatling";
    return NULL;
}

static void parse_condition_tree(uintptr_t cond, int depth, int32_t* outKillThresh, int32_t* outFreeFlagIdx) {
    if (!cond || depth > 6) return;
    uint32_t vt = 0;
    if (!read_u32(cond, &vt)) return;

    if (vt == VTBL_CAIFSM_COND) {
        uint32_t lhs = 0, rhs = 0;
        if (!read_u32(cond + 0x08u, &lhs) || !read_u32(cond + 0x0Cu, &rhs)) return;

        uint32_t lvt = 0, rvt = 0;
        if (lhs && read_u32(lhs, &lvt) && lvt == VTBL_PARAM_PROP) {
            uint32_t nameStr = 0;
            char pname[32];
            if (read_u32(lhs + 0x1Cu, &nameStr) && read_mtstr(nameStr, pname, sizeof(pname))) {
                if (strcmp(pname, "EnemyKillNum") == 0 && rhs && read_u32(rhs, &rvt) && rvt == VTBL_PARAM_CONSTS32) {
                    uint32_t val = 0;
                    if (read_u32(rhs + 0x1Cu, &val) && (int32_t)val > 0 && (int32_t)val <= 5000) {
                        *outKillThresh = (int32_t)val;
                    }
                }
            }
        } else if (lhs && read_u32(lhs, &lvt) && lvt == VTBL_PARAM_PROPIDX) {
            uint32_t nameStr = 0;
            char pname[32];
            if (read_u32(lhs + 0x1Cu, &nameStr) && read_mtstr(nameStr, pname, sizeof(pname))) {
                if (strcmp(pname, "FreeFlag") == 0) {
                    uint32_t idx = 0;
                    if (read_u32(lhs + 0x28u, &idx) && idx < 256u) {
                        *outFreeFlagIdx = (int32_t)idx;
                    }
                }
            }
        }

        if (lhs && read_u32(lhs, &lvt) && lvt == VTBL_PARAM_SUBCOND) {
            uint32_t sub = 0;
            if (read_u32(lhs + 0x1Cu, &sub)) parse_condition_tree(sub, depth + 1, outKillThresh, outFreeFlagIdx);
        }
        if (rhs && read_u32(rhs, &rvt) && rvt == VTBL_PARAM_SUBCOND) {
            uint32_t sub = 0;
            if (read_u32(rhs + 0x1Cu, &sub)) parse_condition_tree(sub, depth + 1, outKillThresh, outFreeFlagIdx);
        }
    } else if (vt == VTBL_PARAM_SUBCOND) {
        uint32_t sub = 0;
        if (read_u32(cond + 0x1Cu, &sub)) parse_condition_tree(sub, depth + 1, outKillThresh, outFreeFlagIdx);
    }
}

typedef struct {
    char     fsmName[32];
    char     stateName[32];
    uintptr_t order;
    uintptr_t aiFsm;
    uintptr_t curState;
} LiveFsmEntry;

static int collect_live_fsms(LiveFsmEntry* out, int maxOut) {
    int count = 0;
    uint32_t pUnit = 0, cur = 0;
    if (!read_u32(ADDR_P_UNIT, &pUnit) || !pUnit) return 0;
    if (!read_u32(pUnit + 0x30u, &cur) || !cur) return 0;

    for (int step = 0; step < 128 && cur && count < maxOut; step++) {
        uint32_t vt = 0;
        if (!read_u32(cur, &vt)) break;
        if (vt == VTBL_UFSMTASK) {
            uint32_t order = 0, core = 0, st = 0, aiFsm = 0;
            if (read_u32(cur + 0x18u, &order) &&
                read_u32(cur + 0x50u, &core) && core &&
                read_u32(cur + 0x70u, &st) && st &&
                read_u32(core + 0x04u, &aiFsm) && aiFsm) {
                uint32_t fsmNamePtr = 0, stNamePtr = 0;
                LiveFsmEntry e;
                ZeroMemory(&e, sizeof(e));
                if (read_u32(aiFsm + 0x04u, &fsmNamePtr) &&
                    read_mtstr(fsmNamePtr, e.fsmName, sizeof(e.fsmName)) &&
                    read_u32(st + 0x04u, &stNamePtr) &&
                    read_mtstr(stNamePtr, e.stateName, sizeof(e.stateName))) {
                    e.order = order;
                    e.aiFsm = aiFsm;
                    e.curState = st;
                    out[count++] = e;
                }
            }
        }
        uint32_t next = 0;
        if (!read_u32(cur + 0x0Cu, &next) || next == cur) break;
        cur = next;
    }
    return count;
}

static int read_mercs_state(MercsBossInfo* outInfo, LiveFsmEntry* fsms, int fsmCount) {
    ZeroMemory(outInfo, sizeof(*outInfo));

    uint32_t pMain = 0, pMerc = 0, vtbl = 0, mode = 0, state = 0, killsRaw = 0;
    uint8_t isNoMercy = 0;

    if (!read_u32(ADDR_P_MAIN, &pMain) || !pMain) return 0;
    if (!read_u32(pMain + OFF_MAIN_TO_MERC, &pMerc) || !pMerc) return 0;
    if (!read_u32(pMerc, &vtbl) || vtbl != MERC_VTABLE) return 0;
    if (!read_u32(pMerc + OFF_MERC_MODE, &mode) || (mode != 2u && mode != 5u)) return 0;
    if (!read_u32(pMerc + OFF_MERC_STATE, &state) || state != 1u) return 0;
    if (!read_u32(pMerc + OFF_MERC_KILLS, &killsRaw)) return 0;
    if (!read_u8(pMerc + OFF_MERC_NOMERCY, &isNoMercy)) return 0;

    uint32_t baseMax = 150u;
    uint32_t noMercyBonus = 250u;
    if (is_readable(ADDR_MAX_PATCH_SITE, 12)) {
        const volatile uint8_t* code = (const volatile uint8_t*)ADDR_MAX_PATCH_SITE;
        if (code[0] == 0x81 && code[1] == 0xE2 && code[6] == 0x81 && code[7] == 0xC2) {
            uint32_t b = *(const volatile uint32_t*)(ADDR_MAX_PATCH_SITE + 2);
            uint32_t m = *(const volatile uint32_t*)(ADDR_MAX_PATCH_SITE + 8);
            if (m >= 50u && m <= 5000u && b <= 5000u) {
                noMercyBonus = b;
                baseMax = m;
            }
        }
    }

    int32_t kills = (int32_t)killsRaw;
    if (kills < 0) kills = 0;
    outInfo->kills = kills;
    outInfo->maxKills = (int32_t)(baseMax + (isNoMercy ? noMercyBonus : 0u));

    /* Read live combo count, timer, score & melee kill efficiency */
    float maxComboT = 10.0f;
    float cfgMaxT = 0.0f;
    if (read_f32(ADDR_COMBO_MAX_TIME, &cfgMaxT) && cfgMaxT >= 1.0f && cfgMaxT <= 60.0f) {
        maxComboT = cfgMaxT;
    }
    outInfo->comboMaxTimer = maxComboT;

    float remTime = 0.0f;
    uint32_t lastAddRaw = 0;
    if (read_f32(pMerc + OFF_MERC_TIMER, &remTime) && remTime >= 0.0f && remTime <= 3600.0f) {
        outInfo->remainingTime = remTime;
    }
    if (read_u32(pMerc + OFF_MERC_LAST_ADD, &lastAddRaw)) {
        outInfo->lastAddedTime = (int32_t)lastAddRaw;
    }

    int32_t totalScore = 0;
    for (uint32_t p = 0; p < 4u; p++) {
        uint32_t cCnt = 0;
        float cTmr = 0.0f;
        if (read_u32(pMerc + OFF_MERC_COMBO_CNT + p * MERC_PLAYER_STRIDE, &cCnt) &&
            read_f32(pMerc + OFF_MERC_COMBO_TMR + p * MERC_PLAYER_STRIDE, &cTmr)) {
            if ((int32_t)cCnt > 0 && cTmr > 0.0f && cTmr <= 60.0f) {
                if (cTmr > outInfo->comboTimer) {
                    outInfo->comboTimer = cTmr;
                    outInfo->comboCount = (int32_t)cCnt;
                }
            }
        }
        uint32_t bankedRaw = 0, pendingRaw = 0;
        if (read_u32(pMerc + OFF_MERC_SCORE + p * MERC_PLAYER_STRIDE, &bankedRaw)) {
            int32_t s = (int32_t)bankedRaw;
            if (s > 0 && s < 10000000) totalScore += s;
        }
        if (read_u32(pMerc + OFF_MERC_PENDING_BONUS + p * MERC_PLAYER_STRIDE, &pendingRaw)) {
            int32_t pb = (int32_t)pendingRaw;
            if (pb > 0 && pb < 10000000) totalScore += pb;
        }
    }
    outInfo->totalScore = totalScore;
    outInfo->estFinalScore = totalScore + ((outInfo->remainingTime > 0.0f) ? ((int32_t)outInfo->remainingTime * 1000) : 0);

    if (kills == 0 || g_prevKills < 0 || kills < g_prevKills) {
        g_meleeKills = 0;
    } else if (kills > g_prevKills) {
        int32_t deltaK = kills - g_prevKills;
        float deltaT = outInfo->remainingTime - g_prevTimer;
        if (g_prevTimer >= 0.0f && deltaT > 2.5f && deltaT < 25.0f &&
            outInfo->lastAddedTime >= 3 && outInfo->lastAddedTime <= 15) {
            int32_t meleeInc = (int32_t)((deltaT + 2.5f) / 5.0f);
            if (meleeInc < 1) meleeInc = 1;
            if (meleeInc > deltaK) meleeInc = deltaK;
            g_meleeKills += meleeInc;
            if (g_meleeKills > kills) g_meleeKills = kills;
        }
    }
    g_prevKills = kills;
    g_prevTimer = outInfo->remainingTime;
    outInfo->meleeKills = g_meleeKills;

    /* Scan sEnemy for active enemy count (excluding uEm62 chicken) + live boss units */
    uint32_t pEnemy = 0, emCnt = 0, emArr = 0;
    if (read_u32(ADDR_P_ENEMY, &pEnemy) && pEnemy &&
        read_u32(pEnemy + 0x24u, &emCnt) &&
        read_u32(pEnemy + 0x30u, &emArr) && emArr) {
        if (emCnt > 64u) emCnt = 64u;
        for (uint32_t i = 0; i < emCnt; i++) {
            uint32_t ep = 0;
            if (!read_u32(emArr + i * 4u, &ep) || !ep) continue;
            char cls[32];
            if (get_object_dti_name(ep, cls, sizeof(cls))) {
                if (strcmp(cls, "uEm62") != 0) {
                    outInfo->activeEnemies++;
                }
                const wchar_t* bname = map_boss_class_pl(cls);
                if (bname) {
                    outInfo->liveBossCount++;
                    if (!outInfo->hasBossPos) {
                        if (read_vec3(ep + 0x30u, outInfo->bossPos)) {
                            outInfo->hasBossPos = 1;
                        }
                        wcsncpy(outInfo->bossName, bname, 23);
                        outInfo->bossName[23] = L'\0';
                    }
                }
            } else {
                outInfo->activeEnemies++;
            }
        }
    }

    /* Inspect BossEmSet live FSM */
    for (int i = 0; i < fsmCount; i++) {
        if (strcmp(fsms[i].fsmName, "BossEmSet") != 0) continue;
        outInfo->bossFsmFound = 1;

        uint32_t stCnt = 0, stArr = 0;
        if (read_u32(fsms[i].aiFsm + 0x0Cu, &stCnt) &&
            read_u32(fsms[i].aiFsm + 0x18u, &stArr) && stArr) {
            if (stCnt > 16u) stCnt = 16u;
            for (uint32_t s = 0; s < stCnt; s++) {
                uint32_t stPtr = 0, sNamePtr = 0;
                char sname[32];
                if (read_u32(stArr + s * 4u, &stPtr) &&
                    read_u32(stPtr + 0x04u, &sNamePtr) &&
                    read_mtstr(sNamePtr, sname, sizeof(sname))) {
                    if (strncmp(sname, "Boss", 4) == 0) {
                        outInfo->bossTotal++;
                    }
                }
            }
        }

        if (strncmp(fsms[i].stateName, "Boss", 4) == 0) {
            int idx = atoi(fsms[i].stateName + 4);
            if (idx > 0) outInfo->bossIndex = idx;
        } else if (strcmp(fsms[i].stateName, "Finish") == 0) {
            outInfo->allBossesDone = 1;
        }

        uint32_t trCnt = 0, trArr = 0;
        if (read_u32(fsms[i].curState + 0x0Cu, &trCnt) &&
            read_u32(fsms[i].curState + 0x18u, &trArr) && trArr) {
            if (trCnt > 8u) trCnt = 8u;
            for (uint32_t t = 0; t < trCnt; t++) {
                uint32_t trPtr = 0, condCnt = 0, condArr = 0;
                if (!read_u32(trArr + t * 4u, &trPtr) || !trPtr) continue;
                if (!read_u32(trPtr + 0x14u, &condCnt) ||
                    !read_u32(trPtr + 0x20u, &condArr) || !condArr) continue;
                if (condCnt > 8u) condCnt = 8u;
                int32_t thresh = 0;
                int32_t flagIdx = -1;
                for (uint32_t c = 0; c < condCnt; c++) {
                    uint32_t condPtr = 0;
                    if (read_u32(condArr + c * 4u, &condPtr)) {
                        parse_condition_tree(condPtr, 0, &thresh, &flagIdx);
                    }
                }
                if (thresh > 0 && (outInfo->nextThreshold == 0 || thresh < outInfo->nextThreshold)) {
                    outInfo->nextThreshold = thresh;
                }
                if (flagIdx >= 0 && fsms[i].order) {
                    uint8_t byteVal = 0;
                    if (read_u8(fsms[i].order + 0x148u + (uint32_t)(flagIdx >> 3), &byteVal)) {
                        int flagSet = (byteVal & (1u << (flagIdx & 7))) ? 1 : 0;
                        if (!flagSet) {
                            outInfo->bossActiveFlag = 1;
                        }
                    }
                }
            }
        }
        break;
    }

    return 1;
}

static void read_zones_info(ZonesInfo* outZ, const MercsBossInfo* boss,
                            const LiveFsmEntry* fsms, int fsmCount) {
    ZeroMemory(outZ, sizeof(*outZ));

    uint32_t pPl = 0, p1 = 0;
    if (read_u32(ADDR_P_PLAYER, &pPl) && pPl && read_u32(pPl + 0x24u, &p1) && p1) {
        if (read_vec3(p1 + 0x30u, outZ->playerPos)) {
            outZ->hasPlayerPos = 1;
        }
    }

    uint32_t pSc = 0, scCnt = 0, scArr = 0;
    if (!read_u32(ADDR_P_SCENARIO, &pSc) || !pSc) return;
    if (!read_u32(pSc + 0x74u, &scCnt) || !read_u32(pSc + 0x80u, &scArr) || !scArr) return;
    if (scCnt > 64u) scCnt = 64u;

    for (uint32_t i = 0; i < scCnt && outZ->count < MAX_ZONES; i++) {
        uint32_t sc = 0, ah = 0, bf = 0, ahVt = 0, bfVt = 0;
        if (!read_u32(scArr + i * 4u, &sc) || !sc) continue;
        if (!read_u32(sc + 0x08u, &ah) || !ah) continue;
        if (!read_u32(sc + 0x0Cu, &bf) || !bf) continue;
        if (!read_u32(ah, &ahVt) || ahVt != VTBL_CAREAHIT) continue;
        if (!read_u32(bf, &bfVt) || bfVt != VTBL_BOOTFSM) continue;

        uint32_t relArr = 0, rel = 0, strPtr = 0;
        char fname[32];
        if (!read_u32(bf + 0x40u, &relArr) || !relArr) continue;
        if (!read_u32(relArr, &rel) || !rel) continue;
        if (!read_u32(rel + 0x04u, &strPtr) || !read_mtstr(strPtr, fname, sizeof(fname))) continue;
        if (strncmp(fname, "EmSetArea", 9) != 0) continue;

        int dup = 0;
        for (int k = 0; k < outZ->count; k++) {
            if (strcmp(outZ->zones[k].fsmName, fname) == 0) {
                dup = 1;
                break;
            }
        }
        if (dup) continue;

        SpawnZone z;
        ZeroMemory(&z, sizeof(z));
        strncpy(z.fsmName, fname, sizeof(z.fsmName) - 1);
        z.zoneId = atoi(fname + 9) + 1;
        if (z.zoneId < 1) z.zoneId = outZ->count + 1;

        uint32_t ahFlags = 0;
        if (read_u32(ah + 0x10u, &ahFlags)) {
            z.playerInside = (ahFlags & 1u) ? 1 : 0;
        }
        read_vec3(ah + 0x30u, z.pos);

        if (outZ->hasPlayerPos) {
            float dx = z.pos[0] - outZ->playerPos[0];
            float dz = z.pos[2] - outZ->playerPos[2];
            float d2 = dx * dx + dz * dz;
            z.distMeters = (d2 > 0.0f) ? (sqrtf(d2) / 100.0f) : 0.0f;
        }

        z.state = ZONE_READY;
        for (int f = 0; f < fsmCount; f++) {
            if (strcmp(fsms[f].fsmName, fname) == 0) {
                if (strncmp(fsms[f].stateName, "EmAdd", 5) == 0) {
                    z.state = ZONE_SPAWNING;
                } else if (strncmp(fsms[f].stateName, "AreaCheck", 9) == 0) {
                    z.state = ZONE_WAITING;
                } else if (strcmp(fsms[f].stateName, "Finish") == 0) {
                    z.state = ZONE_EXHAUSTED;
                }
                break;
            }
        }

        outZ->zones[outZ->count++] = z;
    }

    /* Sort zones by zoneId ascending */
    for (int i = 0; i < outZ->count - 1; i++) {
        for (int j = i + 1; j < outZ->count; j++) {
            if (outZ->zones[j].zoneId < outZ->zones[i].zoneId) {
                SpawnZone tmp = outZ->zones[i];
                outZ->zones[i] = outZ->zones[j];
                outZ->zones[j] = tmp;
            }
        }
    }

    /* Determine whether player needs to move to another spawn zone */
    int anySpawning = 0;
    int bestTarget = -1;
    float bestDist = 1e9f;
    for (int i = 0; i < outZ->count; i++) {
        if (outZ->zones[i].state == ZONE_SPAWNING) {
            anySpawning = 1;
        } else if (outZ->zones[i].state == ZONE_READY || outZ->zones[i].state == ZONE_WAITING) {
            if (!outZ->zones[i].playerInside) {
                float d = outZ->hasPlayerPos ? outZ->zones[i].distMeters : (float)i;
                if (d < bestDist) {
                    bestDist = d;
                    bestTarget = i;
                }
            }
        }
    }

    int32_t remTotal = boss->maxKills - boss->kills;
    if (remTotal > boss->activeEnemies && boss->activeEnemies < 12 &&
        !anySpawning && bestTarget >= 0) {
        outZ->needMove = 1;
        outZ->targetZoneIdx = bestTarget;
    }
}

static void read_bonuses_info(BonusesInfo* outB, const ZonesInfo* zi) {
    ZeroMemory(outB, sizeof(*outB));
    uint32_t pUnit = 0;
    if (!read_u32(ADDR_P_UNIT, &pUnit) || !pUnit) return;

    /* 1. Time Bonus hourglasses (uOm0100) on sUnit + 0x1B0 */
    uint32_t cur = 0;
    if (read_u32(pUnit + 0x1B0u, &cur)) {
        for (int step = 0; step < 192 && cur; step++) {
            uint32_t vt = 0;
            if (!read_u32(cur, &vt)) break;
            if (vt == VTBL_UOM0100) {
                uint32_t f4 = 0;
                int16_t life = 0, maxLife = 0;
                float pos[3] = { 0.0f, 0.0f, 0.0f };
                if (read_u32(cur + 4u, &f4) && !(f4 & 1u) &&
                    read_i16(cur + 0x1364u, &life) && life > 0 &&
                    read_i16(cur + 0x1366u, &maxLife) &&
                    read_vec3(cur + 0x30u, pos)) {
                    outB->timeCount++;
                    if (outB->count < MAX_BONUSES) {
                        BonusPickup bp;
                        ZeroMemory(&bp, sizeof(bp));
                        bp.type = BONUS_TIME;
                        bp.seconds = (maxLife == 30 || maxLife == 60 || maxLife == 90) ? (int)maxLife : (int)life;
                        bp.pos[0] = pos[0];
                        bp.pos[1] = pos[1];
                        bp.pos[2] = pos[2];
                        if (zi->hasPlayerPos) {
                            float dx = pos[0] - zi->playerPos[0];
                            float dz = pos[2] - zi->playerPos[2];
                            float d2 = dx * dx + dz * dz;
                            bp.distMeters = (d2 > 0.0f) ? (sqrtf(d2) / 100.0f) : 0.0f;
                        }
                        outB->items[outB->count++] = bp;
                    }
                }
            }
            uint32_t next = 0;
            if (!read_u32(cur + 0x0Cu, &next) || next == cur) break;
            cur = next;
        }
    }

    /* 2. Combo Time chests/pickups (uIt0608) on sUnit + 0x210 */
    cur = 0;
    if (read_u32(pUnit + 0x210u, &cur)) {
        for (int step = 0; step < 192 && cur; step++) {
            uint32_t vt = 0;
            if (!read_u32(cur, &vt)) break;
            if (vt == VTBL_UIT0608) {
                uint32_t f4 = 0;
                float pos[3] = { 0.0f, 0.0f, 0.0f };
                if (read_u32(cur + 4u, &f4) && !(f4 & 1u) && (f4 & 0x000C0000u) == 0u &&
                    read_vec3(cur + 0x30u, pos) &&
                    (fabsf(pos[0]) + fabsf(pos[2])) > 15.0f) {
                    outB->comboCount++;
                    if (outB->count < MAX_BONUSES) {
                        BonusPickup bp;
                        ZeroMemory(&bp, sizeof(bp));
                        bp.type = BONUS_COMBO;
                        bp.seconds = 0;
                        bp.pos[0] = pos[0];
                        bp.pos[1] = pos[1];
                        bp.pos[2] = pos[2];
                        if (zi->hasPlayerPos) {
                            float dx = pos[0] - zi->playerPos[0];
                            float dz = pos[2] - zi->playerPos[2];
                            float d2 = dx * dx + dz * dz;
                            bp.distMeters = (d2 > 0.0f) ? (sqrtf(d2) / 100.0f) : 0.0f;
                        }
                        outB->items[outB->count++] = bp;
                    }
                }
            }
            uint32_t next = 0;
            if (!read_u32(cur + 0x0Cu, &next) || next == cur) break;
            cur = next;
        }
    }
}

/* ---- Software + GDI anti-aliased texture builder ---- */
static uint8_t clamp_u8(int v) {
    if (v < 0) return 0;
    if (v > 255) return 255;
    return (uint8_t)v;
}

static void blend_pixel(uint8_t* dstBgra, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
    if (a == 0) return;
    int inv = 255 - a;
    int da = dstBgra[3];
    int outA = a + ((da * inv + 127) / 255);
    if (outA == 0) return;
    int outB = (b * a + dstBgra[0] * da * inv / 255) / outA;
    int outG = (g * a + dstBgra[1] * da * inv / 255) / outA;
    int outR = (r * a + dstBgra[2] * da * inv / 255) / outA;
    dstBgra[0] = clamp_u8(outB);
    dstBgra[1] = clamp_u8(outG);
    dstBgra[2] = clamp_u8(outR);
    dstBgra[3] = clamp_u8(outA);
}

static void draw_gdi_text_into_bgra(uint8_t* bgra, int w, int h,
                                    const wchar_t* text, int fontPx,
                                    RECT rc, UINT fmt,
                                    uint8_t r, uint8_t g, uint8_t b) {
    BITMAPINFO bmi;
    ZeroMemory(&bmi, sizeof(bmi));
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = w;
    bmi.bmiHeader.biHeight = -h;
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;

    void* dibBits = NULL;
    HDC memDc = CreateCompatibleDC(NULL);
    if (!memDc) return;
    HBITMAP bmp = CreateDIBSection(memDc, &bmi, DIB_RGB_COLORS, &dibBits, NULL, 0);
    if (!bmp || !dibBits) {
        if (bmp) DeleteObject(bmp);
        DeleteDC(memDc);
        return;
    }

    HGDIOBJ oldBmp = SelectObject(memDc, bmp);
    ZeroMemory(dibBits, (size_t)w * (size_t)h * 4);

    HFONT font = CreateFontW(
        -fontPx, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE,
        DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS,
        ANTIALIASED_QUALITY, DEFAULT_PITCH | FF_SWISS, L"Segoe UI");
    HGDIOBJ oldFont = font ? SelectObject(memDc, font) : NULL;

    SetBkMode(memDc, TRANSPARENT);
    SetTextColor(memDc, RGB(255, 255, 255));
    DrawTextW(memDc, text, -1, &rc, fmt | DT_SINGLELINE | DT_NOPREFIX);

    const uint8_t* src = (const uint8_t*)dibBits;
    for (int y = 0; y < h - 1; y++) {
        for (int x = 0; x < w - 1; x++) {
            const uint8_t* sp = src + ((size_t)y * w + x) * 4;
            int lum = (sp[2] * 30 + sp[1] * 59 + sp[0] * 11) / 100;
            if (lum > 8) {
                uint8_t sa = (uint8_t)((lum * 190) / 255);
                blend_pixel(bgra + ((size_t)(y + 1) * w + (x + 1)) * 4, 0, 0, 0, sa);
            }
        }
    }
    for (int y = 0; y < h; y++) {
        for (int x = 0; x < w; x++) {
            const uint8_t* sp = src + ((size_t)y * w + x) * 4;
            int lum = (sp[2] * 30 + sp[1] * 59 + sp[0] * 11) / 100;
            if (lum > 4) {
                blend_pixel(bgra + ((size_t)y * w + x) * 4, r, g, b, (uint8_t)lum);
            }
        }
    }

    if (oldFont) SelectObject(memDc, oldFont);
    if (font) DeleteObject(font);
    SelectObject(memDc, oldBmp);
    DeleteObject(bmp);
    DeleteDC(memDc);
}

static void fill_rounded_panel(uint8_t* buf, int w, int h, int rad,
                               uint8_t bgR, uint8_t bgG, uint8_t bgB, uint8_t bgA,
                               uint8_t accR, uint8_t accG, uint8_t accB, uint8_t accA, int accW,
                               uint8_t brdR, uint8_t brdG, uint8_t brdB, uint8_t brdA) {
    for (int y = 0; y < h; y++) {
        for (int x = 0; x < w; x++) {
            uint8_t* px = buf + ((size_t)y * w + x) * 4;
            int dx = 0, dy = 0;
            if (x < rad) dx = rad - x;
            else if (x >= w - rad) dx = x - (w - 1 - rad);
            if (y < rad) dy = rad - y;
            else if (y >= h - rad) dy = y - (h - 1 - rad);

            int dist2 = dx * dx + dy * dy;
            if (dist2 > rad * rad) {
                px[0] = px[1] = px[2] = px[3] = 0;
                continue;
            }

            px[0] = bgB; px[1] = bgG; px[2] = bgR; px[3] = bgA;
            if (accW > 0 && x < accW) {
                px[0] = accB; px[1] = accG; px[2] = accR; px[3] = accA;
            }

            int onBorder = (x == 0 || x == w - 1 || y == 0 || y == h - 1 ||
                            (dx > 0 && dy > 0 && dist2 >= (rad - 1) * (rad - 1)));
            if (onBorder) {
                blend_pixel(px, brdR, brdG, brdB, brdA);
            }
        }
    }
}

static int upload_bgra_texture(IDirect3DDevice9* dev, IDirect3DTexture9** pTex, int w, int h, const uint8_t* buf) {
    if (!*pTex) {
        HRESULT hr = IDirect3DDevice9_CreateTexture(
            dev, (UINT)w, (UINT)h, 1, 0, D3DFMT_A8R8G8B8, D3DPOOL_MANAGED, pTex, NULL);
        if (FAILED(hr) || !*pTex) {
            *pTex = NULL;
            return 0;
        }
    }
    D3DLOCKED_RECT locked;
    if (SUCCEEDED(IDirect3DTexture9_LockRect(*pTex, 0, &locked, NULL, 0))) {
        uint8_t* dst = (uint8_t*)locked.pBits;
        for (int y = 0; y < h; y++) {
            memcpy(dst + (size_t)y * locked.Pitch, buf + (size_t)y * (size_t)w * 4, (size_t)w * 4);
        }
        IDirect3DTexture9_UnlockRect(*pTex, 0);
        return 1;
    }
    return 0;
}

static void format_boss_line(const MercsBossInfo* boss, wchar_t* out, size_t maxLen,
                             uint8_t* r, uint8_t* g, uint8_t* b) {
    int bossAlive = (boss->liveBossCount > 0) || (boss->bossIndex > 0 && boss->bossActiveFlag);
    if (bossAlive) {
        if (boss->bossName[0]) {
            _snwprintf(out, maxLen - 1, L"BOSS: %ls!", boss->bossName);
        } else {
            _snwprintf(out, maxLen - 1, g_langPl ? L"BOSS AKTYWNY!" : L"BOSS ACTIVE!");
        }
        *r = 255; *g = 96; *b = 110;
    } else if (boss->nextThreshold > 0) {
        int32_t need = boss->nextThreshold - boss->kills;
        if (need > 0) {
            if (boss->bossTotal > 0) {
                int32_t nextNum = boss->bossIndex + 1;
                if (nextNum > boss->bossTotal) nextNum = boss->bossTotal;
                _snwprintf(out, maxLen - 1,
                           g_langPl ? L"Boss za: %d (%d/%d)" : L"Next Boss: %d (%d/%d)",
                           (int)need, (int)nextNum, (int)boss->bossTotal);
            } else {
                _snwprintf(out, maxLen - 1,
                           g_langPl ? L"Boss za: %d" : L"Next Boss: %d",
                           (int)need);
            }
            *r = 255; *g = 210; *b = 102;
        } else {
            _snwprintf(out, maxLen - 1, g_langPl ? L"Boss: slot" : L"Boss: pending");
            *r = 255; *g = 175; *b = 75;
        }
    } else if (boss->bossFsmFound && boss->allBossesDone) {
        _snwprintf(out, maxLen - 1, g_langPl ? L"Bossowie: OK" : L"Bosses: DONE");
        *r = 95; *g = 235; *b = 135;
    } else {
        _snwprintf(out, maxLen - 1, g_langPl ? L"Brak boss\u00F3w" : L"No Bosses");
        *r = 175; *g = 185; *b = 200;
    }
    out[maxLen - 1] = L'\0';
}

static const wchar_t* zone_state_short(int st) {
    if (g_langPl) {
        switch (st) {
        case ZONE_SPAWNING:  return L"Respi";
        case ZONE_WAITING:   return L"Czeka";
        case ZONE_EXHAUSTED: return L"Koniec";
        case ZONE_READY:
        default:             return L"Wolna";
        }
    }
    switch (st) {
    case ZONE_SPAWNING:  return L"Spawn";
    case ZONE_WAITING:   return L"Wait";
    case ZONE_EXHAUSTED: return L"Done";
    case ZONE_READY:
    default:             return L"Free";
    }
}

static void format_zone_line(const ZonesInfo* zi, wchar_t* out, size_t maxLen,
                             uint8_t* r, uint8_t* g, uint8_t* b) {
    if (zi->count == 0) {
        out[0] = L'\0';
        *r = 160; *g = 170; *b = 185;
        return;
    }

    if (zi->needMove && zi->targetZoneIdx >= 0 && zi->targetZoneIdx < zi->count) {
        const SpawnZone* tz = &zi->zones[zi->targetZoneIdx];
        if (zi->hasPlayerPos) {
            _snwprintf(out, maxLen - 1,
                       g_langPl ? L"! ID\u0179 -> S%d (%.0fm)" : L"! MOVE -> Z%d (%.0fm)",
                       tz->zoneId, tz->distMeters);
        } else {
            _snwprintf(out, maxLen - 1,
                       g_langPl ? L"! ID\u0179 -> S%d" : L"! MOVE -> Z%d",
                       tz->zoneId);
        }
        *r = 255; *g = 172; *b = 58;
        out[maxLen - 1] = L'\0';
        return;
    }

    if (zi->count <= 2) {
        size_t pos = 0;
        const wchar_t* pref = g_langPl ? L"S" : L"Z";
        for (int i = 0; i < zi->count && pos + 12 < maxLen; i++) {
            pos += (size_t)_snwprintf(out + pos, maxLen - 1 - pos, L"%ls%ls%d:%ls",
                                      (i > 0) ? L" " : L"",
                                      pref,
                                      zi->zones[i].zoneId, zone_state_short(zi->zones[i].state));
        }
    } else {
        int nResp = 0, nWait = 0, nDone = 0;
        for (int i = 0; i < zi->count; i++) {
            if (zi->zones[i].state == ZONE_SPAWNING) nResp++;
            else if (zi->zones[i].state == ZONE_EXHAUSTED) nDone++;
            else nWait++;
        }
        _snwprintf(out, maxLen - 1,
                   g_langPl ? L"S:%dR/%dW/%dK" : L"Z:%dS/%dW/%dD",
                   nResp, nWait, nDone);
    }
    *r = 140; *g = 212; *b = 250;
    out[maxLen - 1] = L'\0';
}

static void format_score_short(int32_t score, wchar_t* out, size_t maxLen) {
    if (score >= 1000) {
        int32_t k = score / 1000;
        int32_t d = (score % 1000) / 100;
        _snwprintf(out, maxLen - 1, L"%d.%dk", (int)k, (int)d);
    } else {
        _snwprintf(out, maxLen - 1, L"%d", (int)score);
    }
    out[maxLen - 1] = L'\0';
}

static int ensure_hud_texture(IDirect3DDevice9* dev, const MercsBossInfo* boss,
                              const ZonesInfo* zi, const BonusesInfo* bi) {
    int32_t rem = boss->maxKills - boss->kills;
    if (rem < 0) rem = 0;

    int32_t meleePct = (boss->kills > 0) ? ((boss->meleeKills * 100) / boss->kills) : 0;
    if (meleePct > 100) meleePct = 100;

    wchar_t scoreStr[24];
    format_score_short(boss->estFinalScore, scoreStr, 24);

    wchar_t line1L[48], line1R[48], line2L[48], line2R[64], zonePart[48];
    uint8_t r3 = 255, g3 = 210, b3 = 102;
    uint8_t r4 = 140, g4 = 212, b4 = 250;

    _snwprintf(line1L, 47,
               g_langPl ? L"Zabici: %d/%d (-%d)" : L"Kills: %d/%d (-%d)",
               (int)boss->kills, (int)boss->maxKills, (int)rem);
    line1L[47] = L'\0';

    if (g_showMeleeInfo && g_showEstScore) {
        _snwprintf(line1R, 47, L"Melee: %d%% \u2022 ~%ls", (int)meleePct, scoreStr);
    } else if (g_showMeleeInfo) {
        _snwprintf(line1R, 47, L"Melee: %d%%", (int)meleePct);
    } else if (g_showEstScore) {
        _snwprintf(line1R, 47, L"~%ls", scoreStr);
    } else {
        line1R[0] = L'\0';
    }
    line1R[47] = L'\0';

    if (g_showBossInfo) {
        format_boss_line(boss, line2L, 48, &r3, &g3, &b3);
    } else {
        line2L[0] = L'\0';
    }

    if (g_showZoneInfo) {
        format_zone_line(zi, zonePart, 48, &r4, &g4, &b4);
    } else {
        zonePart[0] = L'\0';
    }

    if (g_showBonusInfo && zonePart[0]) {
        _snwprintf(line2R, 63, L"T:%d C:%d \u2022 %ls", bi->timeCount, bi->comboCount, zonePart);
    } else if (g_showBonusInfo) {
        _snwprintf(line2R, 63, L"T:%d C:%d", bi->timeCount, bi->comboCount);
    } else if (zonePart[0]) {
        _snwprintf(line2R, 63, L"%ls", zonePart);
    } else {
        line2R[0] = L'\0';
    }
    line2R[63] = L'\0';

    int accentKind = 0; /* 0=normal, 1=boss active, 2=move, 3=done */
    if (rem == 0) accentKind = 3;
    else if (g_showZoneInfo && zi->needMove) accentKind = 2;
    else if (g_showBossInfo && (boss->liveBossCount > 0 || (boss->bossIndex > 0 && boss->bossActiveFlag))) accentKind = 1;

    wchar_t sig[256];
    _snwprintf(sig, 255, L"%ls|%ls|%ls|%ls|%d|%d%d%d%d%d%d",
               line1L, line1R, line2L, line2R, accentKind,
               g_showBossInfo, g_showZoneInfo, g_showBonusInfo, g_showMeleeInfo, g_showEstScore, g_langPl);
    sig[255] = L'\0';

    if (g_tex && accentKind == g_lastAccentKind && wcscmp(sig, g_lastHudSig) == 0) {
        return 1;
    }

    uint8_t buf[HUD_W * HUD_H * 4];
    uint8_t accR = 215, accG = 55, accB = 55;
    uint8_t brdR = 255, brdG = 255, brdB = 255, brdA = 45;
    if (accentKind == 3) {
        accR = 55; accG = 210; accB = 110;
    } else if (accentKind == 2) {
        accR = 245; accG = 148; accB = 40;
        brdR = 255; brdG = 165; brdB = 55; brdA = 140;
    } else if (accentKind == 1) {
        accR = 240; accG = 48; accB = 96;
        brdR = 255; brdG = 75; brdB = 110; brdA = 120;
    }

    fill_rounded_panel(buf, HUD_W, HUD_H, 5,
                       12, 15, 20, 185,
                       accR, accG, accB, 235, 4,
                       brdR, brdG, brdB, brdA);

    RECT rc1L = { 10, 3, 195, 21 };
    if (rem == 0) {
        draw_gdi_text_into_bgra(buf, HUD_W, HUD_H, line1L, 13, rc1L, DT_LEFT | DT_VCENTER, 95, 235, 135);
    } else {
        draw_gdi_text_into_bgra(buf, HUD_W, HUD_H, line1L, 13, rc1L, DT_LEFT | DT_VCENTER, 245, 247, 250);
    }

    RECT rc1R = { 185, 3, HUD_W - 10, 21 };
    draw_gdi_text_into_bgra(buf, HUD_W, HUD_H, line1R, 13, rc1R, DT_RIGHT | DT_VCENTER, 255, 206, 102);

    RECT rc2L = { 10, 21, 180, 39 };
    draw_gdi_text_into_bgra(buf, HUD_W, HUD_H, line2L, 12, rc2L, DT_LEFT | DT_VCENTER, r3, g3, b3);

    RECT rc2R = { 155, 21, HUD_W - 10, 39 };
    draw_gdi_text_into_bgra(buf, HUD_W, HUD_H, line2R, 12, rc2R, DT_RIGHT | DT_VCENTER, r4, g4, b4);

    if (upload_bgra_texture(dev, &g_tex, HUD_W, HUD_H, buf)) {
        wcsncpy(g_lastHudSig, sig, 255);
        g_lastHudSig[255] = L'\0';
        g_lastAccentKind = accentKind;
        return 1;
    }
    return 0;
}

static int ensure_bonus_marker_texture(IDirect3DDevice9* dev, IDirect3DTexture9** pTex,
                                       MarkerCacheKey* cacheKey, const wchar_t* text, int isCombo) {
    if (*pTex && cacheKey->highlight == isCombo && wcscmp(cacheKey->text, text) == 0) {
        return 1;
    }

    uint8_t buf[BONUS_MARKER_W * BONUS_MARKER_H * 4];
    if (isCombo) {
        /* Sleek violet pill for Combo Time chest */
        fill_rounded_panel(buf, BONUS_MARKER_W, BONUS_MARKER_H, 5,
                           24, 14, 34, 190,
                           180, 105, 250, 230, 3,
                           195, 130, 255, 130);
    } else {
        /* Warm gold pill for Time Bonus hourglass */
        fill_rounded_panel(buf, BONUS_MARKER_W, BONUS_MARKER_H, 5,
                           28, 22, 10, 190,
                           250, 195, 65, 235, 3,
                           255, 212, 95, 130);
    }

    RECT rc = { 5, 1, BONUS_MARKER_W - 4, BONUS_MARKER_H - 1 };
    if (isCombo) {
        draw_gdi_text_into_bgra(buf, BONUS_MARKER_W, BONUS_MARKER_H, text, 11, rc, DT_CENTER | DT_VCENTER, 228, 195, 255);
    } else {
        draw_gdi_text_into_bgra(buf, BONUS_MARKER_W, BONUS_MARKER_H, text, 11, rc, DT_CENTER | DT_VCENTER, 255, 230, 145);
    }

    if (upload_bgra_texture(dev, pTex, BONUS_MARKER_W, BONUS_MARKER_H, buf)) {
        wcsncpy(cacheKey->text, text, 47);
        cacheKey->text[47] = L'\0';
        cacheKey->highlight = isCombo;
        return 1;
    }
    return 0;
}

static int ensure_marker_texture(IDirect3DDevice9* dev, IDirect3DTexture9** pTex,
                                 MarkerCacheKey* cacheKey, const wchar_t* text, int highlight) {
    if (*pTex && cacheKey->highlight == highlight && wcscmp(cacheKey->text, text) == 0) {
        return 1;
    }

    uint8_t buf[MARKER_W * MARKER_H * 4];
    if (highlight == 2) {
        /* Boss marker */
        fill_rounded_panel(buf, MARKER_W, MARKER_H, 6,
                           32, 12, 16, 210,
                           240, 52, 85, 240, 4,
                           255, 90, 115, 190);
    } else if (highlight == 1) {
        /* Target spawn zone when move is needed */
        fill_rounded_panel(buf, MARKER_W, MARKER_H, 6,
                           28, 20, 10, 215,
                           250, 155, 45, 245, 4,
                           255, 180, 65, 210);
    } else {
        /* Subtle standard spawn zone marker */
        fill_rounded_panel(buf, MARKER_W, MARKER_H, 6,
                           12, 18, 26, 175,
                           85, 190, 240, 210, 4,
                           135, 205, 245, 100);
    }

    RECT rc = { 8, 1, MARKER_W - 6, MARKER_H - 1 };
    uint8_t tr = (highlight == 2) ? 255 : (highlight == 1 ? 255 : 215);
    uint8_t tg = (highlight == 2) ? 140 : (highlight == 1 ? 215 : 240);
    uint8_t tb = (highlight == 2) ? 145 : (highlight == 1 ? 115 : 255);
    draw_gdi_text_into_bgra(buf, MARKER_W, MARKER_H, text, 12, rc, DT_CENTER | DT_VCENTER, tr, tg, tb);

    if (upload_bgra_texture(dev, pTex, MARKER_W, MARKER_H, buf)) {
        wcsncpy(cacheKey->text, text, 47);
        cacheKey->text[47] = L'\0';
        cacheKey->highlight = highlight;
        return 1;
    }
    return 0;
}

/* ---- 3D -> 2D Camera Projection ---- */
typedef struct {
    float v[16];
    float p[16];
} CameraMatrices;

static int read_camera_matrices(CameraMatrices* out) {
    uint32_t pCam = 0;
    if (!read_u32(ADDR_P_CAMERA, &pCam) || !pCam) return 0;
    for (int i = 0; i < 16; i++) {
        if (!read_f32(pCam + 0x0E0u + (uint32_t)i * 4u, &out->v[i])) return 0;
        if (!read_f32(pCam + 0x120u + (uint32_t)i * 4u, &out->p[i])) return 0;
    }
    return 1;
}

static void project_point_to_screen(const CameraMatrices* cam, const float pos[3],
                                    float bbW, float bbH,
                                    float* outX, float* outY, int* outOffscreen, int* outDir) {
    const float* V = cam->v;
    const float* P = cam->p;
    float vx = pos[0] * V[0] + pos[1] * V[4] + pos[2] * V[8]  + V[12];
    float vy = pos[0] * V[1] + pos[1] * V[5] + pos[2] * V[9]  + V[13];
    float vz = pos[0] * V[2] + pos[1] * V[6] + pos[2] * V[10] + V[14];
    float vw = pos[0] * V[3] + pos[1] * V[7] + pos[2] * V[11] + V[15];

    float cx = vx * P[0] + vy * P[4] + vz * P[8]  + vw * P[12];
    float cy = vx * P[1] + vy * P[5] + vz * P[9]  + vw * P[13];
    float cw = vx * P[3] + vy * P[7] + vz * P[11] + vw * P[15];

    float sx = 0.0f, sy = 0.0f;
    int off = 0;
    if (cw > 1.0f) {
        sx = ((cx / cw) * 0.5f + 0.5f) * bbW;
        sy = (0.5f - (cy / cw) * 0.5f) * bbH;
    } else {
        /* Behind camera: project direction in view space to screen border */
        float dx = vx;
        float dy = -vy;
        float len = sqrtf(dx * dx + dy * dy);
        if (len < 1e-3f) { dx = 0.0f; dy = 1.0f; len = 1.0f; }
        sx = bbW * 0.5f + (dx / len) * bbW;
        sy = bbH * 0.5f + (dy / len) * bbH;
        off = 1;
    }

    float minX = 100.0f, maxX = bbW - 100.0f;
    float minY = 50.0f,  maxY = bbH - 50.0f;
    if (maxX < minX) { minX = bbW * 0.5f; maxX = minX; }
    if (maxY < minY) { minY = bbH * 0.5f; maxY = minY; }

    int dir = 0; /* 0=onscreen, 1=left, 2=right, 3=up, 4=down */
    if (sx < minX) { sx = minX; off = 1; dir = 1; }
    else if (sx > maxX) { sx = maxX; off = 1; dir = 2; }
    if (sy < minY) { sy = minY; off = 1; if (!dir) dir = 3; }
    else if (sy > maxY) { sy = maxY; off = 1; if (!dir) dir = 4; }
    if (off && dir == 0) {
        dir = (sx < bbW * 0.5f) ? 1 : 2;
    }

    *outX = sx;
    *outY = sy;
    *outOffscreen = off;
    *outDir = dir;
}

static int project_point_if_visible(const CameraMatrices* cam, const float pos[3],
                                    float bbW, float bbH, float* outX, float* outY) {
    const float* V = cam->v;
    const float* P = cam->p;
    float vx = pos[0] * V[0] + pos[1] * V[4] + pos[2] * V[8]  + V[12];
    float vy = pos[0] * V[1] + pos[1] * V[5] + pos[2] * V[9]  + V[13];
    float vz = pos[0] * V[2] + pos[1] * V[6] + pos[2] * V[10] + V[14];
    float vw = pos[0] * V[3] + pos[1] * V[7] + pos[2] * V[11] + V[15];

    float cx = vx * P[0] + vy * P[4] + vz * P[8]  + vw * P[12];
    float cy = vx * P[1] + vy * P[5] + vz * P[9]  + vw * P[13];
    float cw = vx * P[3] + vy * P[7] + vz * P[11] + vw * P[15];
    if (cw <= 1.0f) return 0;

    float sx = ((cx / cw) * 0.5f + 0.5f) * bbW;
    float sy = (0.5f - (cy / cw) * 0.5f) * bbH;
    if (sx < 40.0f || sx > bbW - 40.0f || sy < 40.0f || sy > bbH - 40.0f) return 0;

    *outX = sx;
    *outY = sy;
    return 1;
}

/* ---- Direct3D9 Drawing & Hooks ---- */
static void draw_quad(IDirect3DDevice9* dev, IDirect3DTexture9* tex, float x, float y, float w, float h) {
    float x0 = x - 0.5f;
    float y0 = y - 0.5f;
    float x1 = x0 + w;
    float y1 = y0 + h;
    HudVertex verts[4] = {
        { x0, y0, 0.0f, 1.0f, 0xFFFFFFFFu, 0.0f, 0.0f },
        { x1, y0, 0.0f, 1.0f, 0xFFFFFFFFu, 1.0f, 0.0f },
        { x0, y1, 0.0f, 1.0f, 0xFFFFFFFFu, 0.0f, 1.0f },
        { x1, y1, 0.0f, 1.0f, 0xFFFFFFFFu, 1.0f, 1.0f },
    };
    IDirect3DDevice9_SetTexture(dev, 0, (IDirect3DBaseTexture9*)tex);
    IDirect3DDevice9_DrawPrimitiveUP(dev, D3DPT_TRIANGLESTRIP, 2, verts, sizeof(HudVertex));
}

static void draw_solid_rect(IDirect3DDevice9* dev, float x, float y, float w, float h, DWORD color) {
    if (w < 1.0f || h < 1.0f) return;
    float x0 = x - 0.5f;
    float y0 = y - 0.5f;
    float x1 = x0 + w;
    float y1 = y0 + h;
    HudVertex verts[4] = {
        { x0, y0, 0.0f, 1.0f, color, 0.0f, 0.0f },
        { x1, y0, 0.0f, 1.0f, color, 0.0f, 0.0f },
        { x0, y1, 0.0f, 1.0f, color, 0.0f, 0.0f },
        { x1, y1, 0.0f, 1.0f, color, 0.0f, 0.0f },
    };
    IDirect3DDevice9_SetTexture(dev, 0, NULL);
    IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_COLOROP, D3DTOP_SELECTARG2);
    IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_ALPHAOP, D3DTOP_SELECTARG2);
    IDirect3DDevice9_DrawPrimitiveUP(dev, D3DPT_TRIANGLESTRIP, 2, verts, sizeof(HudVertex));
}

static void release_d3d_resources(void) {
    if (g_sb) {
        IDirect3DStateBlock9_Release(g_sb);
        g_sb = NULL;
    }
    if (g_tex) {
        IDirect3DTexture9_Release(g_tex);
        g_tex = NULL;
    }
    for (int i = 0; i < MAX_ZONES; i++) {
        if (g_zoneTex[i]) {
            IDirect3DTexture9_Release(g_zoneTex[i]);
            g_zoneTex[i] = NULL;
        }
        ZeroMemory(&g_zoneKey[i], sizeof(g_zoneKey[i]));
    }
    for (int i = 0; i < MAX_BONUSES; i++) {
        if (g_bonusTex[i]) {
            IDirect3DTexture9_Release(g_bonusTex[i]);
            g_bonusTex[i] = NULL;
        }
        ZeroMemory(&g_bonusKey[i], sizeof(g_bonusKey[i]));
    }
    if (g_bossTex) {
        IDirect3DTexture9_Release(g_bossTex);
        g_bossTex = NULL;
    }
    ZeroMemory(&g_bossKey, sizeof(g_bossKey));
    g_lastHudSig[0] = L'\0';
    g_lastAccentKind = -1;
}

static HRESULT WINAPI hkReset(IDirect3DDevice9* dev, D3DPRESENT_PARAMETERS* pParams) {
    release_d3d_resources();
    return g_origReset(dev, pParams);
}

static HRESULT WINAPI hkPresent(IDirect3DDevice9* dev, CONST RECT* pSrc, CONST RECT* pDst,
                                HWND hWnd, CONST RGNDATA* pDirty) {
    if (InterlockedCompareExchange(&g_inPresent, 1, 0) != 0) {
        return g_origPresent(dev, pSrc, pDst, hWnd, pDirty);
    }

    check_config_reload();

    int toggleDown = (GetAsyncKeyState(g_toggleKey) & 0x8000) ? 1 : 0;
    if (toggleDown && !g_prevToggleDown) {
        g_visible = !g_visible;
    }
    g_prevToggleDown = toggleDown;

    int zoneKeyDown = (GetAsyncKeyState(g_zoneMarkerKey) & 0x8000) ? 1 : 0;
    if (zoneKeyDown && !g_prevZoneKeyDown) {
        g_showZoneMarkers = !g_showZoneMarkers;
    }
    g_prevZoneKeyDown = zoneKeyDown;

    int bonusKeyDown = (GetAsyncKeyState(g_bonusMarkerKey) & 0x8000) ? 1 : 0;
    if (bonusKeyDown && !g_prevBonusKeyDown) {
        g_showBonusMarkers = !g_showBonusMarkers;
    }
    g_prevBonusKeyDown = bonusKeyDown;

    LiveFsmEntry fsms[24];
    MercsBossInfo boss;
    int fsmCount = 0;
    if (g_enabled && g_visible) {
        fsmCount = collect_live_fsms(fsms, 24);
    }

    if (g_enabled && g_visible && read_mercs_state(&boss, fsms, fsmCount)) {
        ZonesInfo zi;
        BonusesInfo bi;
        read_zones_info(&zi, &boss, fsms, fsmCount);
        read_bonuses_info(&bi, &zi);

        IDirect3DSurface9* bb = NULL;
        UINT bbW = 0, bbH = 0;
        D3DSURFACE_DESC desc;
        if (SUCCEEDED(IDirect3DDevice9_GetBackBuffer(dev, 0, 0, D3DBACKBUFFER_TYPE_MONO, &bb)) && bb) {
            if (SUCCEEDED(IDirect3DSurface9_GetDesc(bb, &desc))) {
                bbW = desc.Width;
                bbH = desc.Height;
            }
        } else {
            D3DVIEWPORT9 vp;
            if (SUCCEEDED(IDirect3DDevice9_GetViewport(dev, &vp))) {
                bbW = vp.Width;
                bbH = vp.Height;
            }
        }

        if (bbW > 0 && bbH > 0 && ensure_hud_texture(dev, &boss, &zi, &bi)) {
            CameraMatrices cam;
            int hasCam = (g_showZoneMarkers || g_showBonusMarkers || g_showBossMarker) ? read_camera_matrices(&cam) : 0;

            if (!g_sb) {
                IDirect3DDevice9_CreateStateBlock(dev, D3DSBT_ALL, &g_sb);
            }
            if (g_sb && SUCCEEDED(IDirect3DDevice9_BeginScene(dev))) {
                IDirect3DStateBlock9_Capture(g_sb);

                if (bb) {
                    IDirect3DDevice9_SetRenderTarget(dev, 0, bb);
                }
                D3DVIEWPORT9 vp = { 0, 0, bbW, bbH, 0.0f, 1.0f };
                IDirect3DDevice9_SetViewport(dev, &vp);

                IDirect3DDevice9_SetVertexShader(dev, NULL);
                IDirect3DDevice9_SetPixelShader(dev, NULL);
                IDirect3DDevice9_SetFVF(dev, D3DFVF_XYZRHW | D3DFVF_DIFFUSE | D3DFVF_TEX1);

                IDirect3DDevice9_SetRenderState(dev, D3DRS_ALPHABLENDENABLE, TRUE);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_SRCBLEND, D3DBLEND_SRCALPHA);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_DESTBLEND, D3DBLEND_INVSRCALPHA);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_ALPHATESTENABLE, FALSE);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_ZENABLE, D3DZB_FALSE);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_ZWRITEENABLE, FALSE);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_CULLMODE, D3DCULL_NONE);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_LIGHTING, FALSE);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_FOGENABLE, FALSE);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_STENCILENABLE, FALSE);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_SCISSORTESTENABLE, FALSE);
                IDirect3DDevice9_SetRenderState(dev, D3DRS_SRGBWRITEENABLE, FALSE);

                IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_COLOROP, D3DTOP_MODULATE);
                IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_COLORARG1, D3DTA_TEXTURE);
                IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_COLORARG2, D3DTA_DIFFUSE);
                IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_ALPHAOP, D3DTOP_MODULATE);
                IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_ALPHAARG1, D3DTA_TEXTURE);
                IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_ALPHAARG2, D3DTA_DIFFUSE);

                IDirect3DDevice9_SetSamplerState(dev, 0, D3DSAMP_MINFILTER, D3DTEXF_LINEAR);
                IDirect3DDevice9_SetSamplerState(dev, 0, D3DSAMP_MAGFILTER, D3DTEXF_LINEAR);
                IDirect3DDevice9_SetSamplerState(dev, 0, D3DSAMP_ADDRESSU, D3DTADDRESS_CLAMP);
                IDirect3DDevice9_SetSamplerState(dev, 0, D3DSAMP_ADDRESSV, D3DTADDRESS_CLAMP);

                /* 1. Draw 3D spawn zone markers behind main HUD */
                if (g_showZoneMarkers && hasCam && zi.count > 0) {
                    for (int i = 0; i < zi.count; i++) {
                        const SpawnZone* z = &zi.zones[i];
                        if (z->state == ZONE_EXHAUSTED || z->playerInside) continue;
                        if (zi.needMove && i != zi.targetZoneIdx) continue;

                        float pt[3] = {
                            z->pos[0],
                            zi.hasPlayerPos ? (zi.playerPos[1] + 150.0f) : 150.0f,
                            z->pos[2]
                        };
                        float sx = 0.0f, sy = 0.0f;
                        int off = 0, dir = 0;
                        project_point_to_screen(&cam, pt, (float)bbW, (float)bbH, &sx, &sy, &off, &dir);

                        const wchar_t* arrow = L"";
                        if (dir == 1) arrow = L"\u25C0 ";
                        else if (dir == 2) arrow = L"\u25B6 ";
                        else if (dir == 3) arrow = L"\u25B2 ";
                        else if (dir == 4) arrow = L"\u25BC ";

                        int meters = (int)(z->distMeters + 0.5f);
                        int hl = (zi.needMove && i == zi.targetZoneIdx) ? 1 : 0;
                        wchar_t mtxt[48];
                        if (hl) {
                            _snwprintf(mtxt, 47,
                                       g_langPl ? L"%ls! STREFA %d (%dm)" : L"%ls! ZONE %d (%dm)",
                                       arrow, z->zoneId, meters);
                        } else {
                            _snwprintf(mtxt, 47,
                                       g_langPl ? L"%lsSTREFA %d \u2022 %dm" : L"%lsZONE %d \u2022 %dm",
                                       arrow, z->zoneId, meters);
                        }
                        mtxt[47] = L'\0';

                        if (ensure_marker_texture(dev, &g_zoneTex[i], &g_zoneKey[i], mtxt, hl)) {
                            float mw = (float)MARKER_W * g_scale;
                            float mh = (float)MARKER_H * g_scale;
                            draw_quad(dev, g_zoneTex[i], sx - mw * 0.5f, sy - mh * 0.5f, mw, mh);
                        }
                    }
                }

                /* 2. 3D Time Bonus & Combo Time markers (on-screen only) */
                if (g_showBonusMarkers && hasCam && bi.count > 0) {
                    for (int i = 0; i < bi.count; i++) {
                        const BonusPickup* b = &bi.items[i];
                        float yOff = (b->type == BONUS_TIME) ? 130.0f : 90.0f;
                        float pt[3] = { b->pos[0], b->pos[1] + yOff, b->pos[2] };
                        float sx = 0.0f, sy = 0.0f;
                        if (!project_point_if_visible(&cam, pt, (float)bbW, (float)bbH, &sx, &sy)) continue;

                        int meters = (int)(b->distMeters + 0.5f);
                        wchar_t btxt[48];
                        if (b->type == BONUS_TIME) {
                            _snwprintf(btxt, 47, L"+%ds %dm", b->seconds, meters);
                        } else {
                            _snwprintf(btxt, 47, L"COMBO %dm", meters);
                        }
                        btxt[47] = L'\0';

                        int isCombo = (b->type == BONUS_COMBO) ? 1 : 0;
                        if (ensure_bonus_marker_texture(dev, &g_bonusTex[i], &g_bonusKey[i], btxt, isCombo)) {
                            float mw = (float)BONUS_MARKER_W * g_scale;
                            float mh = (float)BONUS_MARKER_H * g_scale;
                            draw_quad(dev, g_bonusTex[i], sx - mw * 0.5f, sy - mh * 0.5f, mw, mh);
                        }
                    }
                }

                /* 3. Optional 3D Boss marker */
                if (g_showBossMarker && hasCam && boss.hasBossPos) {
                    float bpt[3] = { boss.bossPos[0], boss.bossPos[1] + 210.0f, boss.bossPos[2] };
                    float sx = 0.0f, sy = 0.0f;
                    int off = 0, dir = 0;
                    project_point_to_screen(&cam, bpt, (float)bbW, (float)bbH, &sx, &sy, &off, &dir);
                    wchar_t btxt[48];
                    _snwprintf(btxt, 47, L"BOSS: %ls",
                               boss.bossName[0] ? boss.bossName : (g_langPl ? L"CEL" : L"TARGET"));
                    btxt[47] = L'\0';
                    if (ensure_marker_texture(dev, &g_bossTex, &g_bossKey, btxt, 2)) {
                        float mw = (float)MARKER_W * g_scale;
                        float mh = (float)MARKER_H * g_scale;
                        draw_quad(dev, g_bossTex, sx - mw * 0.5f, sy - mh * 0.5f, mw, mh);
                    }
                }

                /* 3. Draw main HUD card */
                float w = (float)HUD_W * g_scale;
                float h = (float)HUD_H * g_scale;
                float x = 0.0f, y = 0.0f;

                switch (g_anchor) {
                case ANCHOR_TOP_LEFT:
                    x = (float)g_offsetX;
                    y = (float)g_offsetY;
                    break;
                case ANCHOR_TOP_CENTER:
                    x = ((float)bbW - w) * 0.5f + (float)g_offsetX;
                    y = (float)g_offsetY;
                    break;
                case ANCHOR_BOTTOM_LEFT:
                    x = (float)g_offsetX;
                    y = (float)bbH - h - (float)g_offsetY;
                    break;
                case ANCHOR_BOTTOM_RIGHT:
                    x = (float)bbW - w - (float)g_offsetX;
                    y = (float)bbH - h - (float)g_offsetY;
                    break;
                case ANCHOR_TOP_RIGHT:
                default:
                    x = (float)bbW - w - (float)g_offsetX;
                    y = (float)g_offsetY;
                    break;
                }

                draw_quad(dev, g_tex, x, y, w, h);

                /* 4. Subtle GPU-rendered combo decay bar along bottom edge */
                if (g_showComboBar && boss.comboCount > 0 && boss.comboTimer > 0.0f) {
                    float maxT = (boss.comboMaxTimer > boss.comboTimer) ? boss.comboMaxTimer : boss.comboTimer;
                    float ratio = (maxT > 0.0f) ? (boss.comboTimer / maxT) : 0.0f;
                    if (ratio < 0.0f) ratio = 0.0f;
                    if (ratio > 1.0f) ratio = 1.0f;

                    float barX = x + 9.0f * g_scale;
                    float barY = y + 41.0f * g_scale;
                    float barW = (float)(HUD_W - 17) * g_scale;
                    float barH = 4.0f * g_scale;

                    DWORD barColor;
                    if (ratio > 0.50f) {
                        barColor = 0xE046DC9Bu; /* subtle emerald */
                    } else if (ratio > 0.25f) {
                        barColor = 0xEBFFBE3Cu; /* warm amber */
                    } else {
                        barColor = ((GetTickCount() / 120u) & 1u) ? 0xFAFF4141u : 0xD2FF8250u; /* pulsing red */
                    }

                    draw_solid_rect(dev, barX, barY, barW, barH, 0x90181D26u);
                    if (barW * ratio >= 1.0f) {
                        draw_solid_rect(dev, barX, barY, barW * ratio, barH, barColor);
                    }
                }

                IDirect3DStateBlock9_Apply(g_sb);
                IDirect3DDevice9_EndScene(dev);
            }
        }

        if (bb) {
            IDirect3DSurface9_Release(bb);
            bb = NULL;
        }
    } else if (g_enabled && g_visible) {
        g_prevKills = -1;
        g_prevTimer = -1.0f;
        g_meleeKills = 0;
    }

    InterlockedExchange(&g_inPresent, 0);
    return g_origPresent(dev, pSrc, pDst, hWnd, pDirty);
}

static int try_hook_device(void) {
    uint32_t pRen = 0, pDev = 0, pVtbl = 0;
    if (!read_u32(ADDR_P_RENDER, &pRen) || !pRen) return 0;
    if (!read_u32(pRen + OFF_RENDER_TO_DEV, &pDev) || !pDev) return 0;
    if (!read_u32(pDev, &pVtbl) || !pVtbl) return 0;
    if (!is_readable(pVtbl, 48 * sizeof(void*))) return 0;
    if (pVtbl == g_hookedVtbl) return 1;

    void** vtbl = (void**)pVtbl;
    if (vtbl[VTABLE_IDX_RESET] == (void*)hkReset &&
        vtbl[VTABLE_IDX_PRESENT] == (void*)hkPresent) {
        g_hookedVtbl = pVtbl;
        return 1;
    }

    DWORD oldProt = 0;
    if (!VirtualProtect(&vtbl[VTABLE_IDX_RESET], sizeof(void*) * 2, PAGE_READWRITE, &oldProt)) {
        log_msg("VirtualProtect failed on vtbl=0x%08X (err=%lu)", pVtbl, GetLastError());
        return 0;
    }

    if (vtbl[VTABLE_IDX_RESET] != (void*)hkReset) {
        g_origReset = (PFN_Reset)vtbl[VTABLE_IDX_RESET];
        vtbl[VTABLE_IDX_RESET] = (void*)hkReset;
    }
    if (vtbl[VTABLE_IDX_PRESENT] != (void*)hkPresent) {
        g_origPresent = (PFN_Present)vtbl[VTABLE_IDX_PRESENT];
        vtbl[VTABLE_IDX_PRESENT] = (void*)hkPresent;
    }

    DWORD dummy = 0;
    VirtualProtect(&vtbl[VTABLE_IDX_RESET], sizeof(void*) * 2, oldProt, &dummy);
    g_hookedVtbl = pVtbl;

    log_msg("Hooked IDirect3DDevice9=0x%08X vtbl=0x%08X (Reset=0x%p, Present=0x%p)",
            pDev, pVtbl, (void*)g_origReset, (void*)g_origPresent);
    return 1;
}

static DWORD WINAPI worker_thread(LPVOID unused) {
    (void)unused;
    log_msg("Worker started (v2); waiting for Steam unpack...");

    HMODULE ntdll = GetModuleHandleA("ntdll.dll");
    void* rtlEnter = ntdll ? (void*)GetProcAddress(ntdll, "RtlEnterCriticalSection") : NULL;
    DWORD t0 = GetTickCount();

    while (GetTickCount() - t0 < 60000u) {
        uint32_t iatVal = 0;
        if (rtlEnter && read_u32(ADDR_IAT_ENTER_CS, &iatVal) && iatVal == (uint32_t)(uintptr_t)rtlEnter) {
            break;
        }
        Sleep(50);
    }

    log_msg("Unpack check finished after %lu ms; polling D3D9 device...", GetTickCount() - t0);

    int hooked = 0;
    for (;;) {
        if (try_hook_device()) {
            hooked = 1;
        }
        Sleep(hooked ? 1000 : 250);
    }
    return 0;
}

BOOL WINAPI DllMain(HMODULE hInst, DWORD reason, LPVOID reserved) {
    (void)reserved;
    if (reason == DLL_PROCESS_ATTACH) {
        g_hModule = hInst;
        DisableThreadLibraryCalls(hInst);

        DWORD len = GetModuleFileNameA(hInst, g_dllDir, MAX_PATH);
        while (len > 0 && g_dllDir[len - 1] != '\\' && g_dllDir[len - 1] != '/') {
            len--;
        }
        g_dllDir[len] = '\0';

        char debugDir[MAX_PATH];
        _snprintf(debugDir, MAX_PATH - 1, "%sdebug", g_dllDir);
        debugDir[MAX_PATH - 1] = '\0';
        CreateDirectoryA(debugDir, NULL);

        _snprintf(g_logPath, MAX_PATH - 1, "%s\\MercsKillCounter.log", debugDir);
        g_logPath[MAX_PATH - 1] = '\0';

        _snprintf(g_iniPath, MAX_PATH - 1, "%sMercsKillCounter.ini", g_dllDir);
        g_iniPath[MAX_PATH - 1] = '\0';

        load_config();
        log_msg("MercsKillCounter v3 loaded (Enabled=%d Anchor=%d Offset=(%d,%d) Scale=%.2f ToggleKey=%d ZoneMarkers=%d ZoneKey=%d BonusMarkers=%d BonusKey=%d ComboBar=%d BossMarker=%d)",
                g_enabled, g_anchor, g_offsetX, g_offsetY, g_scale, g_toggleKey,
                g_showZoneMarkers, g_zoneMarkerKey, g_showBonusMarkers, g_bonusMarkerKey,
                g_showComboBar, g_showBossMarker);

        HANDLE th = CreateThread(NULL, 0, worker_thread, NULL, 0, NULL);
        if (th) CloseHandle(th);
    }
    return TRUE;
}
