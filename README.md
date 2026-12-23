# mariner-poller

Scrapes Prometheus-format exporters on each machine (`node_exporter`, `windows_exporter`), turns the counters into values, and posts one batch per cycle to a [Mariner](https://github.com/IORoot/mariner.js) update endpoint. It is the only part that knows about machines.

## Run it

```sh
pnpm install
pnpm poller examples/poller.yaml
```

It reads the YAML file it is given, and again whenever it changes. A config error is reported with the line that caused it, and the last good config keeps running.

The examples expect a Mariner update server on `127.0.0.1:8787` with the token `dev-token`, and exporters on `127.0.0.1`:

- `examples/poller.yaml` polls a fake exporter on port 9100. Run it with `pnpm fake-exporter`; its CPU is always 42% busy and `eth0` runs 80% full downwards.
- `examples/poller-mac.yaml` polls a real `node_exporter` on this Mac: `brew install node_exporter`, then `node_exporter --web.listen-address=127.0.0.1:9101`. macOS reports no interface speed, so the Link target gives it as `speed`, in Mbit/s.
- `examples/poller-nomad.yaml` sends this Mac to the playground's Nomad template: CPU, RAM and drives to `home-client`, and `en0`'s speeds to `home-client-cable`. It reads `node_exporter` on port 9100: `node_exporter --web.listen-address=127.0.0.1:9100`. Switch on Live data in the playground's settings, then run `pnpm poller examples/poller-nomad.yaml`.

## Config

A Link target sends `bw-up` and `bw-down`, the percentage of the interface's speed in use each way, and `↑` and `↓`, the data sent and received in Mbit/s. The speeds are sent even when the interface's speed is unknown.

| Key | Where | Says |
|---|---|---|
| `endpoint`, `token` | top | Mariner's update URL and its shared token |
| `interval` | top, target, metric | Seconds between readings (30); the nearest one wins |
| `timeout` | top | Seconds before a scrape or post is given up (10) |
| `id`, `host`, `port` | target | The diagram id, and where its exporter is |
| `interface` | target | Makes it a Link target: sends `bw-up`, `bw-down`, `↑` and `↓` for this network device (or `nic`), and only those |
| `metrics` | target | What to send. Without it: `cpu`, `ram`, `uptime` and every disk, or the bandwidth of a Link target |

Each entry of `metrics` is either a built-in calculation or an exporter metric sent as it is:

```yaml
metrics:
  - calculate: cpu                      # percentage busy
  - { calculate: ram, name: memory }    # percentage in use
  - calculate: uptime                   # time since boot, as 3d 4h
  - calculate: disk                     # disk.<mount point> or disk.C:, for each
  - { calculate: disk, mount: "C:" }    # one drive only
  - { metric: node_load1, name: load }
  - { metric: node_hwmon_temp_celsius, labels: { chip: cpu }, name: temp, unit: C, interval: 300 }
```

The calculations read `node_exporter` or `windows_exporter` (its `cpu`, `memory`, `logical_disk` and `net` collectors). `up` is true when a target's scrape succeeds and false when it fails.

## Mariner's side

The poller posts to Mariner's update API. Its request and reply shapes live in `src/protocol.ts`, a copy of Mariner's wire contract. Keep the two in step when either changes.

A batch is `{"web": {"up": true, "cpu": {"value": 42, "unit": "%"}}}`. A value needs no `{value}` around it unless it has a unit.

A value read less often than the diagram's stale timeout (60 s by default) looks stale between readings, so lengthen the timeout for slow intervals, with `%%{ stale-after: 600 }%%` (seconds) in the diagram's header.

## Develop

| Command | Does |
|---|---|
| `pnpm fake-exporter` | Serves fake `node_exporter` metrics on `127.0.0.1:9100` |
| `pnpm test` | Runs the tests |
| `pnpm typecheck` | Type-checks the source and tests |
| `pnpm format:check` | Checks formatting with Biome |
