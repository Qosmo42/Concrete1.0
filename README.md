# 28582 Westbrook — Home Assistant config

Sanitized snapshot of the house Home Assistant configuration. Secrets are not in this repository, and this history does not contain the older backup that did.

This is the config that defines the house: packages, automations, dashboards, and ESPHome. It is not a restorable backup. `.storage`, databases, `custom_components`, `www`, certificates, and credential files stay on the Home Assistant host.

## What was removed

- `secrets.yaml` and `esphome/secrets.yaml` (key names only are in the example files)
- ESPHome API encryption keys, OTA passwords, fallback AP passwords, and Wi-Fi passwords. Device YAML uses `!secret`.
- The Alarmo PIN (`!secret alarmo_code`)
- Microsoft Graph app credentials for the evening-events helper (`graph_*` in `secrets.yaml`)
- The Nabu Casa hostname (shown here as `example.ui.nabu.casa`)
- Webhook ids (shown as `redacted`)
- Token caches, Zigbee/Z-Wave network keys, coordinator backups, and TLS private keys

LAN addresses, entity ids, and family names are still in the YAML. That is the house, not a credential.

## Using it

Copy the example files and fill in your own values. Do not commit them.

```bash
cp secrets.yaml.example secrets.yaml
cp esphome/secrets.yaml.example esphome/secrets.yaml
```

Home Assistant will not start this tree by itself. Integrations, dashboards in storage mode, and add-ons are configured on the instance, not in these files.

## Layout

| Path | What |
| --- | --- |
| `configuration.yaml` | Core config. Credentials are `!secret`. |
| `packages/` | House automations and helpers, one file per concern. |
| `automations.yaml` | Older UI automations. |
| `esphome/` | Device configs. `archive/` is retired hardware. |
| `dashboards/` | YAML dashboards (Joan e-ink, DukeBites). |
| `blueprints/` `themes/` | Lovelace blueprints and themes. |
