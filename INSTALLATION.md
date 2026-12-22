# Installazione / Installation

## Installare il plugin

1. Verifica lo ZIP ufficiale con il checksum SHA-256 allegato alla release.
2. Usa WordPress 6.5 o successivo, PHP 8.2 o successivo, WooCommerce attivo e permalink che supportano gli endpoint WooCommerce. Per lo storico, installa PHP cURL e consenti le richieste HTTPS agli RPC pubblici indicati nel README. Usa HTTPS per la connessione wallet.
3. Carica lo ZIP da **Plugin → Aggiungi plugin → Carica plugin** e attivalo. Lo slug della Community Edition è **webtecnologie-pay-community**. All'attivazione viene registrato l'endpoint WooCommerce My Account.
4. Accedi a **Il mio account → WebTecnologie PAY Community**. Premi **Collega wallet** e scegli il wallet browser. Per una pagina pubblica inserisci lo shortcode indicato nel README. Lo storico integrato è disponibile nel portale autenticato. Base Mainnet usa Chain ID **8453**.
5. Seleziona un metodo WooCommerce esistente per gli ordini del negozio. La Community Edition aggiunge il portale cliente e la consultazione WTE.

## Install the plugin

Verify the release ZIP against SHA-256, upload it in WordPress and activate it with WooCommerce installed. Use HTTPS and working WooCommerce My Account permalinks. Open **My account → WebTecnologie PAY Community**, select **Collega wallet** and select a browser wallet. The shortcode in the README is available for a public balance view. Account history requires WordPress authentication. Setup requires no host-specific configuration, PayPal credentials, database import or relayer.

## Optional Reown WalletConnect adapter / Adattatore Reown facoltativo

The ZIP supports browser wallets immediately. WalletConnect also needs a locally built SDK module. Review and accept the [WalletConnect Community License](https://docs.walletconnect.com/license-update) and obtain a Reown Project ID for your domain before installing the optional dependency.

1. With Node.js 22+ and npm, obtain the source matching the installed release. From the repository root, run `npm ci` and `npm run build:reown`.
2. Deploy `build/reown/` contents to the **wte-community-reown** directory under WordPress's content directory, normally **wp-content/wte-community-reown/**. The browser must be able to load **connector.js** and any generated chunks from the same origin as WordPress over HTTPS. Keep **.LEGAL.txt** and the applicable upstream license and notices with the local bundle. The upstream license is in **node_modules/@walletconnect/universal-provider/LICENSE.md**.
3. In **Settings → WebTecnologie PAY Community**, save the 32-character Reown Project ID. Use the domain configured for your Reown project. The settings page shows whether the local module exists.
4. In the portal, choose **WalletConnect**, scan the QR code or open the mobile link and approve the connection. The requested network is Base Mainnet 8453 and the adapter requests no signing or transaction methods.
5. Remove the Project ID or the local adapter directory to disable WalletConnect. The default browser wallet discovery remains available.

L'output generato contiene l'SDK Reown con licenza separata. Il repository e lo ZIP della Community Edition includono il sorgente dell'adattatore e il lockfile. L'installazione locale del bundle è a cura dell'amministratore. Il Project ID è un identificativo pubblico del browser, distinto da una chiave o da un segreto privato.
