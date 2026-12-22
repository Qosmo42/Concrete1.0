# WebTecnologie PAY Community Edition

[Italiano](#italiano) · [English](#english) · [Installazione / Installation](INSTALLATION.md)

## Italiano

WebTecnologie PAY Community Edition è il portale gratuito per consultare WTE su Base Mainnet da WordPress e WooCommerce. Gli utenti possono collegare un wallet browser EIP-1193/EIP-6963, leggere il saldo WTE e consultare i movimenti finalizzati nella sezione WooCommerce **Il mio account → WebTecnologie PAY Community**. L'interfaccia si adatta a desktop e mobile e conserva la preferenza del wallet nella sessione autorizzata del browser.

- **Rete** Base Mainnet, Chain ID 8453
- **Token** WebTecnologie PAY (WTE), [contratto ufficiale](https://basescan.org/token/0xFF08527F44D1A5aE349191896E9B8BC3E594dD3b)
- **Requisiti** WordPress 6.5+, WooCommerce, PHP 8.2+ e cURL con verifica TLS per lo storico. Il checkout WooCommerce continua a usare i propri metodi di pagamento.
- **Installazione** Carica lo ZIP della release da **Plugin → Aggiungi plugin → Carica plugin** e attivalo. Il portale cliente è disponibile in **Il mio account**. Lo shortcode **[webtecnologie_pay_community_wallet]** aggiunge un riquadro di saldo pubblico.
- **WalletConnect** Configura un tuo Project ID Reown in **Impostazioni → WebTecnologie PAY Community** dopo aver installato l'adattatore locale facoltativo. La procedura è nella [guida all'installazione](INSTALLATION.md).

WebTecnologie PAY è un progetto pre-commerciale. La Community Edition è in sola lettura. Non contiene gateway di pagamento WTE, mint, burn, rimborsi finanziari, relayer o comandi amministrativi on-chain. Il collegamento wallet non consente di accedere all'account WordPress. Lo storico nell'account richiede una sessione WordPress valida.

## English

WebTecnologie PAY Community Edition is a free WTE viewer for WordPress and WooCommerce on Base Mainnet. Customers connect an EIP-1193/EIP-6963 browser wallet, read their WTE balance and inspect finalized transfers in **WooCommerce → My account → WebTecnologie PAY Community**. The interface adapts to desktop and mobile and remembers the selected wallet within the authorized browser session.

- **Network** Base Mainnet, Chain ID 8453
- **Token** WebTecnologie PAY (WTE), [official contract](https://basescan.org/token/0xFF08527F44D1A5aE349191896E9B8BC3E594dD3b)
- **Requirements** WordPress 6.5+, WooCommerce, PHP 8.2+ and cURL with TLS verification for history. WooCommerce checkout continues to use its existing payment methods.
- **Install** Upload the release ZIP under **Plugins → Add New Plugin → Upload Plugin** and activate it. The customer portal is in **My account**. The **[webtecnologie_pay_community_wallet]** shortcode adds a public balance view.
- **WalletConnect** Add your own Reown Project ID under **Settings → WebTecnologie PAY Community** after installing the optional local adapter. Follow the [installation guide](INSTALLATION.md).

WebTecnologie PAY is a pre-commercial project. The Community Edition is read-only. It contains no WTE payment gateway, minting, burning, financial refunds, relayer or on-chain administration. A wallet connection does not authorize WordPress account access. The account history requires a valid WordPress session.

## Services and licensing

The wallet reads data through its provider. The history endpoint sends a public wallet address and a bounded block range to Base, PublicNode and, when needed, Tenderly. A BaseScan link opens the explorer. The optional WalletConnect adapter uses the Reown relay and its terms. The default installation contains neither a Reown Project ID nor a bundled Reown SDK. [Base RPC](https://docs.base.org/base-chain/api-reference/ethereum-json-rpc-api/eth_getLogs) · [Reown Universal Provider](https://docs.reown.com/advanced/providers/universal)

The project's code is licensed under **GPL-2.0-or-later**. The separately obtained Reown SDK follows the [WalletConnect Community License](https://docs.walletconnect.com/license-update). Its local build output belongs outside this repository. [Proposed license text](LICENSE)

## Contribuisci a WebTecnologie PAY

WebTecnologie PAY è un progetto aperto alla collaborazione di sviluppatori, designer, tester e appassionati di tecnologie Web3.

Crediamo che l'innovazione cresca attraverso la condivisione delle idee e il contributo della comunità.

Puoi partecipare correggendo problemi, proponendo funzionalità, migliorando il codice, contribuendo alla sicurezza o aggiornando la documentazione.

Ogni contributo può aiutare WebTecnologie PAY a evolversi.

Il futuro si costruisce insieme.

## Contribute to WebTecnologie PAY

WebTecnologie PAY is open to collaboration with developers, designers, testers and Web3 enthusiasts.

We believe innovation grows through sharing ideas and through the contributions of the community.

You can help by fixing issues, proposing features, improving the code, contributing to security or updating the documentation.

Every contribution can help WebTecnologie PAY evolve.

We build the future together.

[Issues](https://github.com/webtecnologie/webtecnologie-pay/issues) · [Pull requests](https://github.com/webtecnologie/webtecnologie-pay/pulls) · [Discussions](https://github.com/webtecnologie/webtecnologie-pay/discussions) · [Come contribuire / Contributing](CONTRIBUTING.md) · [Supporto / Support](SUPPORT.md) · [Sicurezza / Security](SECURITY.md)

La [release GitHub](https://github.com/webtecnologie/webtecnologie-pay/releases/tag/v0.6.7-community) è il canale ufficiale alternativo al download WooCommerce sul [sito WebTecnologie](https://webtecnologie.com). In WooCommerce configura la pagina **Il mio account** da **WooCommerce → Impostazioni → Avanzate**. Il plug-in aggiunge la propria scheda a quella pagina.

The [GitHub release](https://github.com/webtecnologie/webtecnologie-pay/releases/tag/v0.6.7-community) is an official alternative to the WooCommerce download on the [WebTecnologie website](https://webtecnologie.com). Set the **My account** page in **WooCommerce → Settings → Advanced**. The plugin adds its own tab to that page.

La licenza del codice non concede automaticamente diritti sul marchio WebTecnologie PAY. The code license does not automatically grant rights to the WebTecnologie PAY brand. [Licenze delle dipendenze / Dependency licenses](docs/dependency-licenses.md)
