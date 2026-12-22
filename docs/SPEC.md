# **Technická specifikace: DIY stropní senzor přítomnosti pro Loxone (KiCad PCB \+ Rust)**

Kompletní technická specifikace a zadání pro AI vývojového agenta Antigravity k návrhu hardwaru v KiCadu a vývoji vestavěného firmwaru v jazyce Rust.

# **1\. Cíl projektu a klíčové požadavky**

* **Drop-in mechanická a elektrická kompatibilita:** 1:1 přímá náhrada za originální stropní Loxone Senzor přítomnosti (Tree).  
* **Napájení a sběrnice:** Senzor se připojuje na průběžný kabel Loxone Tree ve stropě. Odebírá provozní napájení 24 V DC a pasivně propouští datovou sběrnici Tree i napájení dál do navazujících prvků na instalované větvi.  
* **Zásadní požadavek na zapojení (nulové externí spojky):** Žádné externí Wago svorky ani volné lisovací spojky v podhledu či montážní krabici. Veškeré průběžné přemostění vodičů (přívod i odvod) musí být integrováno přímo na desce plošných spojů (PCB) pomocí pájených bezšroubových push-in svorkovnic.  
* **Komunikační rozhraní:** Výstup dat směrem do Loxone Miniserveru je realizován bezdrátově přes Wi-Fi s využitím nativního Virtuálního UDP vstupu Miniserveru. Návrh hardwaru zajišťuje přímou připravenost pro budoucí přechod na protokol ESP-NOW bez jakékoli revize desky.  
* **Sensor Fusion architektura:** Překonání limitů originálního čidla kombinací PIR detektoru (okamžitý náběh bez falešných poplachů přes stěny), 24GHz mmWave radaru (spolehlivá detekce mikropohybů sedící osoby bez usínání) a přesného ambientního čidla osvětlení (luxy).

# **2\. Průběžné zapojení Loxone Tree přímo na PCB (bez externích spojek)**

## **2.1 Fail-safe topologie průchodu**

Porucha elektroniky na desce DIY senzoru nesmí za žádných okolností způsobit výpadek navazujících zařízení na sběrnici Tree ani přerušit jejich napájení.

* **Datový pár Tree (TREE+, TREE-):** Čistě pasivní přímý diferenciální měděný můstek mezi vstupní svorkovnicí J\_IN a výstupní svorkovnicí J\_OUT. Datové linky nemají žádnou elektrickou návaznost na MCU, nesmí obsahovat odbočky (stubs) ani přidané ochranné TVS diody, aby nedošlo k degradaci signálových hran nebo navýšení kapacity sběrnice.  
* **Napájecí pár (+24V, GND):** Nízkoimpedanční široká měděná trasa vedená přímo z J\_IN na J\_OUT ještě PŘED lokálními ochrannými obvody senzoru. Šířka spojů činí minimálně 2,5 mm, přičemž je trasa zdvojená na horní (Top) i spodní (Bottom) vrstvě s hustým prokovováním (via stitching).  
* **Lokální odbočka pro senzor:** Z průchozí trasy \+24V je vyvedena odbočka přes vratnou PTC pojistku (250 až 300 mA). Teprve za touto pojistkou následují přepěťové ochrany a DC/DC měnič. Při lokálním selhání či zkratu na desce senzoru odpojí PTC pojistka pouze tento uzel, zatímco napájení zbytku větve zůstává plně zachováno.

## **2.2 Svorkovnice pájené přímo na PCB (žádné Wago)**

Vodiče Loxone Tree tvoří plný měděný drát o průměru 0,6 až 0,8 mm (průřez cca 0,5 mm²). Z důvodu vysokého mechanického namáhání při manipulaci s tuhými vodiči nad hlavou v podhledu musí být svorkovnice mechanicky ukotveny skrz desku (THT nebo THR), nikoli čistě povrchovou montáží (SMD).

* **Varianta A (základní provedení Tree):** Dvojice 4pinových THT/THR push-in svorkovnic s integrovaným uvolňovacím tlačítkem osazených těsně vedle sebe (J\_IN a J\_OUT). Doporučené typy: Phoenix Contact PTSM 0,5/4-H-2,5-THR, Degson DG250-3.5-04P nebo kompatibilní push-in svorkovnice s roztečí 3,5 mm dostupné v katalogu JLCPCB/LCSC.  
* **Varianta B (volitelné silové přemostění 2× 1,5 mm²):** Je-li v dané stropní pozici nutné přemostit i silový napájecí pár kabelu Tree bez externích krabicových svorek, osazuje se na spodní stranu desky dedikovaná dvojice 2pinových silových svorkovnic (např. Phoenix Contact MKDS 1,5/2 nebo ekvivalentní 5,08mm push-in/šroubovací THT svorky dimenzované na min. 10 A). Svorkovnice jsou vzájemně propojeny krátkou měděnou plochou o šířce min. 4 mm na obou vrstvách, která je galvanicky striktně oddělena od zbytku obvodů desky.

## **2.3 Zrcadlový pinout J\_IN a J\_OUT (bez křížení cest na PCB)**

Pro eliminaci křížení signálových a napájecích tras a zajištění přímého vedení měděných cest jsou svorkovnice zapojeny zrcadlově proti sobě:

| Konektor / Pin | Signál sběrnice | Barevné značení vodiče Tree | Topologie a vedení na PCB |
| :---- | :---- | :---- | :---- |
| **J\_IN pin 1** | TREE- | Zelená / Bílá (ZE-BI) | Vnější oblouk přímo na J\_OUT pin 4 (šířka 0,3 mm) |
| **J\_IN pin 2** | TREE+ | Zelená (ZE) | Souběžný vnitřní oblouk na J\_OUT pin 3 (šířka 0,3 mm) |
| **J\_IN pin 3** | GND | Oranžová / Bílá (OR-BI) | Široký přímý spoj na J\_OUT pin 2 \+ odbočka do GND roviny |
| **J\_IN pin 4** | \+24V | Oranžová (OR) | Nejkratší silový spoj na J\_OUT pin 1 \+ odbočka na PTC pojistku |
| **J\_OUT pin 1** | \+24V | Oranžová (OR) | Průchozí výstup napájení dál do větve |
| **J\_OUT pin 2** | GND | Oranžová / Bílá (OR-BI) | Průchozí výstup země dál do větve |
| **J\_OUT pin 3** | TREE+ | Zelená (ZE) | Průchozí výstup datové sběrnice Tree+ |
| **J\_OUT pin 4** | TREE- | Zelená / Bílá (ZE-BI) | Průchozí výstup datové sběrnice Tree- |

*Poznámka k potisku (silkscreen):* U obou svorkovnic musí být v mědi i sítotisku zřetelně vyznačeny směry `IN` / `OUT` a barevné zkratky jednotlivých žil (`OR`, `OR-BI`, `ZE`, `ZE-BI`).

# **3\. Hardwarová architektura a napájení**

## **3.1 Vstupní ochrana a dvoustupňové napájení (24 V \-\> 5 V \-\> 3,3 V)**

Napájecí kaskáda zajišťuje stabilitu při napěťových špičkách a galvanicky odděluje spínací šum od citlivých měřicích obvodů:

1. **PTC vratná pojistka:** Jmenovitý proud (hold current) 250 až 300 mA, maximální provozní napětí minimálně 30 V DC, pouzdro SMD 1206\.  
2. **Ochrana proti přepólování:** P-kanálový MOSFET zapojený v kladné větvi (případně Schottkyho dioda s nízkým propustným úbytkem napětí, dimenzovaná na min. 40 V / 1 A).  
3. **Přepěťová ochrana:** Jednosměrná TVS dioda SMBJ28A zapojená těsně za PTC pojistkou proti GND.  
4. **Vstupní EMC filtr:** Feritová perla dimenzovaná na vysokofrekvenční útlum v sérii s napájením, doplněná keramickými blokovacími kondenzátory (50 V X7R), které zabraňují pronikání spínacího rušení buck měniče do společného rozvodu 24 V.  
5. **Buck měnič 24 V \-\> 5 V:** Integrovaný synchronní spínaný step-down regulátor s vysokou vstupní napěťovou odolností převyšující omezovací napětí TVS diody (min. 60 V vstup), např. TI LMR36510 (65 V / 1 A) nebo LM5164 (100 V / 1 A). Výstup 5 V napájí přímo mikrovlnný radar a vstup lineárního stabilizátoru.  
6. **Nízkošumové LDO 5 V \-\> 3,3 V:** Regulátor LDO s vysokým PSRR, např. TI TLV75533 nebo Diodes Inc. AP2112K-3.3 (výstupní proud min. 500 až 600 mA). Zajišťuje čistou napájecí větev pro ESP32-C6, analogovou část PIR senzoru a ambientní senzor VEML7700.

## **3.2 Klíčové komponenty (BOM specifikace pro JLCPCB PCBA)**

| Funkční blok | Typ komponenty / Obvod | Rozhraní | Účel a technické parametry |
| :---- | :---- | :---- | :---- |
| **MCU** | ESP32-C6-MINI-1 | Wi-Fi 6 / UART / I2C | RISC-V jádro, integrovaná PCB anténa, nativní podpora upstream Rustu |
| **PIR senzor** | Panasonic EKMC1603111 (nebo EKMB) | GPIO (Digital Out) | Primární trigger přítomnosti; nulové falešné poplachy skrz zdi |
| **mmWave radar** | Hi-Link HLK-LD2410C (nebo LD2412) | UART (3,3V logika) \+ GPIO | Detekce mikropohybů sedících osob na frekvenci 24 GHz, nastavitelná citlivost |
| **Čidlo jasu** | Vishay VEML7700 | I2C (adresa 0x10) | Ambientní měření osvětlení od 0,003 lx, lidskému oku přizpůsobené spektrum |
| **Debug port** | JST-SH 6-pin 1,0 mm (nebo pogo-pin) | USB D+/D-, EN, BOOT | Programování přes interní USB-Serial/JTAG řadič bez nutnosti externího převodníku |
| **Indikace** | SMD LED 0603 | GPIO | Diagnostická stavová LED (při standardním běhu zhasnutá) |

## **3.3 Doporučené přiřazení pinů (Pinout ESP32-C6-MINI-1)**

Zapojení striktně respektuje konfiguraci strapping pinů (vynechány GPIO4, GPIO5, GPIO8, GPIO9 a GPIO15 pro periferie):

| GPIO Pin | Funkce signálu | Popis zapojení a hardware poznámka |
| :---- | :---- | :---- |
| **GPIO0** | I2C\_SDA | Datová linka sběrnice pro VEML7700; externí pull-up rezistor 4,7 kΩ na 3,3 V |
| **GPIO1** | I2C\_SCL | Hodinová linka sběrnice pro VEML7700; externí pull-up rezistor 4,7 kΩ na 3,3 V |
| **GPIO2** | PIR\_OUT | Digitální výstup PIR čidla; přerušení aktivované náběžnou hranou |
| **GPIO3** | RADAR\_OUT | Záložní hardwarový binární výstup detekce přítomnosti z HLK-LD2410C |
| **GPIO6** | UART1\_TX | MCU vysílání \-\> HLK-LD2410C RX (konfigurační příkazy) |
| **GPIO7** | UART1\_RX | MCU příjem \<- HLK-LD2410C TX (telemetrické zprávy cíle, 256000 baud) |
| **GPIO12** | USB\_D- | Nativní USB differential data minus na konektor JST-SH |
| **GPIO13** | USB\_D+ | Nativní USB differential data plus na konektor JST-SH |
| **GPIO9** | BOOT | Vyvedeno na debug konektor \+ volitelné mikro-tlačítko pro manuální flash režim |
| **EN (CHIP\_PU)** | RESET | RC reset obvod (10 kΩ pull-up \+ 1 µF proti zemi) vyvedený na debug konektor |
| **GPIO18** | STATUS\_LED | Spínání diagnostické LED přes omezovací rezistor 1 kΩ proti zemi |

# **4\. Mechanika a pravidla pro návrh PCB v KiCadu**

## **4.1 Rozměry a orientace stran**

* **Formát desky:** Kruhová čtyřvrstvá deska plošných spojů o průměru 50,0 mm. Umožňuje instalaci do SDK otvoru vyříznutého vykružovákem 55 mm i montáž do standardní elektroinstalační krabice KU68 s využitím 3D tištěného adaptéru.  
* **Stackup:** 4 vrstvy (Top Signal / Layer 2 GND / Layer 3 PWR / Bottom Signal), tloušťka mědi min. 1 oz (35 µm) na vnějších vrstvách.  
* **Pohledová strana do místnosti (Top Layer):**  
  * PIR čidlo Panasonic (umístěno excentricky nebo centrálně dle optiky čočky).  
  * Radarový modul HLK-LD2410C vyzařující skrz čelní stěnu krytu (tloušťka plastu 1,0 až 1,5 mm PETG/ASA nepředstavuje pro 24GHz pásmo útlum).  
  * Senzor osvětlení VEML7700 umístěný u okraje desky s vyhrazeným otvorem pro optický světlovod.  
* **Montážní strana do podhledu (Bottom Layer):**  
  * THT/THR průchozí push-in svorkovnice (J\_IN, J\_OUT a volitelné silové svorky).  
  * Vstupní přepěťové a nadproudové ochrany, DC/DC buck měnič a LDO regulátor.  
  * Mikrokontrolér ESP32-C6-MINI-1 a JST-SH programovací konektor.  
* **Mechanická fixace:** 3 až 4 nepokovené montážní otvory o průměru 2,7 mm (pro šrouby M2.5) umístěné po obvodu PCB přibližně 3,0 mm od fyzické hrany desky.

## **4.2 Kritická pravidla layoutu a EMC (povinná kontrola)**

* **RF Keepout zóna:** Pod anténní sekcí modulu ESP32-C6-MINI-1 nesmí procházet žádné měděné cesty, polygonové výplně ani signály v žádné ze čtyř vrstev PCB. Anténa modulu musí lícovat s vnějším okrajem desky.  
* **Tepelné oddělení PIR:** PIR senzor musí být situován v maximální konstrukční vzdálenosti od tepelných zdrojů (buck měnič, LDO a RF část ESP32). V desce plošných spojů je kolem PIR senzoru vyfrézována izolační drážka (routing slot), která zamezuje přenosu tepla vznikajícího během Wi-Fi přenosů na analogový pyroelektrický prvek.  
* **Minimalizace spínací smyčky (Buck loop):** Vstupní keramický kondenzátor, spínací obvod měniče, záchytná dioda/FET a tlumivka musí být umístěny v těsné vazbě s minimální plochou smyčky vysokofrekvenčního proudu na opačné straně desky vůči PIR senzoru a sběrnici Tree.  
* **Vedení sběrnice Tree:** Trasy TREE+ a TREE- tvoří impedančně navržený diferenciální pár (šířka 0,3 mm, mezera 0,2 mm) vedený bez ostrých přechodů přímo mezi svorkovnicemi J\_IN a J\_OUT. Dodržet minimální izolační odstup 3,0 mm od spínacího uzlu buck regulátoru.  
* **Tepelná bilance:** Trvalý tepelný ztrátový výkon celého zařízení (cca 0,8 až 1,0 W při aktivní Wi-Fi a radaru) v uzavřeném stropním prostoru neovlivňuje funkci radaru ani luxmetru. Z důvodu vnitřního oteplení desky je na PCB striktně zakázáno integrovat senzor teploty vzduchu.

# **5\. Architektura firmware (Rust, no\_std)**

## **5.1 Toolchain a framework**

* **Cílová platforma:** Jazyk Rust v režimu `no_std`, upstream target `riscv32imac-unknown-none-elf` pro procesor ESP32-C6 bez proprietárních kompilátorových patchů.  
* **Ekosystém:** `esp-hal` (hardwarová abstrakce), `embassy` (asynchronní exekutor s nulovými alokacemi), `esp-wifi` a `embassy-net`.  
* **Řízení spotřeby Wi-Fi:** Power-save režim je striktně vypnut (`WIFI_PS_NONE`). Síťové rozhraní zůstává trvale asociováno s přístupovým bodem, čímž je dosaženo reakční latence odeslání UDP paketu pod 5 ms od fyzického pohybu.

## **5.2 Async tasky a Sensor Fusion logika**

Architektura firmwaru sestává ze čtyř kooperativních asynchronních úloh:

* `pir_task`: Čeká na externí přerušení vyvolané náběžnou hranou na GPIO2. Představuje jediný autorizovaný spouštěč přechodu stavu přítomnosti z 0 na 1\. Tímto přístupem je plně eliminována falešná iniciace radarem přes sádrokartonové příčky nebo stropní konstrukci.  
* `radar_task`: Asynchronně čte a parsuje binární datové rámce z rozhraní UART (256000 baud) modulu HLK-LD2410C. Poskytuje detailní telemetrii o stacionární i dynamické přítomnosti včetně vzdálenosti a energetické hladiny cíle.  
* `lux_task`: Zajišťuje periodické vyčítání hodnoty osvětlení v luxech přes I2C z čidla VEML7700 (základní interval 2 až 5 s) a provádí okamžité prioritní měření v okamžiku detekce pohybu z PIR senzoru.  
* `fusion_and_net_task`:  
  * *Stavový automat přítomnosti:* Přechod `0 -> 1` proběhne výhradně po impulzu z `pir_task`. Následné udržení stavu `1` zajišťuje logický součet signálů PIR a mmWave radaru. Pokud oba senzory ztratí detekci, je spuštěn konfigurovatelný doběh (typicky 5 sekund), po jehož vypršení přechází stav na `0`.  
  * *Síťová vrstva:* Sestavuje a expeduje telemetrické UDP pakety do sítě pro Loxone Miniserver.

## **5.3 Komunikační protokol a integrace do Loxone Configu**

* **Transportní protokol:** UDP datagramy odesílané na dedikovaný port Loxone Miniserveru (výchozí port 7000).  
* **Formát zprávy (ASCII):** `<id_mistnosti>_p=<0|1>;<id_mistnosti>_l=<lux>` (např. `obyvak_p=1;obyvak_l=145`).  
* **Zajištění spolehlivosti přes UDP:**  
  * *Okamžitá odezva s duplikací:* Při každé hranové změně přítomnosti (`0 -> 1` i `1 -> 0`) je okamžitě odeslán datagram a po uplynutí 40 ms je automaticky odeslána identická kopie. Tato idempotentní metoda spolehlivě eliminuje ztrátu packetu v bezdrátovém segmentu bez zpoždění způsobeného TCP handshakem.  
  * *Heartbeat:* Periodické odesílání kompletního stavu každých 20 sekund slouží k synchronizaci stavu po restartu Miniserveru a jako zdroj dat pro interní watchdog výpadku senzoru.  
* **Konfigurace v Loxone Config:**  
  * Vytvořen jeden *Virtuální UDP vstup* na portu 7000 (pole *Adresa odesílatele* ponecháno prázdné pro příjem od všech DIY senzorů v instalaci).  
  * Pod vstupem jsou pro každou místnost definovány dva *Virtuální UDP příkazy*:  
    * **Přítomnost:** Příkaz k rozpoznání `<id_mistnosti>_p=\v`, zaškrtnuta volba *Použít jako digitální vstup*. Výstupní signál je napojen přímo na vstup `P` funkčního bloku *Ovládání osvětlení* nebo bloku *Přítomnost*.  
    * **Intenzita osvětlení:** Příkaz k rozpoznání `<id_mistnosti>_l=\v` definovaný jako analogová hodnota. Výstup je propojen se vstupem `Br` příslušného bloku.

# **6\. Pokyny a výstupy pro Antigravity**

Vývojový agent provede kompletní syntézu podkladů v následujících po sobě jdoucích krocích:

1. **Elektrické schéma a kusovník (KiCad):**  
   * Vytvořit hierarchické nebo ploché schéma zahrnující obvody z kapitol 2 a 3\.  
   * Přiřadit konkrétní a ověřené objednací kódy LCSC pro každý prvek s prioritou dílů z kategorií JLCPCB Basic a Extended, které jsou reálně skladem.  
   * Provést validaci DRC/ERC bez varování a chyb.  
2. **Návrh DPS (KiCad PCB Layout):**  
   * Vytvořit kulatou 4vrstvou desku o průměru 50 mm dle definovaných pravidel.  
   * Implementovat zrcadlový pinout push-in svorkovnic bez křížení tras, definovat RF keepout zónu, vytvořit frézovanou izolační štěrbinu PIR senzoru a optimalizovat rozložení buck regulátoru.  
   * Připravit kompletní podklady pro finální DRC kontrolu dle standardů JLCPCB.  
3. **Výrobní data (JLCPCB PCBA):**  
   * Vygenerovat výrobní podklady Gerber (RS-274X) a data pro vrtání (Excellon).  
   * Připravit standardizované soubory kusovníku (BOM) a osazovacích souřadnic komponent (CPL / Pick-and-Place).  
4. **Firmware v jazyce Rust:**  
   * Inicializovat standardní Cargo projekt postavený na `esp-hal` a frameworku `embassy` pro target `riscv32imac-unknown-none-elf`.  
   * Implementovat asynchronní ovladače pro zpracování signálu z PIR, parser binárních zpráv z radaru LD2410C, I2C komunikaci se senzorem VEML7700 a stavový automat Sensor Fusion.  
   * Připravit síťový UDP stack zajišťující okamžité odesílání stavu s 40ms duplikací a periodický heartbeat.  
5. **Mechanický export (STEP):**  
   * Vyexportovat přesný 3D model zkompletované desky plošných spojů s reálnými modely osazených prvků ve formátu STEP (AP214) pro finální modelování stropního instalačního rámečku v prostředí FreeCAD.

