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

/* ============================================================================
 * RE5 Steam Gold Edition (1.0.0.129, PE timestamp 0x63E9CE00) memory map
 * ============================================================================ */
#define ADDR_IAT_ENTER_CS     0x00F4A0F8u
#define ADDR_P_MAIN           0x012340A4u
#define OFF_MAIN_TO_MERC      0x1042Cu
#define MERC_VTABLE           0x010413BCu
#define OFF_MERC_MODE         0x0058u

#define ADDR_P_RENDER         0x012345D4u
#define OFF_RENDER_TO_DEV     0x0034u
#define VTABLE_IDX_RESET      16
#define VTABLE_IDX_PRESENT    17

#define ADDR_MAG_CAP_TABLE    0x011C06A0u
#define MAG_CAP_STRIDE        0x7Au

/* Hook 1: uIdStartUp22::move vtable slot (Solo Mercenaries char select) */
#define ADDR_STARTUP22_VMT    0x00FA9D1Cu
#define EXP_STARTUP22_MOVE    0x00A48260u

/* Hook 2: Stock loadout preview tap (right after United DLC 0x00A42C81) */
#define ADDR_PREVIEW_SITE     0x00A42C96u
#define PREVIEW_PATCH_LEN     9

/* Hook 3: Loadout resolver hook (right after United DLC 0x00C9300E, before QOL 0x00C930A3) */
#define ADDR_RESOLVE_SITE     0x00C93015u
#define RESOLVE_PATCH_LEN     11

/* ============================================================================
 * Constants & UI layout
 * ============================================================================ */
#define MAX_PRESETS           9   /* 0 = Domyślny (stock), 1..8 = Własny 1..8 */
#define NUM_SLOTS             9   /* 3x3 RE5 inventory grid */
#define NUM_TOTAL_SLOTS       12  /* 9 grid + knife/unused/special */

#define UI_W                  900
#define UI_H                  580

#define ICON_W                64
#define ICON_H                64

enum {
    VIEW_PRESETS = 0,
    VIEW_EDITOR  = 1,
    VIEW_PICKER  = 2,
    VIEW_OPTIONS = 3
};

#define OPT_COUNT             14

typedef struct {
    int enabled;
    int showBossInfo;
    int showZoneInfo;
    int showZoneMarkers;
    int showBonusInfo;
    int showBonusMarkers;
    int showComboBar;
    int showMeleeInfo;
    int showEstScore;
    int showBossMarker;
    int offsetX;
    int offsetY;
    int scalePct;
    int langPl; /* 0 = EN (default), 1 = PL */
} HudOptions;

enum {
    DECISION_NONE    = 0,
    DECISION_CONFIRM = 1,
    DECISION_CANCEL  = 2
};

enum {
    UPG_BASE  = 0,
    UPG_MERCS = 1,
    UPG_MAX   = 2
};

enum {
    CAT_EMPTY    = 0,
    CAT_HANDGUN  = 1,
    CAT_SHOTGUN  = 2,
    CAT_SMG      = 3,
    CAT_RIFLE    = 4,
    CAT_MAGNUM   = 5,
    CAT_SPECIAL  = 6,
    CAT_THROW    = 7,
    CAT_AMMO     = 8,
    CAT_HEAL     = 9,
    CAT_COUNT    = 10
};

/* ============================================================================
 * Exact RE5 structs
 * ============================================================================ */
typedef struct {
    uint32_t itemId;    /* +0x00 */
    int32_t  qty;       /* +0x04 (-1 = default / full mag) */
    int32_t  unk0;      /* +0x08 (-1) */
    int32_t  unk1;      /* +0x0C (-1) */
    int32_t  unk2;      /* +0x10 (-1) */
    uint32_t slotNo;    /* +0x14 (0..8 grid, 9..11 knife/special) */
    uint32_t equipType; /* +0x18 (1 = initially equipped) */
    uint32_t upg1;      /* +0x1C: b0=LvPower, b1=LvFire, b2=LvReload, b3=LvBulletMax */
    uint32_t upg2;      /* +0x20: b0=LvBlur, b1=LvCrit, b2=LvThrough, b3=LvRange */
    uint32_t upg3;      /* +0x24: b0=LvScope */
    uint32_t pad;       /* +0x28 (0) */
} ItemSlotEntry;        /* sizeof == 0x2C (44 bytes) */

typedef char assert_slot_size[(sizeof(ItemSlotEntry) == 0x2C) ? 1 : -1];

typedef struct {
    ItemSlotEntry *slots; /* +0x00 */
    uint32_t      *order; /* +0x04 (NULL = use slot.slotNo directly) */
    uint32_t       count; /* +0x08 (12) */
} MercsLoadoutDesc;

typedef struct {
    uint32_t itemId;
    int32_t  qty;       /* -1 = auto/full mag, >0 = explicit stack count */
    uint8_t  upgTier;   /* UPG_BASE / UPG_MERCS / UPG_MAX */
} PresetSlot;

typedef struct {
    wchar_t    name[40];
    PresetSlot slots[NUM_SLOTS];
} LoadoutPreset;

typedef struct {
    uint32_t       id;
    uint8_t        cat;
    uint8_t        isWeapon;     /* 1 = firearm/melee (can be initially equipped) */
    uint8_t        hasUpgrades;  /* 1 = supports Bazowy/Mercs/MAX */
    uint8_t        maxCapLv;     /* max safe index into 0x011C06A0 */
    int16_t        defQty;       /* -1 = full mag / non-stackable */
    int16_t        minQty;
    int16_t        maxQty;
    int16_t        stepQty;
    uint32_t       mercsUpg1;
    uint32_t       mercsUpg2;
    uint32_t       maxUpg1;
    uint32_t       maxUpg2;
    const wchar_t *name;
    const wchar_t *shortName;
} ItemDef;

typedef struct {
    float x, y, z, rhw;
    DWORD color;
    float u, v;
} UiVertex;

/* XInput structs (loaded dynamically — zero static import!) */
typedef struct {
    WORD  wButtons;
    BYTE  bLeftTrigger;
    BYTE  bRightTrigger;
    SHORT sThumbLX;
    SHORT sThumbLY;
    SHORT sThumbRX;
    SHORT sThumbRY;
} MY_XINPUT_GAMEPAD;

typedef struct {
    DWORD             dwPacketNumber;
    MY_XINPUT_GAMEPAD Gamepad;
} MY_XINPUT_STATE;

typedef DWORD (WINAPI *PFN_XInputGetState)(DWORD, MY_XINPUT_STATE*);
typedef void (__attribute__((thiscall)) *PFN_StartUp22Move)(void *self);
typedef HRESULT (WINAPI *PFN_Reset)(IDirect3DDevice9*, D3DPRESENT_PARAMETERS*);
typedef HRESULT (WINAPI *PFN_Present)(IDirect3DDevice9*, CONST RECT*, CONST RECT*, HWND, CONST RGNDATA*);

#define XI_DPAD_UP        0x0001u
#define XI_DPAD_DOWN      0x0002u
#define XI_DPAD_LEFT      0x0004u
#define XI_DPAD_RIGHT     0x0008u
#define XI_START          0x0010u
#define XI_BACK           0x0020u
#define XI_LEFT_SHOULDER  0x0100u
#define XI_RIGHT_SHOULDER 0x0200u
#define XI_A              0x1000u
#define XI_B              0x2000u
#define XI_X              0x4000u
#define XI_Y              0x8000u

/* ============================================================================
 * Item catalog (verified RE5 Gold Edition IDs & capacity limits)
 * Official English names (default) + Polish helper
 * ============================================================================ */
static const wchar_t *g_catNamesEn[CAT_COUNT] = {
    L"Empty",
    L"Handguns",
    L"Shotguns",
    L"Machine Guns",
    L"Rifles",
    L"Magnums",
    L"Special",
    L"Grenades/Mines",
    L"Ammo",
    L"Healing"
};

static const wchar_t *g_catNamesPl[CAT_COUNT] = {
    L"Pusty",
    L"Pistolety",
    L"Strzelby",
    L"SMG",
    L"Karabiny",
    L"Magnum",
    L"Specjalne",
    L"Granaty/Miny",
    L"Amunicja",
    L"Leczenie"
};

static const ItemDef g_items[] = {
    /* Empty */
    { 0x0000, CAT_EMPTY,   0, 0,  0,  0,  0,   0,  0, 0,          0,          0,          0,          L"(Empty Slot)",             L"—" },

    /* Handguns */
    { 0x0102, CAT_HANDGUN, 1, 1, 11, -1, -1,  -1,  0, 0x0A000005, 0x00000200, 0x0B030005, 0x00000300, L"M92F",                     L"M92F" },
    { 0x0110, CAT_HANDGUN, 1, 1,  7, -1, -1,  -1,  0, 0x06000007, 0x00010000, 0x07040007, 0x00020000, L"H&K P8",                   L"H&K P8" },
    { 0x0111, CAT_HANDGUN, 1, 1,  5, -1, -1,  -1,  0, 0x05000008, 0x00000000, 0x0501000D, 0x00000000, L"SIG P226",                 L"SIG P226" },
    { 0x011E, CAT_HANDGUN, 1, 1,  9, -1, -1,  -1,  0, 0x0902000B, 0x00000000, 0x0902000B, 0x00000000, L"M93R",                     L"M93R" },
    { 0x011F, CAT_HANDGUN, 1, 0,  0, -1, -1,  -1,  0, 0,          0,          0,          0,          L"Px4",                      L"Px4" },
    { 0x0129, CAT_HANDGUN, 1, 0,  0, -1, -1,  -1,  0, 0,          0,          0,          0,          L"Samurai Edge (Wesker)",    L"Samurai Edge" },
    { 0x0112, CAT_HANDGUN, 1, 0,  0, -1, -1,  -1,  0, 0,          0,          0,          0,          L"Samurai Edge (Barry)",     L"Barry Custom" },

    /* Shotguns */
    { 0x0104, CAT_SHOTGUN, 1, 1, 11, -1, -1,  -1,  0, 0x0B030006, 0x00000100, 0x0B030006, 0x00000100, L"Ithaca M37",               L"Ithaca M37" },
    { 0x0116, CAT_SHOTGUN, 1, 1,  5, -1, -1,  -1,  0, 0x05000008, 0x00000000, 0x05000008, 0x00000000, L"M3",                       L"M3" },
    { 0x0117, CAT_SHOTGUN, 1, 1,  9, -1, -1,  -1,  0, 0x05020004, 0x02000000, 0x09020004, 0x02000000, L"Jail Breaker",             L"Jail Breaker" },
    { 0x0119, CAT_SHOTGUN, 1, 1,  6, -1, -1,  -1,  0, 0x0200000A, 0x02000000, 0x06010006, 0x02000000, L"Hydra",                    L"Hydra" },

    /* Machine Guns */
    { 0x0103, CAT_SMG,     1, 1, 11, -1, -1,  -1,  0, 0x0B000003, 0x00000200, 0x0B000003, 0x00000200, L"VZ61",                     L"VZ61" },
    { 0x0113, CAT_SMG,     1, 1,  9, -1, -1,  -1,  0, 0x09030005, 0x00020000, 0x09030005, 0x00020000, L"H&K MP5",                  L"H&K MP5" },
    { 0x011D, CAT_SMG,     1, 1,  4, -1, -1,  -1,  0, 0x0400000B, 0x00000000, 0x0401000C, 0x00000000, L"AK-74",                    L"AK-74" },
    { 0x0109, CAT_SMG,     1, 1,  7, -1, -1,  -1,  0, 0x05000008, 0x00000000, 0x07050009, 0x00000000, L"SIG 556",                  L"SIG 556" },

    /* Rifles */
    { 0x0105, CAT_RIFLE,   1, 1, 11, -1, -1,  -1,  0, 0x0700000D, 0x00000000, 0x0B00000D, 0x00000000, L"S75",                      L"S75" },
    { 0x0120, CAT_RIFLE,   1, 1,  7, -1, -1,  -1,  0, 0x04030009, 0x00000000, 0x07030009, 0x00000000, L"Dragunov SVD",             L"Dragunov" },
    { 0x011C, CAT_RIFLE,   1, 1,  5, -1, -1,  -1,  0, 0x03050007, 0x00000000, 0x05040007, 0x00000000, L"H&K PSG-1",                L"PSG-1" },

    /* Magnums */
    { 0x010B, CAT_MAGNUM,  1, 1,  6, -1, -1,  -1,  0, 0x06000003, 0x00010000, 0x06030006, 0x00010000, L"S&W M29",                  L"S&W M29" },
    { 0x011A, CAT_MAGNUM,  1, 1,  3, -1, -1,  -1,  0, 0x03020004, 0x00010000, 0x03020004, 0x00010000, L"L.Hawk",                   L"L.Hawk" },
    { 0x011B, CAT_MAGNUM,  1, 1,  1, -1, -1,  -1,  0, 0x0100000B, 0x00010000, 0x0100000B, 0x00010000, L"S&W M500",                 L"S&W M500" },

    /* Special */
    { 0x0115, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Gatling Gun",              L"Gatling Gun" },
    { 0x010F, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Longbow",                  L"Longbow" },
    { 0x0122, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Stun Rod",                 L"Stun Rod" },
    { 0x0121, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Flamethrower",             L"Flamethrower" },
    { 0x010D, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Rocket Launcher",          L"Rocket Launch." },
    { 0x0138, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Infinite Rocket Launcher", L"Inf. Rocket" },
    { 0x0125, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"GL (Explosive)",           L"GL Explosive" },
    { 0x0126, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"GL (Acid)",                L"GL Acid" },
    { 0x0127, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"GL (Nitrogen)",            L"GL Nitrogen" },
    { 0x0139, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"GL (Flame)",               L"GL Flame" },
    { 0x013A, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"GL (Flash)",               L"GL Flash" },
    { 0x013B, CAT_SPECIAL, 1, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"GL (Electric)",            L"GL Electric" },

    /* Grenades & Mines */
    { 0x0106, CAT_THROW,   0, 0,  0,  5,  1,  10,  1, 0, 0, 0, 0, L"Hand Grenade",             L"Hand Gren." },
    { 0x0107, CAT_THROW,   0, 0,  0,  5,  1,  10,  1, 0, 0, 0, 0, L"Incendiary Grenade",       L"Incend. Gren." },
    { 0x0108, CAT_THROW,   0, 0,  0,  5,  1,  10,  1, 0, 0, 0, 0, L"Flash Grenade",            L"Flash Gren." },
    { 0x010A, CAT_THROW,   0, 0,  0,  5,  1,  10,  1, 0, 0, 0, 0, L"Proximity Bomb",           L"Prox. Bomb" },

    /* Ammo */
    { 0x0201, CAT_AMMO,    0, 0,  0,  50, 10, 300, 10, 0, 0, 0, 0, L"Handgun Ammo",            L"HG Ammo" },
    { 0x0202, CAT_AMMO,    0, 0,  0, 150, 25, 500, 25, 0, 0, 0, 0, L"Machine Gun Ammo",        L"MG Ammo" },
    { 0x0203, CAT_AMMO,    0, 0,  0,  30,  5, 150,  5, 0, 0, 0, 0, L"Shotgun Shells",          L"SG Shells" },
    { 0x0204, CAT_AMMO,    0, 0,  0,  30,  5, 150,  5, 0, 0, 0, 0, L"Rifle Ammo",              L"Rifle Ammo" },
    { 0x0209, CAT_AMMO,    0, 0,  0,  12,  6,  60,  6, 0, 0, 0, 0, L"Magnum Ammo",             L"Magnum Ammo" },
    { 0x0206, CAT_AMMO,    0, 0,  0,  12,  6,  60,  6, 0, 0, 0, 0, L"GL: Explosive Rounds",    L"GL Expl." },
    { 0x0207, CAT_AMMO,    0, 0,  0,  12,  6,  60,  6, 0, 0, 0, 0, L"GL: Acid Rounds",         L"GL Acid" },
    { 0x0208, CAT_AMMO,    0, 0,  0,  12,  6,  60,  6, 0, 0, 0, 0, L"GL: Nitrogen Rounds",     L"GL Nitro." },
    { 0x020E, CAT_AMMO,    0, 0,  0,  12,  6,  60,  6, 0, 0, 0, 0, L"GL: Flame Rounds",        L"GL Flame" },
    { 0x020F, CAT_AMMO,    0, 0,  0,  12,  6,  60,  6, 0, 0, 0, 0, L"GL: Flash Rounds",        L"GL Flash" },
    { 0x0210, CAT_AMMO,    0, 0,  0,  12,  6,  60,  6, 0, 0, 0, 0, L"GL: Electric Rounds",     L"GL Electr." },

    /* Healing & Eggs */
    { 0x0304, CAT_HEAL,    0, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"First Aid Spray",          L"F.A. Spray" },
    { 0x0301, CAT_HEAL,    0, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Green Herb",               L"Herb (G)" },
    { 0x0302, CAT_HEAL,    0, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Red Herb",                 L"Herb (R)" },
    { 0x0307, CAT_HEAL,    0, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Herb Mix (G+G)",           L"Mix (G+G)" },
    { 0x0309, CAT_HEAL,    0, 0,  0, -1, -1,  -1,  0, 0, 0, 0, 0, L"Herb Mix (G+R)",           L"Mix (G+R)" },
    { 0x013C, CAT_HEAL,    0, 0,  0,  1,  1,   5,  1, 0, 0, 0, 0, L"White Egg",                L"Egg (W)" },
    { 0x013D, CAT_HEAL,    0, 0,  0,  1,  1,   5,  1, 0, 0, 0, 0, L"Brown Egg",                L"Egg (B)" },
    { 0x013E, CAT_HEAL,    0, 0,  0,  1,  1,   5,  1, 0, 0, 0, 0, L"Gold Egg",                 L"Egg (G)" },
    { 0x0136, CAT_HEAL,    0, 0,  0,  1,  1,   5,  1, 0, 0, 0, 0, L"Rotten Egg",               L"Egg (Rot.)" }
};

#define ITEM_COUNT ((int)(sizeof(g_items) / sizeof(g_items[0])))

/* ============================================================================
 * Globals
 * ============================================================================ */
static HMODULE g_hModule = NULL;
static char g_dllDir[MAX_PATH];
static char g_logPath[MAX_PATH];
static char g_iniPath[MAX_PATH];
static char g_hudIniPath[MAX_PATH];
static char g_iconsPath[MAX_PATH];
static CRITICAL_SECTION g_lock;

static volatile LONG g_inPresent = 0;
static volatile LONG g_menuOpen = 0;
static volatile LONG g_menuDecision = DECISION_NONE;
static volatile LONG g_activePresetIdx = 0;
static volatile LONG g_uiDirty = 1;
static volatile LONG g_reopenCooldown = 0;
static volatile LONG g_inputLockout = 0;
static void *g_menuOwnerSelf = NULL;

/* UI state */
static int g_view = VIEW_PRESETS;
static int g_standaloneOptions = 0;
static int g_presetCursor = 0;     /* 0..8 */
static int g_editPresetIdx = 1;    /* 1..8 */
static int g_slotCursor = 0;       /* 0..8 */
static int g_pickerCat = CAT_HANDGUN;
static int g_pickerItemIdx = 0;    /* index within category */
static int g_optCursor = 0;        /* 0..OPT_COUNT-1 */
static int g_prevF7Down = 0;
static wchar_t g_statusMsg[80];
static DWORD g_statusUntil = 0;

/* HUD Options (synced with MercsKillCounter.ini) */
static HudOptions g_hudOpt = { 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 145, 246, 100, 0 };

/* Real RE5 Icon Bank (loaded from MercsLoadout_icons.bin) */
static uint32_t  g_iconCount = 0;
static uint32_t *g_iconIds = NULL;
static uint8_t  *g_iconPixels = NULL;

/* Presets & stock preview */
static LoadoutPreset g_presets[MAX_PRESETS];
static volatile LONG g_hasStockPreview = 0;
static ItemSlotEntry g_stockPreviewSlots[NUM_TOTAL_SLOTS];

/* Custom loadout buffer returned by OnResolveLoadout */
static ItemSlotEntry g_customSlots[NUM_TOTAL_SLOTS];
static MercsLoadoutDesc g_customDesc;

/* Hook originals & stubs */
static uint32_t g_hookedVtbl = 0;
static PFN_StartUp22Move g_origStartUp22Move = NULL;
static PFN_Reset g_origReset = NULL;
static PFN_Present g_origPresent = NULL;
static void *g_stubPreview = NULL;
static void *g_stubResolve = NULL;
static int g_hooksInstalled = 0;

/* XInput dynamic loader */
static PFN_XInputGetState g_pXInputGetState = NULL;
static int g_xinputTried = 0;

/* Input edge/repeat tracking */
static uint8_t g_prevKeys[256];
static DWORD g_keyRepeatAt[256];
static WORD g_prevPadBtns = 0;
static DWORD g_padRepeatAt = 0;
static HWND g_gameHwnd = NULL;

/* D3D9 / GDI rendering resources */
static IDirect3DDevice9 *g_curDev = NULL;
static IDirect3DTexture9 *g_uiTex = NULL;
static IDirect3DStateBlock9 *g_sb = NULL;
static uint8_t *g_uiBuf = NULL;
static uint8_t *g_textMaskBuf = NULL;
static HDC g_textDc = NULL;
static HBITMAP g_textBmp = NULL;
static HGDIOBJ g_textOldBmp = NULL;
static HFONT g_fontTitle = NULL;
static HFONT g_fontHdr = NULL;
static HFONT g_fontBody = NULL;
static HFONT g_fontSmall = NULL;
static HFONT g_fontTiny = NULL;

/* ============================================================================
 * Logging & memory helpers
 * ============================================================================ */
static void log_msg(const char *fmt, ...) {
    if (!g_logPath[0]) return;
    FILE *f = fopen(g_logPath, "a");
    if (!f) return;
    SYSTEMTIME st;
    GetLocalTime(&st);
    fprintf(f, "[%02u:%02u:%02u.%03u] ", st.wHour, st.wMinute, st.wSecond, st.wMilliseconds);
    va_list ap;
    va_start(ap, fmt);
    vfprintf(f, fmt, ap);
    va_end(ap);
    fputc('\n', f);
    fclose(f);
}

static int is_readable(const void *ptr, size_t len) {
    if (!ptr || len == 0) return 0;
    MEMORY_BASIC_INFORMATION mbi;
    uintptr_t cur = (uintptr_t)ptr;
    uintptr_t end = cur + len;
    if (end < cur) return 0;
    while (cur < end) {
        if (!VirtualQuery((LPCVOID)cur, &mbi, sizeof(mbi))) return 0;
        if (mbi.State != MEM_COMMIT) return 0;
        if ((mbi.Protect & (PAGE_NOACCESS | PAGE_GUARD)) != 0) return 0;
        uintptr_t regEnd = (uintptr_t)mbi.BaseAddress + mbi.RegionSize;
        if (regEnd <= cur) return 0;
        cur = regEnd;
    }
    return 1;
}

static int read_u32_safe(uintptr_t addr, uint32_t *out) {
    if (!is_readable((const void *)addr, 4)) return 0;
    *out = *(const uint32_t *)addr;
    return 1;
}

static void set_status(const wchar_t *msg) {
    wcsncpy(g_statusMsg, msg, 79);
    g_statusMsg[79] = L'\0';
    g_statusUntil = GetTickCount() + 2600u;
    g_uiDirty = 1;
}

static const ItemDef *find_item(uint32_t id) {
    for (int i = 0; i < ITEM_COUNT; i++) {
        if (g_items[i].id == id) return &g_items[i];
    }
    return NULL;
}

static int get_cat_items(int cat, const ItemDef **out, int maxOut) {
    int n = 0;
    for (int i = 0; i < ITEM_COUNT && n < maxOut; i++) {
        if (g_items[i].cat == cat) out[n++] = &g_items[i];
    }
    return n;
}

static const wchar_t *cat_name(int cat) {
    if (cat < 0 || cat >= CAT_COUNT) return L"";
    return g_hudOpt.langPl ? g_catNamesPl[cat] : g_catNamesEn[cat];
}

static void get_item_display_name(uint32_t id, wchar_t *out, size_t maxLen, int shortMode) {
    const ItemDef *d = find_item(id);
    if (d) {
        wcsncpy(out, shortMode ? d->shortName : d->name, maxLen - 1);
    } else if (id == 0) {
        wcsncpy(out, shortMode ? L"\u2014" : (g_hudOpt.langPl ? L"(Pusty slot)" : L"(Empty Slot)"), maxLen - 1);
    } else {
        _snwprintf(out, maxLen - 1, L"Item 0x%04X", (unsigned)id);
    }
    out[maxLen - 1] = L'\0';
}

static const wchar_t *upg_tier_label(uint8_t tier) {
    switch (tier) {
    case UPG_BASE:  return g_hudOpt.langPl ? L"Bazowy" : L"Base";
    case UPG_MERCS: return L"Mercs";
    case UPG_MAX:   return L"MAX";
    default:        return L"Mercs";
    }
}

static uint32_t clamp_cap_lv(uint32_t weaponId, uint32_t upg1, uint8_t staticMaxLv) {
    uint32_t lv = (upg1 >> 24) & 0xFFu;
    if (lv > staticMaxLv) lv = staticMaxLv;
    uint32_t idxBase = (weaponId & 0xFFu) * MAG_CAP_STRIDE;
    while (lv > 0) {
        uint32_t cap = 0;
        uintptr_t addr = ADDR_MAG_CAP_TABLE + (idxBase + lv) * 4u;
        if (read_u32_safe(addr, &cap) && cap > 0) break;
        lv--;
    }
    return (upg1 & 0x00FFFFFFu) | (lv << 24);
}

static void compute_weapon_upgrades(const ItemDef *def, uint8_t tier, uint32_t *outU1, uint32_t *outU2) {
    if (!def || !def->hasUpgrades || tier == UPG_BASE) {
        *outU1 = 0;
        *outU2 = 0;
        return;
    }
    uint32_t u1 = (tier == UPG_MAX) ? def->maxUpg1 : def->mercsUpg1;
    uint32_t u2 = (tier == UPG_MAX) ? def->maxUpg2 : def->mercsUpg2;
    u1 = clamp_cap_lv(def->id, u1, def->maxCapLv);
    *outU1 = u1;
    *outU2 = u2;
}

static uint32_t get_weapon_mag_cap(uint32_t weaponId, uint8_t tier) {
    const ItemDef *def = find_item(weaponId);
    if (!def || !def->isWeapon) return 0;
    uint32_t u1 = 0, u2 = 0;
    compute_weapon_upgrades(def, tier, &u1, &u2);
    uint32_t lv = (u1 >> 24) & 0xFFu;
    uint32_t cap = 0;
    uintptr_t addr = ADDR_MAG_CAP_TABLE + ((weaponId & 0xFFu) * MAG_CAP_STRIDE + lv) * 4u;
    read_u32_safe(addr, &cap);
    return cap;
}

/* ============================================================================
 * Preset defaults & INI persistence
 * ============================================================================ */
static void init_default_presets(void) {
    ZeroMemory(g_presets, sizeof(g_presets));
    wcsncpy(g_presets[0].name, L"Default (Standard)", 39);

    for (int i = 1; i < MAX_PRESETS; i++) {
        _snwprintf(g_presets[i].name, 39, L"Custom %d", i);
        g_presets[i].name[39] = L'\0';
    }

    /* Pre-seed Custom 1 with a ready-to-use training preset */
    wcsncpy(g_presets[1].name, L"Custom 1 (Training)", 39);
    g_presets[1].slots[0] = (PresetSlot){ 0x0201,  50, UPG_BASE };  /* Pistol ammo */
    g_presets[1].slots[1] = (PresetSlot){ 0x0108,   5, UPG_BASE };  /* Flash Grenade */
    g_presets[1].slots[2] = (PresetSlot){ 0x0203,  30, UPG_BASE };  /* Shotgun ammo */
    g_presets[1].slots[3] = (PresetSlot){ 0x011E,  -1, UPG_MERCS }; /* M93R */
    g_presets[1].slots[4] = (PresetSlot){ 0x0116,  -1, UPG_MERCS }; /* M3 */
    g_presets[1].slots[5] = (PresetSlot){ 0x0120,  -1, UPG_MERCS }; /* Dragunov SVD */
    g_presets[1].slots[6] = (PresetSlot){ 0x0106,   5, UPG_BASE };  /* Hand Grenade */
    g_presets[1].slots[7] = (PresetSlot){ 0x0304,  -1, UPG_BASE };  /* First Aid Spray */
    g_presets[1].slots[8] = (PresetSlot){ 0x0204,  30, UPG_BASE };  /* Rifle ammo */
}

static void utf8_to_wide(const char *src, wchar_t *dst, int dstLen) {
    if (!src || !dst || dstLen <= 0) return;
    int r = MultiByteToWideChar(CP_UTF8, 0, src, -1, dst, dstLen);
    if (r <= 0) {
        MultiByteToWideChar(CP_ACP, 0, src, -1, dst, dstLen);
    }
    dst[dstLen - 1] = L'\0';
}

static void wide_to_utf8(const wchar_t *src, char *dst, int dstLen) {
    if (!src || !dst || dstLen <= 0) return;
    WideCharToMultiByte(CP_UTF8, 0, src, -1, dst, dstLen, NULL, NULL);
    dst[dstLen - 1] = '\0';
}

static void save_presets_ini(void) {
    FILE *f = fopen(g_iniPath, "wb");
    if (!f) {
        log_msg("Failed to save presets to %s", g_iniPath);
        set_status(g_hudOpt.langPl ? L"B\u0142\u0105d zapisu pliku INI!" : L"Failed to save INI!");
        return;
    }
    fprintf(f, "# MercsLoadout presets (ID_HEX,QTY,UPG_TIER where 0=Base 1=Mercs 2=MAX)\r\n");
    for (int p = 1; p < MAX_PRESETS; p++) {
        char nameUtf8[128];
        wide_to_utf8(g_presets[p].name, nameUtf8, sizeof(nameUtf8));
        fprintf(f, "\r\n[Preset%d]\r\nName=%s\r\n", p, nameUtf8);
        for (int s = 0; s < NUM_SLOTS; s++) {
            const PresetSlot *ps = &g_presets[p].slots[s];
            fprintf(f, "Slot%d=0x%04X,%d,%u\r\n", s + 1,
                    (unsigned)ps->itemId, (int)ps->qty, (unsigned)ps->upgTier);
        }
    }
    fclose(f);
    log_msg("Saved presets to %s", g_iniPath);
    set_status(g_hudOpt.langPl
        ? L"Zapisano presety do MercsLoadout_presets.ini"
        : L"Saved presets to MercsLoadout_presets.ini");
}

static void load_presets_ini(void) {
    init_default_presets();
    FILE *f = fopen(g_iniPath, "rb");
    if (!f) {
        save_presets_ini();
        return;
    }
    fclose(f);

    char buf[128];
    for (int p = 1; p < MAX_PRESETS; p++) {
        char sec[32];
        _snprintf(sec, sizeof(sec) - 1, "Preset%d", p);
        sec[sizeof(sec) - 1] = '\0';

        GetPrivateProfileStringA(sec, "Name", "", buf, sizeof(buf), g_iniPath);
        if (buf[0]) {
            utf8_to_wide(buf, g_presets[p].name, 40);
        }
        for (int s = 0; s < NUM_SLOTS; s++) {
            char key[16];
            _snprintf(key, sizeof(key) - 1, "Slot%d", s + 1);
            key[sizeof(key) - 1] = '\0';
            GetPrivateProfileStringA(sec, key, "", buf, sizeof(buf), g_iniPath);
            if (buf[0]) {
                unsigned int id = 0, upg = 0;
                int qty = -1;
                if (sscanf(buf, "%x,%d,%u", &id, &qty, &upg) == 3 ||
                    sscanf(buf, "0x%x,%d,%u", &id, &qty, &upg) == 3 ||
                    sscanf(buf, "0X%x,%d,%u", &id, &qty, &upg) == 3) {
                    if (upg > UPG_MAX) upg = UPG_MERCS;
                    g_presets[p].slots[s].itemId = id;
                    g_presets[p].slots[s].qty = qty;
                    g_presets[p].slots[s].upgTier = (uint8_t)upg;
                }
            }
        }
    }
    log_msg("Loaded presets from %s", g_iniPath);
}

static void copy_stock_to_preset(int presetIdx) {
    if (presetIdx < 1 || presetIdx >= MAX_PRESETS) return;
    EnterCriticalSection(&g_lock);
    int has = g_hasStockPreview;
    ItemSlotEntry snap[NUM_TOTAL_SLOTS];
    if (has) memcpy(snap, g_stockPreviewSlots, sizeof(snap));
    LeaveCriticalSection(&g_lock);

    if (!has) {
        set_status(g_hudOpt.langPl
            ? L"Brak przechwyconego domy\u015Blnego ekwipunku!"
            : L"No default loadout captured yet!");
        return;
    }

    ZeroMemory(g_presets[presetIdx].slots, sizeof(g_presets[presetIdx].slots));
    for (int i = 0; i < NUM_TOTAL_SLOTS; i++) {
        uint32_t sq = snap[i].slotNo;
        if (sq < NUM_SLOTS && snap[i].itemId != 0) {
            const ItemDef *def = find_item(snap[i].itemId);
            uint8_t tier = (def && def->hasUpgrades) ? UPG_MERCS : UPG_BASE;
            int32_t qty = snap[i].qty;
            if (def && !def->isWeapon && qty <= 0) qty = def->defQty;
            if (def && def->isWeapon) qty = -1;
            g_presets[presetIdx].slots[sq].itemId = snap[i].itemId;
            g_presets[presetIdx].slots[sq].qty = qty;
            g_presets[presetIdx].slots[sq].upgTier = tier;
        }
    }
    g_uiDirty = 1;
    set_status(g_hudOpt.langPl
        ? L"Skopiowano domy\u015Blny ekwipunek do presetu"
        : L"Copied default loadout into preset");
}

/* ============================================================================
 * RE5 Hook Callbacks
 * ============================================================================ */
static void OpenLoadoutMenu(void *ownerSelf) {
    g_menuOwnerSelf = ownerSelf;
    g_view = VIEW_PRESETS;
    g_presetCursor = 0; /* Always default to Domyślny (Standardowy) */
    g_slotCursor = 0;
    g_menuDecision = DECISION_NONE;
    g_inputLockout = 12; /* ~200ms debounce so char-confirm Enter/A won't skip menu */
    g_statusMsg[0] = L'\0';
    g_statusUntil = 0;
    ZeroMemory(g_prevKeys, sizeof(g_prevKeys));
    ZeroMemory(g_keyRepeatAt, sizeof(g_keyRepeatAt));
    g_prevPadBtns = 0;
    g_padRepeatAt = 0;
    g_uiDirty = 1;
    InterlockedExchange(&g_menuOpen, 1);
    log_msg("Loadout menu opened (self=0x%p, stockPreview=%d)", ownerSelf, (int)g_hasStockPreview);
}

static void __cdecl OnPreviewLoadout(const MercsLoadoutDesc *desc) {
    if (!desc || !is_readable(desc, sizeof(MercsLoadoutDesc))) return;
    if (!desc->slots || desc->count == 0 || desc->count > NUM_TOTAL_SLOTS) return;
    if (!is_readable(desc->slots, sizeof(ItemSlotEntry) * desc->count)) return;

    EnterCriticalSection(&g_lock);
    ZeroMemory(g_stockPreviewSlots, sizeof(g_stockPreviewSlots));
    memcpy(g_stockPreviewSlots, desc->slots, sizeof(ItemSlotEntry) * desc->count);
    g_hasStockPreview = 1;
    LeaveCriticalSection(&g_lock);
    g_uiDirty = 1;
}

static MercsLoadoutDesc *__cdecl OnResolveLoadout(MercsLoadoutDesc *stockDesc, uint32_t playerIdx) {
    if (!stockDesc || !is_readable(stockDesc, sizeof(MercsLoadoutDesc))) return stockDesc;
    if (playerIdx != 0) return stockDesc;

    /* Check Mercenaries active */
    uint32_t pMain = 0, pMerc = 0, vtbl = 0, mode = 0;
    if (!read_u32_safe(ADDR_P_MAIN, &pMain) || !pMain) return stockDesc;
    if (!read_u32_safe(pMain + OFF_MAIN_TO_MERC, &pMerc) || !pMerc) return stockDesc;
    if (!read_u32_safe(pMerc, &vtbl) || vtbl != MERC_VTABLE) return stockDesc;
    if (!read_u32_safe(pMerc + OFF_MERC_MODE, &mode) || (mode != 2u && mode != 5u)) return stockDesc;

    int presetIdx = (int)g_activePresetIdx;
    if (presetIdx <= 0 || presetIdx >= MAX_PRESETS) {
        log_msg("OnResolveLoadout: player=0 mode=%u -> Domyslny (stock)", (unsigned)mode);
        return stockDesc;
    }

    if (!stockDesc->slots || !is_readable(stockDesc->slots, sizeof(ItemSlotEntry) * 9)) {
        return stockDesc;
    }

    ZeroMemory(g_customSlots, sizeof(g_customSlots));
    int equippedOne = 0;
    for (int s = 0; s < NUM_SLOTS; s++) {
        const PresetSlot *ps = &g_presets[presetIdx].slots[s];
        ItemSlotEntry *dst = &g_customSlots[s];
        dst->itemId = ps->itemId;
        dst->unk0 = -1;
        dst->unk1 = -1;
        dst->unk2 = -1;
        dst->slotNo = (uint32_t)s;

        if (ps->itemId == 0) {
            dst->qty = -1;
            dst->equipType = 0;
            continue;
        }

        const ItemDef *def = find_item(ps->itemId);
        if (def && def->isWeapon) {
            dst->qty = -1; /* Let RE5 auto-fill full magazine from [0x011C06A0] */
            if (!equippedOne) {
                dst->equipType = 1;
                equippedOne = 1;
            }
            uint32_t u1 = 0, u2 = 0;
            compute_weapon_upgrades(def, ps->upgTier, &u1, &u2);
            dst->upg1 = u1;
            dst->upg2 = u2;
            dst->upg3 = 0;
        } else {
            dst->equipType = 0;
            dst->qty = (ps->qty == 0) ? -1 : ps->qty;
        }
    }

    /* Preserve native knife & special slots 9..11 verbatim */
    uint32_t stockCnt = (stockDesc->count > NUM_TOTAL_SLOTS) ? NUM_TOTAL_SLOTS : stockDesc->count;
    for (uint32_t s = NUM_SLOTS; s < stockCnt; s++) {
        if (is_readable(&stockDesc->slots[s], sizeof(ItemSlotEntry))) {
            g_customSlots[s] = stockDesc->slots[s];
        }
    }
    if (stockCnt < NUM_TOTAL_SLOTS) {
        for (uint32_t s = stockCnt; s < NUM_TOTAL_SLOTS; s++) {
            g_customSlots[s].unk0 = -1;
            g_customSlots[s].unk1 = -1;
            g_customSlots[s].unk2 = -1;
            g_customSlots[s].slotNo = s;
        }
    }

    g_customDesc.slots = g_customSlots;
    g_customDesc.order = NULL;
    g_customDesc.count = NUM_TOTAL_SLOTS;

    log_msg("OnResolveLoadout: applied preset %d (mode=%u, s0=0x%X s3=0x%X s4=0x%X s5=0x%X)",
            presetIdx, (unsigned)mode,
            (unsigned)g_customSlots[0].itemId,
            (unsigned)g_customSlots[3].itemId,
            (unsigned)g_customSlots[4].itemId,
            (unsigned)g_customSlots[5].itemId);
    return &g_customDesc;
}

static void __attribute__((thiscall)) hk_StartUp22Move(void *self) {
    uint8_t *base = (uint8_t *)self;
    if (!base || !is_readable(base, 0x48)) {
        if (g_origStartUp22Move) g_origStartUp22Move(self);
        return;
    }

    if (g_menuOpen && g_standaloneOptions) {
        g_origStartUp22Move(self);
        return;
    }

    if (g_menuOpen && g_menuOwnerSelf != self) {
        InterlockedExchange(&g_menuOpen, 0);
        InterlockedExchange(&g_menuDecision, DECISION_NONE);
    }

    uint8_t prevWork = *(base + 0x14);
    if (g_menuOpen && prevWork != 2 && prevWork != 3) {
        InterlockedExchange(&g_menuOpen, 0);
        InterlockedExchange(&g_menuDecision, DECISION_NONE);
    }

    if (g_menuOpen) {
        LONG dec = InterlockedExchange(&g_menuDecision, DECISION_NONE);
        if (dec == DECISION_CONFIRM) {
            InterlockedExchange(&g_menuOpen, 0);
            *(float *)(base + 0x44) = 0.0f;
            log_msg("Menu confirmed -> preset %ld", (long)g_activePresetIdx);
            g_origStartUp22Move(self);
            return;
        }
        if (dec == DECISION_CANCEL) {
            InterlockedExchange(&g_menuOpen, 0);
            *(base + 0x14) = 2;
            *(base + 0x3D) = 0;
            *(float *)(base + 0x44) = 0.0f;
            InterlockedExchange(&g_reopenCooldown, 15);
            log_msg("Menu cancelled -> back to char select");
            return; /* skip 1 frame so ESC/B doesn't also cancel char select */
        }
        /* Keep state 3 alive without advancing timer or reading game input */
        *(float *)(base + 0x44) = 0.5f;
        g_origStartUp22Move(self);
        return;
    }

    g_origStartUp22Move(self);

    uint8_t newWork = *(base + 0x14);
    if (g_reopenCooldown > 0) {
        InterlockedDecrement(&g_reopenCooldown);
    } else if (prevWork == 2 && newWork == 3) {
        *(float *)(base + 0x44) = 0.5f;
        OpenLoadoutMenu(self);
    }
}

/* ============================================================================
 * Code patch / trampoline installer
 * ============================================================================ */
static void emit_rel32_jmp(uint8_t *dst, uintptr_t fromAddr, uintptr_t targetAddr) {
    dst[0] = 0xE9;
    int32_t rel = (int32_t)(targetAddr - (fromAddr + 5));
    memcpy(dst + 1, &rel, 4);
}

static int install_game_hooks(void) {
    if (g_hooksInstalled) return 1;

    /* Verify Hook 1: uIdStartUp22::move vtable slot */
    uint32_t curVmt = 0;
    if (!read_u32_safe(ADDR_STARTUP22_VMT, &curVmt) || curVmt != EXP_STARTUP22_MOVE) {
        log_msg("SIG FAIL Hook1 0x%08X: got 0x%08X expected 0x%08X",
                ADDR_STARTUP22_VMT, curVmt, EXP_STARTUP22_MOVE);
        return 0;
    }

    /* Verify Hook 2: Preview tap at 0x00A42C96 (9 bytes) */
    static const uint8_t expPreview[PREVIEW_PATCH_LEN] = {
        0x8D, 0x54, 0x24, 0x1C, 0x68, 0x6C, 0x61, 0xFA, 0x00
    };
    if (!is_readable((void *)ADDR_PREVIEW_SITE, PREVIEW_PATCH_LEN) ||
        memcmp((void *)ADDR_PREVIEW_SITE, expPreview, PREVIEW_PATCH_LEN) != 0) {
        log_msg("SIG FAIL Hook2 0x%08X", ADDR_PREVIEW_SITE);
        return 0;
    }

    /* Verify Hook 3: Loadout resolver at 0x00C93015 (11 bytes) */
    static const uint8_t expResolve[RESOLVE_PATCH_LEN] = {
        0x57, 0x8B, 0x78, 0x08, 0x89, 0xBC, 0x91, 0xD0, 0x11, 0x00, 0x00
    };
    if (!is_readable((void *)ADDR_RESOLVE_SITE, RESOLVE_PATCH_LEN) ||
        memcmp((void *)ADDR_RESOLVE_SITE, expResolve, RESOLVE_PATCH_LEN) != 0) {
        log_msg("SIG FAIL Hook3 0x%08X", ADDR_RESOLVE_SITE);
        return 0;
    }

    /* Build Preview stub */
    uint8_t *pStub = (uint8_t *)VirtualAlloc(NULL, 64, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
    if (!pStub) {
        log_msg("VirtualAlloc failed for Preview stub");
        return 0;
    }
    uint8_t *p = pStub;
    *p++ = 0x9C; /* pushfd */
    *p++ = 0x60; /* pushad */
    *p++ = 0x57; /* push edi */
    *p++ = 0xB8; /* mov eax, OnPreviewLoadout */
    uint32_t fnPreview = (uint32_t)(uintptr_t)&OnPreviewLoadout;
    memcpy(p, &fnPreview, 4); p += 4;
    *p++ = 0xFF; *p++ = 0xD0; /* call eax */
    *p++ = 0x83; *p++ = 0xC4; *p++ = 0x04; /* add esp, 4 */
    *p++ = 0x61; /* popad */
    *p++ = 0x9D; /* popfd */
    memcpy(p, expPreview, PREVIEW_PATCH_LEN); p += PREVIEW_PATCH_LEN;
    emit_rel32_jmp(p, (uintptr_t)p, ADDR_PREVIEW_SITE + PREVIEW_PATCH_LEN);
    g_stubPreview = pStub;

    /* Build Resolve stub */
    uint8_t *rStub = (uint8_t *)VirtualAlloc(NULL, 64, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE);
    if (!rStub) {
        log_msg("VirtualAlloc failed for Resolve stub");
        VirtualFree(pStub, 0, MEM_RELEASE);
        return 0;
    }
    p = rStub;
    *p++ = 0x9C; /* pushfd */
    *p++ = 0x51; /* push ecx */
    *p++ = 0x52; /* push edx */
    *p++ = 0x52; /* push edx (arg2: playerIdx) */
    *p++ = 0x50; /* push eax (arg1: stockDesc) */
    *p++ = 0xB8; /* mov eax, OnResolveLoadout */
    uint32_t fnResolve = (uint32_t)(uintptr_t)&OnResolveLoadout;
    memcpy(p, &fnResolve, 4); p += 4;
    *p++ = 0xFF; *p++ = 0xD0; /* call eax -> returns new desc in EAX */
    *p++ = 0x83; *p++ = 0xC4; *p++ = 0x08; /* add esp, 8 */
    *p++ = 0x5A; /* pop edx */
    *p++ = 0x59; /* pop ecx */
    *p++ = 0x9D; /* popfd */
    memcpy(p, expResolve, RESOLVE_PATCH_LEN); p += RESOLVE_PATCH_LEN;
    emit_rel32_jmp(p, (uintptr_t)p, ADDR_RESOLVE_SITE + RESOLVE_PATCH_LEN);
    g_stubResolve = rStub;

    /* Patch Hook 2 (0x00A42C96) */
    DWORD oldProt = 0, dummy = 0;
    if (VirtualProtect((void *)ADDR_PREVIEW_SITE, PREVIEW_PATCH_LEN, PAGE_EXECUTE_READWRITE, &oldProt)) {
        uint8_t patch[PREVIEW_PATCH_LEN];
        memset(patch, 0x90, sizeof(patch));
        emit_rel32_jmp(patch, ADDR_PREVIEW_SITE, (uintptr_t)g_stubPreview);
        memcpy((void *)ADDR_PREVIEW_SITE, patch, PREVIEW_PATCH_LEN);
        VirtualProtect((void *)ADDR_PREVIEW_SITE, PREVIEW_PATCH_LEN, oldProt, &dummy);
        FlushInstructionCache(GetCurrentProcess(), (void *)ADDR_PREVIEW_SITE, PREVIEW_PATCH_LEN);
    }

    /* Patch Hook 3 (0x00C93015) */
    if (VirtualProtect((void *)ADDR_RESOLVE_SITE, RESOLVE_PATCH_LEN, PAGE_EXECUTE_READWRITE, &oldProt)) {
        uint8_t patch[RESOLVE_PATCH_LEN];
        memset(patch, 0x90, sizeof(patch));
        emit_rel32_jmp(patch, ADDR_RESOLVE_SITE, (uintptr_t)g_stubResolve);
        memcpy((void *)ADDR_RESOLVE_SITE, patch, RESOLVE_PATCH_LEN);
        VirtualProtect((void *)ADDR_RESOLVE_SITE, RESOLVE_PATCH_LEN, oldProt, &dummy);
        FlushInstructionCache(GetCurrentProcess(), (void *)ADDR_RESOLVE_SITE, RESOLVE_PATCH_LEN);
    }

    /* Patch Hook 1 (uIdStartUp22::move vtable slot 0x00FA9D1C) */
    if (VirtualProtect((void *)ADDR_STARTUP22_VMT, 4, PAGE_READWRITE, &oldProt)) {
        g_origStartUp22Move = (PFN_StartUp22Move)(uintptr_t)curVmt;
        *(uint32_t *)ADDR_STARTUP22_VMT = (uint32_t)(uintptr_t)&hk_StartUp22Move;
        VirtualProtect((void *)ADDR_STARTUP22_VMT, 4, oldProt, &dummy);
    }

    g_hooksInstalled = 1;
    log_msg("All 3 hooks installed! vmt=0x%08X previewStub=0x%p resolveStub=0x%p",
            ADDR_STARTUP22_VMT, g_stubPreview, g_stubResolve);
    return 1;
}

/* ============================================================================
 * Real RE5 Icon Bank & HUD Options Persistence
 * ============================================================================ */
static void load_icons_bin(void) {
    FILE *f = fopen(g_iconsPath, "rb");
    if (!f) {
        log_msg("Icons file not found: %s (text-only fallback)", g_iconsPath);
        return;
    }
    struct {
        char     magic[4];
        uint32_t w;
        uint32_t h;
        uint32_t count;
    } hdr;
    if (fread(&hdr, sizeof(hdr), 1, f) != 1 ||
        memcmp(hdr.magic, "MLIC", 4) != 0 ||
        hdr.w != ICON_W || hdr.h != ICON_H ||
        hdr.count == 0 || hdr.count > 256) {
        log_msg("Invalid icon bank header in %s", g_iconsPath);
        fclose(f);
        return;
    }

    size_t idsSz = (size_t)hdr.count * sizeof(uint32_t);
    size_t pixSz = (size_t)hdr.count * ICON_W * ICON_H * 4;
    uint32_t *ids = (uint32_t *)malloc(idsSz);
    uint8_t *pix = (uint8_t *)malloc(pixSz);
    if (!ids || !pix) {
        free(ids);
        free(pix);
        fclose(f);
        return;
    }
    if (fread(ids, idsSz, 1, f) != 1 || fread(pix, pixSz, 1, f) != 1) {
        log_msg("Truncated icon bank: %s", g_iconsPath);
        free(ids);
        free(pix);
        fclose(f);
        return;
    }
    fclose(f);
    g_iconIds = ids;
    g_iconPixels = pix;
    g_iconCount = hdr.count;
    log_msg("Loaded %u real RE5 icons (%ux%u BGRA) from %s",
            (unsigned)g_iconCount, ICON_W, ICON_H, g_iconsPath);
}

static const uint8_t *find_icon_pixels(uint32_t itemId) {
    if (!g_iconIds || !g_iconPixels || itemId == 0) return NULL;
    for (uint32_t i = 0; i < g_iconCount; i++) {
        if (g_iconIds[i] == itemId) {
            return g_iconPixels + (size_t)i * ICON_W * ICON_H * 4;
        }
    }
    return NULL;
}

static void load_hud_options(void) {
    char buf[64];
    g_hudOpt.enabled          = GetPrivateProfileIntA("Overlay", "Enabled",          1, g_hudIniPath) ? 1 : 0;
    g_hudOpt.showBossInfo     = GetPrivateProfileIntA("Overlay", "ShowBossInfo",     1, g_hudIniPath) ? 1 : 0;
    g_hudOpt.showZoneInfo     = GetPrivateProfileIntA("Overlay", "ShowZoneInfo",     1, g_hudIniPath) ? 1 : 0;
    g_hudOpt.showZoneMarkers  = GetPrivateProfileIntA("Overlay", "ShowZoneMarkers",  1, g_hudIniPath) ? 1 : 0;
    g_hudOpt.showBonusInfo    = GetPrivateProfileIntA("Overlay", "ShowBonusInfo",    1, g_hudIniPath) ? 1 : 0;
    g_hudOpt.showBonusMarkers = GetPrivateProfileIntA("Overlay", "ShowBonusMarkers", 1, g_hudIniPath) ? 1 : 0;
    g_hudOpt.showComboBar     = GetPrivateProfileIntA("Overlay", "ShowComboBar",     1, g_hudIniPath) ? 1 : 0;
    g_hudOpt.showMeleeInfo    = GetPrivateProfileIntA("Overlay", "ShowMeleeInfo",    1, g_hudIniPath) ? 1 : 0;
    g_hudOpt.showEstScore     = GetPrivateProfileIntA("Overlay", "ShowEstScore",     1, g_hudIniPath) ? 1 : 0;
    g_hudOpt.showBossMarker   = GetPrivateProfileIntA("Overlay", "ShowBossMarker",   0, g_hudIniPath) ? 1 : 0;
    g_hudOpt.offsetX          = (int)GetPrivateProfileIntA("Overlay", "OffsetX",   145, g_hudIniPath);
    g_hudOpt.offsetY          = (int)GetPrivateProfileIntA("Overlay", "OffsetY",   246, g_hudIniPath);

    GetPrivateProfileStringA("Overlay", "Scale", "1.0", buf, sizeof(buf), g_hudIniPath);
    int pct = (int)(atof(buf) * 100.0 + 0.5);
    if (pct < 70) pct = 70;
    if (pct > 160) pct = 160;
    g_hudOpt.scalePct = ((pct + 2) / 5) * 5;

    GetPrivateProfileStringA("Overlay", "Language", "EN", buf, sizeof(buf), g_hudIniPath);
    g_hudOpt.langPl = (_stricmp(buf, "PL") == 0) ? 1 : 0;
}

static void write_ini_int(const char *key, int val) {
    char buf[32];
    _snprintf(buf, sizeof(buf) - 1, "%d", val);
    buf[sizeof(buf) - 1] = '\0';
    WritePrivateProfileStringA("Overlay", key, buf, g_hudIniPath);
}

static void save_hud_options(void) {
    write_ini_int("Enabled",          g_hudOpt.enabled);
    write_ini_int("ShowBossInfo",     g_hudOpt.showBossInfo);
    write_ini_int("ShowZoneInfo",     g_hudOpt.showZoneInfo);
    write_ini_int("ShowZoneMarkers",  g_hudOpt.showZoneMarkers);
    write_ini_int("ShowBonusInfo",    g_hudOpt.showBonusInfo);
    write_ini_int("ShowBonusMarkers", g_hudOpt.showBonusMarkers);
    write_ini_int("ShowComboBar",     g_hudOpt.showComboBar);
    write_ini_int("ShowMeleeInfo",    g_hudOpt.showMeleeInfo);
    write_ini_int("ShowEstScore",     g_hudOpt.showEstScore);
    write_ini_int("ShowBossMarker",   g_hudOpt.showBossMarker);
    write_ini_int("OffsetX",          g_hudOpt.offsetX);
    write_ini_int("OffsetY",          g_hudOpt.offsetY);

    char sbuf[32];
    _snprintf(sbuf, sizeof(sbuf) - 1, "%.2f", (double)g_hudOpt.scalePct / 100.0);
    sbuf[sizeof(sbuf) - 1] = '\0';
    WritePrivateProfileStringA("Overlay", "Scale", sbuf, g_hudIniPath);
    WritePrivateProfileStringA("Overlay", "Language", g_hudOpt.langPl ? "PL" : "EN", g_hudIniPath);
    g_uiDirty = 1;
}

static void adjust_hud_option(int idx, int delta) {
    switch (idx) {
    case 0:  g_hudOpt.enabled          = !g_hudOpt.enabled; break;
    case 1:  g_hudOpt.showBossInfo     = !g_hudOpt.showBossInfo; break;
    case 2:  g_hudOpt.showZoneInfo     = !g_hudOpt.showZoneInfo; break;
    case 3:  g_hudOpt.showZoneMarkers  = !g_hudOpt.showZoneMarkers; break;
    case 4:  g_hudOpt.showBonusInfo    = !g_hudOpt.showBonusInfo; break;
    case 5:  g_hudOpt.showBonusMarkers = !g_hudOpt.showBonusMarkers; break;
    case 6:  g_hudOpt.showComboBar     = !g_hudOpt.showComboBar; break;
    case 7:  g_hudOpt.showMeleeInfo    = !g_hudOpt.showMeleeInfo; break;
    case 8:  g_hudOpt.showEstScore     = !g_hudOpt.showEstScore; break;
    case 9:  g_hudOpt.showBossMarker   = !g_hudOpt.showBossMarker; break;
    case 10:
        g_hudOpt.offsetX += delta * 5;
        if (g_hudOpt.offsetX < 0) g_hudOpt.offsetX = 0;
        if (g_hudOpt.offsetX > 1600) g_hudOpt.offsetX = 1600;
        break;
    case 11:
        g_hudOpt.offsetY += delta * 5;
        if (g_hudOpt.offsetY < 0) g_hudOpt.offsetY = 0;
        if (g_hudOpt.offsetY > 950) g_hudOpt.offsetY = 950;
        break;
    case 12:
        g_hudOpt.scalePct += delta * 5;
        if (g_hudOpt.scalePct < 70) g_hudOpt.scalePct = 70;
        if (g_hudOpt.scalePct > 160) g_hudOpt.scalePct = 160;
        break;
    case 13:
        g_hudOpt.langPl = !g_hudOpt.langPl;
        break;
    default:
        return;
    }
    save_hud_options();
    set_status(g_hudOpt.langPl ? L"Zapisano opcje HUD (na \u017Cywo)" : L"Saved HUD options (live)");
}

/* ============================================================================
 * Input handling (Keyboard + EXISTING xinput1_3.dll ONLY — never LoadLibrary!)
 * ============================================================================ */
static void load_xinput_once(void) {
    if (g_xinputTried) return;
    g_xinputTried = 1;
    /* Reuse RE5's own xinput1_3.dll if already loaded; NEVER LoadLibrary xinput1_4.dll */
    HMODULE m = GetModuleHandleA("xinput1_3.dll");
    if (m) {
        PFN_XInputGetState fn = (PFN_XInputGetState)GetProcAddress(m, "XInputGetState");
        if (fn) {
            g_pXInputGetState = fn;
            log_msg("Using existing xinput1_3.dll");
            return;
        }
    }
    log_msg("xinput1_3.dll not loaded; keyboard-only menu");
}

static int key_pressed(int vk, int allowRepeat) {
    SHORT s = GetAsyncKeyState(vk);
    int down = (s & 0x8000) != 0;
    DWORD now = GetTickCount();
    if (!down) {
        g_prevKeys[vk & 0xFF] = 0;
        g_keyRepeatAt[vk & 0xFF] = 0;
        return 0;
    }
    if (!g_prevKeys[vk & 0xFF]) {
        g_prevKeys[vk & 0xFF] = 1;
        g_keyRepeatAt[vk & 0xFF] = now + 260u;
        return 1;
    }
    if (allowRepeat && now >= g_keyRepeatAt[vk & 0xFF]) {
        g_keyRepeatAt[vk & 0xFF] = now + 75u;
        return 1;
    }
    return 0;
}

static WORD read_pad_buttons(void) {
    load_xinput_once();
    if (!g_pXInputGetState) return 0;
    MY_XINPUT_STATE st;
    ZeroMemory(&st, sizeof(st));
    if (g_pXInputGetState(0, &st) != 0) return 0;
    WORD btns = st.Gamepad.wButtons;
    if (st.Gamepad.sThumbLY >  20000) btns |= XI_DPAD_UP;
    if (st.Gamepad.sThumbLY < -20000) btns |= XI_DPAD_DOWN;
    if (st.Gamepad.sThumbLX < -20000) btns |= XI_DPAD_LEFT;
    if (st.Gamepad.sThumbLX >  20000) btns |= XI_DPAD_RIGHT;
    return btns;
}

static void adjust_slot_value(int delta) {
    PresetSlot *ps = &g_presets[g_editPresetIdx].slots[g_slotCursor];
    const ItemDef *def = find_item(ps->itemId);
    if (!def || ps->itemId == 0) return;

    if (def->hasUpgrades) {
        int t = (int)ps->upgTier + delta;
        if (t < UPG_BASE) t = UPG_MAX;
        if (t > UPG_MAX) t = UPG_BASE;
        ps->upgTier = (uint8_t)t;
        g_uiDirty = 1;
    } else if (def->stepQty > 0) {
        int q = ps->qty + delta * def->stepQty;
        if (q < def->minQty) q = def->minQty;
        if (q > def->maxQty) q = def->maxQty;
        ps->qty = q;
        g_uiDirty = 1;
    }
}

static void open_picker_for_current_slot(void) {
    const PresetSlot *ps = &g_presets[g_editPresetIdx].slots[g_slotCursor];
    const ItemDef *def = find_item(ps->itemId);
    int cat = def ? (int)def->cat : CAT_HANDGUN;
    g_pickerCat = cat;
    g_pickerItemIdx = 0;

    const ItemDef *list[32];
    int cnt = get_cat_items(cat, list, 32);
    for (int i = 0; i < cnt; i++) {
        if (list[i]->id == ps->itemId) {
            g_pickerItemIdx = i;
            break;
        }
    }
    g_view = VIEW_PICKER;
    g_uiDirty = 1;
}

static void poll_menu_input(void) {
    if (!g_menuOpen) return;
    if (g_gameHwnd && GetForegroundWindow() != g_gameHwnd) return;

    if (g_inputLockout > 0) {
        InterlockedDecrement(&g_inputLockout);
        /* Refresh ONLY explicit keyboard VKs used by the menu (never 0..255!) */
        static const int menuVks[] = {
            VK_UP, VK_DOWN, VK_LEFT, VK_RIGHT,
            'W', 'A', 'S', 'D',
            VK_RETURN, VK_SPACE, VK_ESCAPE, VK_BACK,
            'E', VK_TAB, 'C', VK_DELETE, 'X',
            'Q', VK_OEM_4, VK_OEM_6, VK_F5,
            'O', VK_F1, VK_F7
        };
        for (size_t i = 0; i < sizeof(menuVks) / sizeof(menuVks[0]); i++) {
            int vk = menuVks[i];
            g_prevKeys[vk] = ((GetAsyncKeyState(vk) & 0x8000) != 0) ? 1 : 0;
        }
        g_prevPadBtns = read_pad_buttons();
        return;
    }

    DWORD now = GetTickCount();
    WORD pad = read_pad_buttons();
    WORD padNew = (WORD)(pad & (WORD)(~g_prevPadBtns));
    WORD padDir = (WORD)(pad & (XI_DPAD_UP | XI_DPAD_DOWN | XI_DPAD_LEFT | XI_DPAD_RIGHT));
    if (padDir && (padDir & padNew) != 0) {
        g_padRepeatAt = now + 260u;
    } else if (padDir && now >= g_padRepeatAt) {
        padNew = (WORD)(padNew | padDir);
        g_padRepeatAt = now + 90u;
    }
    g_prevPadBtns = pad;

    int up      = key_pressed(VK_UP, 1)    || key_pressed('W', 1) || ((padNew & XI_DPAD_UP) != 0);
    int down    = key_pressed(VK_DOWN, 1)  || key_pressed('S', 1) || ((padNew & XI_DPAD_DOWN) != 0);
    int left    = key_pressed(VK_LEFT, 1)  || key_pressed('A', 1) || ((padNew & XI_DPAD_LEFT) != 0);
    int right   = key_pressed(VK_RIGHT, 1) || key_pressed('D', 1) || ((padNew & XI_DPAD_RIGHT) != 0);
    int confirm = key_pressed(VK_RETURN, 0)|| key_pressed(VK_SPACE, 0) || ((padNew & XI_A) != 0);
    int cancel  = key_pressed(VK_ESCAPE, 0)|| key_pressed(VK_BACK, 0)  || ((padNew & XI_B) != 0);
    int editBtn = key_pressed('E', 0)      || key_pressed(VK_TAB, 0)   || ((padNew & XI_X) != 0);
    int copyBtn = key_pressed('C', 0)      || ((padNew & XI_Y) != 0);
    int delBtn  = key_pressed(VK_DELETE, 0)|| key_pressed('X', 0);
    int decBtn  = key_pressed('Q', 1)      || key_pressed(VK_OEM_4, 1) || ((padNew & XI_LEFT_SHOULDER) != 0);
    int incBtn  = key_pressed(VK_OEM_6, 1) || ((padNew & XI_RIGHT_SHOULDER) != 0);
    int saveBtn = key_pressed(VK_F5, 0);
    int optBtn  = key_pressed('O', 0)      || key_pressed(VK_F1, 0) || ((padNew & XI_START) != 0);
    int f7Btn   = key_pressed(VK_F7, 0);

    if (g_view == VIEW_PRESETS) {
        if (up) {
            g_presetCursor = (g_presetCursor + MAX_PRESETS - 1) % MAX_PRESETS;
            g_uiDirty = 1;
        }
        if (down) {
            g_presetCursor = (g_presetCursor + 1) % MAX_PRESETS;
            g_uiDirty = 1;
        }
        if (confirm) {
            InterlockedExchange(&g_activePresetIdx, g_presetCursor);
            InterlockedExchange(&g_menuDecision, DECISION_CONFIRM);
            return;
        }
        if (cancel) {
            InterlockedExchange(&g_menuDecision, DECISION_CANCEL);
            return;
        }
        if (editBtn) {
            g_editPresetIdx = (g_presetCursor == 0) ? 1 : g_presetCursor;
            g_presetCursor = g_editPresetIdx;
            g_slotCursor = 0;
            g_view = VIEW_EDITOR;
            g_uiDirty = 1;
        }
        if (copyBtn) {
            int dst = (g_presetCursor == 0) ? 1 : g_presetCursor;
            copy_stock_to_preset(dst);
            g_presetCursor = dst;
        }
        if (optBtn || f7Btn) {
            load_hud_options();
            g_optCursor = 0;
            g_standaloneOptions = 0;
            g_view = VIEW_OPTIONS;
            g_uiDirty = 1;
        }
    } else if (g_view == VIEW_EDITOR) {
        if (up)    { g_slotCursor = (g_slotCursor + 6) % 9; g_uiDirty = 1; }
        if (down)  { g_slotCursor = (g_slotCursor + 3) % 9; g_uiDirty = 1; }
        if (left)  { g_slotCursor = (g_slotCursor / 3) * 3 + ((g_slotCursor % 3 + 2) % 3); g_uiDirty = 1; }
        if (right) { g_slotCursor = (g_slotCursor / 3) * 3 + ((g_slotCursor % 3 + 1) % 3); g_uiDirty = 1; }

        if (decBtn) adjust_slot_value(-1);
        if (incBtn || editBtn) adjust_slot_value(+1);

        if (delBtn) {
            g_presets[g_editPresetIdx].slots[g_slotCursor] = (PresetSlot){ 0, 0, UPG_BASE };
            g_uiDirty = 1;
        }
        if (copyBtn) {
            copy_stock_to_preset(g_editPresetIdx);
        }
        if (confirm) {
            open_picker_for_current_slot();
        }
        if (saveBtn) {
            save_presets_ini();
        }
        if (cancel) {
            save_presets_ini();
            g_view = VIEW_PRESETS;
            g_uiDirty = 1;
        }
    } else if (g_view == VIEW_PICKER) {
        const ItemDef *list[32];
        int cnt = get_cat_items(g_pickerCat, list, 32);

        if (decBtn) {
            g_pickerCat = (g_pickerCat + CAT_COUNT - 1) % CAT_COUNT;
            g_pickerItemIdx = 0;
            g_uiDirty = 1;
        }
        if (incBtn || editBtn) {
            g_pickerCat = (g_pickerCat + 1) % CAT_COUNT;
            g_pickerItemIdx = 0;
            g_uiDirty = 1;
        }
        if (cnt > 0) {
            int col = g_pickerItemIdx % 3;
            int row = g_pickerItemIdx / 3;
            if (left) {
                if (col > 0) g_pickerItemIdx--;
                else {
                    g_pickerCat = (g_pickerCat + CAT_COUNT - 1) % CAT_COUNT;
                    g_pickerItemIdx = 0;
                }
                g_uiDirty = 1;
            }
            if (right) {
                if (g_pickerItemIdx + 1 < cnt && col < 2) g_pickerItemIdx++;
                else {
                    g_pickerCat = (g_pickerCat + 1) % CAT_COUNT;
                    g_pickerItemIdx = 0;
                }
                g_uiDirty = 1;
            }
            if (up) {
                int target = (row - 1) * 3 + col;
                if (target >= 0) g_pickerItemIdx = target;
                else {
                    int lastRow = (cnt - 1) / 3;
                    int wrap = lastRow * 3 + col;
                    g_pickerItemIdx = (wrap < cnt) ? wrap : (cnt - 1);
                }
                g_uiDirty = 1;
            }
            if (down) {
                int target = (row + 1) * 3 + col;
                if (target < cnt) g_pickerItemIdx = target;
                else g_pickerItemIdx = (col < cnt) ? col : 0;
                g_uiDirty = 1;
            }
        } else if (left) {
            g_pickerCat = (g_pickerCat + CAT_COUNT - 1) % CAT_COUNT;
            g_pickerItemIdx = 0;
            g_uiDirty = 1;
        } else if (right) {
            g_pickerCat = (g_pickerCat + 1) % CAT_COUNT;
            g_pickerItemIdx = 0;
            g_uiDirty = 1;
        }
        if (confirm && cnt > 0) {
            const ItemDef *chosen = list[g_pickerItemIdx];
            PresetSlot *ps = &g_presets[g_editPresetIdx].slots[g_slotCursor];
            ps->itemId = chosen->id;
            ps->qty = chosen->defQty;
            ps->upgTier = chosen->hasUpgrades ? UPG_MERCS : UPG_BASE;
            g_view = VIEW_EDITOR;
            g_uiDirty = 1;
        }
        if (cancel) {
            g_view = VIEW_EDITOR;
            g_uiDirty = 1;
        }
    } else if (g_view == VIEW_OPTIONS) {
        if (up) {
            g_optCursor = (g_optCursor + OPT_COUNT - 1) % OPT_COUNT;
            g_uiDirty = 1;
        }
        if (down) {
            g_optCursor = (g_optCursor + 1) % OPT_COUNT;
            g_uiDirty = 1;
        }
        if (left || decBtn) {
            adjust_hud_option(g_optCursor, -1);
        }
        if (right || incBtn || confirm) {
            adjust_hud_option(g_optCursor, +1);
        }
        if (cancel || (g_standaloneOptions && f7Btn)) {
            if (g_standaloneOptions) {
                g_standaloneOptions = 0;
                InterlockedExchange(&g_menuOpen, 0);
                g_prevF7Down = ((GetAsyncKeyState(VK_F7) & 0x8000) != 0) ? 1 : 0;
                log_msg("Standalone HUD options closed");
            } else {
                g_view = VIEW_PRESETS;
                g_uiDirty = 1;
            }
        }
    }
}

/* ============================================================================
 * Software BGRA + cached single-DIB GDI UI renderer
 * ============================================================================ */
static uint8_t clamp_u8(int v) { return (v < 0) ? 0 : ((v > 255) ? 255 : (uint8_t)v); }

static void blend_px(uint8_t *px, uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
    if (a == 0) return;
    int inv = 255 - a;
    int da = px[3];
    int outA = a + ((da * inv + 127) / 255);
    if (outA == 0) return;
    px[0] = clamp_u8((b * a + px[0] * da * inv / 255) / outA);
    px[1] = clamp_u8((g * a + px[1] * da * inv / 255) / outA);
    px[2] = clamp_u8((r * a + px[2] * da * inv / 255) / outA);
    px[3] = clamp_u8(outA);
}

static void fill_rect_bgra(uint8_t *buf, int x, int y, int w, int h,
                           uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
    int x0 = (x < 0) ? 0 : x, y0 = (y < 0) ? 0 : y;
    int x1 = (x + w > UI_W) ? UI_W : (x + w);
    int y1 = (y + h > UI_H) ? UI_H : (y + h);
    for (int py = y0; py < y1; py++) {
        uint8_t *row = buf + (size_t)py * UI_W * 4;
        for (int px = x0; px < x1; px++) {
            blend_px(row + px * 4, r, g, b, a);
        }
    }
}

static void stroke_rect_bgra(uint8_t *buf, int x, int y, int w, int h, int t,
                             uint8_t r, uint8_t g, uint8_t b, uint8_t a) {
    fill_rect_bgra(buf, x, y, w, t, r, g, b, a);
    fill_rect_bgra(buf, x, y + h - t, w, t, r, g, b, a);
    fill_rect_bgra(buf, x, y + t, t, h - 2 * t, r, g, b, a);
    fill_rect_bgra(buf, x + w - t, y + t, t, h - 2 * t, r, g, b, a);
}

static int ensure_gdi_canvas(void) {
    if (!g_uiBuf) {
        g_uiBuf = (uint8_t *)malloc((size_t)UI_W * UI_H * 4);
        if (!g_uiBuf) return 0;
    }
    if (!g_textDc) {
        BITMAPINFO bmi;
        ZeroMemory(&bmi, sizeof(bmi));
        bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
        bmi.bmiHeader.biWidth = UI_W;
        bmi.bmiHeader.biHeight = -UI_H;
        bmi.bmiHeader.biPlanes = 1;
        bmi.bmiHeader.biBitCount = 32;
        bmi.bmiHeader.biCompression = BI_RGB;

        g_textDc = CreateCompatibleDC(NULL);
        void *bits = NULL;
        g_textBmp = CreateDIBSection(g_textDc, &bmi, DIB_RGB_COLORS, &bits, NULL, 0);
        if (!g_textDc || !g_textBmp || !bits) return 0;
        g_textMaskBuf = (uint8_t *)bits;
        g_textOldBmp = SelectObject(g_textDc, g_textBmp);
        SetBkMode(g_textDc, TRANSPARENT);
        SetTextColor(g_textDc, RGB(255, 255, 255));

        g_fontTitle = CreateFontW(-24, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE,
            DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
            DEFAULT_PITCH | FF_SWISS, L"Segoe UI");
        g_fontHdr = CreateFontW(-16, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE,
            DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
            DEFAULT_PITCH | FF_SWISS, L"Segoe UI");
        g_fontBody = CreateFontW(-15, 0, 0, 0, FW_SEMIBOLD, FALSE, FALSE, FALSE,
            DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
            DEFAULT_PITCH | FF_SWISS, L"Segoe UI");
        g_fontSmall = CreateFontW(-13, 0, 0, 0, FW_NORMAL, FALSE, FALSE, FALSE,
            DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
            DEFAULT_PITCH | FF_SWISS, L"Segoe UI");
        g_fontTiny = CreateFontW(-12, 0, 0, 0, FW_BOLD, FALSE, FALSE, FALSE,
            DEFAULT_CHARSET, OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY,
            DEFAULT_PITCH | FF_SWISS, L"Segoe UI");
    }
    return 1;
}

static void draw_text_rect(HFONT font, const wchar_t *text, int x, int y, int w, int h,
                           UINT fmt, uint8_t r, uint8_t g, uint8_t b) {
    if (!text || !text[0] || !g_textDc) return;
    int x0 = (x < 0) ? 0 : x, y0 = (y < 0) ? 0 : y;
    int x1 = (x + w > UI_W) ? UI_W : (x + w);
    int y1 = (y + h > UI_H) ? UI_H : (y + h);
    if (x1 <= x0 || y1 <= y0) return;

    /* Clear only the bounding box */
    for (int py = y0; py < y1; py++) {
        ZeroMemory(g_textMaskBuf + ((size_t)py * UI_W + x0) * 4, (size_t)(x1 - x0) * 4);
    }
    HGDIOBJ oldF = SelectObject(g_textDc, font);
    RECT rc = { x, y, x + w, y + h };
    DrawTextW(g_textDc, text, -1, &rc, fmt | DT_NOPREFIX);
    SelectObject(g_textDc, oldF);

    for (int py = y0; py < y1; py++) {
        const uint8_t *sr = g_textMaskBuf + (size_t)py * UI_W * 4;
        uint8_t *dr = g_uiBuf + (size_t)py * UI_W * 4;
        for (int px = x0; px < x1; px++) {
            const uint8_t *sp = sr + px * 4;
            int lum = (sp[2] * 30 + sp[1] * 59 + sp[0] * 11) / 100;
            if (lum > 6) {
                if (py + 1 < UI_H && px + 1 < UI_W) {
                    blend_px(g_uiBuf + ((size_t)(py + 1) * UI_W + (px + 1)) * 4, 0, 0, 0, (uint8_t)((lum * 165) / 255));
                }
                blend_px(dr + px * 4, r, g, b, (uint8_t)lum);
            }
        }
    }
}

static void blit_icon_bgra(int dstX, int dstY, int dstW, int dstH, const uint8_t *src64) {
    if (!src64 || dstW <= 0 || dstH <= 0) return;
    for (int y = 0; y < dstH; y++) {
        int dy = dstY + y;
        if (dy < 0 || dy >= UI_H) continue;
        float syf = ((float)y + 0.5f) * (float)ICON_H / (float)dstH - 0.5f;
        int sy0 = (int)floorf(syf);
        float fy = syf - (float)sy0;
        if (sy0 < 0) { sy0 = 0; fy = 0.0f; }
        int sy1 = (sy0 + 1 < ICON_H) ? (sy0 + 1) : sy0;

        uint8_t *dstRow = g_uiBuf + (size_t)dy * UI_W * 4;
        for (int x = 0; x < dstW; x++) {
            int dx = dstX + x;
            if (dx < 0 || dx >= UI_W) continue;
            float sxf = ((float)x + 0.5f) * (float)ICON_W / (float)dstW - 0.5f;
            int sx0 = (int)floorf(sxf);
            float fx = sxf - (float)sx0;
            if (sx0 < 0) { sx0 = 0; fx = 0.0f; }
            int sx1 = (sx0 + 1 < ICON_W) ? (sx0 + 1) : sx0;

            const uint8_t *p00 = src64 + ((size_t)sy0 * ICON_W + sx0) * 4;
            const uint8_t *p10 = src64 + ((size_t)sy0 * ICON_W + sx1) * 4;
            const uint8_t *p01 = src64 + ((size_t)sy1 * ICON_W + sx0) * 4;
            const uint8_t *p11 = src64 + ((size_t)sy1 * ICON_W + sx1) * 4;

            float w00 = (1.0f - fx) * (1.0f - fy);
            float w10 = fx * (1.0f - fy);
            float w01 = (1.0f - fx) * fy;
            float w11 = fx * fy;

            uint8_t a = clamp_u8((int)(p00[3] * w00 + p10[3] * w10 + p01[3] * w01 + p11[3] * w11 + 0.5f));
            if (a < 4) continue;
            uint8_t b = clamp_u8((int)(p00[0] * w00 + p10[0] * w10 + p01[0] * w01 + p11[0] * w11 + 0.5f));
            uint8_t g = clamp_u8((int)(p00[1] * w00 + p10[1] * w10 + p01[1] * w01 + p11[1] * w11 + 0.5f));
            uint8_t r = clamp_u8((int)(p00[2] * w00 + p10[2] * w10 + p01[2] * w01 + p11[2] * w11 + 0.5f));
            blend_px(dstRow + dx * 4, r, g, b, a);
        }
    }
}

static void draw_grid_cell(int x, int y, int w, int h, int slotNum,
                           uint32_t itemId, int32_t qty, uint8_t upgTier,
                           int isStock, int selected) {
    if (selected) {
        fill_rect_bgra(g_uiBuf, x, y, w, h, 72, 54, 24, 242);
        stroke_rect_bgra(g_uiBuf, x, y, w, h, 2, 255, 198, 72, 255);
    } else if (itemId != 0) {
        fill_rect_bgra(g_uiBuf, x, y, w, h, 30, 34, 42, 236);
        stroke_rect_bgra(g_uiBuf, x, y, w, h, 1, 86, 94, 112, 255);
    } else {
        fill_rect_bgra(g_uiBuf, x, y, w, h, 18, 21, 27, 215);
        stroke_rect_bgra(g_uiBuf, x, y, w, h, 1, 52, 58, 68, 220);
    }

    wchar_t numTxt[8];
    _snwprintf(numTxt, 7, L"%d", slotNum + 1);
    draw_text_rect(g_fontTiny, numTxt, x + 7, y + 4, 24, 16, DT_LEFT | DT_SINGLELINE, 145, 155, 174);

    const ItemDef *def = find_item(itemId);
    if (itemId == 0) {
        draw_text_rect(g_fontSmall, g_hudOpt.langPl ? L"(Pusty)" : L"(Empty)", x + 6, y + h / 2 - 8, w - 12, 20,
                       DT_CENTER | DT_SINGLELINE, 98, 106, 122);
        return;
    }

    /* Badge (top-right: upgrade tier / mag / stack qty) */
    wchar_t sub[32] = L"";
    uint8_t sr = 185, sg = 195, sb = 212;
    if (def && def->isWeapon) {
        if (isStock) {
            wcsncpy(sub, L"Stock", 31);
        } else if (def->hasUpgrades) {
            uint32_t cap = get_weapon_mag_cap(itemId, upgTier);
            if (cap > 0) {
                _snwprintf(sub, 31, L"%ls %u", upg_tier_label(upgTier), (unsigned)cap);
            } else {
                _snwprintf(sub, 31, L"%ls", upg_tier_label(upgTier));
            }
            if (upgTier == UPG_MAX) { sr = 255; sg = 210; sb = 90; }
            else if (upgTier == UPG_MERCS) { sr = 140; sg = 220; sb = 255; }
        }
    } else if (qty > 0) {
        _snwprintf(sub, 31, L"x%d", (int)qty);
        sr = 180; sg = 225; sb = 255;
    } else if (def && def->cat == CAT_HEAL) {
        wcsncpy(sub, L"x1", 31);
        sr = 138; sg = 238; sb = 162;
    }
    sub[31] = L'\0';
    if (sub[0]) {
        draw_text_rect(g_fontTiny, sub, x + 28, y + 4, w - 35, 16, DT_RIGHT | DT_SINGLELINE, sr, sg, sb);
    }

    /* Real RE5 Icon centered inside the cell */
    const uint8_t *icon = find_icon_pixels(itemId);
    if (icon) {
        int icSz = (h >= 116) ? 62 : 56;
        int ix = x + (w - icSz) / 2;
        int iy = y + 22 + ((h - 46) - icSz) / 2;
        blit_icon_bgra(ix, iy, icSz, icSz, icon);
    }

    /* Item short name along bottom edge */
    uint8_t nr = 235, ng = 240, nb = 248;
    if (def) {
        if (def->cat == CAT_HANDGUN || def->cat == CAT_SHOTGUN || def->cat == CAT_SMG ||
            def->cat == CAT_RIFLE || def->cat == CAT_MAGNUM || def->cat == CAT_SPECIAL) {
            nr = 255; ng = 220; nb = 140;
        } else if (def->cat == CAT_THROW) {
            nr = 255; ng = 145; nb = 126;
        } else if (def->cat == CAT_AMMO) {
            nr = 152; ng = 216; nb = 255;
        } else if (def->cat == CAT_HEAL) {
            nr = 132; ng = 240; nb = 160;
        }
    }

    wchar_t sName[40];
    get_item_display_name(itemId, sName, 40, 1);
    int nameY = icon ? (y + h - 22) : (y + h / 2 - 10);
    draw_text_rect(g_fontSmall, sName, x + 5, nameY, w - 10, 18,
                   DT_CENTER | DT_SINGLELINE | DT_END_ELLIPSIS, nr, ng, nb);
}

static void render_ui_buffer(void) {
    if (!ensure_gdi_canvas()) return;

    /* Base dark panel */
    ZeroMemory(g_uiBuf, (size_t)UI_W * UI_H * 4);
    fill_rect_bgra(g_uiBuf, 0, 0, UI_W, UI_H, 16, 18, 24, 244);
    fill_rect_bgra(g_uiBuf, 0, 0, UI_W, 4, 200, 42, 48, 255);
    stroke_rect_bgra(g_uiBuf, 0, 0, UI_W, UI_H, 1, 90, 96, 112, 240);

    /* Header */
    fill_rect_bgra(g_uiBuf, 1, 4, UI_W - 2, 58, 24, 27, 35, 250);
    fill_rect_bgra(g_uiBuf, 1, 62, UI_W - 2, 1, 70, 76, 92, 255);

    const wchar_t *title = g_hudOpt.langPl
        ? L"WYB\u00D3R EKWIPUNKU \u2014 MERCENARIES"
        : L"LOADOUT SELECT \u2014 MERCENARIES";
    const wchar_t *subtitle = g_hudOpt.langPl
        ? L"Wybierz zestaw broni i przedmiot\u00F3w przed startem etapu"
        : L"Choose your weapons and items before the stage starts";
    if (g_view == VIEW_EDITOR) {
        title = g_hudOpt.langPl ? L"EDYTOR EKWIPUNKU (9 SLOT\u00D3W)" : L"LOADOUT EDITOR (9 SLOTS)";
        subtitle = g_presets[g_editPresetIdx].name;
    } else if (g_view == VIEW_PICKER) {
        title = g_hudOpt.langPl ? L"WYBIERZ PRZEDMIOT (IKONY Z GRY)" : L"SELECT ITEM (IN-GAME ICONS)";
        wchar_t tmp[80];
        _snwprintf(tmp, 79,
                   g_hudOpt.langPl ? L"Slot %d  \u2022  %ls  \u2022  Kategoria: %ls"
                                   : L"Slot %d  \u2022  %ls  \u2022  Category: %ls",
                   g_slotCursor + 1, g_presets[g_editPresetIdx].name, cat_name(g_pickerCat));
        tmp[79] = L'\0';
        draw_text_rect(g_fontSmall, tmp, 24, 36, UI_W - 48, 20, DT_LEFT | DT_SINGLELINE, 255, 198, 92);
        subtitle = NULL;
    } else if (g_view == VIEW_OPTIONS) {
        title = g_hudOpt.langPl ? L"OPCJE HUD \u2014 MERCENARIES" : L"HUD OPTIONS \u2014 MERCENARIES";
        subtitle = g_hudOpt.langPl
            ? L"W\u0142\u0105cz lub wy\u0142\u0105cz wybrane wska\u017Aniki (zmiany dzia\u0142aj\u0105 od razu)"
            : L"Toggle individual HUD indicators (changes apply live)";
    }
    draw_text_rect(g_fontTitle, title, 24, 10, UI_W - 360, 28, DT_LEFT | DT_SINGLELINE, 245, 247, 250);
    if (subtitle) {
        draw_text_rect(g_fontSmall, subtitle, 24, 38, UI_W - 48, 20, DT_LEFT | DT_SINGLELINE, 172, 182, 200);
    }

    if (g_view == VIEW_PRESETS) {
        draw_text_rect(g_fontHdr, g_hudOpt.langPl ? L"PRESETY EKWIPUNKU" : L"LOADOUT PRESETS",
                       24, 74, 320, 22, DT_LEFT | DT_SINGLELINE, 255, 205, 105);
        for (int i = 0; i < MAX_PRESETS; i++) {
            int ry = 102 + i * 42;
            int sel = (i == g_presetCursor);
            if (sel) {
                fill_rect_bgra(g_uiBuf, 22, ry, 322, 36, 88, 34, 38, 245);
                fill_rect_bgra(g_uiBuf, 22, ry, 4, 36, 255, 198, 72, 255);
                stroke_rect_bgra(g_uiBuf, 22, ry, 322, 36, 1, 255, 198, 72, 230);
            } else {
                fill_rect_bgra(g_uiBuf, 22, ry, 322, 36, 26, 30, 38, 220);
                stroke_rect_bgra(g_uiBuf, 22, ry, 322, 36, 1, 58, 64, 78, 200);
            }
            wchar_t label[64];
            if (i == 0) {
                _snwprintf(label, 63, L"1. %ls",
                           g_hudOpt.langPl ? L"Domy\u015Blny (Standardowy)" : L"Default (Standard)");
            } else {
                _snwprintf(label, 63, L"%d. %ls", i + 1, g_presets[i].name);
            }
            label[63] = L'\0';
            draw_text_rect(g_fontBody, label, 36, ry + 8, 296, 22,
                           DT_LEFT | DT_SINGLELINE | DT_END_ELLIPSIS,
                           sel ? 255 : 220, sel ? 236 : 226, sel ? 180 : 235);
        }

        draw_text_rect(g_fontHdr, g_hudOpt.langPl ? L"PODGL\u0104D (SIATKA 3\u00D73)" : L"PREVIEW (3\u00D73 GRID)",
                       368, 74, 514, 22, DT_LEFT | DT_SINGLELINE, 255, 205, 105);

        if (g_presetCursor == 0) {
            EnterCriticalSection(&g_lock);
            int hasStock = g_hasStockPreview;
            ItemSlotEntry snap[NUM_TOTAL_SLOTS];
            if (hasStock) memcpy(snap, g_stockPreviewSlots, sizeof(snap));
            LeaveCriticalSection(&g_lock);

            if (!hasStock) {
                fill_rect_bgra(g_uiBuf, 368, 102, 514, 364, 24, 27, 35, 220);
                stroke_rect_bgra(g_uiBuf, 368, 102, 514, 364, 1, 70, 76, 92, 220);
                draw_text_rect(g_fontBody,
                    g_hudOpt.langPl
                        ? L"Standardowy ekwipunek wybranej postaci\n(Zostanie u\u017Cyty bez zmian po zatwierdzeniu)"
                        : L"Default loadout for the selected character\n(Will be used unchanged upon confirmation)",
                    388, 250, 474, 70, DT_CENTER | DT_WORDBREAK, 195, 205, 220);
            } else {
                uint32_t ids[NUM_SLOTS] = { 0 };
                int32_t qtys[NUM_SLOTS] = { 0 };
                for (int i = 0; i < NUM_TOTAL_SLOTS; i++) {
                    if (snap[i].slotNo < NUM_SLOTS && snap[i].itemId != 0) {
                        ids[snap[i].slotNo] = snap[i].itemId;
                        qtys[snap[i].slotNo] = snap[i].qty;
                    }
                }
                for (int s = 0; s < NUM_SLOTS; s++) {
                    int cx = 368 + (s % 3) * 174;
                    int cy = 102 + (s / 3) * 124;
                    draw_grid_cell(cx, cy, 166, 116, s, ids[s], qtys[s], UPG_MERCS, 1, 0);
                }
            }
        } else {
            for (int s = 0; s < NUM_SLOTS; s++) {
                int cx = 368 + (s % 3) * 174;
                int cy = 102 + (s / 3) * 124;
                const PresetSlot *ps = &g_presets[g_presetCursor].slots[s];
                draw_grid_cell(cx, cy, 166, 116, s, ps->itemId, ps->qty, ps->upgTier, 0, 0);
            }
        }

        draw_text_rect(g_fontSmall,
            g_hudOpt.langPl
                ? L"ENTER/A: Start  \u2022  E/TAB/X: Edytuj  \u2022  C/Y: Kopiuj domy\u015Blny  \u2022  O/F1/START: Opcje HUD  \u2022  ESC/B: Wr\u00F3\u0107"
                : L"ENTER/A: Launch  \u2022  E/TAB/X: Edit  \u2022  C/Y: Copy Default  \u2022  O/F1/START: HUD Options  \u2022  ESC/B: Back",
            16, UI_H - 40, UI_W - 32, 24, DT_CENTER | DT_SINGLELINE, 210, 218, 232);
    } else if (g_view == VIEW_EDITOR) {
        int gx = 150, gy = 76;
        for (int s = 0; s < NUM_SLOTS; s++) {
            int cx = gx + (s % 3) * 204;
            int cy = gy + (s / 3) * 126;
            const PresetSlot *ps = &g_presets[g_editPresetIdx].slots[s];
            draw_grid_cell(cx, cy, 192, 118, s, ps->itemId, ps->qty, ps->upgTier, 0, s == g_slotCursor);
        }

        const PresetSlot *ps = &g_presets[g_editPresetIdx].slots[g_slotCursor];
        const ItemDef *def = find_item(ps->itemId);
        fill_rect_bgra(g_uiBuf, 28, 458, UI_W - 56, 60, 26, 30, 38, 235);
        stroke_rect_bgra(g_uiBuf, 28, 458, UI_W - 56, 60, 1, 90, 98, 118, 235);

        const uint8_t *selIcon = find_icon_pixels(ps->itemId);
        int textX = selIcon ? 102 : 46;
        if (selIcon) blit_icon_bgra(40, 464, 48, 48, selIcon);

        wchar_t info1[96], info2[128];
        if (!def || ps->itemId == 0) {
            _snwprintf(info1, 95, g_hudOpt.langPl ? L"Slot %d: (Pusty)" : L"Slot %d: (Empty)", g_slotCursor + 1);
            wcsncpy(info2,
                    g_hudOpt.langPl ? L"Naci\u015Bnij ENTER / Pad A, aby wybra\u0107 przedmiot do tego slotu."
                                    : L"Press ENTER / Pad A to pick an item for this slot.",
                    127);
        } else if (def->hasUpgrades) {
            uint32_t cap = get_weapon_mag_cap(def->id, ps->upgTier);
            _snwprintf(info1, 95, L"Slot %d: %ls  [%ls]", g_slotCursor + 1, def->name, cat_name(def->cat));
            _snwprintf(info2, 127,
                       g_hudOpt.langPl
                           ? L"Ulepszenia: %ls   (magazynek: %u nab.)   \u2022   Q/E lub LB/RB: zmie\u0144 poziom"
                           : L"Upgrades: %ls   (magazine: %u rds)   \u2022   Q/E or LB/RB: change tier",
                       upg_tier_label(ps->upgTier), (unsigned)cap);
        } else if (def->stepQty > 0) {
            _snwprintf(info1, 95, L"Slot %d: %ls  [%ls]", g_slotCursor + 1, def->name, cat_name(def->cat));
            _snwprintf(info2, 127,
                       g_hudOpt.langPl
                           ? L"Ilo\u015B\u0107: %d szt.   (zakres %d\u2013%d)   \u2022   Q/E lub LB/RB: zmie\u0144 ilo\u015B\u0107"
                           : L"Quantity: %d   (range %d\u2013%d)   \u2022   Q/E or LB/RB: adjust quantity",
                       (int)ps->qty, (int)def->minQty, (int)def->maxQty);
        } else {
            _snwprintf(info1, 95, L"Slot %d: %ls  [%ls]", g_slotCursor + 1, def->name, cat_name(def->cat));
            wcsncpy(info2,
                    g_hudOpt.langPl ? L"Sta\u0142e parametry (nie wymaga ustawiania ilo\u015Bci ani ulepsze\u0144)."
                                    : L"Fixed stats (no quantity or upgrade tier needed).",
                    127);
        }
        info1[95] = L'\0'; info2[127] = L'\0';
        draw_text_rect(g_fontHdr, info1, textX, 464, UI_W - textX - 42, 22, DT_LEFT | DT_SINGLELINE, 255, 214, 118);
        draw_text_rect(g_fontSmall, info2, textX, 490, UI_W - textX - 42, 20, DT_LEFT | DT_SINGLELINE, 200, 210, 225);

        draw_text_rect(g_fontSmall,
            g_hudOpt.langPl
                ? L"ENTER/A: Zmie\u0144 przedmiot  \u2022  Q/E/LB/RB: Poziom/Ilo\u015B\u0107  \u2022  DEL: Wyczy\u015B\u0107  \u2022  C/Y: Kopiuj domy\u015Blny  \u2022  ESC/B: Zapisz i wr\u00F3\u0107"
                : L"ENTER/A: Change Item  \u2022  Q/E/LB/RB: Tier/Qty  \u2022  DEL: Clear  \u2022  C/Y: Copy Default  \u2022  ESC/B: Save & Back",
            16, UI_H - 40, UI_W - 32, 24, DT_CENTER | DT_SINGLELINE, 210, 218, 232);
    } else if (g_view == VIEW_PICKER) {
        draw_text_rect(g_fontHdr, g_hudOpt.langPl ? L"KATEGORIA" : L"CATEGORY",
                       24, 74, 196, 22, DT_LEFT | DT_SINGLELINE, 255, 205, 105);
        for (int c = 0; c < CAT_COUNT; c++) {
            int cy = 102 + c * 40;
            int sel = (c == g_pickerCat);
            if (sel) {
                fill_rect_bgra(g_uiBuf, 22, cy, 196, 34, 88, 34, 38, 245);
                fill_rect_bgra(g_uiBuf, 22, cy, 4, 34, 255, 198, 72, 255);
                stroke_rect_bgra(g_uiBuf, 22, cy, 196, 34, 1, 255, 198, 72, 230);
            } else {
                fill_rect_bgra(g_uiBuf, 22, cy, 196, 34, 26, 30, 38, 215);
            }
            draw_text_rect(g_fontBody, cat_name(c), 36, cy + 7, 170, 22,
                           DT_LEFT | DT_SINGLELINE, sel ? 255 : 210, sel ? 236 : 218, sel ? 180 : 230);
        }

        /* Visual 3x4 Icon Card Grid (every category fits completely with zero scrolling!) */
        draw_text_rect(g_fontHdr, g_hudOpt.langPl ? L"WYBIERZ IKON\u0118 PRZEDMIOTU" : L"SELECT ITEM ICON",
                       238, 74, 640, 22, DT_LEFT | DT_SINGLELINE, 255, 205, 105);
        const ItemDef *list[32];
        int cnt = get_cat_items(g_pickerCat, list, 32);
        for (int idx = 0; idx < cnt && idx < 12; idx++) {
            const ItemDef *it = list[idx];
            int col = idx % 3;
            int row = idx / 3;
            int cx = 236 + col * 216;
            int cy = 102 + row * 104;
            int sel = (idx == g_pickerItemIdx);
            if (sel) {
                fill_rect_bgra(g_uiBuf, cx, cy, 208, 96, 74, 54, 22, 245);
                stroke_rect_bgra(g_uiBuf, cx, cy, 208, 96, 2, 255, 198, 72, 255);
            } else {
                fill_rect_bgra(g_uiBuf, cx, cy, 208, 96, 28, 32, 40, 228);
                stroke_rect_bgra(g_uiBuf, cx, cy, 208, 96, 1, 68, 74, 88, 220);
            }

            const uint8_t *icon = find_icon_pixels(it->id);
            if (icon) {
                blit_icon_bgra(cx + 8, cy + 16, 64, 64, icon);
            } else {
                fill_rect_bgra(g_uiBuf, cx + 12, cy + 20, 56, 56, 18, 20, 26, 200);
                stroke_rect_bgra(g_uiBuf, cx + 12, cy + 20, 56, 56, 1, 64, 70, 82, 200);
                draw_text_rect(g_fontSmall, L"\u2014", cx + 12, cy + 36, 56, 24,
                               DT_CENTER | DT_SINGLELINE, 120, 130, 145);
            }

            draw_text_rect(g_fontBody, it->name, cx + 78, cy + 16, 122, 42,
                           DT_LEFT | DT_WORDBREAK, sel ? 255 : 230, sel ? 242 : 234, sel ? 196 : 242);

            wchar_t meta[40] = L"";
            if (it->hasUpgrades) {
                uint32_t cap = get_weapon_mag_cap(it->id, UPG_MERCS);
                _snwprintf(meta, 39, g_hudOpt.langPl ? L"Mag: %u nab." : L"Mag: %u rds", (unsigned)cap);
            } else if (it->stepQty > 0) {
                _snwprintf(meta, 39, g_hudOpt.langPl ? L"Domy\u015Blnie: x%d" : L"Default: x%d", (int)it->defQty);
            } else if (it->id != 0) {
                _snwprintf(meta, 39, L"ID: 0x%04X", (unsigned)it->id);
            }
            meta[39] = L'\0';
            draw_text_rect(g_fontSmall, meta, cx + 78, cy + 64, 122, 20,
                           DT_LEFT | DT_SINGLELINE, 172, 188, 210);
        }

        draw_text_rect(g_fontSmall,
            g_hudOpt.langPl
                ? L"Q/E lub LB/RB: Kategoria   \u2022   Strza\u0142ki/WASD: Wybierz ikon\u0119   \u2022   ENTER/Pad A: Ustaw   \u2022   ESC/Pad B: Anuluj"
                : L"Q/E or LB/RB: Category   \u2022   Arrows/WASD: Select Icon   \u2022   ENTER/Pad A: Equip   \u2022   ESC/Pad B: Cancel",
            16, UI_H - 40, UI_W - 32, 24, DT_CENTER | DT_SINGLELINE, 210, 218, 232);
    } else if (g_view == VIEW_OPTIONS) {
        static const wchar_t *optLabelsEn[OPT_COUNT] = {
            L"Main HUD Panel (Kills / Remaining)",
            L"Boss Info (Active Status / Kills Needed)",
            L"Spawn Zones & Move Alerts (in HUD)",
            L"3D Spawn Zone Markers (F9)",
            L"Time Bonus & Combo Time Count (T / C)",
            L"3D Time Bonus & Combo Markers (F10)",
            L"Combo Decay Bar (bottom edge)",
            L"Melee Kill Percentage (Melee %)",
            L"Projected Final Score (~Xk)",
            L"3D Live Boss Marker",
            L"HUD Position X",
            L"HUD Position Y",
            L"HUD Scale",
            L"Language / J\u0119zyk"
        };
        static const wchar_t *optLabelsPl[OPT_COUNT] = {
            L"G\u0142\u00F3wny panel HUD (Zabici / Pozosta\u0142o)",
            L"Informacje o Bossie (status / za ile zab\u00F3jstw)",
            L"Strefy respawnu i alerty przej\u015Bcia w panelu",
            L"Znaczniki 3D stref respawnu na mapie (F9)",
            L"Licznik klepsydr i Combo Time w panelu (T / C)",
            L"Znaczniki 3D klepsydr i Combo Time (F10)",
            L"Pasek wygasania Combo (na dole panelu)",
            L"Procent zab\u00F3jstw wr\u0119cz (Melee %)",
            L"Szacowany wynik ko\u0144cowy (~Xk)",
            L"Znacznik 3D pozycji \u017Cywego Bossa",
            L"Pozycja X panelu HUD",
            L"Pozycja Y panelu HUD",
            L"Skala HUD",
            L"J\u0119zyk / Language"
        };
        const wchar_t **optLabels = g_hudOpt.langPl ? optLabelsPl : optLabelsEn;
        int optVals[OPT_COUNT] = {
            g_hudOpt.enabled,
            g_hudOpt.showBossInfo,
            g_hudOpt.showZoneInfo,
            g_hudOpt.showZoneMarkers,
            g_hudOpt.showBonusInfo,
            g_hudOpt.showBonusMarkers,
            g_hudOpt.showComboBar,
            g_hudOpt.showMeleeInfo,
            g_hudOpt.showEstScore,
            g_hudOpt.showBossMarker,
            g_hudOpt.offsetX,
            g_hudOpt.offsetY,
            g_hudOpt.scalePct,
            g_hudOpt.langPl
        };

        for (int i = 0; i < OPT_COUNT; i++) {
            int ry = 74 + i * 31;
            int sel = (i == g_optCursor);
            if (sel) {
                fill_rect_bgra(g_uiBuf, 54, ry, 792, 27, 88, 34, 38, 245);
                fill_rect_bgra(g_uiBuf, 54, ry, 4, 27, 255, 198, 72, 255);
                stroke_rect_bgra(g_uiBuf, 54, ry, 792, 27, 1, 255, 198, 72, 235);
            } else {
                fill_rect_bgra(g_uiBuf, 54, ry, 792, 27, 26, 30, 38, 218);
                stroke_rect_bgra(g_uiBuf, 54, ry, 792, 27, 1, 56, 62, 74, 200);
            }

            draw_text_rect(g_fontBody, optLabels[i], 72, ry + 3, 560, 22,
                           DT_LEFT | DT_SINGLELINE, sel ? 255 : 222, sel ? 240 : 228, sel ? 190 : 238);

            if (i < 10) {
                int on = optVals[i] ? 1 : 0;
                int px = 720, py = ry + 3, pw = 104, ph = 21;
                if (on) {
                    const wchar_t *onTxt = g_hudOpt.langPl
                        ? (sel ? L"\u25C4  W\u0141  \u25BA" : L"W\u0141")
                        : (sel ? L"\u25C4  ON  \u25BA" : L"ON");
                    fill_rect_bgra(g_uiBuf, px, py, pw, ph, 38, 108, 62, 240);
                    stroke_rect_bgra(g_uiBuf, px, py, pw, ph, 1, 105, 235, 145, 255);
                    draw_text_rect(g_fontTiny, onTxt, px, py + 3, pw, 15, DT_CENTER | DT_SINGLELINE, 225, 255, 232);
                } else {
                    const wchar_t *offTxt = g_hudOpt.langPl
                        ? (sel ? L"\u25C4  WY\u0141  \u25BA" : L"WY\u0141")
                        : (sel ? L"\u25C4  OFF  \u25BA" : L"OFF");
                    fill_rect_bgra(g_uiBuf, px, py, pw, ph, 88, 32, 36, 235);
                    stroke_rect_bgra(g_uiBuf, px, py, pw, ph, 1, 230, 96, 100, 245);
                    draw_text_rect(g_fontTiny, offTxt, px, py + 3, pw, 15, DT_CENTER | DT_SINGLELINE, 255, 206, 208);
                }
            } else if (i == 13) {
                const wchar_t *lTxt = g_hudOpt.langPl
                    ? (sel ? L"\u25C4  Polski (PL)  \u25BA" : L"Polski (PL)")
                    : (sel ? L"\u25C4  English (EN)  \u25BA" : L"English (EN)");
                fill_rect_bgra(g_uiBuf, 692, ry + 3, 146, 21, 38, 56, 92, 240);
                stroke_rect_bgra(g_uiBuf, 692, ry + 3, 146, 21, 1, 120, 175, 255, 255);
                draw_text_rect(g_fontTiny, lTxt, 692, ry + 3, 146, 15, DT_CENTER | DT_SINGLELINE, 225, 240, 255);
            } else {
                wchar_t vtxt[32];
                if (i == 12) {
                    _snwprintf(vtxt, 31, sel ? L"\u25C4  %d%%  \u25BA" : L"%d%%", optVals[i]);
                } else {
                    _snwprintf(vtxt, 31, sel ? L"\u25C4  %d px  \u25BA" : L"%d px", optVals[i]);
                }
                vtxt[31] = L'\0';
                draw_text_rect(g_fontBody, vtxt, 690, ry + 3, 142, 22,
                               DT_CENTER | DT_SINGLELINE, sel ? 255 : 195, sel ? 225 : 210, sel ? 130 : 230);
            }
        }

        draw_text_rect(g_fontSmall,
            g_hudOpt.langPl
                ? (g_standaloneOptions
                    ? L"\u2191/\u2193: Wybierz opcj\u0119   \u2022   \u2190/\u2192 lub ENTER/A: Zmie\u0144   \u2022   F7 / ESC / Pad B: Zamknij"
                    : L"\u2191/\u2193: Wybierz opcj\u0119   \u2022   \u2190/\u2192 lub ENTER/A: Zmie\u0144   \u2022   ESC / Pad B: Wr\u00F3\u0107 do preset\u00F3w")
                : (g_standaloneOptions
                    ? L"\u2191/\u2193: Select Option   \u2022   \u2190/\u2192 or ENTER/A: Change   \u2022   F7 / ESC / Pad B: Close"
                    : L"\u2191/\u2193: Select Option   \u2022   \u2190/\u2192 or ENTER/A: Change   \u2022   ESC / Pad B: Back to Presets"),
            16, UI_H - 40, UI_W - 32, 24, DT_CENTER | DT_SINGLELINE, 210, 218, 232);
    }

    /* Footer separator + temporary status toast */
    fill_rect_bgra(g_uiBuf, 1, UI_H - 52, UI_W - 2, 1, 68, 74, 88, 255);
    if (g_statusMsg[0] && GetTickCount() < g_statusUntil) {
        fill_rect_bgra(g_uiBuf, UI_W - 340, 18, 316, 26, 38, 74, 48, 235);
        stroke_rect_bgra(g_uiBuf, UI_W - 340, 18, 316, 26, 1, 110, 220, 140, 255);
        draw_text_rect(g_fontSmall, g_statusMsg, UI_W - 332, 22, 300, 18,
                       DT_CENTER | DT_SINGLELINE, 225, 255, 230);
    }
}

/* ============================================================================
 * D3D9 Hooks (chained safely alongside MercsKillCounter.dll & Steam Overlay)
 * ============================================================================ */
static void release_d3d_resources(void) {
    if (g_uiTex) { IDirect3DTexture9_Release(g_uiTex); g_uiTex = NULL; }
    if (g_sb)    { IDirect3DStateBlock9_Release(g_sb); g_sb = NULL; }
}

static int ensure_ui_texture(IDirect3DDevice9 *dev) {
    if (g_curDev != dev) {
        release_d3d_resources();
        g_curDev = dev;
        g_uiDirty = 1;
    }
    if (!g_uiTex) {
        HRESULT hr = IDirect3DDevice9_CreateTexture(
            dev, UI_W, UI_H, 1, 0, D3DFMT_A8R8G8B8, D3DPOOL_MANAGED, &g_uiTex, NULL);
        if (FAILED(hr) || !g_uiTex) {
            g_uiTex = NULL;
            return 0;
        }
        g_uiDirty = 1;
    }
    if (g_statusMsg[0] && GetTickCount() >= g_statusUntil) {
        g_statusMsg[0] = L'\0';
        g_uiDirty = 1;
    }
    if (g_uiDirty) {
        render_ui_buffer();
        D3DLOCKED_RECT lr;
        if (g_uiBuf && SUCCEEDED(IDirect3DTexture9_LockRect(g_uiTex, 0, &lr, NULL, 0))) {
            uint8_t *dst = (uint8_t *)lr.pBits;
            for (int y = 0; y < UI_H; y++) {
                memcpy(dst + (size_t)y * lr.Pitch, g_uiBuf + (size_t)y * UI_W * 4, (size_t)UI_W * 4);
            }
            IDirect3DTexture9_UnlockRect(g_uiTex, 0);
            g_uiDirty = 0;
        }
    }
    return 1;
}

static void draw_quad(IDirect3DDevice9 *dev, IDirect3DTexture9 *tex, float x, float y, float w, float h, DWORD col) {
    UiVertex v[4] = {
        { x - 0.5f,     y - 0.5f,     0.0f, 1.0f, col, 0.0f, 0.0f },
        { x + w - 0.5f, y - 0.5f,     0.0f, 1.0f, col, 1.0f, 0.0f },
        { x - 0.5f,     y + h - 0.5f, 0.0f, 1.0f, col, 0.0f, 1.0f },
        { x + w - 0.5f, y + h - 0.5f, 0.0f, 1.0f, col, 1.0f, 1.0f }
    };
    IDirect3DDevice9_SetTexture(dev, 0, (IDirect3DBaseTexture9 *)tex);
    IDirect3DDevice9_DrawPrimitiveUP(dev, D3DPT_TRIANGLESTRIP, 2, v, sizeof(UiVertex));
}

static void draw_backdrop(IDirect3DDevice9 *dev, float w, float h, DWORD col) {
    UiVertex v[4] = {
        { 0.0f, 0.0f, 0.0f, 1.0f, col, 0.0f, 0.0f },
        { w,    0.0f, 0.0f, 1.0f, col, 0.0f, 0.0f },
        { 0.0f, h,    0.0f, 1.0f, col, 0.0f, 0.0f },
        { w,    h,    0.0f, 1.0f, col, 0.0f, 0.0f }
    };
    IDirect3DDevice9_SetTexture(dev, 0, NULL);
    IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_COLOROP, D3DTOP_SELECTARG2);
    IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_ALPHAOP, D3DTOP_SELECTARG2);
    IDirect3DDevice9_DrawPrimitiveUP(dev, D3DPT_TRIANGLESTRIP, 2, v, sizeof(UiVertex));
    IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_COLOROP, D3DTOP_MODULATE);
    IDirect3DDevice9_SetTextureStageState(dev, 0, D3DTSS_ALPHAOP, D3DTOP_MODULATE);
}

static HRESULT WINAPI hkReset(IDirect3DDevice9 *dev, D3DPRESENT_PARAMETERS *pp) {
    release_d3d_resources();
    return g_origReset(dev, pp);
}

static HRESULT WINAPI hkPresent(IDirect3DDevice9 *dev, CONST RECT *pSrc, CONST RECT *pDst,
                                HWND hWnd, CONST RGNDATA *pDirty) {
    if (InterlockedCompareExchange(&g_inPresent, 1, 0) != 0) {
        return g_origPresent(dev, pSrc, pDst, hWnd, pDirty);
    }

    if (hWnd) g_gameHwnd = hWnd;

    if (!g_menuOpen) {
        int fg = (!g_gameHwnd || GetForegroundWindow() == g_gameHwnd);
        int f7Down = fg ? ((GetAsyncKeyState(VK_F7) & 0x8000) ? 1 : 0) : 0;
        if (f7Down && !g_prevF7Down) {
            load_hud_options();
            g_optCursor = 0;
            g_view = VIEW_OPTIONS;
            g_standaloneOptions = 1;
            g_inputLockout = 8;
            g_statusMsg[0] = L'\0';
            g_statusUntil = 0;
            g_uiDirty = 1;
            InterlockedExchange(&g_menuOpen, 1);
            log_msg("Standalone HUD options opened (F7)");
        }
        g_prevF7Down = f7Down;
    }

    if (g_menuOpen) {
        poll_menu_input();

        if (g_menuOpen) {
            IDirect3DSurface9 *bb = NULL;
            D3DSURFACE_DESC desc;
            UINT bbW = 0, bbH = 0;
            if (SUCCEEDED(IDirect3DDevice9_GetBackBuffer(dev, 0, 0, D3DBACKBUFFER_TYPE_MONO, &bb)) && bb) {
                if (SUCCEEDED(IDirect3DSurface9_GetDesc(bb, &desc))) {
                    bbW = desc.Width;
                    bbH = desc.Height;
                }
            }

            if (bbW > 0 && bbH > 0 && ensure_ui_texture(dev)) {
                if (!g_sb) {
                    IDirect3DDevice9_CreateStateBlock(dev, D3DSBT_ALL, &g_sb);
                }
                if (g_sb && SUCCEEDED(IDirect3DDevice9_BeginScene(dev))) {
                    IDirect3DStateBlock9_Capture(g_sb);
                    if (bb) IDirect3DDevice9_SetRenderTarget(dev, 0, bb);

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

                    /* Subtle dimmed backdrop + centered modal */
                    draw_backdrop(dev, (float)bbW, (float)bbH, 0x99000000u);

                    float scale = (float)bbH / 1080.0f;
                    if (scale < 0.72f) scale = 0.72f;
                    if (scale > 1.35f) scale = 1.35f;
                    float drawW = (float)UI_W * scale;
                    float drawH = (float)UI_H * scale;
                    if (drawW > (float)bbW * 0.94f) {
                        float k = ((float)bbW * 0.94f) / drawW;
                        drawW *= k;
                        drawH *= k;
                    }
                    float x = ((float)bbW - drawW) * 0.5f;
                    float y = ((float)bbH - drawH) * 0.5f;
                    draw_quad(dev, g_uiTex, x, y, drawW, drawH, 0xFFFFFFFFu);

                    IDirect3DStateBlock9_Apply(g_sb);
                    IDirect3DDevice9_EndScene(dev);
                }
            }
            if (bb) IDirect3DSurface9_Release(bb);
        }
    }

    InterlockedExchange(&g_inPresent, 0);
    return g_origPresent(dev, pSrc, pDst, hWnd, pDirty);
}

static int try_hook_device(void) {
    uint32_t pRen = 0, pDev = 0, pVtbl = 0;
    if (!read_u32_safe(ADDR_P_RENDER, &pRen) || !pRen) return 0;
    if (!read_u32_safe(pRen + OFF_RENDER_TO_DEV, &pDev) || !pDev) return 0;
    if (!read_u32_safe(pDev, &pVtbl) || !pVtbl) return 0;
    if (!is_readable((const void *)pVtbl, 48 * sizeof(void *))) return 0;
    if (pVtbl == g_hookedVtbl) return 1;

    void **vtbl = (void **)pVtbl;
    if (vtbl[VTABLE_IDX_RESET] == (void *)hkReset &&
        vtbl[VTABLE_IDX_PRESENT] == (void *)hkPresent) {
        g_hookedVtbl = pVtbl;
        return 1;
    }

    DWORD oldProt = 0, dummy = 0;
    if (!VirtualProtect(&vtbl[VTABLE_IDX_RESET], sizeof(void *) * 2, PAGE_READWRITE, &oldProt)) {
        return 0;
    }
    if (vtbl[VTABLE_IDX_RESET] != (void *)hkReset) {
        g_origReset = (PFN_Reset)vtbl[VTABLE_IDX_RESET];
        vtbl[VTABLE_IDX_RESET] = (void *)hkReset;
    }
    if (vtbl[VTABLE_IDX_PRESENT] != (void *)hkPresent) {
        g_origPresent = (PFN_Present)vtbl[VTABLE_IDX_PRESENT];
        vtbl[VTABLE_IDX_PRESENT] = (void *)hkPresent;
    }
    VirtualProtect(&vtbl[VTABLE_IDX_RESET], sizeof(void *) * 2, oldProt, &dummy);
    g_hookedVtbl = pVtbl;

    log_msg("Hooked IDirect3DDevice9=0x%08X vtbl=0x%08X (Reset=%p Present=%p)",
            pDev, pVtbl, (void *)g_origReset, (void *)g_origPresent);
    return 1;
}

/* ============================================================================
 * Worker thread & DllMain
 * ============================================================================ */
static DWORD WINAPI worker_thread(LPVOID unused) {
    (void)unused;
    log_msg("Worker started; waiting for Steam unpack...");

    HMODULE ntdll = GetModuleHandleA("ntdll.dll");
    void *rtlEnter = ntdll ? (void *)GetProcAddress(ntdll, "RtlEnterCriticalSection") : NULL;
    DWORD t0 = GetTickCount();

    while (GetTickCount() - t0 < 60000u) {
        uint32_t iatVal = 0;
        if (rtlEnter && read_u32_safe(ADDR_IAT_ENTER_CS, &iatVal) &&
            iatVal == (uint32_t)(uintptr_t)rtlEnter) {
            break;
        }
        Sleep(50);
    }

    /* Let united_dlc.dll (~625ms), QOL.dll & MercsKillCounter.dll finish init */
    log_msg("Unpack detected after %lu ms; waiting 1200ms for peer plugins...", GetTickCount() - t0);
    Sleep(1200);

    int gameHooked = install_game_hooks();
    int d3dHooked = 0;
    for (;;) {
        if (!gameHooked) gameHooked = install_game_hooks();
        if (try_hook_device()) d3dHooked = 1;
        Sleep((gameHooked && d3dHooked) ? 1000 : 250);
    }
    return 0;
}

BOOL WINAPI DllMain(HMODULE hInst, DWORD reason, LPVOID reserved) {
    (void)reserved;
    if (reason == DLL_PROCESS_ATTACH) {
        g_hModule = hInst;
        DisableThreadLibraryCalls(hInst);
        InitializeCriticalSection(&g_lock);

        DWORD len = GetModuleFileNameA(hInst, g_dllDir, MAX_PATH);
        while (len > 0 && g_dllDir[len - 1] != '\\' && g_dllDir[len - 1] != '/') {
            len--;
        }
        g_dllDir[len] = '\0';

        char debugDir[MAX_PATH];
        _snprintf(debugDir, MAX_PATH - 1, "%sdebug", g_dllDir);
        debugDir[MAX_PATH - 1] = '\0';
        CreateDirectoryA(debugDir, NULL);

        _snprintf(g_logPath, MAX_PATH - 1, "%s\\MercsLoadout.log", debugDir);
        g_logPath[MAX_PATH - 1] = '\0';

        _snprintf(g_iniPath, MAX_PATH - 1, "%sMercsLoadout_presets.ini", g_dllDir);
        g_iniPath[MAX_PATH - 1] = '\0';

        _snprintf(g_hudIniPath, MAX_PATH - 1, "%sMercsKillCounter.ini", g_dllDir);
        g_hudIniPath[MAX_PATH - 1] = '\0';

        _snprintf(g_iconsPath, MAX_PATH - 1, "%sMercsLoadout_icons.bin", g_dllDir);
        g_iconsPath[MAX_PATH - 1] = '\0';

        load_icons_bin();
        load_hud_options();
        load_presets_ini();
        log_msg("MercsLoadout v2 loaded (icons=%u, presets=%s)", (unsigned)g_iconCount, g_iniPath);

        HANDLE th = CreateThread(NULL, 0, worker_thread, NULL, 0, NULL);
        if (th) CloseHandle(th);
    }
    return TRUE;
}
