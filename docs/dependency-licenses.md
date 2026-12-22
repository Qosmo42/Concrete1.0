# Licenze delle dipendenze / Dependency licenses

| Componente | Licenza | Distribuzione |
| --- | --- | --- |
| Codice PHP e JavaScript, CSS, documentazione del progetto | GPL-2.0-or-later | Repository Community e ZIP. Conservare il file LICENSE e gli avvisi presenti nei sorgenti. |
| WordPress | GPL-2.0-or-later | Installazione separata. |
| WooCommerce 11.4.1 | GPLv3 secondo il readme distribuito. Il monorepo dichiara GPL-2.0-or-later. | Installazione separata. La clausola «or later» del plugin consente l'uso dei diritti GPLv3. |
| Reown / WalletConnect Universal Provider 2.26.1 | WalletConnect Community License nel file LICENSE.md del pacchetto | Dipendenza opzionale indicata nel manifest. Il bundle compilato e i sorgenti del provider restano fuori dalla distribuzione Community. Rispettare la licenza e gli obblighi di attribuzione per ogni integrazione o ridistribuzione separata. |
| `qrcode` 1.5.4 | MIT | Dipendenza del build opzionale. Conservare l'avviso MIT se si ridistribuisce il codice. |
| `esbuild` 0.28.2 | MIT | Strumento del build opzionale, separato dal plugin. |
| PHPUnit 11, Gitleaks 8 e GitHub Actions | Licenze dei rispettivi progetti | Strumenti CI scaricati durante i test. Il repository e lo ZIP contengono solo la configurazione dei controlli. |

Il codice PHP Community non ha dipendenze Composer di runtime. Gli asset inclusi sono CSS e JavaScript leggibili. La pagina usa le icone annunciate dai wallet nel browser con i controlli previsti dal connettore. La distribuzione non incorpora loghi di wallet, font, immagini di terzi o bundle SDK. Il file `package-lock.json` registra le dipendenze transitive del build opzionale, con collegamenti e integrità del registro npm. Chi prepara un bundle locale deve conservare le licenze applicabili e rispettare i termini del servizio utilizzato. Il marchio WebTecnologie PAY resta soggetto alle regole del titolare.

[Licenza WordPress](https://wordpress.org/about/license/) · [Readme WooCommerce 11.4.1](https://plugins.svn.wordpress.org/woocommerce/tags/11.4.1/readme.txt) · [Repository WooCommerce](https://github.com/woocommerce/woocommerce/blob/trunk/plugins/woocommerce/composer.json) · [Licenza WalletConnect](https://docs.walletconnect.com/license-update) · [Licenza qrcode](https://github.com/soldair/node-qrcode/blob/master/license) · [Licenza esbuild](https://github.com/evanw/esbuild/blob/main/LICENSE.md)
