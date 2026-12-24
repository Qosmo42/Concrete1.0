# deepick-printer

Druckt Berichte und Meldungen von deepick auf einem Bondrucker (ESC/POS). Das Programm läuft neben dem Drucker,
holt die Bons über HTTPS bei deepick ab und schreibt sie auf den Drucker, am USB-Anschluss oder im eigenen Netz.
Es braucht keinen offenen Port und kein VPN.

Zuerst auf [curator](https://curator.deepick.eu/ueberwachung) unter „Meine Berichte“ den Drucker einrichten und
den Schlüssel kopieren. Er wird nur einmal gezeigt. Dieselben Anleitungen stehen auch dort, fertig ausgefüllt.

## Home Assistant OS

[![Repository zu Home Assistant hinzufügen](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2Fdeepick%2Fdeepick-printer)

Oder von Hand: im App Store (früher Add-on Store) im Menü oben rechts „Repositories“ und
`https://github.com/deepick/deepick-printer` eintragen. Dann „deepick Bondrucker“ installieren, unter
„Konfiguration“ den Schlüssel eintragen und die App starten. Mehr in [DOCS.md](deepick_printer/DOCS.md).

## Raspberry Pi OS, Debian, Ubuntu

```
curl -fsSLo /tmp/deepick-printer.deb https://github.com/deepick/deepick-printer/releases/latest/download/deepick-printer.deb
sudo apt install /tmp/deepick-printer.deb
sudo deepick-printer-setup --key <Schlüssel> --device /dev/usb/lp0
```

Ein Drucker im Netz ist `--device tcp://192.168.1.50:9100`. Das Protokoll: `journalctl -u deepick-printer -f`.
Eine neue Version installieren die ersten beiden Befehle; die Einstellungen bleiben. Entfernen:
`sudo apt purge deepick-printer`.

## Eine neue Version

Die Version in `deepick_printer/config.yaml` und `VERSION` in `deepick_printer/deepick-printer.py` erhöhen, auf
`main` bringen und mit `v<Version>` markieren: Der Workflow baut das Paket und veröffentlicht es. Home Assistant
zeigt das Update an, sobald die neue Version auf `main` steht.

## Lizenz

MIT, siehe [LICENSE](LICENSE).
