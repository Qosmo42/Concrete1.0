# Test Community

I job `PHP 8.2`, `PHP 8.4`, `JavaScript and dependencies`, `Secret scan` e `WordPress and WooCommerce` costituiscono i controlli CI. Vengono usati WordPress 7.2 e WooCommerce 11.4.1 per il test d'installazione isolato. I risultati GitHub effettivi saranno consultabili nella scheda Actions.

## Verifiche locali

```bash
php /percorso/phpunit.phar tests/CommunityTest.php
php tests/readonly.php
find src tests -name '*.php' -print0 | xargs -0 -n1 php -l
find assets src-js tests -type f \( -name '*.js' -o -name '*.mjs' -o -name '*.cjs' \) -print0 | xargs -0 -n1 node --check
```

Per l'installazione usa un ambiente WordPress separato con WooCommerce. Attiva il plugin e lancia `wp eval-file /percorso/repository/tests/wordpress-smoke.php`. Verifica il menu account, lo shortcode e il rifiuto della lettura REST anonima. `php tests/readonly.php --live` aggiunge una chiamata di sola lettura ai provider Base Mainnet.

Il test browser `tests/browser.cjs` usa Playwright Core e Chromium con un sito WordPress di laboratorio. Controlla desktop, mobile, navigazione da tastiera, accesso REST, ripristino della sessione e disconnessione. Wallet e pairing sono simulati. Per verificare un pairing reale configura un Project ID Reown tuo, scegli WalletConnect, leggi il saldo su Base Mainnet e disconnetti il wallet. Questo percorso usa esclusivamente metodi di lettura.
