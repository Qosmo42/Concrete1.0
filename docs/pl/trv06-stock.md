# AVATTO TRV06: stockowe sterowanie i porównanie z SEA802-Z01 i AVATTO N-TRV16

> Szczegółowe notatki z rozwoju łatki. Krótki opis projektu: [README.pl.md](../../README.pl.md) (EN: [README.md](../../README.md)).
> Wszystkie trzy łatki i konwertery mają od teraz jedną wersję **v12**. Starsze numery w tekście (SEA802-Z01 v1–v11, N-TRV16 v1–v9, TRV06 v1–v2) to historia każdej głowicy sprzed ujednolicenia.

Nazewnictwo w projekcie:

| Głowica | Moduł / MCU | Zasilanie | Tuya | Firmware MCU |
|---|---|---|---|---|
| **SEA802-Z01** (Saswell) | TYZS3 + HC32L130 | 2×AA | `_TZE200_c88teujp` | „CLAP801-APP 1.0.0” |
| **AVATTO N-TRV16** | ZT3L + HC32L136 | 3×AA | `_TZE204_vjpaih9f` | PID `vjpaih9f` (w kodzie katalog `avatto/`) |
| **AVATTO TRV06** | ZT5 (Tuya Z2) + HC32L130F8UA | 2×AA | `_TZE200_hvaxb2tc` (z2m: `TS0601_thermostat_5`, TRV06_1b) | PID `hvaxb2tc`, wersja 1.0.0 |

Źródło: zrzut flasha MCU „hvaxb2tc” 1.0.0 (SHA-256 regionu kodu `ea02ec9a…`), analiza w Ghidrze. Model regulatora
w `sim/trv06_model.py`, porównanie w `sim/compare_trv06.py`. Adresy w tekście to adresy w tym zrzucie.

## Firmware w skrócie

- **Moduł Zigbee:** Tuya ZT5 (układ Z2). Regulator nie siedzi w nim, tylko w osobnym HC32, z którego jest ten zrzut.
- **MCU:** **HC32L130F8UA** (napis na układzie), ten sam co w SEA802-Z01: 64 KB flash, 8 KB RAM. Aplikacja używa RAM do ok.
  0x20000C38 (stos), więc wolne miejsce na stan łatki jest tam, gdzie w SEA802 (0x20001F00). Wyświetlacz idzie przez SPI0
  do osobnego sterownika LCD.
- **Układ flasha:**
  - 0x0000–0x0B93: bootloader (UART 9600, przy fladze OTA kopiuje nową aplikację),
  - 0x1000–0x5863: aplikacja (ok. 18 KB, Keil, Tuya MCU SDK),
  - 0x5864–0x7FFF: pusto,
  - 0x8000–0xEFFF: miejsce na obraz z OTA,
  - 0xF000: 16 B podpisu,
  - 0xF200: flaga OTA (0x5AA5A55A).
  - Sektora z ustawieniami nie ma.
- **Zabezpieczenie przed klonowaniem (0x2FCC):** przy starcie aplikacja szyfruje AES-128 numer UID układu stałym kluczem i porównuje
  z 16 B pod 0xF000. Przy niezgodności zawiesza się. Zrzut działa więc tylko na tym jednym egzemplarzu. Łatkowanie na tym samym
  układzie jest możliwe, dopóki sektor 0xF000 zostaje nietknięty. Bootloader nie sprawdza sumy kontrolnej aplikacji.
- **Protokół:** ramka 55 AA 02 (Zigbee), DP przez komendę 0x04, synchronizacja czasu 0x24. Jest **OTA MCU przez moduł Tuya**
  (komendy 0x0A–0x0C, zapis do 0x8000, flaga, reset, kopiowanie przez bootloader).
- **Czas:**
  - planista na TIM3 z tikiem 5 ms; zadania co 50 ms (pomiar, silnik, uśpienie), co 3 s i co 20 ms (OTA),
  - RTC wybudza co 1 min (callback 0x4FF8: liczniki, okno, harmonogram),
  - czas silnika liczony w sekundach.

## Wyprowadzenia: TRV06 a SEA802-Z01 (oba HC32L130F8UA)

| Funkcja | SEA802-Z01 | TRV06 |
|---|---|---|
| UART do modułu (LPUART0, 9600) | PB00 TX, PB11 RX | PB00 TX, PB11 RX (tak samo) |
| Wybudzanie / reset modułu | PB03 / PB04 / PA12 | brak (PA12 i PB03 to SPI wyświetlacza) |
| Silnik | PA06 / PA07, zasilanie PB07 | PA08 / PA09 |
| Prąd silnika | PA04 | PA05 (AIN5) |
| NTC | PB01, zasilanie PA15 | PA04 (AIN4), zasilanie PB04 |
| Bateria | PA02, dzielnik włączany PB05, ADC 1,5 V | PA02 (AIN2), ADC względem zasilania |
| Wyświetlacz | TM16xx bit-bang: PA08 STB, PA09 CLK, PA10 DIO | sterownik LCD po SPI0: PA12, PA15, PB03 |
| Pokrętło / przycisk | enkoder PA11 + PB06 (przerwania), przycisk PA05 | PB05 / PB07 (najpewniej licznik PCNT), wejścia PA10 i PB01 |

Wspólny jest tylko UART do modułu. Firmware SEA802 nie ruszy na płytce TRV06 (silnik, wyświetlacz, pokrętło i pomiary są
na innych nóżkach). Moduł ZT5 jest do tego skonfigurowany jako produkt `hvaxb2tc`, więc bramka Tuya nie zrozumiałaby DP z SEA802.

## DP (tablica 0x5782, 16 pozycji)

| DP | Typ | Znaczenie |
|---|---|---|
| 2 | enum | 0 = auto (harmonogram), 1 = ręczny, 2 = wyłączony |
| 3 | enum | 0 = grzeje, 1 = nie grzeje (ostatni kierunek regulatora) |
| 4 | value | zadana ×10; regulator używa **pełnych stopni** |
| 5 | value | temperatura ×10, **pełne stopnie** |
| 7 | bool | blokada przycisków |
| 28–34 | raw | harmonogram, 6 punktów na dobę |
| 35 | bitmap | bit 0 = słaba bateria, bit 1 = błąd czujnika |
| 36 | bool | ochrona przed mrozem (po resecie wyłączona) |
| 39 | bool | ochrona przed zakamienieniem (po resecie wyłączona) |
| 47 | value | kalibracja w pełnych stopniach |

Nie ma DP baterii %, otwarcia zaworu ani okna. Wykrywanie okna działa zawsze. DP 101 (`pi_heating_demand` w z2m)
w tym firmware nie istnieje, więc z2m nigdy go nie dostanie.

**Ustawienia nie są zapisywane we flashu.** Zapisuje się tylko obraz z OTA. Zadana, tryb, kalibracja, harmonogram i obie ochrony
żyją w RAM. Po wymianie baterii głowica startuje z wartościami domyślnymi (0x3948):
- zadana 25 °C,
- tryb ręczny,
- kalibracja 0,
- ochrona przed mrozem i zakamienieniem wyłączone,
- wykrywanie okna włączone.

Dopóki bramka czegoś nie dośle, tak zostaje (z2m sam niczego nie odsyła).

## Pomiar temperatury (0x5120, co minutę)

- NTC: tablica 51 wartości ADC dla 0–50 °C (0x56F4), interpolacja do 0,1 °C. Odniesienie ADC to zasilanie, więc pomiar jest ratiometryczny.
- 10 próbek, z nich średnia z 4 środkowych.
- **T = część całkowita + kalibracja − 3 °C**, przycięte do 0–50 °C. Rozdzielczość 0,1 °C z interpolacji jest wyrzucana:
  wyświetlacz, DP 5 i regulator widzą pełne stopnie.
- **Stała korekta −3,0 °C** pełni tu rolę kompensacji grzania czujnika przez grzejnik. Nie zależy od pracy zaworu.
  N-TRV16 liczy kompensację dynamicznie (do 1,7 °C), SEA802 nie ma żadnej.
- W tablicy jest błąd między 39 a 40 °C (skok o ok. 100 jednostek ADC). W zakresie pokojowym nie ma znaczenia.
- **Błąd czujnika** (ADC poza 100–3940): bit 1 w DP 35 i komunikat na wyświetlaczu. Temperatura zostaje na ostatniej wartości
  i regulator dalej z niej korzysta. Zawór niczego nie robi dla bezpieczeństwa.

## Regulator (0x52AC)

Uruchamiany przez automat silnika (0x47EC), gdy silnik stoi i spełniony jest jeden z warunków:
- minęło 5 minut od poprzedniego wywołania,
- zmieniła się zadana albo tryb włącz/wyłącz,
- temperatura od poprzedniego wywołania zmieniła się o ≥ 3 °C.

Porównuje **pełne stopnie**: s = zadana, t = T. Pozycja jest szacowana w krokach po 25 %.

| Sytuacja | Działanie |
|---|---|
| t == s | nic (zawór stoi) |
| t < s, różnica 1/2/3/≥4 °C | cel 25/50/75/100 %; poniżej celu otwiera do celu (100 % = do oporu); powyżej celu przymyka do celu; **równo z celem dokłada +25 %** |
| t > s, różnica 1/2/3/≥4 °C | przymyka o 25/50/75/100 %; gdy spadłoby do 0, zamyka do oporu |

- **Ruch silnika:** 10 s na każde 25 %. „Do oporu” oznacza ruch do wzrostu prądu albo najwyżej 300 s.
  Czas pełnego skoku jest mierzony przy adaptacji, ale regulator go nie używa. Ćwiartki są więc prawdziwe tylko wtedy, gdy pełny
  skok trwa ok. 40 s; dryf kasuje dopiero domknięcie do oporu.
- **Przy stałym uchybie 1 °C zawór skacze 25 ↔ 50 % co 5 minut.** Przy równości z celem dokłada 25 %, a w następnym cyklu
  wraca do celu. To jedyny „całkujący” element, a w praktyce ciągłe kołysanie.
- **Martwa strefa:** cały stopień. Głowica stoi, dopóki odczyt (już z −3 °C) jest w tym samym pełnym stopniu co zadana. Czujnik NTC
  w głowicy trzyma więc ok. 3–4 °C powyżej zadanej.
- **Wyłączona głowica, okno albo brak trybu grzania:**
  - zamknięcie do oporu,
  - przy włączonej ochronie przed mrozem: pełne otwarcie przy T ≤ 5 °C, zamknięcie przy T ≥ 8 °C.
- **Adaptacja przy starcie:** do oporu w stronę otwarcia, potem do oporu w stronę zamknięcia z pomiarem czasu. Kończy zamknięta.
- **Ochrona przed zakamienieniem (DP 39, domyślnie wyłączona):** po 14 dobach bez pełnego otwarcia (licznik minut 20160)
  głowica robi adaptację od nowa.
- **Opór:** prąd silnika (AIN5) większy od progu wyliczanego z odczytu baterii przez 3 kolejne pomiary, liczone po 20 pierwszych.

## Okno (0x4B00, co minutę)

- **Otwarcie:** w buforze 4 ostatnich minut jest wartość wyższa od bieżącej o ≥ 6 °C (ten sam próg 6 °C co w SEA802 i N-TRV16).
  Zawór idzie wtedy jak przy wyłączeniu.
- **Koniec:** temperatura wzrośnie o ≥ 3 °C od minimum albo minie 48 min.
- Bez DP, nie da się tego wyłączyć ani podać z zewnątrz.

## Bateria

- Specyfikacja: 2×AA, praca 2,4–3,0 V, alarm baterii poniżej 2,4 V.
- Odczyt (AIN2) mierzony tylko przy stojącym silniku. Progi w jednostkach ADC:
  - **0xA53 ≈ 2,4 V:** flaga słabej baterii, bit 0 DP 35, ikona,
  - **0x94B ≈ 2,15 V:** flaga ustawiana, ale **nigdzie nieużywana**.
- Napięcia to oszacowanie: założyłem liniowość i że pierwszy próg to 2,4 V ze specyfikacji.
- **Na żywych głowicach (łatka v1) ten odczyt stoi na końcu skali.** Obie głowice pokazywały stałe 3,30 V przy różnie
  rozładowanych ogniwach. Pasuje to do zasilania MCU prosto z ogniw: odczyt to PA02 względem AVCC, czyli bateria względem
  samej siebie. Wniosek: stockowe flagi baterii w praktyce się nie zapalają.
- Łatka v2 mierzy zasilanie kanałem 1/3 AVCC (SGLMUX 27) względem wewnętrznego wzorca 1,5 V. Kod kanału pochodzi
  z instrukcji HC32L13x, 29.11.1. Rejestry ADC są te same co w SEA802-Z01: 0x40002404 CR0, 0x400024A0 RESULT,
  0x400024B0 IFR, 0x400024C0 SGLSTART.
- Flagi są zatrzaskowe (do resetu). Nie ma DP z procentem baterii.
- **Przy pustej baterii głowica nic nie robi:** zawór zostaje tam, gdzie był. SEA802 stock w tej sytuacji otwiera na 100 %,
  N-TRV16 stock wyłącza się i zamyka, łatki parkują na wybranym otwarciu.

## Porównanie stocków

| | SEA802-Z01 | AVATTO N-TRV16 | AVATTO TRV06 |
|---|---|---|---|
| Algorytm | progi startowe + kroki 5–30 %, martwa strefa ±0,7 °C | 4 stany 0/60/65/100 %, praktycznie dwustanowy | ćwiartki 0/25/50/75/100 % od uchybu w pełnych stopniach, +25 % przy równości z celem |
| Okres regulatora | 30 s | 1 s (blokada 20 s po zmianie) | 5 min (wcześniej przy zmianie zadanej / trybu / skoku o 3 °C) |
| Rozdzielczość temperatury | 0,1 °C | 0,5 °C | **1 °C** |
| Kompensacja grzania czujnika | brak | dynamiczna, do 1,7 °C | **stała −3 °C** |
| Pozycja zaworu | względem skoku z adaptacji | czas względem skoku z adaptacji | czas, **10 s na 25 %** (zmierzony skok nieużywany) |
| Zapis ustawień | flash 0xFA00/0xFC00/0xFE00 | flash 0xFC00/0xFE00 | **brak** (RAM) |
| Pusta bateria | 100 % otwarcia | wyłączenie, zamknięcie, bez ochrony przed mrozem | **nic** (zawór zostaje) |
| Błąd NTC | czujnik w MCU | zamyka zawór | reguluje dalej starą wartością |
| Okno | spadek 6 °C / 6 min | spadek 6 °C / 5 min, zamyka na ~24 min | spadek 6 °C / 4 min, do +3 °C albo 48 min |
| OTA MCU | nie | nie | **tak** (przez moduł Tuya) |
| Zabezpieczenie przed klonowaniem | nie | nie | **AES(UID) pod 0xF000** |

## Symulacja (ten sam model pokoju i grzejnika, 9 wariantów, 3 doby)

| | RMS na czujniku głowicy | RMS w pokoju, mediana (zakres) | Przestrzał maks. | Niedogrzanie maks. | Ruchy silnika / dobę |
|---|---|---|---|---|---|
| SEA802-Z01 stock | 0,80 | 1,34 (0,85–3,07) | +0,78 | −4,17 | 19–60 (mediana 32) |
| SEA802-Z01 + PI v11 | 0,11 | 1,34 (0,75–3,08) | +0,60 | −4,08 | 46–99 (73) |
| N-TRV16 stock | 0,99 | 1,27 (0,72–3,14) | +1,29 | −4,43 | 106–275 (171) |
| **TRV06 stock** | 3,61 (celowo, −3 °C) | 2,10 (0,67–2,77) | **+3,62** | −1,30 | 32–165 (60) |
| TRV06 bez korekty −3 °C | 0,97 | 0,55 (0,27–2,66) | +1,42 | −3,65 | 22–127 (46) |

Ruchy TRV06 to pojedyncze uruchomienia silnika (10 s albo do oporu). Model zakłada pełny skok 40 s.

Wnioski:
1. **Najgrubszy regulator z trzech.** Pełne stopnie, ćwiartki i ocena co 5 min. W głowicy NTC chodzi 3–4 °C nad zadaną,
   a pokój zależy od tego, czy rzeczywista różnica głowica–pokój jest bliska 3 °C.
2. W modelu (różnica głowica–pokój ok. 1–3 °C) stała korekta −3 °C **przegrzewa pokój** do +3,6 °C. Bez niej pokój wychodzi
   najlepiej z czterech stocków. To jednak głównie efekt założenia modelu. W praktyce trzeba sprawdzić pokojowym termometrem
   i poprawić kalibracją (DP 47, pełne stopnie).
3. Silnik pracuje rzadziej niż w N-TRV16 i podobnie jak w PI, za to krokami po 10 s i z kołysaniem 25 ↔ 50 % przy małym uchybie.
4. Brak zapisu ustawień i brak reakcji na pustą baterię to największe praktyczne wady.

## Czy da się zrobić łatkę jak dla SEA802 i N-TRV16

Tak, warunki są nawet wygodniejsze:
- **Miejsce:** 0x5864–0x7FFF (ok. 10 KB) wolne w obszarze aplikacji. Łatka PI ma ok. 6 KB, a sektor ustawień zmieści się pod
  0x7E00. Bootloader czyści 0x1000–0x7FFF tylko przy OTA.
- **Z istniejącego kodu da się wziąć:**
  - temperaturę 0,1 °C z interpolacji NTC (zamiast pełnych stopni),
  - pozycję liczoną od zmierzonego czasu skoku,
  - wykrywanie oporu.
- **Do dodania jak w pozostałych:**
  - zapis ustawień,
  - parkowanie przy pustej baterii,
  - DP dla z2m (otwarcie, napięcie, bateria %, czujnik pokojowy, okno, nastawy),
  - przełącznik `stock_thermostat`.
- **Uwaga 1:** sektor 0xF000 (podpis) narzędzie musi zostawić bez zmian.
- **Uwaga 2:** OTA z chmury Tuya nadpisałoby łatkę (to wersja 1.0.0, aktualizacji raczej nie będzie).
- **Ciekawostka:** skoro MCU przyjmuje OTA przez moduł, łatkę dałoby się być może wgrać bez otwierania głowicy, przez OTA
  Zigbee z z2m z obrazem MCU. Wymaga sprawdzenia, czy moduł przyjmie taki obraz.
