# AVATTO N-TRV16 (ZT3L + HC32L136): nowy regulator temperatury, łatka v12

> Szczegółowe notatki z rozwoju łatki. Krótki opis projektu: [README.pl.md](../../README.pl.md) (EN: [README.md](../../README.md)).
> Wszystkie trzy łatki i konwertery mają od teraz jedną wersję **v12**. Starsze numery w tekście (SEA802-Z01 v1–v11, N-TRV16 v1–v9, TRV06 v1–v2) to historia każdej głowicy sprzed ujednolicenia.

Łatka na firmware MCU HC32L136 w głowicy AVATTO N-TRV16 (MCU PID `vjpaih9f`, 3×AA). Zmienia to samo co
łatka SEA802: regulator PI zamiast regulatora stocku, parkowanie zaworu przy rozładowanej baterii,
akumulatorki NiMH i napięcie odcięcia. Do tego temperatura co 0,1 °C i kompensacja czujnika jako opcja.
Moduł Zigbee (ZT3L) zostaje bez zmian, więc głowica dalej działa z bramką Tuya i z z2m.

**Przetestowane na prawdziwej głowicy.** Wcześniej wszystko poniżej sprawdzono w emulatorze na prawdziwym
kodzie stocku (regulator, silnik, pomiar, SDK Tuya) z podpiętą łatką.

**v12 (wcześniej v9): ten sam regulator i ta sama wersja co SEA802-Z01 i TRV06** (`common/trv_core.h`, opis w [sea802-z01.md](sea802-z01.md)).
Zmiany względem v8:
- PI liczy co minutę (było co 30 s), od razu przy zdarzeniu;
- doszły `param_head_compensation` i `param_battery_calibration`;
- lista `regulator_mode` jest wspólna: boost to teraz `on_full`;
- **numery parametrów DP 148 są wspólne dla wszystkich głowic**, więc od 10 w górę inne niż w v8:
  - berr 10 → 11, boost 11 → 12, bper 12 → 13, park 13 → 14, bexit 14 → 15, exttmo 15 → 16, refresh 16 → 17,
    iband 17 → 18, batt 18 → 19, npark 19 → 20, nexit 20 → 21, bpark 21 → 22;
  - comp 22 → 29, rezero 23 → 26, kd 24 → 23, dper 25 → 24, stock 26 → 25.

Nastawy zapisane z z2m na v7/v8 łatka przepisuje przy starcie na nową numerację; narzędzie przy aktualizacji też.
Konwerter `avatto_patched.mjs` musi być z tej samej wersji co łatka. Stockowe DP się nie zmieniają.

## Co się zmienia

| | Stock AVATTO | Po łatce |
|---|---|---|
| Regulacja | 4 stany: 0 / 60 / 65 / 100 % skoku, próg DP 102, blokada 20 s | PI (Kp 12 %/°C, Ti 150 min), dowolne otwarcie, min. krok 2 %, min. 5 min między małymi korektami (v1: 5 % / 10 min) |
| Start albo podniesiona zadana, a w pokoju już cieplej | — | zawór zamknięty, aż temperatura spadnie do zadanej; całka w tym czasie stoi (v2) |
| Ciepło zgromadzone w grzejniku (przy czujniku pokojowym) | — | człon D jak w SEA802 v9: szybki wzrost temperatury w pokoju przymyka zawór przed zadaną; Kd z z2m (DP 147), 0 wyłącza (v6) |
| Okno z zewnętrznego czujnika | brak (DP 15 stocku tylko raportuje) | DP 145 (z2m): zawór zamknięty, całka stoi, ochrona przed mrozem 5,1/12,9 °C jak w OFF; samo wygasa po czasie (domyślnie 180 min) (od v3) |
| Temperatura (DP 5, wyświetlacz, regulator) | zaokrąglana w dół do 0,5 °C | co 0,1 °C (zadana dalej co 0,5 °C) |
| Kompensacja nagrzewania czujnika | zawsze, do 1,7 °C | opcja, domyślnie **wyłączona** (DP 144, wybór przy wgrywaniu) |
| Krytyczna bateria | głowica się wyłącza i zamyka zawór, bez ochrony przed mrozem | **parkowanie na wybranym otwarciu** (domyślnie 10 %), ochrona przed mrozem dalej działa |
| Napięcie odcięcia | stałe 3,45 V (w spoczynku) | 3,00–3,90 V co 0,05 V, osobno dla alkalicznych i NiMH (domyślnie 3,45 V) |
| Bateria % (DP 6) | liniowo 3,39–4,35 V | od napięcia odcięcia (0 % = parkowanie), osobna krzywa NiMH |
| Domknięcie do oporu | przy każdym zamknięciu (sterowanie prawie dwustanowe) | co najmniej raz na 24 h (`rezero`), bo pozycja jest liczona krokami czasu |
| Dodatkowe DP dla z2m | — | tabela niżej |
| Nastawy regulatora | — | wszystkie zmieniane z z2m (`param_*`, DP 148/149), zapamiętane w głowicy (v7) |
| Powrót do algorytmu AVATTO | — | `stock_thermostat` ON/OFF (z2m albo przy wgrywaniu): oryginalna gałąź grzania, parkowanie i raporty z łatki (v8) |
| OFF + ochrona przed mrozem, okno, odkamienianie, boost, adaptacja, harmonogram, wyświetlacz | | bez zmian (to dalej kod stocku) |

## Jak to jest zrobione

Podmieniona jest tylko gałąź „grzanie” regulatora stocku (0x5BB2), reszta regulatora zostaje.

| Miejsce | Stock | Łatka |
|---|---|---|
| main 0x6D7C | `bl 0x4944` (init) | `av_init_hook`: zeruje RAM łatki |
| main 0x6D9A | `bl 0x5A6C` (regulator, co 1 s) | `av_reg_hook`: licznik sekund, parkowanie, regulator stocku, raporty |
| main 0x6D9E | `bl 0x3960` (silnik) | `av_motor_hook`: kod otwarcia 3 (nieużywany przez stock) = pozycja z PI |
| main 0x6DA6 | `bl 0x1E58` (pomiar) | `av_meas_hook`: bateria w spoczynku, %, parkowanie |
| SDK 0x642C | `bl 0x78B4` (DP z bramki) | `av_dp_hook`: nasze DP przed tablicą SDK |
| SDK 0x647A | `bl 0x61D0` (zapytanie o wszystkie DP) | `av_all_dp_hook`: stock + nasze |
| regulator 0x5BB2 | 4 stany 0/60/65/100 % | `bl av_pi_branch; b 0x5C3E`; od v8 przy `stock_thermostat` `av_pi_branch` skacze z powrotem do 0x5BBA (oryginalna gałąź) |
| pomiar 0x2162 | `bl 0xCCC; ×5` (zaokrąglenie do 0,5 °C) | `bl av_temp_hook` (0,1 °C, kompensacja opcjonalna; przy `stock_thermostat` 0,5 °C jak w stocku) |
| pomiar 0x1FC6 | wykrywanie „bateria padła” stocku | pominięte (`b 0x2038`); parkuje `av_meas_hook` |

Kod łatki: 0x8000–0x99FF (v9 kończy się na 0x9993). v3 miał hak 0x6D8A (blokada trybu, usunięta w v4);
narzędzie przy aktualizacji przywraca go do stocku. Nastawy z Zigbee: sektor 0xFA00. RAM łatki: 0x20001F00 (stock używa RAM do 0x20000DD0).
Pomiar baterii: ADC dzielnika, 4096 = 5,00 V (stock liczy z tego dziesiątki mV: `×500>>12`).
Sektory stocku zmieniane przez łatkę: 0x1E00, 0x2000, 0x5A00, 0x6400, 0x6C00.

## Bateria (3 ogniwa)

- **Odcięcie** (suma 3 ogniw w spoczynku): 3,00–3,90 V co 0,05 V, osobno dla alkalicznych (`bpark`) i NiMH
  (`npark`), domyślnie 3,45 V (1,15 V/ogniwo; tyle ma stock dla alkalicznych w spoczynku). Wybór przy wgrywaniu
  (pytanie w konsoli, `--cutoff 3,45`, suwak w GUI) albo z z2m (DP 143, dotyczy wybranego rodzaju ogniw).
- Napięcie bierzemy tylko w spoczynku: silnik stoi od 10 s, jedna próbka na 30 s.
  Parkowanie po 4 kolejnych próbkach poniżej odcięcia (ok. 2 min).
- **Parkowanie:** zawór na wybranym otwarciu (`park`, co 10 %, domyślnie 10 %). Regulator stocku jest wtedy
  wstrzymany, ochrona przed mrozem działa jak w trybie OFF stocku (otwiera poniżej 5,1 °C, wraca od 12,9 °C).
  Głowica ustawia też stockową flagę „bateria padła”: DP 35 zgłasza słabą baterię, wyświetlacz pokazuje błąd 4,
  zmiany trybu i zadanej są zablokowane jak w stocku.
- Wyjście z parkowania od `bexit` / `nexit` (3,75 / 3,90 V), ale nie niżej niż odcięcie + 0,2 V.
- **Bateria % (DP 6)** liczona od odcięcia: alkaliczne liniowo 3,00 V = 0, 4,50 V = pełne; NiMH według krzywej
  SEA802 ×1,5 (3,45 = 3 %, 3,60 = 18 %, 3,72 = 42 %, 3,81 = 61 %, 3,90 = 81 %, 4,05 = 95 %, 4,17 V = 100 %
  pojemności). Słupki baterii na wyświetlaczu idą z tego samego %.

## Temperatura i kompensacja

Stock liczy temperaturę jako średnią z 10 pomiarów (co 10 s) + kalibracja − kompensacja i zaokrągla w dół do 0,5 °C.
Łatka zostawia średnią i kalibrację, a zaokrąglenie usuwa: DP 5, wyświetlacz i regulator dostają 0,1 °C.
Kompensacja (licznik stocku, do 1,7 °C po ok. 22 min otwarcia) jest domyślnie wyłączona, więc DP 5 to surowy odczyt
głowicy, jak w SEA802. Włączona (DP 144 albo przy wgrywaniu) odejmuje ją jak stock; DP 5 i regulator widzą wtedy
temperaturę po kompensacji. W symulacji kompensacja działa jak stały offset, który i tak ustawia kalibracja (DP 47).

## DP dla z2m

Konwerter: `z2m/avatto_patched.mjs` (definicja `TS0601_thermostat_14` z z2m + DP łatki; `_TZE204_vjpaih9f`,
`_TZE284_vjpaih9f`). Bramki Tuya ignorują nieznane DP, tam działa tylko regulator, parkowanie i nastawy z wgrywania.

| DP | Encja z2m | Dostęp | Znaczenie |
|---|---|---|---|
| 5 | `local_temperature` | odczyt | co 0,1 °C |
| 6 | `battery` | odczyt | % od odcięcia |
| 35 | `battery_low`, `valve_fault`, `sensor_fault`, `error` | odczyt | mapa błędów stocku: bit 0 = błąd zaworu/silnika (silnik nie znalazł oporu przy zamykaniu, np. głowica zdjęta z zaworu albo nieudana adaptacja; głowica wtedy nie reguluje, `regulator_mode` = `not_adapted`), bit 1 = bateria pusta (parkowanie), bit 2 = czujnik temperatury, bit 3 = okno, bit 4 = poniżej 8 °C. Konwerter upstream bierze wartość 1 jako `battery_low`, czyli pokazuje błąd zaworu jako słabą baterię; nasz bierze bit 1 |
| 131 | `position` | odczyt | otwarcie zaworu (pozycja silnika), % |
| 132 | `voltage` | odczyt | napięcie 3 ogniw w spoczynku, mV |
| 133 | `pi_heating_demand` | odczyt | wyjście PI, % |
| 134 | `regulator_mode` | odczyt | wspólna lista (v9): `pi`, `off`, `frost_protection`, `window_open`, `on_full` (boost), `special`, `not_adapted`, `battery_park`, `pi_external`, `window_external`, `stock`, `sensor_error`, `anti_scaling` |
| 135 | `motor_moves` | odczyt | zmiany pozycji od resetu MCU |
| 136 | `external_temperature_input` | zapis | temperatura z czujnika pokojowego, °C; 0 = czujnik głowicy; ważna 45 min |
| 137 | `regulator_kp` | zapis | 1..50 |
| 138 | `regulator_ti` | zapis | 10..600 min |
| 139 | `battery_park_position` | zapis | 0..100 % co 10 |
| 141 | `control_temperature` | odczyt | temperatura, którą regulator właśnie reguluje; od v5 wysyłana przy zmianie o ≥ 0,2 °C i przy zmianie trybu |
| 142 | `battery_type` | zapis | `alkaline` / `nimh` |
| 143 | `battery_cutoff_voltage` | zapis | 3,00..3,90 V co 0,05, odcięcie wybranego rodzaju ogniw |
| 144 | `sensor_heat_compensation` | zapis | `ON` / `OFF` |
| 145 | `window_open_external` | zapis | `ON`/`OFF`, od v3; ON wysyłane jako minuty (opcja urządzenia `window_open_timeout`, domyślnie 180) |
| 147 | `regulator_kd` | zapis | 0..50, od v6: człon D przy czujniku pokojowym (‰ skoku na 0,1 °C zmiany w 20–30 min), 0 = wył., domyślnie 10 |
| 148 | `param_*`, `patch_version` | zapis/odczyt | każda pozostała nastawa, numery wspólne dla wszystkich głowic od v9 (tabela w [sea802-z01.md](sea802-z01.md)) |
| 148 | `stock_thermostat` | zapis/odczyt | od v8, numer 25 (v8: 26), 1 = oryginalna gałąź grzania AVATTO, 0 = PI (sekcja niżej) |
| 149 | `parameters` | zapis | od v7: odczyt jednej / wszystkich nastaw, powrót do wartości z obrazu |

### Oryginalny algorytm: `stock_thermostat` (v8)

Gałąź grzania stocku (0x5BBA..0x5C3C) dalej jest we flashu. `stock_thermostat = ON` (z2m, albo `--stock on` / pole
„Algorytm” w GUI przy wgrywaniu dla bramek Tuya) wraca do niej: progi z histerezy (DP 102) i kody 0 / 60 / 65 / 100 %,
temperatura znowu liczona jak w stocku: z kompensacją nagrzewania czujnika (niezależnie od DP 144) i zaokrąglona do 0,5 °C (to część tego algorytmu, wyświetlacz i DP 5 też pokazują wtedy co 0,5 °C).
W symulacji (`sim/test_av_stock.py`, 3 pokoje, doba) głowica z łatką w tym trybie rusza zaworem dokładnie tak jak
niełatany obraz. Z łatki zostaje: parkowanie (odcięcie i otwarcie jak w PI, stockowe „bateria padła → wyłączenie” jest dalej
pominięte), `window_open_external`, raporty (`position` = otwarcie ustawione przez oryginalny regulator, `regulator_mode = stock`,
napięcie, bateria %). Czujnik pokojowy (DP 136), Kp/Ti/Kd i `param_*` są w tym trybie nieużywane, ale zapamiętane.
OFF wraca do PI bez szarpnięcia (całka od bieżącego otwarcia). Wartość zapamiętana w 0xFA00 (DP 148, numer 25).


Zapisy 137–139, 142–144, 147 i 148 lądują w sektorze 0xFA00 (rekord jak w SEA802 v4 + kompensacja, Kd pod offsetem 28,
od v7 kopia nastaw z DP 148 z maską od offsetu 32, od v9 razem 112 B) i przeżywają reset. v9 czyta rekordy v5–v8.
Głowica wysyła wszystkie nastawy po zapytaniu modułu o wszystkie DP (start, dołączenie do sieci), po 2 na 10 s.
Raporty: przy zmianie i co 6 h, maks. 2 ramki na 10 s, wysyła je SDK stocku (`dp_value_update`).

## Wgrywanie

To samo narzędzie co dla SEA802 (`tools/sea802_tool.py`). Po odczycie samo rozpoznaje AVATTO i przełącza cel SWD
na `hc32l136`. AVATTO usypia MCU głęboko (SW-DP odpowiada, AHB nie), więc:

```
py tools\sea802_tool.py --target hc32l136 --label avatto --wait 60     konsola, wybudzaj głowicę pokrętłem/przyciskiem
py tools\sea802_tool.py --web                                          GUI: pole „czekaj s” = 60
```

Przy wgrywaniu narzędzie pyta o otwarcie po rozładowaniu (co 10 %), ogniwa, napięcie odcięcia (co 0,05 V)
i kompensację czujnika (`--park`, `--battery`, `--cutoff`, `--comp on|off`), od v8 także o algorytm (`--stock on|off`). Kolejność zapisu jak w SEA802:
najpierw kod łatki, potem 5 sektorów z hakami; przy zdejmowaniu odwrotnie. Przerwany zapis w dowolnym sektorze
zostawia głowicę albo działającą, albo rozpoznaną jako uszkodzona (naprawa z kopii, tak jak w SEA802).
Kopia stocku z odczytu: `sea802_backups/avatto_…_unknown.bin` (starsze narzędzie nie znało AVATTO).

## Testy i symulacja

`cd avatto && make` buduje łatkę (potrzebny zrzut stocku w `avatto/stock/avatto_dump.bin`, nie ma go w paczce).
`cd avatto/sim && python3 test_av.py`: 145 sprawdzeń (od v3 także okno z DP 145, od v6 człon D i DP 147, od v7 DP 148/149, od v8 `stock_thermostat`, od v9 wspólna numeracja i przepisanie nastaw v8) na emulowanym obrazie (PI i ruch silnika, 0,1 °C, kompensacja,
OFF/mróz/okno ze stocku, odcięcie, parkowanie i mróz w parkowaniu, NiMH, %, DP 136–144, zapis i odczyt 0xFA00,
DP stocku dalej przez SDK, raporty, domknięcie do oporu). `tools/test_tool_av.py`: narzędzie z profilem AVATTO.

`avatto/sim/plant_av.py`: ten sam model pokoju i grzejnika co dla SEA802 (9 wariantów, 3 doby), regulator i silnik
z prawdziwego kodu w emulatorze:

| | Najgorszy RMS błędu (czujnik głowicy) | Maks. przestrzał / niedogrzanie | Ruchy silnika na dobę (śr. / maks.) |
|---|---|---|---|
| AVATTO + łatka v1 (emulator, kompensacja wył.) | 0,31 °C | +0,86 / −0,69 °C | 52 / 72 |
| AVATTO + łatka v2 (krok 2 %, 5 min) | 0,18 °C | +0,73 / −0,49 °C | 71 / 97 |
| AVATTO + łatka v12 (wspólny rdzeń, PI co minutę) | 0,18 °C | +0,75 / −0,48 °C | 71 / 95 |
| SEA802 + łatka v5 (dla porównania) | 0,18 °C | +0,73 / −0,36 °C | 73 / 99 |
| AVATTO stock (model w Pythonie, `sim/avatto_model.py`) | typowy wariant 0,99 °C (celowo, przez kompensację) | | 106–275 |

Z czujnikiem pokojowym (`avatto/sim/plant_ext_av.py`, te same 9 pokoi co `sim/plant_ext.py` w SEA802, w tym żeliwo
i zasilanie 70 °C; wysyłanie co minutę przy zmianie ≥ 0,2 °C, odświeżanie co 30 min):

| | RMS pokoju śr. / najgorszy | przestrzał rano śr. / maks. | najgłębsze niedogrzanie | ruchy/dobę | od 6:00 do 20,8 °C |
|---|---|---|---|---|---|
| v5 (PI, `kd` = 0) | 0,26 / 0,54 °C | +0,38 / +1,02 °C | −0,96 °C | 45 | 150 min |
| v6 (PI + D, `kd` = 10) | 0,18 / 0,28 °C | +0,26 / +0,52 °C | −0,62 °C | 68 | 164 min |

Najwięcej zyskuje żeliwo z zasilaniem 70 °C (RMS 0,54 → 0,28 °C), choć mniej niż SEA802 (0,19 °C).

v2 rusza silnikiem częściej, ale małymi krokami: łączna droga silnika na dobę spadła z 365 % do 268 % skoku (`sim/sweep_av.py`).

To model, nie pomiar: silnik ma w emulatorze ok. 500 kroków/s, a skok 1000 kroków.
Kierunek jest wiarygodny (PI trzyma zadaną jak w SEA802, 2–5 razy mniej ruchów niż stock), liczby na kaloryferze będą inne.

## Ograniczenia

- Pozycja zaworu to liczba kroków czasu silnika od ostatniego domknięcia. Stock domyka prawie przy każdym cyklu,
  PI rzadziej, więc pozycja może się rozjeżdżać. Dlatego `rezero` (domyślnie 24 h): jeśli zawór nie był zamknięty
  przez tyle godzin, regulator raz domyka go do oporu i wraca na pozycję PI.
- Skala mV baterii wynika ze stockowego `×500>>12` (pełna skala 5,00 V) i progów stocku (3,45 V w spoczynku dla
  krytycznej, 4,35 V = 100 %). Warto porównać DP 132 z multimetrem.
- Nie wiemy jeszcze, czy ZT3L przepuszcza do MCU zapisy DP spoza schematu Tuya (136–144). To samo pytanie co w SEA802.
- Łatka pasuje tylko do tego firmware (sha256 obszaru kodu w `patch_av.py`). Inna wersja AVATTO = nowa analiza.
