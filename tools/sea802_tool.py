#!/usr/bin/env python3
"""SEA802-Z01 (HC32L130), AVATTO N-TRV16 (HC32L136) i AVATTO TRV06 (HC32L130): odczyt, sprawdzenie i wgranie łatki
regulatora przez SWD (pyOCD).
Rodzaj głowicy narzędzie rozpoznaje samo po odczycie (i przełącza cel SWD).

Tryb konsolowy (domyślny):
  python sea802_tool.py                       odczyt 2x, kopia, analiza, pytanie o wgranie
  python sea802_tool.py --read-only           tylko odczyt, kopia i analiza
  python sea802_tool.py --set kp=18 ti=200    wgranie z własnymi nastawami domyślnymi
  python sea802_tool.py --park 0 --battery nimh --cutoff 2.35
                                              bez pytań: zawór zamknięty po rozładowaniu, akumulatorki,
                                              odcięcie przy 2,35 V (suma 2 ogniw w spoczynku)
  python sea802_tool.py --restore-stock       zdjęcie łatki (stock odtworzony z tego, co jest na głowicy)
  python sea802_tool.py --restore-backup F    wgranie kodu 0x0000..0xF7FF z kopii (np. po przerwanym wgrywaniu)
  python sea802_tool.py --file dump.bin       analiza pliku, bez sondy
  python sea802_tool.py --target hc32l136 --label avatto --wait 60
                                              głowica AVATTO (HC32L136); --wait: MCU śpi,
                                              wybudzaj głowicę pokrętłem/przyciskiem
  python sea802_tool.py --target hc32l136 --comp on   AVATTO z kompensacją nagrzewania czujnika
  python sea802_tool.py --label trv06 --wait 60   AVATTO TRV06 (ten sam cel co SEA802, rozpoznawana po odczycie)
  python sea802_tool.py --stock on            oryginalny algorytm głowicy zamiast PI (SEA802 v11 / AVATTO v8 / TRV06 v1);
                                              parkowanie, odcięcie, okno z DP 145 i raporty zostają z łatki
GUI w przeglądarce:
  python sea802_tool.py --web                 http://127.0.0.1:8802

Wymaga: pip install pyocd. Dla J-Link/Flasher: zainstalowany pakiet Segger J-Link.
Narzędzie zapisuje tylko obszar kodu (SEA802 0x0000..0xF7FF, AVATTO 0x0000..0xF9FF, TRV06 0x0000..0x7DFF) i sektor nastaw
łatki (SEA802 0xF800, AVATTO 0xFA00, TRV06 0x7E00) na życzenie. Ustawienia, harmonogram i historia głowicy nie są ruszane;
w TRV06 podpis układu pod 0xF000 (bez niego firmware staje) i obszar OTA 0x8000.. też nie.
"""
import argparse
import base64
import datetime
import hashlib
import json
import os
import re
import secrets
import struct
import sys
import threading
import time
import zlib

FLASH_SIZE = 0x10000
SECTOR = 0x200
U_MAGIC = 0x55565254          # TRVU (Zigbee settings record, both heads)
NVIC_ISER = 0xE000E100
GPIO_PAOUT = 0x40020D08      # GPIO port A output; port B/C/D +0x40/+0x80/+0xC0
# sha256[:16] of each 512 B sector of the stock code area 0..free_start (no stock bytes, just fingerprints)
AVATTO_SECTOR_SHA = [
    "b2bc902c0ed2dc5e", "2f630d334cb58b32", "95c2a2472e798da6", "e97870e99de5cdc2", "2620070c9e27c26b", "49361c14dcf794e0",
    "ff4ab135d57731d7", "fd31f62692cc11d8", "8d0d79ae7d5cb517", "c062ba7b179cc8a0", "5ada2cf798f27247", "73ac712578314e72",
    "38da1352ca9cbc4f", "7f01d8c1a0e2da8a", "23a69673ad291348", "d561bd73260b4bff", "b89c8bd3966c8fe3", "689e13813b8ce65c",
    "2137149664bdf5b3", "818a3c5d5d76c666", "2194ffa5531ecd29", "cff292a2664e7823", "99ae2301ea413996", "e8b10cc1f7708c88",
    "b27518ad6f7c6207", "20554f8518a0c798", "4ddb2b3f9db4bdc4", "83450563932e5036", "a631302710fe6e84", "31b1b8f2291d4f59",
    "534b5983dbdff3ce", "c4d51ea58f1b293b", "6e7bf367a852a03f", "a2dd7c3ed2b7f36a", "97681f48be5e31d2", "6aeb53fb77433c95",
    "b906df1f6d309716", "016407411b297531", "3a874ca2ffbb12e2", "1f3548f6e9428b51", "83ef2af3a748c368", "0899b4a148e2b9a0",
    "7f8ea4cbeea06eac", "c050d0f4f7383523", "557f3d95195d3d0e", "5217f76ea9d90047", "c2b155466e008b3a", "0d89aa21ec6b30f1",
    "76e83742b6696114", "8b4600239111cf27", "c8b636e3e2fad6d5", "8a68da0392a10b9e", "2ee1ad053961e650", "9e23792f6ec9cc93",
    "7c64e161f8868e60", "f72d5754264fe687", "59903a3b701b9f5d", "f30c3d33a6f62d3e", "e4d29891964b67a1", "76be098d38928074",
    "90c35f59dff8c11e", "062175b99641c192", "217ba1f514567eb1", "f97985428c36ce18",
]
T6_SECTOR_SHA = [
    "6eb308fbf6f25808", "1e45a5cb68afd4f4", "02fa8450a7260498", "289cd3cd226d66d6", "3d61bde0162e4fd0", "4968aa8f8737b058",
    "9f56cda75fefeab9", "9f56cda75fefeab9", "5c605e3a10ca7e75", "2d8f3b48a7ac844d", "69ad98a0224d6a33", "ecf01a55e78cfef3",
    "a71502972bb49824", "2b1b161b432612ed", "24d0658cffab4d2f", "25e02378453530e7", "4f5b684ee7af9f9e", "a8dc666214358964",
    "6340dba1dc5e24fa", "7cb57f3de990742e", "6b8070a11ee75c2a", "9564059dc146e549", "3ae02edc2c1fdd21", "e74003b79fc9bb85",
    "484152301f591a07", "b1f1f11d45d7cb9f", "4f7bca1efdef239c", "15e969781b3326f9", "d5d56f554ae4432a", "4cfe913e402f454c",
    "9f77b0160c7706da", "04d1b669a679fdbf", "a5cf3b9fc1454563", "ca5b8880cabdc914", "e548e443d5dff5b1", "fec675c04cd4d6dc",
    "fce6384cc231ddbc", "b06081a6a3db222c", "fc136b7041c33352", "0d5a961c0bae98cc", "35775ed04be601cf", "75ceaee987a194aa",
    "29a05112bcfd0c9c", "30dc35b5439fbfea", "c9398c64b46b06cb",
]
SEA802_SECTOR_SHA = [
    "50f1858d7ddb70f2", "f83511dd05579342", "cba9dbb13f8a6ca4", "eefcae51473ff3e0", "21b0bad34a2d21de", "678994e476b1d2af",
    "5db32d14de2172bd", "31e749393a623c83", "ea6b739b1aac5ffe", "921e48292c4af745", "fbb3034a7f367dd5", "92bb72695c3e3a2b",
    "e06ea6459e2a2ca7", "9fa9978611da7a30", "7d7c36f66a679a3f", "5d6b4c5f9a16de29", "b06d1e3dbbdb016b", "165ea105a9137ee1",
    "5dd40e991bdd71c1", "786b937374dfc21a", "0fe554d937db84de", "854fb2e4faff15d1", "e9cdd61c5dad8e0b", "3876dcfc4ad43cfb",
    "50a2bf9aba75979f", "195dd28c061252cd", "a3ebdd474f31c78b", "63757ea587608420", "9f42a4a1e6ff603a", "05dc594db67ea9b8",
    "b904d4ad9630973b", "e16b1237064e4061", "341ba1ee51b95aa2", "94e0eff3942b7d5b", "b387c98ae73c7d31", "185a3dabcdd9ef89",
    "39ea287d07dc2c13", "47c8e74e23a1f657", "b8de0dcd69323b80", "40147fb4585e38f3", "ec0ad3146fc14666", "37adcab5dc7b9f3b",
    "cc29b552b2fb91c8", "fd6f658df02c6886", "472f5ebdd777f989", "4d4df3344ff2f695", "dbc969bde242f043", "f47df3b3fa5a98b7",
    "e5b05937815cdb9c", "d1169c6fefe4d349", "31cf2fe6a5bc9a35", "31e8450c22e62b26", "f3aacec161bf0767", "246da295ea86fc23",
    "0292df03d6f810bf", "3d8b67cab8cc7bd5", "d858f50ec6a1f8eb", "63ddd89b6d53ccb1", "5745d631e7bf099d", "a5915e31f8fff836",
    "0782908e01056b06", "decc0254269399bc", "6c84e2755a361b3b", "68e5069bf3c2079f", "af610714917ece5a", "9a5adf2602b47c15",
    "443d441540ef7a28", "6bd92d9289b9aeae", "28873029e898fd03", "7d5fb53d05dd589f", "56a1d1fd2023a9dc", "a3500507e030b54f",
    "b8a2de99ef9e2ff7", "33189500737fe111", "96db1b5f11ff1b1b", "8e5f2f284ed3fdb6", "654284a4fe72387f", "68b9e24f964611fb",
    "b7cc14b2351e54f5", "a62e0e4a9f3a5e72", "73afa4437e10d107", "9359e1bfc692541f", "acf411987bdfaab8", "fc34b54868ae6d85",
    "7b3fbeca4e3db1f2", "1f6dd46b5a3fb9ab", "5f92d3468b40cb1a", "52fdbcc36db435b5", "ebd89f6d270ff1f8", "d203083b5c0f4c0a",
    "cb4de2c513716460", "e100c1028c0f274d", "b8847db2497da4d3",
]

# >>> PAYLOAD (generated by tools/embed_payload.py from build/sea802_trv_code.bin) >>>
PATCH = {'version': 12,
 'base': 47360,
 'payload': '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',
 'payload_sha': '9cd9b8c31a39c1ce57c500f728a610abe327a258cc823a5a1078937e0c8d7655',
 'sites': [[43668, 'fef7aefb', '02f042fa'], [43730, 'faf735fb', '01f0e3fa'], [43816, 'fff7a8fa', '01f012fd']],
 'target_code_sha': 'e2905204d66bbcfd7e4d38a8719cf1e47240fad9a0f243cddc1fbd9221164c55',
 'sym': {'state': 536878848, 'cfg': 536878920, 'link': 536878988},
 'off': {'integ': [12, '<i'],
         'u_pm': [36, '<h'],
         'err_dc': [38, '<h'],
         'tctrl_dc': [40, '<h'],
         'cmd_pm': [50, '<H'],
         'moves': [56, '<H'],
         'closed': [58, '<B'],
         'mode': [65, '<B'],
         'park': [67, '<B'],
         'ext_temp': [4, '<h'],
         'ext_valid': [6, '<B']}}
# <<< PAYLOAD <<<
# >>> PAYLOAD_AV (generated by tools/embed_payload.py --profile avatto from avatto/build/avatto_trv_code.bin) >>>
PATCH_AV = {'version': 12,
 'base': 32768,
 'payload': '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',
 'payload_sha': 'd3b3664ce419e4a182b6d777cecfebd777ce907e5b04addfc6b278446f01afc9',
 'sites': [[28028, 'fdf7e2fd', '02f014fc'],
           [28058, 'fef767fe', '02f075f9'],
           [28062, 'fcf7dffd', '02f011fb'],
           [28070, 'fbf757f8', '02f04bfb'],
           [25644, '01f042fa', '02f09af8'],
           [25722, 'fff7a9fe', '02f099fa'],
           [23474, '844800780028', '03f05dfa42e0'],
           [8546, 'fef7b3fd81004018', '06f037fc00bf00bf'],
           [8134, '9c48', '37e0']],
 'target_code_sha': 'ae94d9567b2611444fe169ba4f8adcbe6591e04afaf255c82d3bf5f32d63b475',
 'sym': {'state': 536878848, 'cfg': 536878936, 'link': 536879004},
 'off': {'integ': [8, '<i'],
         'u_pm': [32, '<h'],
         'err_dc': [34, '<h'],
         'tctrl_dc': [36, '<h'],
         'cmd_pm': [46, '<H'],
         'moves': [52, '<H'],
         'closed': [54, '<B'],
         'mode': [61, '<B'],
         'park': [63, '<B'],
         'mv': [78, '<H'],
         't_raw': [80, '<H'],
         'ext_temp': [4, '<h'],
         'ext_valid': [6, '<B']}}
# <<< PAYLOAD_AV <<<
# >>> PAYLOAD_T6 (generated by tools/embed_payload.py --profile trv06 from trv06/build/trv06_code.bin) >>>
PATCH_T6 = {'version': 12,
 'base': 23040,
 'payload': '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',
 'payload_sha': '87840f54661846345653e88b84e2cb1579fa5dddeeff2824a2dbb8ba8b963699',
 'sites': [[14646, '01f0f3fb', '02f053fe'],
           [14650, '00f057ff', '02f095ff'],
           [18632, '00f0f0fc', '01f0c0fd'],
           [14974, '01f0d3fc', '02f04dfb'],
           [17386, '00f095fc', '02f0f7fe'],
           [15814, '00f049f8', '03f0d5f9'],
           [14788, 'f94f0000', 'c5710000']],
 'target_code_sha': '16bc1339a13004a96adbd8308bfeab3636c539261e59afd0ecf00783ff5893c9',
 'sym': {'state': 536878080, 'cfg': 536878184, 'link': 536878252},
 'off': {'integ': [8, '<i'],
         'u_pm': [32, '<h'],
         'err_dc': [34, '<h'],
         'tctrl_dc': [36, '<h'],
         'cmd_pm': [46, '<H'],
         'moves': [52, '<H'],
         'closed': [54, '<B'],
         'mode': [61, '<B'],
         'park': [63, '<B'],
         'mv': [66, '<H'],
         'raw_ntc': [70, '<H'],
         'pos': [64, '<H'],
         'stroke_ms': [76, '<I'],
         'ext_temp': [4, '<h'],
         'ext_valid': [6, '<B']}}
# <<< PAYLOAD_T6 <<<
PATCHES = {"sea802": PATCH, "avatto": PATCH_AV, "trv06": PATCH_T6}

# name, short, signed, min, max, description. One order for every head: core_params_t in common/trv_core.h
# (the same DP 148 index in Zigbee2MQTT). Only the battery limits differ; min == max = not used on that head.
def core_fields(cells, cut, exit_rng, nexit_rng, margin, hoff=False, comp=False):
    return [
        ("kp_pm_per_dc", "kp", False, 1, 50, "wzmocnienie, ‰ skoku na 0,1 °C (12 = 12 %/°C)"),
        ("ti_min", "ti", False, 10, 600, "czas całkowania, min"),
        ("open_pm", "open", False, 0, 500, "offset wyjścia, ‰ skoku"),
        ("max_pm", "max", False, 100, 1000, "maks. otwarcie, ‰ skoku"),
        ("close_pm", "close", False, 0, 200, "wyjście poniżej → zamknięcie (2× do otwarcia), ‰"),
        ("deadband_dc", "db", False, 0, 10, "martwa strefa całki, 0,1 °C"),
        ("min_step_pm", "step", False, 10, 300, "najmniejszy ruch, ‰ skoku"),
        ("min_interval_s", "interval", False, 60, 3600, "min. odstęp małych ruchów, s"),
        ("big_step_pm", "big", False, 50, 1000, "otwarcie o tyle ‰ idzie od razu"),
        ("i_init_pm", "iinit", False, 0, 1000, "start całki po resecie, ‰"),
        ("head_comp_dc", "hcomp", True, -50, 50, "kompensacja czujnika głowicy przy pełnym otwarciu, 0,1 °C"),
        ("boost_err_dc", "berr", False, 1, 20, "próg uchybu dla boost, 0,1 °C"),
        ("boost_pm", "boost", False, 0, 200, "krok boost, ‰ (0 = wyłączony)"),
        ("boost_period_s", "bper", False, 60, 3600, "okres boost, s"),
        ("batt_park_pm", "park", False, 0, 1000, "otwarcie przy rozładowanej baterii, ‰ skoku"),
        ("batt_exit_mv", "bexit", False, exit_rng[0], exit_rng[1],
         f"alk.: wyjście z parkowania od, mV (min. odcięcie + {margin})"),
        ("ext_timeout_s", "exttmo", False, 300, 14400, "ważność temperatury zewnętrznej, s"),
        ("report_full_min", "refresh", False, 30, 1440, "pełny zestaw raportów co, min"),
        ("int_band_dc", "iband", False, 0, 50, "całkowanie tylko przy |uchyb| ≤, 0,1 °C (0 = zawsze)"),
        ("batt_type", "batt", False, 0, 1, "ogniwa: 0 alkaliczne/litowe, 1 akumulatorki NiMH"),
        ("nimh_park_mv", "npark", False, cut[0], cut[1], f"NiMH: odcięcie (parkowanie) poniżej, mV, suma {cells} ogniw w spoczynku"),
        ("nimh_exit_mv", "nexit", False, nexit_rng[0], nexit_rng[1], f"NiMH: wyjście z parkowania od, mV (min. odcięcie + {margin})"),
        ("batt_park_mv", "bpark", False, cut[0], cut[1], f"alk.: odcięcie (parkowanie) poniżej, mV, suma {cells} ogniw w spoczynku"),
        ("kd_pm", "kd", False, 0, 50, "człon D przy czujniku pokojowym: ‰ skoku na 0,1 °C zmiany w 20–30 min (0 = wył.)"),
        ("d_sample_s", "dper", False, 120, 1800, "próbkowanie członu D, s (zmiana liczona z 2–3 próbek)"),
        ("stock_thermostat", "stock", False, 0, 1, "1 = oryginalny algorytm głowicy zamiast PI (parkowanie, okno DP 145, raporty z łatki)"),
        ("rezero_h", "rezero", False, 0, 168, "domknięcie do oporu po tylu h bez zamknięcia (0 = nigdy)"),
        ("head_offset_dc", "hoff", True, 0, 60 if hoff else 0, "odejmowane od czujnika głowicy, 0,1 °C (TRV06: stock 3,0 °C)"),
        ("batt_cal_pm", "bcal", False, 800, 1300, "skala pomiaru baterii, ‰ (1000 = bez korekty)"),
        ("sensor_comp", "comp", False, 0, 1 if comp else 0, "kompensacja nagrzewania czujnika (stock N-TRV16, do 1,7 °C): 0 wył., 1 wł."),
    ]


FIELDS_SEA802 = core_fields(2, (2000, 2600), (2100, 3000), (2400, 2900), 150)
FIELDS_AV = core_fields(3, (3000, 3900), (3100, 4500), (3600, 4350), 200, comp=True)
FIELDS_T6 = core_fields(2, (1800, 2600), (2000, 3000), (2100, 2900), 150, hoff=True)


def x_map_av(ver, i):
    """N-TRV16 snapshots written by v7/v8 (own numbering) -> shared numbering (v9)"""
    old = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 29, 26, 23, 24, 25]
    return (old[i] if i < len(old) else None) if ver <= 8 else i


def x_map_t6(ver, i):
    """TRV06 v1: 26 head_offset, 27 batt_cal, 28 rezero"""
    return (26 if i == 28 else i + 1) if ver <= 1 and 26 <= i <= 28 else i


STEPS = {"park": 100, "npark": 50, "bpark": 50}       # park in 10 % steps, cut-off voltages in 0.05 V steps
CUT_STEP = 50
CUT_FIELD = {0: "bpark", 1: "npark"}                    # cut-off parameter of each cell type
CUT_KEY = {0: "cut_alk", 1: "cut_nimh"}                 # same in the Zigbee record / user_set
BATT_NAMES = {0: "alkaliczne/litowe", 1: "akumulatorki NiMH"}
MODES = ["PI", "OFF", "ochrona przed mrozem", "okno", "pełne otwarcie (On / boost)", "tryb specjalny", "brak adaptacji",
         "parkowanie (bateria)", "PI, czujnik zewn.", "okno (czujnik zewn.)", "oryginalny algorytm (stock)",
         "błąd czujnika", "odkamienianie"]                    # regulator_mode, the same on every head

PROFILES = {
    "sea802": dict(key="sea802", name="SEA802-Z01", mcu="HC32L130", target="hc32l130", code_end=0xF800, usercfg=0xF800,
                   free_start=0xB884, stock_name="CLAP801-APP 1.0.0",
                   stock_code_sha="af1ac49e89aa92c2fe3c836ebe51620961adf4f3c352978e9f8cfaf7db144975",
                   sector_sha=SEA802_SECTOR_SHA, p_magic=0x50565254, s_magic=0x53565254, fields=FIELDS_SEA802,
                   cells=2, cut=(2000, 2600), exit_margin=150, stock_crit=2150, has_comp=False,
                   motor=[(GPIO_PAOUT, 0xC0)], data_sectors=(0xFA00, 0xFC00, 0xFE00), modes=MODES,
                   batt_warn=2400, dps="DP 139, DP 142 i DP 143",
                   legacy={"kp", "ti", "park", "batt", "npark", "bpark", "kd", "comp"}, x_map=None),
    "avatto": dict(key="avatto", name="AVATTO N-TRV16", mcu="HC32L136", target="hc32l136", code_end=0xFA00, usercfg=0xFA00,
                   free_start=0x7FFC, stock_name="firmware MCU vjpaih9f",
                   stock_code_sha="18348f6a9b77b3b9d8fc7e14513063f3347a272604cd3702f1d7cc89ad639e98",
                   sector_sha=AVATTO_SECTOR_SHA, p_magic=0x41565254, s_magic=0x54535641, fields=FIELDS_AV,
                   cells=3, cut=(3000, 3900), exit_margin=200, stock_crit=3450, has_comp=True,
                   motor=[(GPIO_PAOUT, 0x06), (GPIO_PAOUT + 0xC0, 0x80)], data_sectors=(0xFC00, 0xFE00), modes=MODES,
                   batt_warn=3600, dps="DP 139, DP 142, DP 143 i DP 144",
                   legacy={"kp", "ti", "park", "batt", "npark", "bpark", "comp", "kd"}, x_map=x_map_av),
    "trv06": dict(key="trv06", name="AVATTO TRV06", mcu="HC32L130", target="hc32l130", code_end=0x7E00, usercfg=0x7E00,
                  free_start=0x5864, stock_name="firmware MCU hvaxb2tc 1.0.0",
                  stock_code_sha="3206c9252c21a143405a389628f2e802553910e86f4369d5c0f93ef04d204e65",
                  sector_sha=T6_SECTOR_SHA, p_magic=0x50365254, s_magic=0x53365254, fields=FIELDS_T6,
                  cells=2, cut=(1800, 2600), exit_margin=150, stock_crit=0, has_comp=False,
                  motor=[(GPIO_PAOUT, 0x300)], data_sectors=(0xF000, 0xF200), modes=MODES,
                  batt_warn=0, dps="DP 139, DP 142 i DP 143",
                  legacy={"kp", "ti", "park", "batt", "npark", "bpark", "kd", "comp"}, x_map=x_map_t6),
}
TARGET_PROFILE = {"hc32l130": "sea802", "hc32l136": "avatto"}


def set_profile(key):
    """Switch every head-specific constant used by the image logic, CLI and GUI."""
    p = PROFILES[key]
    globals().update(PROF=p, CODE_END=p["code_end"], USERCFG=p["usercfg"], FREE_START=p["free_start"],
                     STOCK_NAME=p["stock_name"], STOCK_CODE_SHA=p["stock_code_sha"], STOCK_SECTOR_SHA=p["sector_sha"],
                     P_MAGIC=p["p_magic"], S_MAGIC=p["s_magic"], PATCH=PATCHES[key], FIELDS=p["fields"],
                     CUT_MIN=p["cut"][0], CUT_MAX=p["cut"][1], EXIT_MARGIN=p["exit_margin"],
                     STOCK_CRIT=p["stock_crit"], CELLS=p["cells"], MODES=p["modes"])


class using:
    """with using("avatto"): ... - temporary profile switch"""
    def __init__(self, key):
        self.key = key

    def __enter__(self):
        self.prev = PROF["key"]
        set_profile(self.key)

    def __exit__(self, *a):
        set_profile(self.prev)


set_profile("sea802")


# ------------------------------------------------------------------ image logic
def sha(b):
    return hashlib.sha256(bytes(b)).hexdigest()


def payload():
    p = zlib.decompress(base64.b64decode(PATCH["payload"]))
    assert sha(p) == PATCH["payload_sha"], "uszkodzony payload"
    return p


# Hooks used only by older versions of the patch (stock bytes): restored to stock on update, never written.
# SEA802 v6 / AVATTO v3 had a mode lock on the knob/buttons (dropped: it also blocked entering pairing).
LEGACY_SITES = {
    "sea802": [(0x2AD4, "59400000"),        # v6: button handler pointer (FUN_00002aa4)
               (0x4002, "00f0cbf8")],       # v6: bl 0x419c (knob)
    "avatto": [(0x6D8A, "fcf76df9")],       # v3: bl 0x3068 (button/knob events)
}


def sites():
    cur = [(a, bytes.fromhex(o), bytes.fromhex(n)) for a, o, n in PATCH["sites"]]
    have = {a for a, _, _ in cur}
    return cur + [(a, bytes.fromhex(o), bytes.fromhex(o)) for a, o in LEGACY_SITES.get(PROF["key"], []) if a not in have]


def hook_sectors():
    return sorted({a // SECTOR * SECTOR for a, _, _ in sites()})


def unpatch(img):
    """Image with our hooks restored and the free area blank: equals stock for any patch version."""
    b = bytearray(img)
    for a, orig, _ in sites():
        b[a:a + len(orig)] = orig
    b[PATCH["base"]:CODE_END] = b"\xff" * (CODE_END - PATCH["base"])
    return b


def params_of(img):
    base = PATCH["base"]
    magic, version = struct.unpack_from("<IH", img, base)
    if magic != P_MAGIC:
        return None
    n = min(len(FIELDS), 32)
    vals = {}
    for i, f in enumerate(FIELDS[:n]):
        vals[f[1]] = struct.unpack_from("<h" if f[2] else "<H", img, base + 6 + 2 * i)[0]
    return {"version": version, "values": vals}


def params_region():
    b = PATCH["base"] + 6
    return b, b + 2 * len(FIELDS)


def cut_valid(mv):
    return isinstance(mv, int) and CUT_MIN <= mv <= CUT_MAX


def user_cfg(img):
    """Settings written over Zigbee (0xF800). v2 record: magic kp ti park sum; v3 adds batt_type + sum3;
    v4 adds the cut-off voltages (alkaline, NiMH) + sum4; SEA802 v9 / AVATTO v6 add Kd + its sum at offset 28.
    Like the firmware, each part counts only with its sum."""
    magic, kp, ti, park, s, bt, s3, ca, cn, s4, comp, s5, _rsv, kd, skd = struct.unpack_from("<I" + "H" * 14, img, USERCFG)
    if magic != U_MAGIC:
        blank = set(img[USERCFG:USERCFG + SECTOR]) == {0xFF}
        return {"present": False, "blank": blank}
    ok = s == (0x5A5A + kp + ti + park) & 0xFFFF
    has_bt = bt <= 1 and s3 == (0xA5A5 + kp + ti + park + bt) & 0xFFFF
    has_cut = s4 == (0x5AA5 + kp + ti + park + bt + ca + cn) & 0xFFFF
    has_comp = PROF["has_comp"] and comp <= 1 and s5 == (0x55AA + kp + ti + park + bt + ca + cn + comp) & 0xFFFF
    return {"present": True, "valid": ok, "kp": kp, "ti": ti, "park_pct": park / 10, "park_pm": park,
            "batt": bt if has_bt else None,
            "cut_alk": ca if has_cut and cut_valid(ca) else None, "cut_nimh": cn if has_cut and cut_valid(cn) else None,
            "comp": comp if has_comp else None,
            "kd": kd if ok and kd <= 50 and skd == (0xA55A + kd) & 0xFFFF else None,
            "params": None}


X_MAGIC = 0x58565254          # "TRVX": snapshot of the parameters set over Zigbee (DP 148), right after the record


def snapshot_of(img):
    """SEA802 v10 / AVATTO v7: parameters set over Zigbee, at USERCFG + 32: magic n ver mask[4] vals[n] sum.
    Like the firmware: only with a valid v2 part of the record and a valid sum; only masked, non-legacy,
    in-range values count. Returns {"n", "ver", "mask", "vals", "params": {short: value}} or None."""
    uc = user_cfg(img)
    if not (uc.get("present") and uc.get("valid")):
        return None
    a = USERCFG + 32
    magic, n, ver, *mw = struct.unpack_from("<IHH4H", img, a)
    if magic != X_MAGIC or n > 64:
        return None
    vals = list(struct.unpack_from("<" + "H" * (n + 1), img, a + 16))
    if (0x5A5A + n + sum(mw) + sum(vals[:n])) & 0xFFFF != vals[n]:
        return None
    mask = mw[0] | (mw[1] << 16)
    # snapshots of older versions may use another index order: brought to the current one (shared core),
    # written back that way on install; one already in the current order and size stays byte for byte
    xm = PROF.get("x_map")
    N = len(FIELDS)
    if n == N and all((xm(ver, i) if xm else i) == i for i in range(n)):
        nv, nm, nver = list(vals[:n]), mask, ver
    else:
        nv, nm, nver = [0] * N, 0, PATCH["version"]
        for i in range(min(n, 32)):
            j = xm(ver, i) if xm else i
            if j is not None and j < N:
                nv[j] = vals[i]
                if mask >> i & 1:
                    nm |= 1 << j
    params = {}
    for i, (name, short, signed, lo, hi, _) in enumerate(FIELDS):
        v = nv[i] - 0x10000 if signed and nv[i] >= 0x8000 else nv[i]
        if nm >> i & 1 and short not in PROF["legacy"] and lo <= v <= hi:
            params[short] = v
    return {"n": N, "ver": nver, "mask": nm, "vals": nv, "params": params, "ver_read": ver}


def snapshot_bytes(sn):
    n, mask, vals = sn["n"], sn["mask"], [v & 0xFFFF for v in sn["vals"]]
    mw = [(mask >> (16 * k)) & 0xFFFF for k in range(4)]
    return struct.pack("<IHH4H", X_MAGIC, n, sn["ver"], *mw) + struct.pack("<" + "H" * n, *vals) + \
        struct.pack("<H", (0x5A5A + n + sum(mw) + sum(vals)) & 0xFFFF)


def user_record(kp, ti, park_pm, batt, cut_alk, cut_nimh, comp=None, kd=None):
    """SEA802: record v4 (+ reserved 0xFFFF). AVATTO: v4 + heat compensation + sum5 + reserved.
    Both: Kd + sum at offset 28 when known (SEA802 v9 / AVATTO v6).
    (SEA802 v6 / AVATTO v3 kept a mode-lock flag in the reserved word; later versions ignore it.)"""
    flags = 0xFFFF
    rec = struct.pack("<IHHHH", U_MAGIC, kp, ti, park_pm, (0x5A5A + kp + ti + park_pm) & 0xFFFF)
    rec += struct.pack("<HH", batt, (0xA5A5 + kp + ti + park_pm + batt) & 0xFFFF)
    rec += struct.pack("<HHH", cut_alk, cut_nimh, (0x5AA5 + kp + ti + park_pm + batt + cut_alk + cut_nimh) & 0xFFFF)
    if PROF["has_comp"]:
        comp = comp or 0
        rec += struct.pack("<HHH", comp, (0x55AA + kp + ti + park_pm + batt + cut_alk + cut_nimh + comp) & 0xFFFF,
                           flags)
    else:
        rec += struct.pack("<HHH", flags, flags, flags)
    if kd is not None:
        rec += struct.pack("<HH", kd, (0xA55A + kd) & 0xFFFF)
    return rec + b"\xff" * (SECTOR - len(rec))


def field_index(short):
    return [f[1] for f in FIELDS].index(short)


def battery_settings(img):
    """Effective park position and cell type: the Zigbee record wins over the image defaults (as in the firmware)."""
    prm = params_of(img)
    img_vals = prm["values"] if prm and prm["version"] == PATCH["version"] else None
    uc = user_cfg(img)
    park_pm = batt = comp = None
    cut = {0: None, 1: None}
    src = {}
    zb = f"Zigbee (0x{USERCFG:04X})"
    if img_vals:
        park_pm, batt = img_vals["park"], img_vals["batt"]
        cut = {t: img_vals[CUT_FIELD[t]] for t in (0, 1)}
        comp = img_vals.get("comp") if PROF["has_comp"] else None
        src = {"park": "obraz", "batt": "obraz", "cut_alk": "obraz", "cut_nimh": "obraz", "comp": "obraz"}
    if uc.get("present") and uc.get("valid"):
        if uc["park_pm"] <= 1000:
            park_pm, src["park"] = uc["park_pm"], zb
        if uc["batt"] is not None:
            batt, src["batt"] = uc["batt"], zb
        for t in (0, 1):
            if uc[CUT_KEY[t]] is not None:
                cut[t], src[CUT_KEY[t]] = uc[CUT_KEY[t]], zb
        if uc.get("comp") is not None:
            comp, src["comp"] = uc["comp"], zb
    return {"park_pct": None if park_pm is None else park_pm / 10, "batt": batt, "cut": cut, "comp": comp, "src": src}


def exit_mv(values, batt):
    """Voltage at which the firmware leaves park mode: the exit parameter, but at least cut-off + 150 mV."""
    return max(values["nexit" if batt == 1 else "bexit"], values[CUT_FIELD[batt]] + EXIT_MARGIN)


def check_params(values):
    errs = []
    for name, short, signed, lo, hi, _ in FIELDS:
        if short in values:
            v = values[short]
            if not isinstance(v, int) or not lo <= v <= hi:
                errs.append(f"{short}={v} poza zakresem {lo}..{hi}")
            elif short in STEPS and (v - lo) % STEPS[short]:
                errs.append(f"{short}={v}: krok {STEPS[short]}")
    return errs


def build_target(current, action, overrides=None, keep_params=False, clear_user=False, backup=None, user_set=None):
    """Full 64 KB image the device should end with. Data sectors (CODE_END..) always come from `current`.
    restore_backup: code region from `backup`. install/restore_stock: stock taken from `backup` when given
    (repair of a damaged head), otherwise reconstructed from `current`."""
    cur = bytes(current)
    if action == "restore_backup":
        t = bytearray(backup[:CODE_END]) + bytearray(cur[CODE_END:])
    else:
        t = unpatch(backup if backup is not None else cur)[:CODE_END] + bytearray(cur[CODE_END:])
        if action == "install":
            p = payload()
            base = PATCH["base"]
            t[base:base + len(p)] = p
            if keep_params:
                dev = params_of(cur)
                if dev and dev["version"] == PATCH["version"]:
                    s, e = params_region()
                    t[s:e] = cur[s:e]
            for short, v in (overrides or {}).items():
                i = [f[1] for f in FIELDS].index(short)
                struct.pack_into("<h" if FIELDS[i][2] else "<H", t, base + 6 + 2 * i, int(v))
            for a, _, new in sites():
                t[a:a + len(new)] = new
    snap = snapshot_of(cur) if action == "install" and not clear_user else None
    if clear_user:
        t[USERCFG:USERCFG + SECTOR] = b"\xff" * SECTOR
    elif user_set and action == "install":
        # a value chosen when flashing must win also over an older Zigbee record: rewrite that record
        uc = user_cfg(cur)
        if uc.get("present") and uc.get("valid"):
            base = PATCH["base"]

            def img(short):
                return struct.unpack_from("<H", t, base + 6 + 2 * field_index(short))[0]

            def pick(key, short):
                return user_set.get(key, uc[key] if uc.get(key) is not None else img(short))

            t[USERCFG:USERCFG + SECTOR] = user_record(uc["kp"], uc["ti"], user_set.get("park_pm", uc["park_pm"]),
                                                      pick("batt", "batt"), pick("cut_alk", "bpark"),
                                                      pick("cut_nimh", "npark"),
                                                      pick("comp", "comp") if PROF["has_comp"] else None,
                                                      uc.get("kd"))
    if user_set and action == "install" and not clear_user:
        # TRV06 keeps the head's own settings (setpoint, mode, schedule...) at +128 of the same sector
        t[USERCFG + 128:USERCFG + SECTOR] = cur[USERCFG + 128:USERCFG + SECTOR]
    if snap:
        # values set over Zigbee win over the image; one chosen now (different from it) replaces it there
        for short, v in (overrides or {}).items():
            if short in snap["params"] and snap["params"][short] != int(v):
                snap["vals"][field_index(short)] = int(v) & 0xFFFF
        a = USERCFG + 32
        b = snapshot_bytes(snap)
        t[a:a + len(b)] = b
    return bytes(t)


def default_params():
    p = payload()
    img = bytearray(FLASH_SIZE)
    img[PATCH["base"]:PATCH["base"] + len(p)] = p
    return params_of(img)["values"]


def stock_sector_check(img):
    """Compare the stock code area sector by sector with the stock fingerprints of the current profile.
    Returns (blank, mismatched) sector lists; hooks are put back first, so a patched image matches too."""
    base = unpatch(img)
    blank, bad = [], []
    for i, s in enumerate(range(0, FREE_START, SECTOR)):
        e = min(s + SECTOR, FREE_START)
        if set(img[s:e]) == {0xFF}:
            blank.append(s)
        elif hashlib.sha256(bytes(base[s:e])).hexdigest()[:16] != STOCK_SECTOR_SHA[i]:
            bad.append(s)
    return blank, bad


def repair_ok(cur, backup):
    """A damaged head may be rebuilt from `backup` only if both differ just in sectors this tool writes."""
    if backup is None or len(backup) != FLASH_SIZE:
        return False, "brak kopii"
    if not analyze(backup).get("stock_base_ok"):
        return False, f"kopia nie zawiera {STOCK_NAME}"
    allowed = set(hook_sectors()) | set(range(FREE_START // SECTOR * SECTOR, CODE_END, SECTOR))
    extra = [x for x in changed_sectors(unpatch(cur)[:CODE_END], unpatch(backup)[:CODE_END]) if x not in allowed]
    if extra:
        return False, f"różnice poza sektorami łatki: {fmt_sectors(extra)}"
    return True, ""


# Heads the tool recognises but cannot patch (yet): Tuya MCU product key in the image -> name
OTHER_HEADS = {b"hvaxb2tc": "AVATTO TRV06 (_TZE200_hvaxb2tc, 2×AA)"}     # found by its Tuya product key


def known_other(img):
    for key, name in OTHER_HEADS.items():
        i = img.find(b'{"p":"\x00\x00' + key)
        if i >= 0 or img.find(key + b"\x00") >= 0:
            v = img.find(b'"v":"', i if i >= 0 else 0)
            ver = img[v + 6:v + 16].split(b"\x00")[0].decode("ascii", "replace") if v >= 0 else "?"
            return f"{name}, firmware MCU {ver}"
    return None


def analyze(img):
    img = bytes(img)
    r = {"sha_full": sha(img), "sha_code": sha(img[:CODE_END]), "size": len(img)}
    if len(img) != FLASH_SIZE:
        r.update(state="error", summary=f"zły rozmiar obrazu: {len(img)} B")
        return r
    sp, rv = struct.unpack_from("<II", img, 0)
    r["vectors_ok"] = 0x20000000 < sp <= 0x20002000 and rv < FLASH_SIZE and rv & 1 == 1
    if set(img[:CODE_END]) <= {0xFF} or set(img[:CODE_END]) <= {0x00}:
        r.update(state="blank", summary="flash pusty albo nieczytelny (same 0xFF/0x00)")
        return r
    base_ok = sha(unpatch(img)[:CODE_END]) == STOCK_CODE_SHA
    r["stock_base_ok"] = base_ok
    r["user_cfg"] = user_cfg(img)
    if r["user_cfg"].get("present"):
        sn = snapshot_of(img)
        r["user_cfg"]["params"] = sn["params"] if sn else None
    r["profile"] = PROF["key"]
    r["data_sectors"] = {f"{a:#06x}": sum(b != 0xFF for b in img[a:a + SECTOR]) for a in PROF["data_sectors"]}
    hooks = []
    for a, orig, new in sites():
        cur = img[a:a + len(orig)]
        hooks.append({"addr": f"{a:#06x}", "state": "stock" if cur == orig else "v%d" % PATCH["version"] if cur == new else "inny"})
    r["hooks"] = hooks
    prm = params_of(img)
    r["params"] = prm
    r["params_default"] = default_params()
    r["battery"] = battery_settings(img)
    blank, bad = stock_sector_check(img) if not base_ok else ([], [])
    total = len(STOCK_SECTOR_SHA)
    r["stock_sectors_matching"] = total - len(blank) - len(bad)
    # damaged = every non-blank sector is stock of this head and some are erased (interrupted write).
    # Any other firmware (e.g. another head with smaller code and blank space) is "unknown" and left running.
    r["damaged"] = blank if (blank and not bad) else []
    if not base_ok and r["damaged"]:
        r.update(state="damaged", summary=f"USZKODZONY kod stocku: puste sektory {fmt_sectors(r['damaged'])} "
                 "(przerwany zapis). Naprawa z kopii zrobionej przed wgrywaniem.")
        return r
    if not base_ok:
        other = known_other(img)
        if other:
            r.update(state="unknown", other_head=other,
                     summary=f"{other}: inny firmware niż ten, dla którego jest łatka (TRV06: hvaxb2tc 1.0.0). "
                             "Tylko odczyt, wgrywanie zablokowane.")
            return r
        r.update(state="unknown", summary=f"nieznany firmware (inna głowica?): {r['stock_sectors_matching']}/{total} "
                 f"sektorów zgodnych ze stockiem {PROF['name']} {STOCK_NAME}. Tylko odczyt, wgrywanie zablokowane.")
        return r
    if img[:CODE_END] == unpatch(img)[:CODE_END]:
        r.update(state="stock", summary=f"{PROF['name']}: stock {STOCK_NAME}, bez łatki")
        return r
    if prm and prm["version"] == PATCH["version"]:
        same = build_target(img, "install", keep_params=True)[:CODE_END] == img[:CODE_END]
        if same:
            custom = prm["values"] != r["params_default"]
            r.update(state="current", custom_params=custom,
                     summary=f"{PROF['name']}: łatka v{PATCH['version']} aktualna" + (" (własne nastawy)" if custom else ""))
            return r
        r.update(state="patched", summary=f"łatka v{prm['version']} różna od tej w narzędziu (inna kompilacja)")
        return r
    if prm:
        r.update(state="patched", summary=f"starsza łatka v{prm['version']}, można zaktualizować do v{PATCH['version']}")
    else:
        r.update(state="patched", summary="zmiany w obszarze łatki bez bloku nastaw (niepełne wgranie?)")
    return r


def detect_profile(img):
    """Which head this dump belongs to (stock, patched or damaged by the same fingerprints), or None."""
    if PATCHES.get("avatto") is None:
        return PROF["key"]
    for key in [PROF["key"]] + [k for k in PROFILES if k != PROF["key"]]:
        with using(key):
            if analyze(img)["state"] not in ("unknown", "blank", "error"):
                return key
    return None


def plan_steps(cur, target):
    """Ordered steps; after each step the image boots: hooks either stock or pointing at complete code."""
    cur, target = bytes(cur), bytes(target)
    hs = set(hook_sectors())
    steps, work = [], bytearray(cur)
    cur_h = [cur[a:a + len(o)] for a, o, _ in sites()]
    tgt_h = [target[a:a + len(o)] for a, o, _ in sites()]
    if cur_h != tgt_h and any(h != o for h, (_, o, _) in zip(cur_h, sites())):
        nxt = bytearray(work)
        for a, orig, _ in sites():
            nxt[a:a + len(orig)] = orig
        steps.append(("haki → stock", bytes(nxt)))
        work = nxt
    nxt = bytearray(work)
    for s in range(0, FLASH_SIZE, SECTOR):
        if s not in hs:
            nxt[s:s + SECTOR] = target[s:s + SECTOR]
    if nxt != work:
        has_patch = target[PATCH["base"]:CODE_END] != b"\xff" * (CODE_END - PATCH["base"])
        name = "kod łatki" if has_patch else "czyszczenie obszaru łatki"
        if work[USERCFG:USERCFG + SECTOR] != nxt[USERCFG:USERCFG + SECTOR]:
            name += f" + nastawy {USERCFG:#06x}"
        steps.append((name, bytes(nxt)))
        work = nxt
    if bytes(work) != target:
        steps.append(("haki → docelowe", target))
    out, prev = [], cur
    for name, img in steps:
        secs = changed_sectors(prev, img)
        if secs:
            out.append({"name": name, "sectors": secs, "image": img})
        prev = img
    return out


def changed_sectors(a, b):
    return [s for s in range(0, FLASH_SIZE, SECTOR) if a[s:s + SECTOR] != b[s:s + SECTOR]]


def runs(sectors):
    out = []
    for s in sectors:
        if out and out[-1][1] == s:
            out[-1][1] = s + SECTOR
        else:
            out.append([s, s + SECTOR])
    return out


def fmt_sectors(secs):
    return ", ".join(f"{a:#06x}" if b - a == SECTOR else f"{a:#06x}–{b - 1:#06x}" for a, b in runs(secs))


def decode_live(ram, analysis):
    """Decode a full 8 KB RAM image (stock variables + patch state when version matches)."""
    if PROF["key"] == "trv06":
        return decode_live_t6(ram, analysis)
    return decode_live_av(ram, analysis) if PROF["key"] == "avatto" else decode_live_sea802(ram, analysis)


def decode_live_patch(ram):
    """state of the patch from a RAM dump: shared core fields at the offsets embedded with the payload"""
    st = PATCH["sym"]["state"] - 0x20000000
    if struct.unpack_from("<I", ram, st)[0] != S_MAGIC:
        return None
    off = PATCH["off"]

    def f(name, base=st):
        o, fmt = off[name]
        return struct.unpack_from(fmt, ram, base + o)[0]

    lk = PATCH["sym"]["link"] - 0x20000000
    cfg = PATCH["sym"]["cfg"] - 0x20000000
    v = {}
    for i, fd in enumerate(FIELDS):
        v[fd[1]] = struct.unpack_from("<h" if fd[2] else "<H", ram, cfg + 6 + 2 * i)[0]
    mode = f("mode")
    return {"running": True, "mode": MODES[mode] if mode < len(MODES) else str(mode),
            "demand_pct": f("u_pm") / 10, "integral_pct": f("integ") / 10000, "error": f("err_dc") / 10,
            "control_temp": f("tctrl_dc") / 10, "moves": f("moves"), "closed": bool(f("closed")),
            "park": bool(f("park")), "valve_pct": round(f("cmd_pm") / 10),
            "kp": v["kp"], "ti": v["ti"], "kd": v["kd"], "park_pct": v["park"] / 10,
            "comp": v["comp"] if PROF["has_comp"] else None, "rezero_h": v["rezero"],
            "stock_thermostat": bool(v["stock"]),
            "ext_temp": f("ext_temp", lk) / 10 if f("ext_valid", lk) else None,
            "_f": f}


def decode_live_t6(ram, analysis):
    def u16(a): return struct.unpack_from("<H", ram, a - 0x20000000)[0]
    def u8(a): return ram[a - 0x20000000]
    flags, net = u8(0x2000010B), u8(0x20000107)
    live = {
        "temp": u16(0x20000102) / 10, "setpoint": u16(0x20000104) / 10, "batt_mv": None, "batt_level": flags & 3,
        "net": {2: "w sieci", 3: "w sieci"}.get(net, f"poza siecią ({net})"),
        "on": bool(flags & 8), "window": bool(u8(0x2000010C) & 1),
        "stroke": u16(0x200001B8), "pos": u8(0x200001CC), "pos_pct": u8(0x200001CC),
    }
    prm = analysis.get("params")
    if prm and prm["version"] == PATCH["version"]:
        pt = decode_live_patch(ram)
        if pt:
            f = pt.pop("_f")
            mv = f("mv")
            live["batt_mv"] = mv or None
            live["pos_pct"] = round(f("pos") / 10)
            live["stroke"] = f("stroke_ms")
            pt.update(batt_rest_mv=mv, head_raw=f("raw_ntc") / 10)
            live["patch"] = pt
        else:
            live["patch"] = {"running": False}
    return live


def decode_live_av(ram, analysis):
    def u16(a): return struct.unpack_from("<H", ram, a - 0x20000000)[0]
    def u32(a): return struct.unpack_from("<I", ram, a - 0x20000000)[0]
    def u8(a): return ram[a - 0x20000000]
    stroke, pos = u32(0x20000378), u32(0x200000AC)
    live = {
        "temp": u16(0x200000C6) / 10, "setpoint": u16(0x200000C8) / 10,
        "batt_mv": (u16(0x20000084) * 5000) >> 12, "batt_level": u8(0x2000005B),
        "net": "—", "on": bool(u8(0x20000128)), "window": bool(u8(0x2000002C)),
        "stroke": stroke, "pos": pos, "pos_pct": round(pos * 100 / stroke) if stroke else None,
    }
    prm = analysis.get("params")
    if prm and prm["version"] == PATCH["version"]:
        pt = decode_live_patch(ram)
        if pt:
            f = pt.pop("_f")
            pt.update(batt_rest_mv=f("mv"), head_raw=f("t_raw") / 10)
            live["patch"] = pt
        else:
            live["patch"] = {"running": False}
    return live


def decode_live_sea802(ram, analysis):
    def i16(a): return struct.unpack_from("<h", ram, a - 0x20000000)[0]
    def u16(a): return struct.unpack_from("<H", ram, a - 0x20000000)[0]
    def u8(a): return ram[a - 0x20000000]
    stroke, pos = u16(0x200000B0), u16(0x200000B4)
    net = u8(0x2000017A)
    live = {
        "temp": i16(0x20000410) / 10, "setpoint": i16(0x20000412) / 10,
        "batt_mv": u16(0x20000064), "batt_level": u8(0x20000063),
        "net": {1: "w sieci"}.get(net, f"poza siecią ({net})"),
        "on": bool(u16(0x2000009E) & 1), "window": bool(u8(0x200000FF)),
        "stroke": stroke, "pos": pos, "pos_pct": round(pos * 100 / stroke) if stroke else None,
    }
    prm = analysis.get("params")
    if prm and prm["version"] == PATCH["version"]:
        pt = decode_live_patch(ram)
        if pt:
            pt.pop("_f")
            live["patch"] = pt
        else:
            live["patch"] = {"running": False}
    return live


# ------------------------------------------------------------------ hardware
class SwdDevice:
    """pyOCD session to the HC32L130. One instance = one connection."""

    def __init__(self, uid=None, mode="auto", freq=500000, purpose="read", log=print, target="hc32l130", wait_s=0):
        self.uid, self.mode, self.freq, self.purpose, self.log = uid, mode, freq, purpose, log
        self.target, self.wait_s = target, wait_s
        self.session = None
        self.mode_used = None
        self.desc = ""
        self.prepared = False
        self._last = None

    def open(self):
        from pyocd.core.helpers import ConnectHelper
        # attach does not stop the firmware; for writing, prepare_flash() resets the MCU by software
        # (SYSRESETREQ), so no nRST wire is needed. under-reset without nRST would only halt the core.
        modes = [self.mode] if self.mode != "auto" else ["attach", "halt"]
        if self.wait_s and self.mode == "auto":
            modes = ["halt"]           # catch the MCU awake and halt it at once: a halted core does not sleep
        deadline = time.time() + self.wait_s
        last, announced = None, False
        while True:
            r = self._try_modes(ConnectHelper, modes, quiet=announced)
            if r is not None:
                return r
            last = self._last
            if time.time() >= deadline:
                break
            if not announced:
                self.log(f"  MCU śpi: kręć pokrętłem albo naciskaj przycisk głowicy, próbuję do {self.wait_s} s...")
                announced = True
            time.sleep(0.2)
        raise RuntimeError(f"brak połączenia z HC32 ({last}). Jeśli SW-DP odpowiada, a AHB nie, MCU śpi: użyj --wait 60 "
                           "i wybudzaj głowicę albo uruchom ją z B0 zwartym do VCC (bootloader ROM nie usypia MCU).")

    def _try_modes(self, ConnectHelper, modes, quiet=False):
        for m in modes:
            s = None
            try:
                s = ConnectHelper.session_with_chosen_probe(
                    blocking=False, return_first=True, unique_id=self.uid, auto_open=False,
                    options={"target_override": self.target, "frequency": self.freq, "connect_mode": m,
                             "hide_programming_progress": True, "resume_on_disconnect": True})
                if s is None:
                    raise RuntimeError("nie znaleziono sondy")
                s.open()
                self.session, self.mode_used = s, m
                self.desc = s.probe.description
                bytes(self.session.target.read_memory_block8(0x0, 8))      # prove the AP works
                if m == "halt" and self.purpose == "read" and self.target == PROF["target"]:
                    self._wait_motor_idle()          # motor pins of the current head profile
                return self
            except Exception as e:  # noqa: BLE001 - report and try the next mode
                self._last = e
                if not quiet:
                    self.log(f"  tryb {m}: {e}")
                try:
                    if s is not None:
                        s.close()
                except Exception:  # noqa: BLE001
                    pass
                self.session = None
        return None

    def _wait_motor_idle(self):
        """Halted core with the H-bridge on keeps the motor driven: give the firmware a moment to stop it."""
        t = self.session.target
        for _ in range(3):
            if not any(t.read32(a) & m for a, m in PROF["motor"][:1]):
                return
            self.log("  silnik pracuje, puszczam rdzeń na 2 s")
            t.resume()
            time.sleep(2)
            t.halt()
        self.log("  silnik dalej pracuje - czytam szybko i puszczam rdzeń")

    def _reset_type(self):
        from pyocd.core.target import Target
        for name in ("SYSRESETREQ", "SW_SYSRESETREQ", "SW"):
            rt = getattr(Target.ResetType, name, None)
            if rt is not None:
                return rt
        return None

    def _motor_off(self):
        t = self.session.target
        was = False
        for a, m in PROF["motor"]:
            out = t.read32(a)
            if out & m:
                t.write32(a, out & ~m)
                was = True
        return was

    def prepare_flash(self, log):
        """Software reset with halt on the reset vector, then check the reset really happened.
        pyOCD runs the flash algorithm without masking interrupts; an IRQ of the running firmware would jump
        into flash during an erase and hang the algorithm. After a real reset NVIC is clear and GPIO are inputs."""
        t = self.session.target
        t.reset_and_halt(self._reset_type())
        vec = t.read32(0x4)
        pc = t.read_core_register("pc")
        iser = t.read32(NVIC_ISER)
        if self._motor_off():
            log("  silnik był włączony po resecie - wyłączyłem")
        if (pc | 1) != (vec | 1) or iser != 0:
            raise RuntimeError(f"reset programowy nie zadziałał (PC {pc:#x}, wektor resetu {vec:#x}, NVIC_ISER "
                               f"{iser:#x}). Nic nie zapisano.")
        t.write_core_register("primask", 1)
        self.prepared = True
        log(f"  MCU zresetowane, zatrzymane na wektorze resetu {pc:#06x}, przerwania zablokowane")

    def stop_in_reset(self):
        """Leave the MCU halted right after reset (motor off, no code runs) also after disconnecting."""
        try:
            t = self.session.target
            t.reset_and_halt(self._reset_type())
            self._motor_off()
            self.session.options.set("resume_on_disconnect", False)
            return True
        except Exception:  # noqa: BLE001
            return False

    def diag(self):
        t = self.session.target
        out = []
        for name, fn in (("IPSR", lambda: t.read_core_register("ipsr")), ("PC", lambda: t.read_core_register("pc")),
                         ("FLASH_CR", lambda: t.read32(0x40020020)), ("FLASH_IFR", lambda: t.read32(0x40020024)),
                         ("SYSCTRL0", lambda: t.read32(0x40002000)), ("NVIC_ISER", lambda: t.read32(NVIC_ISER)),
                         ("PAOUT", lambda: t.read32(GPIO_PAOUT))):
            try:
                out.append(f"{name}={fn():#x}")
            except Exception:  # noqa: BLE001
                out.append(f"{name}=?")
        return " ".join(out)

    def read(self, addr, n, progress=None):
        t = self.session.target
        out = bytearray()
        step = 0x400
        for off in range(0, n, step):
            out += bytes(t.read_memory_block8(addr + off, min(step, n - off)))
            if progress:
                progress(min(1.0, (off + step) / n))
        return bytes(out)

    def program(self, image, sectors, progress=None):
        from pyocd.flash.loader import MemoryLoader
        if not self.prepared:
            raise RuntimeError("zapis bez prepare_flash()")
        ld = MemoryLoader(self.session, progress=progress, chip_erase="sector", smart_flash=False,
                          keep_unwritten=True)
        for a, b in runs(sectors):
            ld.add_data(a, image[a:b])
        try:
            ld.commit()
        except Exception as e:  # noqa: BLE001
            raise RuntimeError(f"{type(e).__name__}: {e} [{self.diag()}]") from e

    def reset_run(self):
        self.session.target.reset(self._reset_type())

    def close(self):
        if self.session:
            try:
                self.session.close()
            finally:
                self.session = None


def list_probes():
    from pyocd.core.helpers import ConnectHelper
    return [{"uid": p.unique_id, "desc": p.description}
            for p in ConnectHelper.get_all_connected_probes(blocking=False, print_wait_message=False)]


# ------------------------------------------------------------------ operations (CLI + web)
class Ui:
    def __init__(self):
        self.lines, self.frac, self.phase = [], 0.0, ""

    def log(self, msg):
        self.lines.append(msg)
        print(msg, flush=True)

    def progress(self, frac, phase=None):
        self.frac = frac
        if phase:
            self.phase = phase


def save_backup(img, analysis, backup_dir, label):
    os.makedirs(backup_dir, exist_ok=True)
    label = re.sub(r"[^0-9A-Za-z_-]+", "_", label or "glowica").strip("_") or "glowica"
    stamp = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    path = os.path.join(backup_dir, f"{label}_{stamp}_{analysis['state']}.bin")
    with open(path, "wb") as f:
        f.write(img)
    with open(path[:-4] + ".json", "w", encoding="utf-8") as f:
        json.dump({k: v for k, v in analysis.items()}, f, ensure_ascii=False, indent=1)
    return path


def read_device(dev, ui, with_ram=True):
    """Read RAM (if the core runs undisturbed or is halted) and flash twice; returns (flash, ram)."""
    ram = None
    if with_ram and dev.mode_used in ("attach", "halt"):
        try:
            ram = dev.read(0x20000000, 0x2000)
        except Exception as e:  # noqa: BLE001
            ui.log(f"  RAM nieczytelny ({e})")
    reads = []
    for i in range(3):
        ui.progress(0, f"odczyt flash {i + 1}")
        reads.append(dev.read(0, FLASH_SIZE, lambda f, i=i: ui.progress((i + f) / 2)))
        if len(reads) >= 2 and reads[-1] == reads[-2]:
            return reads[-1], ram
        if len(reads) == 2:
            ui.log("  dwa odczyty różne, czytam trzeci raz")
    if reads[2] in (reads[0], reads[1]):
        return reads[2], ram
    raise RuntimeError("odczyty flash niespójne, zmniejsz częstotliwość SWD")


def op_read(make_dev, ui, backup_dir, label):
    dev = make_dev("read").open()
    try:
        ui.log(f"Połączono: {dev.desc}, tryb {dev.mode_used}")
        img, ram = read_device(dev, ui)
        key = detect_profile(img)
        if key and key != PROF["key"]:
            set_profile(key)
            ui.log(f"  rozpoznana głowica: {PROF['name']} ({PROF['mcu']})")
        if key and getattr(dev, "target", PROF["target"]) != PROF["target"]:
            ui.log(f"  uwaga: połączono jako {dev.target}, a to {PROF['mcu']} - wgrywanie użyje celu {PROF['target']}")
        a = analyze(img)
        if a["state"] == "damaged" and dev.stop_in_reset():
            ui.log("  MCU zatrzymane w resecie (silnik wyłączony): uszkodzony kod nie będzie wykonywany "
                   "do naprawy albo odłączenia zasilania")
    finally:
        dev.close()
    live = None
    if ram and a["state"] not in ("unknown", "damaged"):
        try:
            live = decode_live(ram, a)
        except Exception as e:  # noqa: BLE001
            ui.log(f"  nie udało się zdekodować RAM ({e})")
    path = save_backup(img, a, backup_dir, label)
    ui.log(f"Kopia: {path}")
    ui.log(f"Stan: {a['summary']}")
    return {"image": img, "analysis": a, "live": live, "backup": path}


def op_flash(make_dev, ui, expected_code, action, overrides=None, keep_params=False, clear_user=False,
             backup=None, confirm=None, user_set=None):
    """Connect, re-read, check the code region did not change since `expected_code`, write in safe steps,
    verify, reset. `confirm(plan)` may veto after the fresh read."""
    dev = make_dev("flash")
    if getattr(dev, "target", PROF["target"]) != PROF["target"]:
        raise RuntimeError(f"cel SWD {dev.target} nie pasuje do głowicy {PROF['name']} ({PROF['target']})")
    dev.open()
    try:
        ui.log(f"Połączono: {dev.desc}, tryb {dev.mode_used}")
        cur, ram = read_device(dev, ui, with_ram=True)
        if expected_code is not None and cur[:CODE_END] != expected_code[:CODE_END]:
            raise RuntimeError("kod na głowicy różni się od ostatniego odczytu (inna głowica?) - odczytaj ponownie")
        a = analyze(cur)
        if action == "restore_backup":
            if backup is None or len(backup) != FLASH_SIZE or not analyze(backup).get("stock_base_ok"):
                raise RuntimeError("kopia nie zawiera stocku ani łatki na stocku - nie wgrywam")
        elif a["state"] == "damaged":
            ok, why = repair_ok(cur, backup)
            if not ok:
                raise RuntimeError(f"naprawa niemożliwa ({why}). Wskaż kopię tej albo innej głowicy {STOCK_NAME}.")
            ui.log("  naprawa: kod stocku z kopii, dane głowicy z urządzenia")
        elif a["state"] in ("unknown", "blank", "error"):
            raise RuntimeError(f"wgrywanie zablokowane: {a['summary']}")
        else:
            backup = None
        if ram and a["state"] not in ("unknown", "damaged"):
            mv = (struct.unpack_from("<H", ram, 0x84)[0] * 5000) >> 12 if PROF["key"] == "avatto" \
                else struct.unpack_from("<H", ram, 0x64)[0] if PROF["key"] == "sea802" else 0
            if 1000 < mv < PROF["batt_warn"]:
                ui.log(f"  UWAGA: bateria {mv} mV - lepiej wgrywać na świeżych bateriach albo z zasilacza")
        target = build_target(cur, action, overrides, keep_params, clear_user, backup, user_set)
        steps = plan_steps(cur, target)
        if not steps:
            ui.log("Nic do zmiany - głowica ma już docelowy obraz.")
            return {"changed": False, "image": cur, "analysis": a}
        for i, s in enumerate(steps, 1):
            ui.log(f"  krok {i}: {s['name']}: {len(s['sectors'])} sekt. ({fmt_sectors(s['sectors'])})")
        if confirm and not confirm(steps, a, analyze(target)):
            ui.log("Przerwano, nic nie zapisano.")
            return {"changed": False, "image": cur, "analysis": a}
        dev.prepare_flash(ui.log)
        total = sum(len(s["sectors"]) for s in steps)
        done = 0
        try:
            for i, s in enumerate(steps, 1):
                n = len(s["sectors"])
                ui.progress(done / total, f"krok {i}/{len(steps)}: {s['name']}")
                dev.program(s["image"], s["sectors"], lambda f, d=done, n=n: ui.progress((d + f * n) / total))
                done += n
                ui.log(f"  krok {i} zapisany")
            ui.progress(1.0, "weryfikacja")
            back = dev.read(0, FLASH_SIZE)
            bad = changed_sectors(back, target)
            if bad:
                raise RuntimeError(f"weryfikacja nieudana w sektorach {fmt_sectors(bad)}")
        except Exception as e:
            stopped = dev.stop_in_reset()
            raise RuntimeError(f"ZAPIS PRZERWANY: {e}. " + ("MCU zostaje zatrzymane w resecie (silnik wyłączony). "
                               if stopped else "") + "Uruchom narzędzie ponownie: rozpozna stan i zaproponuje "
                               "dokończenie albo naprawę z kopii.") from e
        ui.log(f"Weryfikacja OK, sha256 kodu {sha(back[:CODE_END])[:16]}…")
        dev.reset_run()
        ui.log("Reset - głowica startuje (adaptacja „Ad”).")
        return {"changed": True, "image": back, "analysis": analyze(back)}
    finally:
        dev.close()


def op_live(make_dev, ui, analysis):
    dev = make_dev("read").open()
    try:
        if dev.mode_used not in ("attach", "halt"):
            raise RuntimeError("tryb połączenia zresetował MCU - brak danych na żywo")
        ram = dev.read(0x20000000, 0x2000)
    finally:
        dev.close()
    return decode_live(ram, analysis)


# ------------------------------------------------------------------ CLI
def print_analysis(a, live=None, live_only=False):
    if live_only:
        return print_live(live)
    print(f"\n  stan:          {a['summary']}")
    print(f"  sha256 kodu:   {a['sha_code']}")
    if a.get("hooks"):
        print("  haki:          " + ", ".join(f"{h['addr']}={h['state']}" for h in a["hooks"]))
    if a.get("params"):
        p = a["params"]
        diff = {}
        if p["version"] == PATCH["version"] and a.get("params_default"):
            diff = {k: v for k, v in p["values"].items() if a["params_default"].get(k) != v}
        print(f"  nastawy:       v{p['version']}" + (f", różne od domyślnych: {diff}" if diff else ""))
    uc = a.get("user_cfg")
    if uc:
        print(f"  nastawy z Zigbee ({USERCFG:#06x}): " + (f"kp={uc['kp']} ti={uc['ti']} park={uc['park_pct']}%"
                                                + ("" if uc.get("batt") is None else f" ogniwa={BATT_NAMES[uc['batt']]}")
                                                + "".join(f" odcięcie {n}={fmt_v(uc[k])}" for k, n in
                                                          (("cut_alk", "alk"), ("cut_nimh", "NiMH"))
                                                          if uc.get(k) is not None)
                                                + ("" if uc.get("kd") is None else f" kd={uc['kd']}")
                                                + "".join(f" {k}={v}" for k, v in (uc.get("params") or {}).items())
                                                + ("" if uc["valid"] else " (zła suma)") if uc["present"]
                                                else "brak" if uc["blank"] else "sektor niepusty, nieznany"))
    b = a.get("battery")
    if b and b.get("park_pct") is not None:
        print(f"  bateria:       po rozładowaniu zawór na {b['park_pct']:g} % ({b['src'].get('park')}), "
              f"ogniwa {BATT_NAMES.get(b['batt'], '?')} ({b['src'].get('batt')})")
        c = b.get("cut", {}).get(b["batt"])
        if c is not None:
            print(f"                 odcięcie {fmt_v(c)} (suma {CELLS} ogniw w spoczynku, {b['src'].get(CUT_KEY[b['batt']])})")
        if b.get("comp") is not None:
            print(f"  czujnik:       kompensacja nagrzewania {'wł.' if b['comp'] else 'wył.'} ({b['src'].get('comp')})")
    if a.get("data_sectors"):
        print("  dane głowicy:  " + ", ".join(f"{k}: {v} B" for k, v in a["data_sectors"].items()))
    print_live(live)


def print_live(live):
    if live:
        print(f"  na żywo:       T {live['temp']:.1f} °C, zadana {live['setpoint']:.1f} °C, bateria {live['batt_mv']} mV"
              f" (poziom {live['batt_level']}), {live['net']}, zawór {live['pos']}/{live['stroke']}")
        p = live.get("patch")
        if p and p.get("running"):
            print(f"  regulator:     {p['mode']}, wyjście {p['demand_pct']:.1f} %, T reg. {p['control_temp']:.1f} °C, "
                  f"kp {p['kp']} ti {p['ti']}" + ("" if p.get("kd") is None else f" kd {p['kd']}") + f", ruchy {p['moves']}")
        elif p:
            print("  regulator:     łatka jest we flashu, ale jeszcze nie wystartowała (brak TRVS w RAM)")


def parse_set(items):
    out = {}
    names = {**{f[1]: f[1] for f in FIELDS}, **{f[0]: f[1] for f in FIELDS}}
    for it in items or []:
        if "=" not in it:
            sys.exit(f"--set: oczekuję nazwa=wartość, jest {it}")
        k, v = it.split("=", 1)
        if k not in names:
            sys.exit(f"--set: nieznana nastawa {k}; dostępne: {', '.join(f[1] for f in FIELDS if f[3] != f[4])}")
        out[names[k]] = int(v)
    errs = check_params(out)
    if errs:
        sys.exit("--set: " + "; ".join(errs))
    return out


def find_repair_backup(backup_dir, cur):
    if not os.path.isdir(backup_dir):
        return None
    files = sorted((os.path.join(backup_dir, f) for f in os.listdir(backup_dir) if f.endswith(".bin")),
                   key=os.path.getmtime, reverse=True)
    for f in files:
        try:
            b = open(f, "rb").read()
        except OSError:
            continue
        if repair_ok(cur, b)[0]:
            return f
    return None


def ask_value(q, default, parse):
    while True:
        try:
            raw = input(f"{q} [{default}]: ").strip()
        except EOFError:
            return parse(str(default))
        try:
            return parse(raw or str(default))
        except ValueError as e:
            print(f"  {e}")


def parse_pct(x):
    v = int(x)
    if not 0 <= v <= 100 or v % 10:
        raise ValueError("podaj 0..100 co 10")
    return v


def fmt_v(mv):
    return f"{mv / 1000:.2f} V".replace(".", ",")


def parse_volt(x):
    """Cut-off voltage: '2,35', '2.35' (V) or '2350' (mV) -> mV, 2,00..2,60 V in 0,05 V steps."""
    x = str(x).strip().lower().replace(",", ".").rstrip("v").strip()
    v = float(x)
    mv = round(v * 1000) if v < 10 else round(v)
    if not CUT_MIN <= mv <= CUT_MAX or (mv - CUT_MIN) % CUT_STEP:
        raise ValueError(f"podaj {fmt_v(CUT_MIN)}..{fmt_v(CUT_MAX)} co 0,05 V")
    return mv


def parse_batt(x):
    x = x.strip().lower()
    if x in ("1", "a", "alk", "alkaline", "alkaliczne", "lit", "litowe"):
        return 0
    if x in ("2", "n", "nimh", "akumulatorki", "aku"):
        return 1
    raise ValueError("1 = alkaliczne/litowe, 2 = NiMH")


def snap(v, step, lo, hi):
    """Nearest grid value, halves rounded up (like Math.round in the GUI)."""
    v = min(hi, max(lo, v))
    return lo + int((v - lo) / step + 0.5) * step


def choose_battery(args, a):
    """Park position, cell type and cut-off voltage for an install: flags, then questions, then current/default
    values (current ones rounded to the 10 % / 0,05 V grid)."""
    cur = a.get("battery") or {}
    dflt = default_params()
    dflt_park = snap(int(cur["park_pct"]), 10, 0, 100) if cur.get("park_pct") is not None else dflt["park"] // 10
    dflt_batt = cur["batt"] if cur.get("batt") is not None else dflt["batt"]
    park, batt = args.park, None if args.battery is None else parse_batt(args.battery)
    cut = None if args.cutoff is None else parse_volt(args.cutoff)
    comp = None
    if PROF["has_comp"]:
        comp = None if getattr(args, "comp", None) is None else parse_onoff(args.comp)
        dflt_comp = cur["comp"] if cur.get("comp") is not None else dflt["comp"]
    if not args.yes and (park is None or batt is None or cut is None or (PROF["has_comp"] and comp is None)):
        print(f"\nBateria i czujnik (później zmienisz to też z z2m: {PROF['dps']})")
    if not args.yes and park is None:
        park = ask_value("  Otwarcie zaworu po rozładowaniu baterii, % co 10 (0 = zamknięty, 10 = zalecane, "
                         "100 = jak stock)", dflt_park, parse_pct)
    park = dflt_park if park is None else park
    if not args.yes and batt is None:
        batt = ask_value("  Ogniwa: 1 = alkaliczne/litowe, 2 = akumulatorki NiMH", 1 + dflt_batt, parse_batt)
    batt = dflt_batt if batt is None else batt
    cur_cut = (cur.get("cut") or {}).get(batt)
    dflt_cut = snap(cur_cut, CUT_STEP, CUT_MIN, CUT_MAX) if cur_cut is not None else dflt[CUT_FIELD[batt]]
    if not args.yes and cut is None:
        if PROF["key"] == "avatto":
            hint = "alkaliczne: 3,45 = jak stock" if batt == 0 else "NiMH: 3,45 = zalecane dla Eneloop"
        elif PROF["key"] == "trv06":
            hint = ("alkaliczne: 2,00 = domyślnie (stock nie ma odcięcia)" if batt == 0
                    else "NiMH: 2,20 = domyślnie")
        else:
            hint = ("alkaliczne: 2,15 = jak stock, niżej ryzyko resetów przy ruchu silnika" if batt == 0
                    else "NiMH: 2,30 = zalecane dla Eneloop")
        cut = ask_value(f"  Napięcie odcięcia, suma {CELLS} ogniw w spoczynku, V co 0,05 ({hint})",
                        fmt_v(dflt_cut)[:-2], parse_volt)
    cut = dflt_cut if cut is None else cut
    if PROF["has_comp"]:
        if not args.yes and comp is None:
            comp = ask_value("  Kompensacja nagrzewania czujnika (do 1,7 °C, jak stock): 1 = tak, 0 = nie", dflt_comp,
                             parse_onoff)
        comp = dflt_comp if comp is None else comp
    return park, batt, cut, comp


def parse_onoff(x):
    x = str(x).strip().lower()
    if x in ("1", "on", "tak", "t", "yes", "y", "wl", "wł"):
        return 1
    if x in ("0", "off", "nie", "n", "no", "wyl", "wył"):
        return 0
    raise ValueError("1/on albo 0/off")


def ask(q):
    try:
        return input(q + " [t/N] ").strip().lower() in ("t", "tak", "y", "yes")
    except EOFError:
        return False


def cli(args):
    set_profile(TARGET_PROFILE[args.target])
    if args.file:
        img = open(args.file, "rb").read()
        key = detect_profile(img)
        if key:
            set_profile(key)
        print_analysis(analyze(img))
        return 0
    if getattr(args, "comp", None) is not None:
        try:
            parse_onoff(args.comp)
        except ValueError:
            sys.exit("--comp: on albo off")
    overrides = parse_set(args.set)
    if getattr(args, "stock", None) is not None:
        try:
            overrides["stock"] = parse_onoff(args.stock)
        except ValueError:
            sys.exit("--stock: on albo off")
    if args.park is not None and (not 0 <= args.park <= 100 or args.park % 10):
        sys.exit("--park: 0..100 co 10")
    if args.cutoff is not None:
        try:
            parse_volt(args.cutoff)
        except ValueError as e:
            sys.exit(f"--cutoff: {e}")
    if args.battery is not None:
        try:
            parse_batt(args.battery)
        except ValueError:
            sys.exit("--battery: alkaline albo nimh")
    probes = list_probes()
    if not probes:
        sys.exit("Nie widzę żadnej sondy (pyocd list). Podłącz Flasher/J-Link i zainstaluj sterowniki Segger.")
    uid = args.probe
    if not uid:
        if len(probes) == 1:
            uid = probes[0]["uid"]
        else:
            for i, p in enumerate(probes):
                print(f"  {i}: {p['desc']} ({p['uid']})")
            uid = probes[int(input("Wybierz sondę: "))]["uid"]
    ui = Ui()

    def make_dev(purpose):
        return SwdDevice(uid, args.mode, args.freq, purpose, ui.log, args.target, args.wait)

    r = op_read(make_dev, ui, args.backup_dir, args.label)
    a = r["analysis"]
    if args.target != PROF["target"]:
        print(f"  dalej używam celu SWD {PROF['target']} ({PROF['name']})")
        args.target = PROF["target"]
    print_analysis(a, r["live"])
    if args.read_only:
        return 0
    backup = None
    if args.restore_backup:
        backup = open(args.restore_backup, "rb").read()
        action, q = "restore_backup", f"Wgrać kod z kopii {args.restore_backup}?"
    elif a["state"] == "damaged":
        path = find_repair_backup(args.backup_dir, r["image"])
        if not path:
            print(f"\nBrak pasującej kopii w {args.backup_dir}. Podaj ją: --restore-backup PLIK "
                  f"(kopia dowolnej głowicy {STOCK_NAME}).")
            return 1
        backup = open(path, "rb").read()
        print(f"\nDo naprawy użyję kopii: {path}")
        if args.restore_stock:
            action, q = "restore_stock", "Naprawić kod z kopii (stock, bez łatki)?"
        else:
            action, q = "install", f"Naprawić kod z kopii i od razu wgrać poprawkę v{PATCH['version']}?"
    elif args.restore_stock:
        if a["state"] == "stock":
            print("\nGłowica ma już stock.")
            return 0
        action, q = "restore_stock", "Zdjąć łatkę i przywrócić stock?"
    else:
        if a["state"] == "current" and not overrides and not args.clear_user_cfg and args.park is None \
                and args.battery is None and args.cutoff is None and getattr(args, "comp", None) is None:
            print(f"\nGłowica ma już aktualną łatkę v{PATCH['version']}. Nic do zrobienia.")
            return 0
        action = "install"
        q = {"stock": f"Wgrać poprawkę v{PATCH['version']}?",
             "patched": f"Zaktualizować łatkę do v{PATCH['version']}?",
             "current": "Zmienić nastawy?"}.get(a["state"])
        if q is None:
            print("\nWgrywanie zablokowane. Jeśli to głowica po nieudanym zapisie: --restore-backup PLIK.")
            return 1
    if args.keep_params and not (a.get("params") and a["params"]["version"] == PATCH["version"]):
        print("  --keep-params: na głowicy nie ma nastaw w tej wersji, użyję domyślnych")
    user_set = None
    if action == "install":
        try:
            park, batt, cut, comp = choose_battery(args, a)
        except ValueError as e:
            sys.exit(f"{PROF['name']}: {e}")
        overrides = dict(overrides, park=park * 10, batt=batt, **{CUT_FIELD[batt]: cut})
        user_set = {"park_pm": park * 10, "batt": batt, CUT_KEY[batt]: cut}
        if comp is not None:
            overrides["comp"] = user_set["comp"] = comp
        errs = check_params(overrides)
        if errs:
            sys.exit("; ".join(errs))
        vals = dict(default_params(), **overrides)
        print(f"  bateria: po rozładowaniu zawór na {park} %, ogniwa {BATT_NAMES[batt]}, odcięcie {fmt_v(cut)}, "
              f"wyjście z parkowania od {fmt_v(exit_mv(vals, batt))}"
              + ("" if comp is None else f"; kompensacja czujnika {'wł.' if comp else 'wył.'}"))

    def confirm(steps, cur_a, tgt_a):
        print(f"\nPo zmianie: {tgt_a['summary']}, sha256 kodu {tgt_a['sha_code'][:16]}…")
        return args.yes or ask(q)

    res = op_flash(make_dev, ui, r["image"], action, overrides, args.keep_params, args.clear_user_cfg, backup, confirm,
                   user_set)
    if res["changed"]:
        print_analysis(res["analysis"])
        if action != "restore_stock" and action != "restore_backup":
            print("\nCzekam do 45 s na start regulatora (pierwsze wywołanie po ~30 s)...")
            for _ in range(9):
                time.sleep(5)
                try:
                    live = op_live(make_dev, Ui(), res["analysis"])
                    if live.get("patch", {}).get("running"):
                        print_analysis(res["analysis"], live, live_only=True)
                        print("Łatka działa.")
                        break
                except Exception:  # noqa: BLE001 - deep sleep etc.
                    pass
            else:
                print("Nie potwierdziłem startu (MCU śpi?). Sprawdź później: --read-only.")
    return 0


# ------------------------------------------------------------------ web
PAGE = r"""<!doctype html><html lang="pl"><head><meta charset="utf-8"><title>SEA802 · HC32</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
:root{--bg:#f6f7f9;--card:#fff;--fg:#1d2430;--mut:#667085;--line:#e4e7ec;--acc:#1f6feb;--ok:#1a7f37;--warn:#b26b00;--bad:#c0362c;--mono:ui-monospace,SFMono-Regular,Consolas,monospace}
@media(prefers-color-scheme:dark){:root{--bg:#0f1318;--card:#171c23;--fg:#e6e9ee;--mut:#8b95a5;--line:#283039;--acc:#4c8dff;--ok:#3fb950;--warn:#d29922;--bad:#f0605a}}
*{box-sizing:border-box}a{color:var(--acc)}details summary{cursor:pointer;color:var(--mut);margin:8px 0}body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif}
header{padding:14px 24px;border-bottom:1px solid var(--line);display:flex;gap:16px;align-items:baseline}
header b{font-size:16px}header span{color:var(--mut)}
main{display:grid;grid-template-columns:minmax(320px,1fr) minmax(360px,1.2fr);gap:16px;padding:16px 24px;max-width:1280px}
@media(max-width:900px){main{grid-template-columns:1fr}}
.card{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}
.card h2{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--mut);margin:0 0 10px}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:6px 0}
label{color:var(--mut);font-size:12px}select,input{font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:5px 8px}
input[type=number]{width:84px;font-family:var(--mono)}
button{font:inherit;border:1px solid var(--line);background:var(--card);color:var(--fg);border-radius:6px;padding:6px 12px;cursor:pointer}
button.pri{background:var(--acc);border-color:var(--acc);color:#fff}button.dang{color:var(--bad)}
button:disabled{opacity:.45;cursor:default}
.badge{display:inline-block;padding:2px 10px;border-radius:99px;font-weight:600;font-size:13px;border:1px solid currentColor}
.s-stock{color:var(--acc)}.s-current{color:var(--ok)}.s-patched{color:var(--warn)}.s-unknown,.s-blank,.s-error,.s-damaged{color:var(--bad)}
table{border-collapse:collapse;width:100%}td{padding:3px 6px;border-bottom:1px solid var(--line);vertical-align:top}
td:first-child{color:var(--mut);white-space:nowrap;width:1%}.mono{font-family:var(--mono);font-size:12px;word-break:break-all}
.kpi{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px}.kpi div{background:var(--bg);border-radius:8px;padding:8px 10px}
.kpi b{display:block;font-size:20px;font-variant-numeric:tabular-nums}.kpi span{color:var(--mut);font-size:12px}
#log{font-family:var(--mono);font-size:12px;background:var(--bg);border-radius:8px;padding:8px;height:180px;overflow:auto;white-space:pre-wrap}
.bar{height:6px;background:var(--line);border-radius:3px;overflow:hidden;margin:8px 0}.bar i{display:block;height:100%;width:0;background:var(--acc);transition:width .2s}
.params td:nth-child(2){width:96px}.params td:nth-child(3){color:var(--mut);font-size:12px}.params tr.chg input{border-color:var(--warn)}
.muted{color:var(--mut)}.box{border:1px solid var(--line);border-radius:8px;padding:8px 10px;margin-bottom:10px}
.chip{padding:3px 8px;font-size:12px}#parkPct,#cutMv{flex:0 0 190px;width:190px;margin:0;accent-color:var(--acc)}.box .row>label{flex:0 0 195px}#cutHint.warn{color:var(--warn)}#parkVal,#cutVal{min-width:0;white-space:nowrap;font-variant-numeric:tabular-nums}.full{grid-column:1/-1}
dialog{border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--fg);max-width:560px}
dialog::backdrop{background:#0007}
</style></head><body>
<header><b id="hdr">SEA802-Z01 · AVATTO N-TRV16 · AVATTO TRV06</b><span id="hdrv">odczyt i łatka regulatora</span></header>
<main>
<section class="card"><h2>Połączenie</h2>
 <div class="row"><label>Sonda</label><select id="probe"></select><button id="bProbes">odśwież</button></div>
 <div class="row"><label>Tryb</label><select id="mode"><option value="auto">auto</option><option>attach</option><option>halt</option><option>under-reset</option><option>pre-reset</option></select>
  <label>SWD kHz</label><input id="freq" type="number" value="500" min="50" max="4000">
  <label>Nazwa</label><input id="label" placeholder="np. salon" style="width:120px">
  <label title="MCU w głębokim uśpieniu (AVATTO): próbuj tyle sekund i w tym czasie wybudzaj głowicę pokrętłem/przyciskiem">czekaj s</label><input id="wait" type="number" value="0" min="0" max="300" style="width:64px"></div>
 <div class="row"><button class="pri" id="bRead">Odczytaj</button><button id="bLive" disabled>Stan na żywo</button>
  <label><input type="checkbox" id="auto"> co 15 s</label></div>
 <div class="bar"><i id="prog"></i></div><div class="muted" id="phase">gotowe</div>
</section>
<section class="card"><h2>Na żywo</h2><div id="live" class="muted">Brak danych. Odczyt w trybie attach nie zatrzymuje głowicy.</div></section>
<section class="card"><h2>Firmware</h2><div id="fw" class="muted">Najpierw odczytaj głowicę.</div></section>
<section class="card"><h2>Wgrywanie</h2><div id="act" class="muted">Najpierw odczytaj głowicę.</div></section>
<section class="card full"><h2>Log</h2><div id="log"></div></section>
</main>
<dialog id="dlg"><h3 id="dTitle"></h3><div id="dBody"></div><div class="row" style="justify-content:flex-end;margin-top:12px">
<button id="dNo">Anuluj</button><button class="pri" id="dYes">Wgraj</button></div></dialog>
<script>
const TOKEN="__TOKEN__";let S={};let busy=false;let CUT={0:2150,1:2300};
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
async function api(path,body){const r=await fetch(path,{method:body?"POST":"GET",headers:{"X-Token":TOKEN,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
 const j=await r.json();if(!r.ok)throw new Error(j.error||r.statusText);return j}
function conn(){return{probe:$("probe").value,mode:$("mode").value,freq:+$("freq").value*1000,label:$("label").value,wait:+$("wait").value}}
async function probes(){try{const p=await api("/api/probes");$("probe").innerHTML=p.length?p.map(x=>`<option value="${esc(x.uid)}">${esc(x.desc)} (${esc(x.uid)})</option>`).join(""):"<option value=''>brak sondy</option>"}catch(e){log("sondy: "+e.message)}}
function log(m){const l=$("log");l.textContent+=m+"\n";l.scrollTop=l.scrollHeight}
function setBusy(b){busy=b;for(const id of["bRead","bLive","bProbes"])$(id).disabled=b||(id=="bLive"&&!S.analysis);document.querySelectorAll("#act button").forEach(x=>x.disabled=b)}
async function run(path,body){if(busy)return;setBusy(true);let seen=0;try{await api(path,body);
 for(;;){await new Promise(r=>setTimeout(r,400));const j=await api("/api/job");j.log.slice(seen).forEach(log);seen=j.log.length;
  $("prog").style.width=(j.progress*100).toFixed(0)+"%";$("phase").textContent=j.phase||"";
  if(!j.running){if(j.error){log("BŁĄD: "+j.error);$("phase").textContent="błąd"}else{$("phase").textContent="gotowe"}if(j.state)S=j.state;render();return j}}}
 catch(e){log("BŁĄD: "+e.message)}finally{setBusy(false)}}
function kv(rows){return"<table>"+rows.filter(Boolean).map(([k,v])=>`<tr><td>${k}</td><td>${v}</td></tr>`).join("")+"</table>"}
function render(){const P=S.profile||{};if(P.name){$("hdr").textContent=P.name+" · "+P.mcu;$("hdrv").textContent="odczyt i łatka regulatora v"+S.version}
 const a=S.analysis;if(!a)return;
 $("fw").innerHTML=`<div class="row"><span class="badge s-${a.state}">${esc(a.summary)}</span></div>`+kv([
  ["sha256 kodu",`<span class="mono">${a.sha_code}</span>`],
  a.hooks&&["haki",a.hooks.map(h=>`${h.addr} ${h.state}`).join(" · ")],
  a.params&&["nastawy w obrazie","v"+a.params.version],
  a.user_cfg&&["nastawy z Zigbee",a.user_cfg.present?`kp ${a.user_cfg.kp}, ti ${a.user_cfg.ti}, parkowanie ${a.user_cfg.park_pct} %`+(a.user_cfg.valid?"":" (zła suma)"):(a.user_cfg.blank?`brak (${S.profile.usercfg} pusty)`:"sektor niepusty")],
  a.data_sectors&&["dane głowicy",Object.entries(a.data_sectors).map(([k,v])=>`${k}: ${v} B`).join(", ")],
  S.backup&&["kopia",`<a href="/api/backup?t=${TOKEN}&f=${encodeURIComponent(S.backup_name)}">${esc(S.backup_name)}</a>`]]);
 renderLive();renderAct();setBusy(false)}
function renderLive(){const l=S.live;if(!l){$("live").innerHTML='<span class="muted">Brak danych na żywo (tryb z resetem albo MCU w uśpieniu).</span>';return}
 const p=l.patch;$("live").innerHTML=`<div class="kpi"><div><b>${l.temp.toFixed(1)} °C</b><span>temperatura głowicy</span></div><div><b>${l.setpoint.toFixed(1)} °C</b><span>zadana</span></div>
 <div><b>${l.batt_mv} mV</b><span>bateria, poziom ${l.batt_level}</span></div></div>`+kv([["sieć",esc(l.net)],["tryb",l.on?"ON":"OFF"],["zawór",l.stroke?`${l.pos}/${l.stroke} (${l.pos_pct} %)`:"brak adaptacji"],
 l.window&&["okno","otwarte"],
 p&&p.running&&["regulator",`${esc(p.mode)}, wyjście ${p.demand_pct.toFixed(1)} %, T reg. ${p.control_temp.toFixed(1)} °C`+(p.ext_temp!==null?` (zewn. ${p.ext_temp.toFixed(1)})`:"")],
 p&&p.running&&["PI",`kp ${p.kp}, ti ${p.ti} min, całka ${p.integral_pct.toFixed(1)} %, ruchy ${p.moves}, parkowanie ${p.park_pct} %`],
 p&&!p.running&&["regulator","łatka we flashu, jeszcze nie wystartowała"]])}
function renderAct(){const a=S.analysis,d=a.params_default;let h="";
 if(["unknown","blank","error"].includes(a.state)){h=`<p>${esc(a.summary)}</p>`}
 else{const cur=a.params&&a.params.version==S.version?a.params.values:null;
  const P=S.profile,MAIN=["kp","ti","iband"],BOX=["park","batt","bpark","npark","comp","stock"],C0=P.cut_min,C1=P.cut_max;
  const zp=(a.user_cfg&&a.user_cfg.params)||{};
  const tr=f=>{const z=zp[f.short]!=null,v=z?zp[f.short]:cur?cur[f.short]:d[f.short];return`<tr data-k="${f.short}"><td>${f.short}</td><td><input type="number" min="${f.min}" max="${f.max}" value="${v}" data-def="${d[f.short]}"></td><td>${esc(f.desc)} · domyślnie ${d[f.short]}${z?" · <b>ustawione z z2m</b>":""}</td></tr>`};
  const adv=S.fields.filter(f=>!MAIN.includes(f.short)&&!BOX.includes(f.short)),advChg=(cur&&adv.some(f=>cur[f.short]!=d[f.short]))||adv.some(f=>zp[f.short]!=null);
  const bt=a.battery||{},pk0=bt.park_pct!=null?bt.park_pct:d.park/10,pk=Math.min(100,Math.max(0,Math.round(pk0/10)*10)),bb=bt.batt!=null?bt.batt:d.batt;
  const snapC=v=>Math.min(C1,Math.max(C0,C0+Math.round((v-C0)/50)*50)),bc=bt.cut||{};
  const cp=bt.comp!=null?bt.comp:d.comp;
  CUT={0:snapC(bc[0]!=null?bc[0]:d.bpark),1:snapC(bc[1]!=null?bc[1]:d.npark)};
  const ticks=(id,a,b,st)=>`<datalist id="${id}">`+Array.from({length:(b-a)/st+1},(_,i)=>`<option value="${a+i*st}"></option>`).join("")+`</datalist>`;
  h+=`<div class="box"><b>Bateria</b>
   <div class="row"><label>Otwarcie zaworu po rozładowaniu</label>
    <input id="parkPct" type="range" min="0" max="100" step="10" value="${pk}" list="parkTicks"><b id="parkVal"></b></div>${ticks("parkTicks",0,100,10)}
   <div class="row"><span class="muted">szybko:</span>${[[0,"0 % zamknięty"],[10,"10 %"],[20,"20 %"],[100,"100 % jak stock"]].map(([v,t])=>`<button class="chip" data-p="${v}">${t}</button>`).join("")}</div>
   ${pk!=pk0?`<div class="muted">Na głowicy jest ${pk0} %, zaokrąglone do ${pk} %.</div>`:""}
   <div class="row"><label>Ogniwa</label><select id="battType"><option value="0"${bb==0?" selected":""}>alkaliczne / litowe</option><option value="1"${bb==1?" selected":""}>akumulatorki NiMH</option></select></div>
   <div class="row"><label>Napięcie odcięcia</label>
    <input id="cutMv" type="range" min="${C0}" max="${C1}" step="50" value="${CUT[bb]}" list="cutTicks"><b id="cutVal"></b></div>${ticks("cutTicks",C0,C1,50)}
   <div class="muted" id="cutHint"></div>
   ${P.has_comp?`<div class="row"><label>Kompensacja nagrzewania czujnika</label><label style="flex:1"><input type="checkbox" id="comp"${cp?" checked":""}> odejmuj do 1,7 °C przy długo otwartym zaworze (stock AVATTO)</label></div>`:""}
   <div class="muted">Wybór obowiązuje od razu, także gdy wcześniej ustawiono to z z2m. Później zmienisz z z2m: ${P.dps} (każdy rodzaj ogniw ma swoje odcięcie).</div></div>`;
  const hasSt=S.fields.some(f=>f.short=="stock"),zs=zp.stock!=null,sv=zs?zp.stock:cur?cur.stock:d.stock;
  if(hasSt)h+=`<div class="box"><b>Algorytm</b><div class="row"><label style="flex:1"><input type="checkbox" id="stockT"${sv?" checked":""}> oryginalny algorytm głowicy (stock_thermostat) zamiast PI</label></div>
   <div class="muted">Parkowanie przy rozładowanej baterii (odcięcie i otwarcie wyżej), okno z DP 145 i raporty (otwarcie %, tryb) zostają z łatki.${zs?" <b>Ustawione z z2m.</b>":""} Z z2m: stock_thermostat ON/OFF.</div></div>`;
  h+=`<table class="params">`+S.fields.filter(f=>MAIN.includes(f.short)).map(tr).join("")+`</table>`;
  h+=`<details${advChg?" open":""}><summary>zaawansowane (${adv.length})</summary><table class="params">`+adv.map(tr).join("")+`</table></details>`;
  h+=`<p class="muted">Nastawy zapisane z z2m (${P.usercfg}) mają pierwszeństwo przed wartościami w obrazie: kp, ti, kd zawsze, pozostałe (DP 148) są pokazane wyżej z dopiskiem; zmienione tutaj zastąpią wartość z z2m.</p>`;
  h+=`<div class="row"><button id="bDef">domyślne</button><label><input type="checkbox" id="clr"> wyczyść nastawy z Zigbee (${P.usercfg})</label></div>`;
  const dmg=a.state=="damaged";
  if(dmg)h+=`<p><b>Naprawa:</b> kod stocku zostanie wzięty z kopii wybranej niżej (zrobionej przed nieudanym zapisem), dane głowicy z urządzenia.</p>`;
  h+=`<div class="row"><button class="pri" id="bInst">${dmg?"Napraw z kopii i wgraj łatkę v"+S.version:a.state=="stock"?"Wgraj łatkę v"+S.version:a.state=="current"?"Zapisz nastawy":"Aktualizuj do v"+S.version}</button>`;
  if(a.state!="stock")h+=`<button class="dang" id="bStock">${dmg?"Napraw do stocku":"Przywróć stock"}</button>`;h+=`</div>`}
 h+=`<div class="row"><label>Kopia</label><select id="bk">${(S.backups||[]).map(b=>`<option>${esc(b)}</option>`).join("")}</select><button class="dang" id="bRest">Wgraj kod z kopii</button></div>`;
 $("act").innerHTML=h;
 const good=(S.backups||[]).find(x=>!/_(damaged|unknown|blank|error)\.bin$/.test(x));if(good&&$("bk"))$("bk").value=good;
 document.querySelectorAll(".params input").forEach(i=>{const m=()=>i.closest("tr").classList.toggle("chg",i.value!=i.dataset.def);i.oninput=m;m()});
 const pv=()=>{$("parkVal").textContent=$("parkPct").value+" %"+({0:" (zamknięty)",100:" (jak stock)"}[$("parkPct").value]||"")};
 if($("parkPct")){$("parkPct").oninput=pv;pv()}
 document.querySelectorAll(".chip").forEach(c=>c.onclick=()=>{$("parkPct").value=c.dataset.p;pv()});
 const V=mv=>(mv/1000).toFixed(2).replace(".",",")+" V";
 const pin=k=>{const i=document.querySelector(`.params tr[data-k="${k}"] input`);return i?+i.value:0};
 const P=S.profile||{},N=P.cells||2,av=P.key=="avatto",t6=P.key=="trv06";
 const cv=()=>{const t=+$("battType").value,c=+$("cutMv").value;CUT[t]=c;
  $("cutVal").textContent=V(c)+" ("+(c/N/1000).toFixed(3).replace(/0$/,"").replace(".",",")+" V/ogniwo)";
  const ex=Math.max(pin(t?"nexit":"bexit"),c+P.exit_margin);
  const low=(av||t6)?false:c<2150,deep=t&&c<(av?3300:2200);
  $("cutHint").textContent=`Suma ${N} ogniw w spoczynku. Parkowanie po 4 kolejnych pomiarach poniżej (ok. 2 min), wyjście z parkowania od ${V(ex)}. Bateria % liczona od tego progu (0 % = parkowanie). `+
   (t?`NiMH: rozładowany Eneloop ma w spoczynku ok. 1,10–1,20 V/ogniwo, zalecane ${av?"3,45":t6?"2,20":"2,30"} V.`:(av?"Alkaliczne: 3,45 V = próg stocku (stock wtedy wyłącza głowicę i zamyka zawór).":t6?"Alkaliczne: stock TRV06 nie ma odcięcia (tylko ikona baterii), domyślnie 2,00 V. Napięcie liczone z odczytu × 3,3 V / 4096: sprawdź je raz miernikiem i popraw parametrem bcal.":"Alkaliczne: 2,15 V = jak stock."))+
   (low?" Poniżej 2,15 V próg krytyczny stocku jest pomijany. Przy ruchu silnika napięcie siada, głowica może się resetować, a po resecie robi adaptację (pełny ruch silnika).":"")+
   (deep?" Dla NiMH to już głębokie rozładowanie ogniw.":"");
  $("cutHint").classList.toggle("warn",low||deep)};
 if($("cutMv")){$("cutMv").oninput=cv;$("battType").onchange=()=>{$("cutMv").value=CUT[+$("battType").value];cv()};
  ["bexit","nexit"].forEach(k=>{const i=document.querySelector(`.params tr[data-k="${k}"] input`);if(i)i.addEventListener("input",cv)});cv()}
 if($("bDef"))$("bDef").onclick=()=>{document.querySelectorAll(".params input").forEach(i=>{i.value=i.dataset.def;i.oninput()});if($("stockT"))$("stockT").checked=!!d.stock;if($("cutMv"))$("cutMv").dispatchEvent(new Event("input"))};
 if($("bInst"))$("bInst").onclick=()=>flash("install");if($("bStock"))$("bStock").onclick=()=>flash("restore_stock");$("bRest").onclick=()=>flash("restore_backup")}
function opts(action){const o={action,clear_user:$("clr")?$("clr").checked:false,backup:$("bk")?$("bk").value:null,overrides:{}};
 document.querySelectorAll(".params tr").forEach(r=>{o.overrides[r.dataset.k]=+r.querySelector("input").value});
 if($("stockT"))o.overrides.stock=$("stockT").checked?1:0;
 if(action!="install"){o.overrides={};return o}
 const pp=Math.round(+$("parkPct").value),b=+$("battType").value;CUT[b]=+$("cutMv").value;
 Object.assign(o.overrides,{park:pp*10,batt:b,bpark:CUT[0],npark:CUT[1]});o.user_set={park_pm:pp*10,batt:b,cut_alk:CUT[0],cut_nimh:CUT[1]};
 if($("comp")){const c=$("comp").checked?1:0;o.overrides.comp=c;o.user_set.comp=c}return o}
async function flash(action){let p;try{p=await api("/api/plan",opts(action))}catch(e){log("BŁĄD: "+e.message);return}
 if(!p.steps.length){log("Nic do zmiany.");return}
 $("dTitle").textContent={install:"Wgranie łatki",restore_stock:"Przywrócenie stocku",restore_backup:"Wgranie kodu z kopii"}[action];
 $("dBody").innerHTML=kv([["teraz",esc(p.from)],["po zmianie",esc(p.to)],["sha256 po",`<span class="mono">${p.sha}</span>`],
  ...p.steps.map((s,i)=>["krok "+(i+1),`${esc(s.name)}: ${s.sectors.length} sekt. (${esc(s.ranges)})`])])+
  `<p class="muted">Kolejność kroków jest dobrana tak, żeby po przerwaniu na każdym etapie głowica dalej startowała. Nie odłączaj sondy w trakcie. Przed zapisem narzędzie czyta flash jeszcze raz i porównuje z tym odczytem.</p>`;
 $("dlg").showModal();$("dYes").onclick=async()=>{$("dlg").close();await run("/api/flash",{...conn(),...opts(action)})};$("dNo").onclick=()=>$("dlg").close()}
$("bProbes").onclick=probes;$("bRead").onclick=()=>run("/api/read",conn());$("bLive").onclick=()=>run("/api/live",conn());
setInterval(()=>{if($("auto").checked&&!busy&&S.analysis)run("/api/live",conn())},15000);
probes();api("/api/job").then(j=>{if(j.state&&j.state.analysis){S=j.state;render()}else if(j.state){S=j.state}});
</script></body></html>"""


def profile_info():
    p = PROF
    return {"key": p["key"], "name": p["name"], "mcu": p["mcu"], "cells": p["cells"], "cut_min": p["cut"][0],
            "cut_max": p["cut"][1], "exit_margin": p["exit_margin"], "has_comp": p["has_comp"],
            "usercfg": f"0x{p['usercfg']:04X}", "dps": p["dps"]}


class WebState:
    def __init__(self, args):
        self.args = args
        self.lock = threading.Lock()
        self.job = {"running": False, "log": [], "progress": 0.0, "phase": "", "error": None}
        self.ui = Ui()
        self.image = None
        self.state = {"backups": self.backups()}
        self.sync_profile()

    def sync_profile(self):
        """Profile-dependent part of the GUI state (after start and after a read that recognised the head)."""
        self.args.target = PROF["target"]
        self.state.update(version=PATCH["version"], profile=profile_info(),
                          fields=[{"short": f[1], "min": f[3], "max": f[4], "desc": f[5]} for f in FIELDS if f[3] != f[4]])

    def backups(self):
        d = self.args.backup_dir
        if not os.path.isdir(d):
            return []
        return sorted((f for f in os.listdir(d) if f.endswith(".bin")), reverse=True)

    def start(self, fn):
        with self.lock:
            if self.job["running"]:
                raise RuntimeError("trwa inna operacja")
            self.ui = Ui()
            self.job = {"running": True, "log": self.ui.lines, "progress": 0.0, "phase": "", "error": None}

        def worker():
            try:
                fn(self.ui)
            except Exception as e:  # noqa: BLE001
                self.job["error"] = str(e)
                self.ui.log(f"BŁĄD: {e}")
            finally:
                self.state["backups"] = self.backups()
                self.job["running"] = False
        threading.Thread(target=worker, daemon=True).start()

    def snapshot(self):
        j = dict(self.job)
        j["log"] = list(self.ui.lines)
        j["progress"], j["phase"] = self.ui.frac, self.ui.phase
        j["state"] = self.state
        return j


def make_handler(ws, token, make_dev_factory):
    from http.server import BaseHTTPRequestHandler

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, code, obj=None, body=None, ctype="application/json"):
            data = body if body is not None else json.dumps(obj, ensure_ascii=False).encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def _host_ok(self):
            host = (self.headers.get("Host") or "").split(":")[0]
            return host in ("127.0.0.1", "localhost")

        def _auth(self, q=None):
            return self._host_ok() and secrets.compare_digest(self.headers.get("X-Token") or (q or ""), token)

        def do_GET(self):
            from urllib.parse import urlparse, parse_qs
            u = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            if not self._host_ok():
                return self._send(403, {"error": "host"})
            if u.path == "/":
                if q.get("t") != token:
                    return self._send(403, body="Otwórz adres wypisany w konsoli (z tokenem).".encode(),
                                      ctype="text/plain; charset=utf-8")
                page = PAGE.replace("__TOKEN__", token)
                return self._send(200, body=page.encode(), ctype="text/html; charset=utf-8")
            if u.path == "/api/backup":
                if q.get("t") != token:
                    return self._send(403, {"error": "token"})
                name = q.get("f", "")
                if name not in ws.backups():
                    return self._send(404, {"error": "brak pliku"})
                data = open(os.path.join(ws.args.backup_dir, name), "rb").read()
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Disposition", f'attachment; filename="{name}"')
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                return self.wfile.write(data)
            if not self._auth():
                return self._send(403, {"error": "token"})
            if u.path == "/api/probes":
                try:
                    return self._send(200, list_probes())
                except Exception as e:  # noqa: BLE001
                    return self._send(500, {"error": str(e)})
            if u.path == "/api/job":
                return self._send(200, ws.snapshot())
            return self._send(404, {"error": "?"})

        def do_POST(self):
            if not self._auth():
                return self._send(403, {"error": "token"})
            try:
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n) or b"{}")
                return self._send(200, self.route(body))
            except Exception as e:  # noqa: BLE001
                return self._send(400, {"error": str(e)})

        def route(self, b):
            p = self.path
            if "wait" in b:
                ws.args.wait = max(0, min(300, int(b.get("wait") or 0)))
            make_dev = make_dev_factory(b.get("probe") or None, b.get("mode") or "auto", int(b.get("freq") or 500000))
            if p == "/api/read":
                def job(ui):
                    r = op_read(lambda purpose: make_dev(purpose, ui), ui, ws.args.backup_dir, b.get("label"))
                    ws.sync_profile()
                    ws.image = r["image"]
                    ws.state.update(analysis=r["analysis"], live=r["live"], backup=r["backup"],
                                    backup_name=os.path.basename(r["backup"]))
                ws.start(job)
                return {"ok": True}
            if p == "/api/live":
                if ws.image is None:
                    raise RuntimeError("najpierw odczyt")

                def job(ui):
                    ui.progress(0.3, "odczyt RAM")
                    ws.state["live"] = op_live(lambda purpose: make_dev(purpose, ui), ui, ws.state["analysis"])
                    ui.progress(1.0, "")
                ws.start(job)
                return {"ok": True}
            if p in ("/api/plan", "/api/flash"):
                if ws.image is None:
                    raise RuntimeError("najpierw odczyt")
                action = b.get("action")
                if action not in ("install", "restore_stock", "restore_backup"):
                    raise RuntimeError("nieznana akcja")
                overrides = {k: int(v) for k, v in (b.get("overrides") or {}).items()} if action == "install" else {}
                us = b.get("user_set") if action == "install" else None
                keys = ("park_pm", "batt", "cut_alk", "cut_nimh") + (("comp",) if PROF["has_comp"] else ())
                user_set = {k: int(v) for k, v in us.items() if k in keys} if us else None
                if user_set and not (0 <= user_set.get("park_pm", 0) <= 1000 and user_set.get("park_pm", 0) % 100 == 0
                                     and user_set.get("batt", 0) in (0, 1) and user_set.get("comp", 0) in (0, 1)
                                     and all(cut_valid(user_set[k]) and (user_set[k] - CUT_MIN) % CUT_STEP == 0
                                             for k in ("cut_alk", "cut_nimh") if k in user_set)):
                    raise RuntimeError("zła wartość baterii")
                errs = check_params(overrides)
                if errs:
                    raise RuntimeError("; ".join(errs))
                backup = None
                a = analyze(ws.image)
                if action == "restore_backup" or a["state"] == "damaged":
                    name = b.get("backup") or ""
                    if name not in ws.backups():
                        raise RuntimeError("wybierz kopię")
                    backup = open(os.path.join(ws.args.backup_dir, name), "rb").read()
                    if len(backup) != FLASH_SIZE or not analyze(backup).get("stock_base_ok"):
                        raise RuntimeError("ta kopia nie zawiera stocku ani łatki na stocku")
                    if a["state"] == "damaged" and action != "restore_backup":
                        ok, why = repair_ok(ws.image, backup)
                        if not ok:
                            raise RuntimeError(f"naprawa z tej kopii niemożliwa: {why}")
                clear = bool(b.get("clear_user"))
                if a["state"] in ("unknown", "blank", "error") and action != "restore_backup":
                    raise RuntimeError(a["summary"])
                if p == "/api/plan":
                    t = build_target(ws.image, action, overrides, False, clear, backup, user_set)
                    steps = plan_steps(ws.image, t)
                    return {"steps": [{"name": s["name"], "sectors": s["sectors"], "ranges": fmt_sectors(s["sectors"])}
                                      for s in steps],
                            "from": a["summary"], "to": analyze(t)["summary"], "sha": sha(t[:CODE_END])}

                def job(ui):
                    r = op_flash(lambda purpose: make_dev(purpose, ui), ui, ws.image, action, overrides, False, clear, backup,
                                 user_set=user_set)
                    ws.image = r["image"]
                    ws.state.update(analysis=r["analysis"], live=None)
                ws.start(job)
                return {"ok": True}
            raise RuntimeError("?")

    return H


def web(args, make_dev_factory=None, serve=True):
    from http.server import ThreadingHTTPServer
    token = secrets.token_urlsafe(16)
    set_profile(TARGET_PROFILE[getattr(args, "target", None) or "hc32l130"])
    ws = WebState(args)
    if make_dev_factory is None:
        def make_dev_factory(uid, mode, freq):
            return lambda purpose, ui: SwdDevice(uid, mode, freq, purpose, ui.log, args.target, args.wait)
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(ws, token, make_dev_factory))
    url = f"http://127.0.0.1:{srv.server_address[1]}/?t={token}"
    if not serve:
        return srv, url, ws
    print(f"GUI: {url}\n(Ctrl+C kończy)")
    if not args.no_browser:
        import webbrowser
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


def main(argv=None):
    try:
        sys.stdout.reconfigure(errors="replace")
    except Exception:  # noqa: BLE001
        pass
    ap = argparse.ArgumentParser(description="SEA802-Z01 HC32: odczyt, sprawdzenie i wgranie łatki regulatora",
                                 formatter_class=argparse.RawDescriptionHelpFormatter, epilog=__doc__)
    ap.add_argument("--web", action="store_true", help="GUI w przeglądarce")
    ap.add_argument("--port", type=int, default=8802)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--probe", help="unique id sondy (pyocd list)")
    ap.add_argument("--mode", default="auto", choices=["auto", "attach", "halt", "under-reset", "pre-reset"])
    ap.add_argument("--freq", type=int, default=500000, help="częstotliwość SWD, Hz (domyślnie 500000)")
    ap.add_argument("--wait", type=int, default=0, metavar="S",
                    help="ponawiaj połączenie przez S sekund (MCU w głębokim uśpieniu: wybudzaj głowicę)")
    ap.add_argument("--target", default="hc32l130", choices=["hc32l130", "hc32l136"],
                    help="MCU (pyOCD); hc32l136 np. w głowicy AVATTO N-TRV16 - tylko odczyt")
    ap.add_argument("--label", default="", help="nazwa głowicy w nazwie kopii")
    ap.add_argument("--backup-dir", default="sea802_backups")
    ap.add_argument("--read-only", action="store_true")
    ap.add_argument("--restore-stock", action="store_true")
    ap.add_argument("--restore-backup", metavar="PLIK")
    ap.add_argument("--set", nargs="+", metavar="NASTAWA=WARTOŚĆ")
    ap.add_argument("--keep-params", action="store_true", help="zachowaj nastawy obrazu z głowicy (ta sama wersja)")
    ap.add_argument("--park", type=int, metavar="PROCENT",
                    help="otwarcie zaworu po rozładowaniu baterii, %% co 10 (domyślnie 10; bez tej opcji skrypt zapyta)")
    ap.add_argument("--battery", metavar="RODZAJ", help="ogniwa: alkaline (alkaliczne/litowe) albo nimh")
    ap.add_argument("--cutoff", metavar="V", help="napięcie odcięcia dla wybranych ogniw, suma ogniw w spoczynku, co 0,05 V: "
                    "SEA802 2,00..2,60 (alk. 2,15, NiMH 2,30), AVATTO 3,00..3,90 (3,45)")
    ap.add_argument("--comp", metavar="on|off", help="AVATTO: kompensacja nagrzewania czujnika (domyślnie off)")
    ap.add_argument("--stock", metavar="on|off", help="oryginalny algorytm głowicy zamiast PI (domyślnie off); "
                    "z z2m: stock_thermostat")
    ap.add_argument("--clear-user-cfg", action="store_true", help="wyczyść nastawy zapisane z Zigbee (0xF800)")
    ap.add_argument("--yes", action="store_true", help="bez pytania")
    ap.add_argument("--file", help="analiza pliku z dumpem, bez sondy")
    args = ap.parse_args(argv)
    if not PATCH:
        sys.exit("brak wbudowanej łatki - uruchom tools/embed_payload.py")
    return web(args) if args.web else cli(args)


if __name__ == "__main__":
    sys.exit(main())
