# AVATTO TRV06 (ZT5 + HC32L130F8UA): nowy regulator temperatury, łatka v12

> Szczegółowe notatki z rozwoju łatki. Krótki opis projektu: [README.pl.md](../../README.pl.md) (EN: [README.md](../../README.md)).
> Wszystkie trzy łatki i konwertery mają od teraz jedną wersję **v12**. Starsze numery w tekście (SEA802-Z01 v1–v11, N-TRV16 v1–v9, TRV06 v1–v2) to historia każdej głowicy sprzed ujednolicenia.

Łatka na firmware MCU głowicy AVATTO TRV06 (`_TZE200_hvaxb2tc`, MCU „hvaxb2tc” 1.0.0, 2×AA). Ten sam regulator
i te same DP dla z2m co w SEA802-Z01 i AVATTO N-TRV16 ([sea802-z01.md](sea802-z01.md)). Analiza stocku: [trv06-stock.md](trv06-stock.md).

**v12 (wcześniej v2):** regulator to wspólny rdzeń `common/trv_core.h`, ten sam kod co w pozostałych głowicach. Wspólna numeracja parametrów:
- 26 `param_rezero_interval`,
- 27 `param_head_offset`,
- 28 `param_battery_calibration`.

W v1 były to 28, 26 i 27. Nastawy zapisane z z2m na v1 przechodzą same.

## Co się zmienia

| | Stock TRV06 | Po łatce |
|---|---|---|
| Temperatura (DP 5, regulator) | pełne stopnie, −3,0 °C | co 0,1 °C, −3,0 °C (parametr `hoff`, z2m `param_head_offset`) |
| Regulacja | ćwiartki 25/50/75/100 % od uchybu w pełnych °C, co 5 min, kołysanie 25 ↔ 50 % | PI (Kp 12 %/°C, Ti 150 min), z czujnikiem pokojowym człon D, raz na minutę |
| Pozycja zaworu | 10 s silnika na 25 % (zmierzony skok nieużywany) | promile skoku zmierzonego przy adaptacji (z dokładnością do 50 ms), min. krok 2 %, min. 5 min między małymi korektami |
| Domknięcie do oporu | tylko przy pełnym zamknięciu | dodatkowo co najmniej raz na 24 h (`rezero`), bo pozycja jest liczona czasem |
| Pusta bateria | nic (zawór zostaje, gdzie był) | parkowanie na wybranym otwarciu (domyślnie 10 %), odcięcie 1,80–2,60 V co 0,05 V osobno dla alkalicznych i NiMH |
| Bateria % / napięcie w DP | brak | DP 140 / DP 132 |
| Ustawienia po wymianie baterii | giną (zadana 25 °C, tryb ręczny, harmonogram domyślny) | zostają: zadana (w trybie ręcznym), tryb, kalibracja, blokada, ochrona przed mrozem i zakamienieniem, harmonogram, nastawy łatki |
| Okno z czujnika | brak | DP 145 (z2m `window_open_external`) |
| Czujnik pokojowy | brak | DP 136 |
| Powrót do oryginału | — | `stock_thermostat` ON (z2m) albo przy wgrywaniu (`--stock on`) |
| Wyświetlacz, przyciski, pokrętło (co 1 °C), harmonogram, OFF, ochrona przed mrozem, wykrywanie okna, adaptacja, odkamienianie, OTA | | bez zmian |

W symulacji (ten sam model pokoju co dla pozostałych głowic, 9 wariantów, 2 doby, prawdziwy kod w emulatorze) czujnik
głowicy trzyma zadaną z RMS 0,12–0,15 °C (stock 0,65–1,48 °C, przestrzał do +3,2 °C), silnik rusza się 26–62 razy na dobę
(stock 17–109).

**Uwaga do −3,0 °C:** stock obcina odczyt do pełnych stopni, więc jego czujnik średnio trzyma ok. 0,5 °C wyżej niż PI
przy tej samej zadanej. Jeśli w pokoju będzie chłodniej niż ze stockiem, zmniejsz `param_head_offset` (np. 2,5 °C)
albo ustaw kalibrację; z czujnikiem pokojowym (DP 136) offset nie ma znaczenia.

**Napięcie baterii (v2):** stock mierzy PA02 względem zasilania MCU (AVCC). Na żywej głowicy MCU jest zasilany
prosto z ogniw, więc ten odczyt stoi na końcu skali. v1 liczył z niego napięcie (odczyt × 3,3 V / 4096) i dlatego
pokazywał stałe 3,30 V na każdej głowicy. Odcięcie i bateria % w v1 też przez to nie działały.

v2 mierzy samo zasilanie: jedna konwersja kanału 1/3 AVCC względem wewnętrznego wzorca 1,5 V, między pomiarami stocku.
Ustawienia ADC stocku są potem przywracane co do bitu, a dzielnik 1/3 AVCC jest odłączany przed snem. Odczyt PA02 / AVCC
łatka bierze tylko wtedy, gdy jest poniżej końca skali, czyli przy zasilaniu wyższym niż ogniwa (inna wersja płytki).
Dokładność wewnętrznego dzielnika to ±3 %. Porównaj raz `voltage` z miernikiem na ogniwach i, jeśli trzeba,
ustaw `param_battery_calibration` = miernik / pokazane × 100 %. Od tego zależą odcięcie i bateria %.

## Jak to jest zrobione

| Miejsce | Stock | Łatka |
|---|---|---|
| 0x3936 (zadanie 50 ms) | `bl 0x5120` pomiar | `t6_meas_hook`: 0,1 °C, napięcie baterii, parkowanie |
| 0x393A (zadanie 50 ms) | `bl 0x47EC` automat silnika | `t6_fsm_hook`: praca co minutę (PI, okno, zapis ustawień), zatrzymanie ruchu co do 50 ms, raporty |
| 0x48C8 (automat, stan 3) | `bl 0x52AC` regulator | `t6_reg_hook`: PI / parkowanie / oryginał przy `stock_thermostat` |
| 0x3A7E (komenda 0x04) | `bl 0x5428` zapis DP | `t6_dp_hook`: DP 136–149, reszta do stocku |
| 0x43EA (koniec inicjalizacji) | `bl 0x4D18` init flasha | `t6_init_hook`: init flasha, RAM łatki, odtworzenie ustawień |
| 0x3DC6 (warunek uśpienia) | `bl 0x3E5C` | `t6_busy_hook`: nie zasypia, dopóki nasze raporty nie wyjdą |
| 0x39C4 (literał) | callback RTC 0x4FF9 | `t6_rtc_hook`: licznik minut, potem stock |

- Kod łatki 0x5A00–0x77FF, nastawy w 0x5A00 (wspólna tablica, `hoff` tylko tu). RAM łatki 0x20001C00.
- Sektor 0x7E00: rekord nastaw z Zigbee (ten sam układ co w SEA802, narzędzie go czyta) i od offsetu 128 ustawienia stocku.
  Zapis tylko przy zmianie (nastawy z DP od razu po ruchu silnika, ustawienia stocku po 2 min bez zmian; zadana
  w trybie auto nie jest zapisywana, bo i tak idzie z harmonogramu).
- **0xF000 to podpis układu** (AES numeru seryjnego MCU). Firmware sprawdza go przy starcie i bez niego stoi. Narzędzie
  nigdy nie pisze powyżej 0x7DFF (OTA 0x8000–0xEFFF, podpis 0xF000, flaga OTA 0xF200 zostają).

## DP dla z2m

Konwerter: `z2m/trv06_patched.mjs` (definicja `TS0601_thermostat_5` / TRV06_1b z z2m + DP łatki). DP 131–149 jak
w SEA802 (tabela w [sea802-z01.md](sea802-z01.md)), do tego:

| DP | Encja | Uwagi |
|---|---|---|
| 4 | `current_heating_setpoint` | krok 0,5 °C (z pokrętła dalej co 1 °C) |
| 5 | `local_temperature`, `head_temperature` | co 0,1 °C; przy czujniku pokojowym termostat pokazuje pokój |
| 35 | `battery_low`, `sensor_fault` | bit 0 słaba bateria (próg stocku), bit 1 czujnik |
| 47 | `local_temperature_calibration` | pełne stopnie, −9..9 |
| 140 | `battery` | % od napięcia odcięcia |
| 148 nr 25 | `stock_thermostat` | ON = oryginalny regulator (ćwiartki, pełne stopnie) |
| 148 nr 26–28 | `param_rezero_interval`, `param_head_offset` (tylko TRV06), `param_battery_calibration` | od v2 jak w pozostałych głowicach |

Bramka Tuya nie przepuszcza nowych DP: tam działa regulator, parkowanie i zapis ustawień, a nastawy wybiera się przy wgrywaniu.

## Wgrywanie

To samo narzędzie (`tools/sea802_tool.py`), cel `hc32l130` (domyślny), głowica rozpoznawana po odczycie:

```
py tools\sea802_tool.py --label trv06 --wait 60        konsola; MCU śpi, wybudzaj głowicę pokrętłem
py tools\sea802_tool.py --web                          GUI
```

Kolejność zapisu jak w pozostałych: najpierw kod łatki (0x5A00–0x77FF), potem 4 sektory z hakami. Ręcznie (pyOCD)
wgrywaj wyłącznie `build/trv06_code.bin` (0x0000–0x7DFF). **Nigdy nie wgrywaj całego obrazu 64 KB z innej głowicy**:
nadpisałbyś podpis 0xF000 i firmware by nie ruszył (paczka nie zawiera pełnego obrazu).

## Testy

`cd trv06 && make` (potrzebny zrzut `trv06/stock/trv06_dump.bin`, nie ma go w paczce).

- `sim/test_t6.py`: 40 sprawdzeń na emulowanym obrazie (prawdziwy kod: pomiar, automat silnika, adaptacja, DP, sen):
  0,1 °C, kalibracja, offset, pozycja z czasu skoku, DP 136/137/145/148/149, parkowanie i wyjście, zapis i odtworzenie
  ustawień po wymianie baterii, raporty po dołączeniu do sieci, sen, re-zero, `stock_thermostat`, wspólna numeracja i przepisanie nastaw v1.
- `sim/test_t6_stock.py`: `stock_thermostat` = 1 kontra niełatany obraz w pętli z modelem pokoju, 3 pokoje, doba:
  identyczne ruchy zaworu.
- `sim/plant_t6.py pi|stock`: pętla z modelem pokoju, 9 wariantów.
- `tools/test_tool_t6.py`: profil narzędzia (rozpoznanie, sektory, kolejność, obszary nietykalne, przywrócenie stocku).
