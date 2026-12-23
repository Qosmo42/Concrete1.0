EN | [RU](docs/i18n/README_RU.md)

# cdn-mirror

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform: Windows](https://img.shields.io/badge/platform-Windows-blue.svg)](#)
[![Node](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg)](https://nodejs.org/)
[![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](#)
[![Release](https://img.shields.io/github/v/release/akak1y/cdn-mirror)](https://github.com/akak1y/cdn-mirror/releases)

A local static mirror for websites and desktop apps whose external assets get
cut off in transit. The symptom looks like "the site loads broken or not at
all": small js and css files pass, large ones truncate mid-body or get a
connection reset, and a manual navigation to the same link sometimes works
while subresources from the page do not. Causes vary and often stack up: a bad
CDN edge node, a filter policy keyed on the client TLS fingerprint, a rate
limit on response size, an anti-hotlink rule on referer, or a plain MTU black
hole on the route. cdn-mirror does not fix the cause in the network, it removes
the dependency on it: it downloads the whole static graph to disk once, swaps
the CDN domains in the system hosts file to localhost, and serves the files
locally, so the browser and the app never reach the live CDN for static assets
again.

This tool is niche and honest about it. It helps exactly in cases where you
already have the right to open the site, but your network or provider serves a
legitimate access incorrectly. It is not a way around paid walls, DRM, paywalls
or access restrictions, and not a tool for redistributing someone else's files.

## How it works

Three parts that spin in a loop.

- engine/update.js is a BFS crawler. It reads the site HTML, then every
  downloaded js and css, pulls absolute links to the domains listed in
  mirror-domains.txt and downloads them recursively. Lazy chunks whose paths
  are built at runtime are invisible in HTML, so they arrive through a
  runtime-404 from local serving and get picked up on the next run. Over a few
  runs the graph closes.
- engine/mirror.js is an HTTPS serving server on port 443 with an mkcert
  certificate. It serves files from disk, touches the access time of a file on
  every successful serve, and on a missing file writes the 404 into
  engine/missing-urls.txt and logs it to the window.
- engine/switch-host.js idempotently builds or removes the swap block in the
  system hosts file from the list in mirror-domains.txt, between markers,
  without touching foreign lines.

Downloading goes through curl.exe and Windows Schannel, not through Node
OpenSSL or Chromium BoringSSL. This is a deliberate transport choice: on some
configurations the system TLS fingerprint passes where browser and Node clients
get cut on large bodies. Node resolution is done over DoH, Google and Cloudflare
by default, the provider list is the DOH_PROVIDERS constant in engine/update.js,
so downloading does not depend on hosts and picks live edge nodes on its own.
The engine also understands combo requests like /path??file1,file2 that some
CDNs use.

## Quick start

You need Windows, Node.js and administrator rights to write the hosts file.

1. Copy the templates into working files and fill them with your site.

    copy site.example.txt site.txt
    copy mirror-domains.example.txt mirror-domains.txt
    copy app.example.txt app.txt

2. Put the site URL into site.txt. Put the exact CDN domains of static assets
   into mirror-domains.txt, the ones you see in the Network tab, and never the
   API domain. Leave app.txt empty if no desktop app is needed.

3. Generate a local certificate if engine/cert.pem and key.pem are missing.

    winget install --id FiloSottile.mkcert
    mkcert -install
    mkcert -key-file engine/key.pem -cert-file engine/cert.pem "*.example.com"

   Substitute your own domains from mirror-domains.txt in the last command, a
   wildcard like *.cdn.example.com plus the exact subdomains.

4. Run start.bat. It asks for UAC on its own, downloads the graph, swaps hosts
   and opens a serving window, and if app.txt holds an app it launches it after
   checking via tasklist whether it is already running.

5. Open the site. If 404 lines start flowing in the serving window, that is a
   lazy layer not yet on disk. Click start.bat again, do not touch serve, it
   reads the disk on every request, and refresh the page with Ctrl+Shift+R.

## Pickup loop and ghosts

Missing runtime-404s pile up in engine/missing-urls.txt and get downloaded by
the next start.bat. URLs that return 404 on every CDN node, that is dead
preload hints from HTML, go into engine/ghosts.txt after the first failed
attempt and are skipped silently afterwards, so the log does not gaslight you
with a "did not download" list for files that do not exist in nature. Do not
delete ghosts.txt unless you want to touch dead links again.

## Maintenance

cleanup.bat raises rights, switches hosts to live, cleans the mirror and returns
hosts to mirror. It removes hosts outside mirror-domains.txt, empty files and
.part artifacts, broken js and css where an HTML wrapper sits instead of code,
and files in active hosts untouched for more than 30 days by access time. Phone
gzip gets unpacked in place. If a needed lazy file was deleted by age, the site
gets a 404, the link lands in missing, and start.bat downloads it back. Dry run
without deletion:

    node engine/cleanup.js --days=30

## Limitations

- hosts does not support wildcards, so only exact subdomains from
  mirror-domains.txt get swapped. An unknown subdomain of the site will not be
  swapped and its 404s will not be caught, add it by hand if you see it in
  Network.
- The method assumes static assets are separated from the API by domain. If the
  API lives on the same CDN domain as static, the mirror breaks the API.
- The crawler catches absolute URLs in html, js and css. Relative dynamic
  import() get picked up slower, through missing.
- Downloaded third-party static is not in the repo and must not be published.
  engine/mirror and the working site.txt, mirror-domains.txt, app.txt are in
  .gitignore.
- A site version change is not tracked as an event. A new version arrives
  through 404 in missing, the old one stays as dead weight and cleanup removes
  it by age or when the host leaves mirror-domains.txt.

## Structure

    .
    |- start.bat            main run, asks for UAC on its own
    |- cleanup.bat          maintenance and junk removal
    |- switch-host.bat      manual hosts mirror/live toggle
    |- site.txt             your site URL, in gitignore
    |- mirror-domains.txt   your CDN domains, in gitignore
    |- app.txt              your app, in gitignore
    |- site.example.txt     template
    |- mirror-domains.example.txt
    |- app.example.txt
    |- README.md
    |- LICENSE
    |- package.json
    |- .gitignore
    |- docs/i18n/README_RU.md   Russian README
    |- engine/
       |- update.js         BFS crawler, missing, ghosts, DoH over curl
       |- mirror.js         serving on 443, 404 logging, access touch
       |- switch-host.js    build and remove the swap block in hosts
       |- cleanup.js        check, gzip repair, unused removal
       |- open-app.js       launch the app from app.txt with process check
       |- verify-local.js   standalone gzip and HTML-truncation check
       |- mirror/           downloaded static, in gitignore
       |- missing-urls.txt  runtime-404, in gitignore
       |- ghosts.txt        dead preload links, in gitignore
       |- cert.pem key.pem  local certificate, in gitignore

## License

MIT, see LICENSE. Use at your own risk and respect the site ToS and your local
law.