# Gestione della Community

I contributori esterni propongono modifiche tramite fork e Pull Request. L'organizzazione assegna i permessi di scrittura solo a chi mantiene il progetto. I merge richiedono review, conversazioni risolte e controlli CI positivi. I manutentori pubblicano release, tag e checksum.

## Discussions

| Categoria | Formato | Scopo |
| --- | --- | --- |
| General | Discussione aperta | Presentazioni e conversazioni generali |
| Ideas | Discussione aperta | Proposte da approfondire |
| Questions | Domanda e risposta | Installazione, wallet e compatibilità |
| Show and Tell | Discussione aperta | Demo, screenshot di laboratorio e integrazioni |
| Development | Discussione aperta | Architettura, dipendenze e lavoro di manutenzione |

Per le segnalazioni riservate usa [SECURITY.md](../SECURITY.md). La creazione delle categorie è documentata nell'interfaccia GitHub. [Gestire le categorie Discussions](https://docs.github.com/en/discussions/managing-discussions-for-your-community/managing-categories-for-discussions)

## Lavoro aperto per le prime Issue

1. **Verifica con VoiceOver e NVDA**. Ripetere apertura, chiusura e conferma del selettore wallet con lettori di schermo. I test Chromium attuali verificano la tastiera. Allegare browser, sistema e risultati. Etichette `accessibility`, `frontend`, `testing`.
2. **Collaudo WalletConnect su dispositivi reali**. Verificare QR e deep link su almeno un dispositivo Android e uno iOS, connessione, aggiornamento e disconnessione. Usare un Project ID di laboratorio e descrivere i risultati senza condividere URI di pairing. Etichette `walletconnect`, `testing`, `help wanted`.
3. **Documentare le varianti di configurazione di Il mio account**. Provare la scheda del portale con un tema classico e con un tema a blocchi. Fornire istruzioni riproducibili e screenshot privi di dati utente. Etichette `documentation`, `woocommerce`, `good first issue`.
