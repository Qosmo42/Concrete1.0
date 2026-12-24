# tuya-trv

Modyfikacja firmware głowic grzejnikowych zgodnych z Tuya (TRV06, SEA802-Z01, N-TRV16)


[English version](README.md)

> **Projekt vibecodowany z Claude.** Analizę oryginalnego firmware, kod łatek, narzędzie do wgrywania, testy i tę
> dokumentację napisał Claude (Anthropic). Autor testował łatki na swoich głowicach.

> **Uwaga.** Do wgrania łatki trzeba otworzyć głowicę i zaprogramować MCU przez SWD. Tracisz gwarancję, a przy błędzie
> głowica może przestać działać. Narzędzie najpierw robi pełną kopię flasha i potrafi ją przywrócić, ale robisz to na
> własne ryzyko.

## Założenia projektu

- **Zewnętrzny czujnik temperatury:** głowica może regulować według temperatury z innego czujnika (np. z Home
  Assistanta), a nie tylko według własnego czujnika, który siedzi przy kaloryferze.
- **Regulator PID** zamiast fabrycznego sterowania progami, które zwykle mijało się z zadaną temperaturą o około 1 °C.
- **Napięcie baterii** widoczne w Zigbee2MQTT.
- **Procent otwarcia zaworu** widoczny w Zigbee2MQTT.
- **Działanie z bramkami Tuya:** fabryczne DP zostają bez zmian, więc głowica dalej działa z bramką i aplikacją Tuya.
  Nowe funkcje dochodzą tylko w Zigbee2MQTT.

## Co nowego w głowicy

- Regulator PID: część PI liczy z mierzonej temperatury, a część D (przy czujniku pokojowym) z temperatury pokoju,
  dzięki czemu zawór przymyka się wcześniej, kiedy grzejnik jest jeszcze gorący. Regulator liczy raz na minutę
  i rusza silnikiem małymi krokami. Jeśli zawór przez dobę ani razu się nie domknął, głowica raz zamyka go do oporu, żeby skorygować pozycję.
- Wejście z czujnika pokojowego (DP 136) i z czujnika okna (DP 145).
- Rozładowana bateria: zawór ustawia się na wybranym otwarciu (domyślnie 10 %), a ochrona przed zamarzaniem dalej
  działa. Fabryczny firmware, zależnie od głowicy, otwierał zawór do końca, wyłączał głowicę albo nic nie robił.
- Można ustawić napięcie odcięcia i rodzaj baterii (alkaliczne / akumulatorki NiMH). Procent baterii liczy się od
  napięcia odcięcia.
- Temperatura co 0,1 °C we wszystkich głowicach.
- Każdą nastawę zmienisz z Zigbee2MQTT i zostaje zapisana w głowicy. Przy bramce Tuya nastawy wybierasz podczas
  wgrywania.
- Przełącznik `stock_thermostat` wraca do oryginalnego regulatora głowicy bez ponownego wgrywania.

Wyświetlacz, menu, harmonogram, parowanie, ochrona przed zamarzaniem i kalibracja zaworu działają jak wcześniej.

## Obsługiwane głowice

| Głowica | Identyfikator Zigbee | Producent | Tuya MCU | MCU termostatu | Zdjęcia | Sprzęt | Fabryczny regulator | Uwagi |
|---|---|---|---|---|---|---|---|---|
| SEA802-Z01 | `_TZE200_c88teujp` | Saswell | TYZS3 (Silicon Labs EFR32MG13) | HDSC HC32L130F8UA | <img src="docs/img/SEA802-Z01_1.png" width="100" alt="SEA802-Z01"><br><img src="docs/img/SEA802-Z01_2.jpg" width="100" alt="SEA802-Z01 PCB"> | 2×AA, wyświetlacz, pierścień i przycisk | Progi otwarcia i stałe kroki, bez całkowania; uchyb do 2 °C | Przy rozładowanej baterii fabrycznie otwiera zawór na 100 %. Przetestowana na prawdziwej głowicy. |
| N-TRV16 | `_TZE204_vjpaih9f`<br>`_TZE284_vjpaih9f` | AVATTO | ZT3L (Telink TLSR8258) | HDSC HC32L136 | <img src="docs/img/AVATTO-N-TRV16_1.png" width="100" alt="N-TRV16"><br><img src="docs/img/AVATTO-N-TRV16_2.jpg" width="100" alt="N-TRV16 PCB"> | 3×AA, wyświetlacz, przyciski | W praktyce włącz/wyłącz (0 / 60 / 65 / 100 %), temperatura co 0,5 °C | Przy rozładowanej baterii fabrycznie wyłącza się z zamkniętym zaworem, bez ochrony przed zamarzaniem. Przetestowana na prawdziwej głowicy. |
| TRV06 | `_TZE200_hvaxb2tc` | AVATTO | ZT5 (Tuya Z2) | HDSC HC32L130F8UA | <img src="docs/img/AVATTO-TRV06_1.png" width="100" alt="TRV06"><br><img src="docs/img/AVATTO-TRV06_2.jpg" width="100" alt="TRV06 PCB"> | 2×AA, LCD, pokrętło | Co 5 min zmienia otwarcie o 25 %, liczy w pełnych stopniach | **Fabrycznie nie wykrywa rozładowanej baterii** (pomiar zawsze pokazuje pełną). Po wymianie baterii traci ustawienia; łatka je zapamiętuje. Obraz flasha jest związany z konkretnym układem: nie przenoś go między głowicami. Przetestowana na prawdziwej głowicy. |

Łatka pasuje tylko do tej wersji fabrycznego firmware, dla której powstała; narzędzie sprawdza to przed zapisem.
Szczegółowe notatki o każdej głowicy i łatce: [docs/pl](docs/pl).

## Nastawy (Zigbee2MQTT)

| Encja | Domyślnie | Do czego służy |
|---|---|---|
| `external_temperature_input` | 0 | Temperatura pokoju z innego czujnika, °C. Ważna 45 min; 0 = czujnik głowicy |
| `window_open_external` | OFF | Otwarte okno z innego czujnika: zawór się zamyka |
| `regulator_kp` / `regulator_ti` / `regulator_kd` | 12 / 150 min / 10 | Nastawy PID (Kd działa tylko z czujnikiem pokojowym) |
| `battery_park_position` | 10 % | Otwarcie zaworu przy rozładowanej baterii |
| `battery_type` | alkaline | `alkaline` albo `nimh` |
| `battery_cutoff_voltage` | 2,15 V / 3,45 V / 2,00 V | Odcięcie dla baterii alkalicznych w SEA802-Z01 / N-TRV16 / TRV06 (NiMH ma osobne), co 0,05 V |
| `param_battery_calibration` | 100 % | Korekta pomiaru napięcia do wskazania multimetru |
| `local_temperature_calibration` | 0 | Przesunięcie odczytu czujnika głowicy (fabryczna nastawa) |
| `stock_thermostat` | OFF | ON = oryginalny regulator głowicy |
| `param_*` | | Zaawansowane: granice otwarcia, kroki silnika, zakres całkowania, odstęp korekty pozycji zaworu i inne. Każda ma opis w Zigbee2MQTT |

Nowe odczyty: `position` (otwarcie zaworu w %), `voltage`, `battery`, `pi_heating_demand`, `control_temperature`,
`regulator_mode`, `motor_moves`, `patch_version`.

## Instalacja

Potrzebujesz:
- programatora SWD obsługiwanego przez [pyOCD](https://pyocd.io): SEGGER J-Link / Flasher, ST-Link V2 / V3,
  CMSIS-DAP (DAPLink, Raspberry Pi Debug Probe) albo PEmicro. **Testowane tylko z J-Linkiem
  (Flasher PRO).** Do J-Linka zainstaluj oprogramowanie SEGGER J-Link.
- Pythona 3 z `pip install pyocd` i świeżych baterii w głowicy.

1. Otwórz głowicę i podłącz trzy przewody z programatora do punktów testowych na płytce: **GND**, **CLK** (SWCLK)
   i **DIO / DATA** (SWDIO). Głowica pracuje wtedy na swoich bateriach. Na płytkach SEA802-Z01 i TRV06 punkty są
   opisane CLK, DIO i GND (zob. zdjęcia płytek).
2. Wgraj łatkę narzędziem. Najwygodniej przez interfejs w przeglądarce, który działa wystarczająco dobrze do
   codziennego użytku:
   ```
   python tools/sea802_tool.py --web
   ```
   Otwórz adres z tokenem, który wypisze konsola (serwer słucha tylko na 127.0.0.1). W przeglądarce:
   - wybierasz programator i odczytujesz głowicę; narzędzie robi kopię flasha i rozpoznaje głowicę i jej firmware;
   - ustawiasz opcje baterii i regulator, i widzisz, które sektory zostaną zapisane;
   - wgrywasz łatkę, podglądasz pracę regulatora na żywo, pobierasz kopie albo przywracasz jedną z nich.

   To samo w konsoli:
   ```
   python tools/sea802_tool.py --wait 60           odczyt, sprawdzenie, pytania i wgranie (w trakcie łączenia obudź głowicę pokrętłem)
   python tools/sea802_tool.py --restore-stock     usunięcie łatki
   ```
   Narzędzie obsługuje wszystkie trzy głowice.
3. Zigbee2MQTT wymaga **zewnętrznego konwertera** (external converter). Bez niego z2m użyje swojej wbudowanej
   definicji i nowe encje (nastawy, otwarcie zaworu, napięcie, czujnik pokojowy…) się nie pojawią. Skopiuj konwerter
   swojej głowicy z `z2m/` do `<katalog danych z2m>/external_converters/` i zrestartuj z2m:
   - `sea802_patched.mjs` dla SEA802-Z01,
   - `avatto_patched.mjs` dla N-TRV16,
   - `trv06_patched.mjs` dla TRV06.

   Jeśli w `configuration.yaml` jest `advanced: enable_external_js: false`, zmień na `true`. Opis urządzenia powinien
   się kończyć „patched HC32 firmware v12”.
4. Bramka Tuya: nic nie trzeba robić.

Przykłady automatyzacji Home Assistanta dla czujnika pokojowego i czujnika okna są w `z2m/`.

## Inne głowice

Głowic zbudowanych tak samo (moduł Zigbee Tuya plus MCU termostatu HC32) jest bardzo dużo i sprzedają się pod różnymi
nazwami. Jeśli masz taką, której nie ma w tabeli, prześlij jej zrzut, żeby można ją było dodać:
1. Odczytaj MCU termostatu poleceniem `python tools/sea802_tool.py --read-only` (dla HC32L136 dodaj
   `--target hc32l136`). Zrzut trafi do `sea802_backups/`.
2. Załóż zgłoszenie (issue) z nazwą głowicy, identyfikatorem Zigbee (np. `_TZE200_xxxxxxxx`) i zdjęciami płytki
   i dołącz zrzut: pliki `.bin` i `.json` z `sea802_backups/` spakowane do `.zip` (GitHub nie przyjmuje załączników
   `.bin`).

Przesyłaj tylko zrzut MCU termostatu (HC32). Nigdy nie wysyłaj zrzutu modułu Zigbee Tuya: jest w nim klucz Twojej
sieci Zigbee.

## Wyniki i testy

Na tym samym modelu pokoju, w emulatorze z prawdziwym firmware, błąd RMS na czujniku głowicy spadł z 0,7–1,5 °C przy
fabrycznych regulatorach do poniżej 0,2 °C z łatką. Z czujnikiem pokojowym i członem D temperatura w pokoju trzymała się
średnio około 0,2 °C RMS od zadanej. To symulacja, nie pomiar.

Do budowania i testów potrzebny jest zrzut flasha z własnej głowicy (`stock/`, `avatto/stock/`, `trv06/stock/`);
w repozytorium nie ma żadnych obrazów firmware. Testy są w `sim/`, `avatto/sim/`, `trv06/sim/`, `common/` i `tools/`.

## Licencja

[MIT](LICENSE)

Repozytorium nie zawiera firmware
producentów: łatkę nakłada się na firmware, który już jest w głowicy. Saswell, AVATTO, Tuya i HDSC to znaki towarowe
ich właścicieli, użyte tylko do nazwania obsługiwanego sprzętu.
