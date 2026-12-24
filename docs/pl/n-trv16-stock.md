# AVATTO N-TRV16 (ZT3L + HC32L136): stockowe sterowanie i porównanie z SEA802-Z01

> Szczegółowe notatki z rozwoju łatki. Krótki opis projektu: [README.pl.md](../../README.pl.md) (EN: [README.md](../../README.md)).
> Wszystkie trzy łatki i konwertery mają od teraz jedną wersję **v12**. Starsze numery w tekście (SEA802-Z01 v1–v11, N-TRV16 v1–v9, TRV06 v1–v2) to historia każdej głowicy sprzed ujednolicenia.

Źródło: zrzut flasha MCU (PID `vjpaih9f`), analiza w Ghidrze. Adresy w tekście to adresy funkcji i zmiennych w tym zrzucie.
Notatka powstała przed łatką N-TRV16; porównanie dotyczy wczesnej łatki SEA802 (v2).

## Firmware w skrócie

- Keil/armcc, oficjalny Tuya MCU SDK. Product ID **`vjpaih9f`**. Ramka 55 AA 02, wysyłka w `0x7998`, dispatcher komend w `0x6340`.
- Kod zajmuje 0x0000–0x7FFB (32 KB), reszta flasha do 0xFC00 jest pusta. Ustawienia i harmonogram leżą w 0xFC00 i 0xFE00.
- Zostawiono w nim wydruki diagnostyczne (`dbg_printf` 0x0A10): „Valve Open:%d”, „Valve Close”, „Cur:%3d,%3d”, „Stop by offset”, „Stop by over”, „Window Opened”.
- Główna pętla: tik RTC co 1 s (`0x4548`), szybszy tik do silnika (`0x4F08`). W głównej pętli kolejno: przyciski (`0x3068`), regulator (`0x5A6C`), silnik (`0x3960`), pomiar (`0x1E58`).

## DP (z handlerów w 0x6698 i raportu wszystkich DP w 0x61D0)

| DP | Typ | Zmienna | Znaczenie |
|---|---|---|---|
| 2 | enum | 0x129 | tryb pracy; 6 = wyłączenie; w trybach 1 i 7 przyciski zmieniają zadaną o 0,5 °C |
| 3 | enum | 0x35 | zawór otwarty / zamknięty (grzeje) |
| 4 | value | 0xC8 | temperatura zadana ×10, krok 0,5 °C, zakres 5–35 °C |
| 5 | value | 0xC6 | temperatura ×10, **po kompensacji i zaokrągleniu w dół do 0,5 °C** |
| 6 | value | 0x5D | bateria % |
| 7 | bool | 0x41 | blokada przycisków |
| 14 / 15 | bool / enum | 0x12F / 0x2C | wykrywanie okna / okno otwarte |
| 21 | value | 0x36E | domyślnie 120, znaczenie nieustalone |
| 28–34 | raw 25 B | | harmonogram pon–nd, 6 punktów na dobę (domyślnie 20/16/16/16/22/16 °C o 6:00/8:00/11:30/12:30/17:00/22:00) |
| 36 | bool | 0x12E | ochrona przed mrozem |
| 47 | value | 0x12D | kalibracja (w pamięci +100) |
| 101 | bool | 0x128 | włączona / wyłączona |
| 102 | value | 0x12C | **próg regulatora**, domyślnie 10 = 1,0 °C |
| 103 / 104 / 105 | value | 0x370/372/374 | domyślnie 170 / 210 / 80; pewnie temperatury eco / komfort / … (niepotwierdzone) |

## Pomiar temperatury (`0x1E58`)

- NTC: tablica 100 wartości ADC pod 0x7C1A (0–99 °C) z interpolacją liniową co 0,1 °C (`0x3FCC`).
- Średnia z 10 próbek co 1 s, czyli nowa temperatura co 10 s.
- T = średnia + kalibracja − **kompensacja**, potem **zaokrąglenie w dół do 0,5 °C**.
- Raport DP5: przy zmianie o więcej niż 0,4 °C albo co 90 pomiarów (15 min).
- Błąd czujnika (ADC < 0x50 albo > 0xF7B przez 3 odczyty) zamyka zawór. Poniżej 8,0 °C zapala się flaga ostrzeżenia, gaśnie powyżej 10,0 °C.

**Kompensacja grzania czujnika (`0x4548`).** To jest coś, czego SEA802 nie ma:
- Licznik rośnie o 1 na sekundę, dopóki zawór jest otwarty. Startuje 120 s po otwarciu i dochodzi do 1200.
- Po zamknięciu stoi przez 1950 s (32,5 min), potem spada o 8 co 11 s.
- Kompensacja = licznik × 17 / 1200, czyli **maksymalnie 1,7 °C**. Pełną wartość osiąga po ok. 22 min grzania, do zera schodzi ok. 60 min po zamknięciu.
- Ta wartość jest odejmowana od odczytu. Firmware szacuje w ten sposób, o ile ciepły grzejnik zawyża czujnik w głowicy, i reguluje „temperaturę pokoju”, a nie temperaturę głowicy.

## Regulator (`0x5A6C`, co 1 s)

Nie ma tu PI ani kroków procentowych, jest progowy regulator czterostanowy. Uchyb e = zadana − T (ujemny przycinany do 0), h = DP102 (domyślnie 1,0 °C):

| Uchyb | Polecenie | Pozycja zaworu |
|---|---|---|
| e < h (1,0 °C) | zamknij | 0 % skoku |
| h ≤ e < h + 1,0 | `valve_open(1)` | **60 %** skoku |
| h + 1,0 ≤ e < h + 2,0 | `valve_open(2)` | **65 %** skoku |
| e ≥ h + 2,0 | `valve_open(4)` | 100 % skoku |

- Pozycje 60/65/100 % pochodzą z silnika (`0x3960`): cel = skok × 60/100, × 65/100 albo pełny skok.
- Przy typowym zaworze 60 % skoku daje już prawie pełny przepływ, więc **w praktyce to regulator dwustanowy (otwarty/zamknięty)**.
- Po każdym przejściu otwarty↔zamknięty jest 20 s blokady (0x70), po zmianie zadanej też 20 s (0x4B). Innej histerezy nie ma.
- Temperatura idzie w krokach 0,5 °C, więc przy h = 1,0 zawór zamyka się przy T ≥ zadana − 0,5, a otwiera przy T ≤ zadana − 1,0.
- Temperatura po kompensacji krąży więc 0,5–1,0 °C poniżej zadanej. Odczyt głowicy jest wyższy o kompensację (do 1,7 °C).

**Pozostałe zachowania regulatora:**
- **Wyłączona głowica i włączona ochrona przed mrozem:** pełne otwarcie poniżej 5,1 °C, zamknięcie od 13,0 °C.
- **Odkamienianie:** po 7 dobach zamknięcia (licznik sumaryczny) pełne otwarcie na 15 s.
- **Okno:** sprawdzane tylko przy otwartym zaworze. Okno jest uznane za otwarte, gdy w buforze 30 ostatnich pomiarów (5 min) jest wartość o ≥ 6,0 °C wyższa od bieżącej. Wtedy zamknięcie na ok. 24 min. SEA802 ma ten sam próg 6 °C, tylko liczony w 6 min, więc to pewnie wspólny wzorzec od Tuya.

## Silnik (`0x3960`, `0x3D8C`)

- Pozycja jest liczona krokami czasu względem skalibrowanego pełnego skoku (0x378, 7500–40000 kroków, domyślnie 22500).
- Adaptacja: najpierw do oporu w jedną stronę, potem w drugą z pomiarem prądu spoczynkowego („Cur Min”), potem liczenie skoku do oporu.
- Opór wykrywa na dwa sposoby. Prąd (średnia 10 próbek bez min/max) jest ≥ 12 jednostek powyżej średniej z 64 ostatnich przez ok. 30 pomiarów, liczonych dopiero po 250 krokach ruchu („Stop by offset”). Albo prąd > 0xCD przez 16 pomiarów („Stop by over”). Do tego twardy limit 4000 kroków.

## Bateria

- Procent liczony liniowo z odczytu ADC. Zmienia się najwyżej o 1 % na 7 pomiarów.
- **Przy krytycznie słabej baterii:** odczyt poniżej progu ok. 6 %, mierzony przy stojącym silniku (pod obciążeniem obowiązuje niższy próg), przez ponad 10 pomiarów. **Głowica się wtedy wyłącza i ZAMYKA zawór.** Ochrona przed mrozem i odkamienianie przestają działać.
- Dla porównania: stock SEA802 przy krytycznej baterii otwiera zawór na 100 %, a moja łatka parkuje go na 10 % i zostawia ochronę przed mrozem.

## Porównanie

| | SEA802 stock | SEA802 + łatka v2 | AVATTO |
|---|---|---|---|
| Algorytm | progi startowe + kroki 5–30 % | PI | 4 stany: 0/60/65/100 % (praktycznie dwustanowy) |
| Okres regulatora | 30 s | 30 s | 1 s (blokada 20 s po zmianie stanu) |
| Rozdzielczość temperatury | 0,1 °C | 0,1 °C | 0,5 °C |
| Kompensacja grzania czujnika | brak | statyczna, domyślnie wyłączona | dynamiczna, do 1,7 °C |
| Temperatura na czujniku głowicy | uchyb bez korekty, do ok. 2 °C | trzyma zadaną | 0,5–1,0 °C pod zadaną po kompensacji |
| Krytyczna bateria | 100 % otwarcia | 10 % + ochrona przed mrozem | zamknięty, bez ochrony przed mrozem |
| Błąd NTC | wewnętrzny czujnik HC32 | jak stock | zamyka zawór |

## Symulacja na tym samym modelu (`sim/compare_avatto.py`)

Regulator AVATTO przepisałem 1:1 do Pythona (`sim/avatto_model.py`). Silnik jest w modelu natychmiastowy, a pozycje 60/65/100 % to procent tego samego skoku co w SEA802. Model: 9 wariantów pokoju i grzejnika, 3 doby.

Typowy wariant (zawór otwiera się przy 15 % skoku, a = 0,12):

| | RMS na czujniku głowicy | RMS w pokoju | Ruchy silnika / dobę |
|---|---|---|---|
| SEA802 stock | 0,79 °C | 1,39 °C | 33 |
| SEA802 PI v2 | 0,23 °C | 1,31 °C | 57 |
| AVATTO | 0,99 °C (celowo, przez kompensację) | 1,26 °C | 170 |
| AVATTO bez kompensacji | 0,48 °C | 1,63 °C | 179 |

Wszystkie 9 wariantów, ruchy silnika na dobę: stock 19–60, PI v2 28–74, **AVATTO 106–275**.

Wnioski:
1. **Kompensacja AVATTO działa w swoją stronę.** Odczyt głowicy celowo jest wyżej, a pokój bliżej zadanej (1,26 °C wobec 1,63 °C bez kompensacji).
2. **Płaci za to silnikiem.** Prawie dwustanowe sterowanie z blokadą 20 s daje 3–5 razy więcej ruchów, czyli szybsze zużycie baterii.
3. **Kompensacja to nie wszystko.** W modelu większość błędu temperatury pokoju przy każdym regulatorze z czujnikiem w głowicy to różnica głowica–pokój. Najwięcej daje czujnik pokojowy: PI z DP 136 miał RMS pokoju 0,23–0,32 °C.
4. **Statyczna kompensacja w mojej łatce (`comp`) pomaga mniej więcej tyle samo.** W modelu: comp 1,7 °C obniża medianę RMS pokoju z 1,35 do 1,15 °C, comp 2,5 °C do 1,06 °C. Ruchów jest trochę więcej (maks. 85–98 na dobę zamiast 74). Ile ustawić naprawdę, zależy od montażu. Stały offset i tak załatwia kalibracja (DP 27).

Co ewentualnie przenieść do łatki SEA802:
- kompensację dynamiczną zamiast statycznej, jako opcję dla lokalizacji bez czujnika pokojowego;
- zamykanie albo parkowanie zaworu przy błędzie NTC zamiast przejścia na czujnik w MCU (do decyzji).

Ograniczenia: to model, nie pomiar. Czasy wynikają z założenia, że tik RTC ma 1 s; wskazuje na to licznik godzinowy 3600 i odkamienianie co 604800 tików. Znaczenia DP 21 i 103–105 nie są potwierdzone.

## Kompensacja AVATTO dodana do łatki PI (eksperyment w symulacji, kod usunięty w v12)

Sprawdzone dwa tryby:
1. wierna kopia AVATTO (rampa przy otwartym zaworze, opóźnienia 2 min / 32,5 min);
2. filtr pierwszego rzędu nadążający za stopniem otwarcia (τ 15 min w górę, 40 min w dół).

9 wariantów pokoju, błąd temperatury **pokoju**:

| Wariant | RMS mediana (zakres) | Przestrzał maks. | Niedogrzanie maks. | RMS na głowicy | Ruchy / dobę |
|---|---|---|---|---|---|
| PI v2 bez kompensacji | 1,35 (0,64–3,06) | +0,67 | −4,13 | 0,23 | 28–74 |
| PI + AVATTO 1,0 °C | 0,47 (0,36–2,41) | +1,40 | −3,25 | 1,04 | 29–71 |
| PI + AVATTO 1,7 °C | 0,56 (0,42–1,88) | +1,58 | −2,64 | 1,71 | 35–72 |
| PI + AVATTO 2,5 °C | 1,01 (0,31–1,65) | +2,29 | −1,95 | 2,48 | 34–67 |
| PI + kalibracja −1,0 °C | 0,47 (0,37–2,41) | +1,37 | −3,25 | 1,04 | 31–69 |
| PI + kalibracja −1,7 °C | 0,56 (0,41–1,90) | +1,74 | −2,65 | 1,70 | 29–74 |
| PI + filtr otwarcia, maks. 3,5 °C | 0,93 (0,26–2,34) | +0,96 | −3,13 | 0,60 | 34–76 |
| AVATTO (oryginał) | 1,27 (0,72–3,14) | +1,29 | −4,43 | 0,99 | 106–275 |

Wnioski:
- **Kompensacja AVATTO w łatce PI = zwykła kalibracja o tę samą wartość.** PI w sezonie prawie nigdy nie zamyka zaworu do zera, więc rampa AVATTO dochodzi do maksimum i stoi. Wyniki są niemal identyczne z DP 27 ustawionym na −1,0 / −1,7 °C. Dynamika AVATTO ma sens tylko przy sterowaniu otwarty/zamknięty.
- Poprawa mediany z 1,35 do ok. 0,5 °C wynika z założenia modelu, że grzejnik podnosi odczyt głowicy o ok. 1–3 °C. Tam, gdzie ten wpływ jest mały (łagodna pogoda, głowica dalej od grzejnika), stały offset przegrzewa pokój do +1,4…+1,7 °C.
- Filtr nadążający za otwarciem to jedyny wariant naprawdę dynamiczny. Poprawia mniej (0,93 °C), ale przestrzał zostaje poniżej 1 °C.
- Żaden wariant nie trafia we wszystkie przypadki, bo prawdziwe przesunięcie głowica–pokój zależy od montażu, pogody i temperatury wody. Czujnik pokojowy (DP 136) dawał 0,23–0,32 °C.
- Praktycznie: na lokalizacjach z bramką Tuya ustaw kalibrację (dostępna też w aplikacji Tuya) na różnicę zmierzoną w sezonie grzewczym przy pracującym grzejniku. Nowy kod niczego tu nie dokłada.
