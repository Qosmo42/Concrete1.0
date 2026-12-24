# deepick Bondrucker

1. Auf <https://curator.deepick.eu/ueberwachung> unter „Meine Berichte“ den Drucker einrichten und den
   Schlüssel kopieren. Er steht dort nur einmal.
2. Hier unter „Konfiguration“ den Schlüssel eintragen. Ein Drucker am USB-Anschluss ist `/dev/usb/lp0`,
   einer im Netz `tcp://<Adresse>:9100`.
3. Die App starten und in curator „Testdruck“ drücken.

Das Protokoll sagt, was los ist:

| Meldung | Bedeutung |
|---|---|
| `printer not ready: … errno=2` | Der Drucker ist aus oder nicht angesteckt. |
| `printer not ready: out of paper` | Das Papier ist leer. |
| `refused: HTTP 401` | Der Schlüssel stimmt nicht oder wurde durch einen neuen ersetzt. Nach dem Eintragen neu starten. |
| `printed: job …` | Der Bon ist gedruckt. |

War der Drucker aus, kommt danach nur der neueste Bon.
