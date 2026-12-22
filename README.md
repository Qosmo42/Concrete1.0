<p align="center">
  <img src="assets/logo.png" alt="QuotaPulse Logo" width="128" height="128">
</p>

<h1 align="center">QuotaPulse</h1>

<p align="center">
  <strong>Lightweight, Quota-Resilient Multi-Provider File Polling &amp; Resumable Desktop Downloader in Pure Go</strong><br>
  <em>Google Drive &middot; MEGA &middot; Dropbox &middot; GoFile &middot; MediaFire &middot; OneDrive / SharePoint &middot; Direct HTTP</em>
</p>

<p align="center">
  <a href="https://go.dev/"><img src="https://img.shields.io/badge/Go-1.23%2B-00ADD8?logo=go&logoColor=white" alt="Go 1.23+"></a>
  <img src="https://img.shields.io/badge/CGO-0%20(Pure%20Go)-10b981" alt="Pure Go CGO_ENABLED=0">
  <img src="https://img.shields.io/badge/Platform-Windows%2010%2F11%20(WebView2)-3b82f6?logo=windows" alt="Windows 10/11">
  <img src="https://img.shields.io/badge/RAM%20Footprint-%3C%2020%20MB-06b6d4" alt="Under 20 MB RAM">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-f59e0b" alt="MIT License"></a>
</p>

---

## The Shared-Link Download Quota Bottleneck

Whenever university lecture recordings, open-weight AI datasets, multi-part archive releases (`.part01.rar` … `.part30.rar`), or team builds are distributed through consumer cloud storage, concurrent traffic quickly trips provider bandwidth walls and download quotas:

| Cloud Provider | Quota / Bandwidth Lockout Signature | How QuotaPulse Handles It |
| :--- | :--- | :--- |
| **Google Drive** (`drive.google.com`) | *"Too many users have viewed or downloaded this file recently"* / *"Download quota exceeded for this file, so you can't download it at this time"* (rolling 24-hour shared-file cap) + large-file (`>100 MB`) HTML virus-scan interstitial forms (`uuid` / `confirm=t`). | Accepts any Google Drive link (`/file/d/<ID>/view`, `uc?id=`, `drive.usercontent.google.com`, or raw File ID), resolves hidden virus-scan forms in pure Go, polls with randomized jitter until the quota window opens, and streams + resumes via `.part` files. |
| **MEGA** (`mega.nz`) | **5-hour rolling IP transfer quota** (`HTTP 509 Bandwidth Limit Exceeded` mid-download or API error `-17 EOVERQUOTA` / `-4 ERATELIMIT`), stalling multi-gigabyte transfers halfway through. | Native pure-Go MEGA v2 API client with on-the-fly **AES-128-CTR** decryption. Writes decrypted bytes directly to a `.part` file on disk; if cut off at 80% by `HTTP 509`, polls until the IP window resets and resumes decryption from the **exact byte offset** (`nonce \|\| offset/16`). |
| **Dropbox** (`dropbox.com`) | *"This link is temporarily disabled"* / `Error (429)` when a shared link exhausts the uploader's daily bandwidth allotment (`20 GB/day` Basic, `400 GB/day` Plus). | Rewrites `?dl=0` preview URLs to `?dl=1` binary streams (preserving `rlkey`), detects traffic-limit pages and `HTTP 429`/`509`, polls until daily traffic resets, and resumes via HTTP `Range`. |
| **GoFile** (`gofile.io`) | `HTTP 429` / `503`, `overloaded` free-tier storage nodes, or `error-rateLimit` during peak traffic bursts. | Negotiates guest `accountToken` & `websiteToken` (`wt`) automatically, monitors edge-node availability, waits out peak-hour overload, and streams directly with `Range` resume. |
| **OneDrive & SharePoint** (`1drv.ms`, `sharepoint.com`) | Institutional and enterprise shares returning `HTTP 429 Too Many Requests` or `503 Service Unavailable` throttling under simultaneous access. | Normalizes `download=1`, supports institutional session cookies, backs off with jitter on `429`/`503`, and captures the file once throttling clears. |
| **MediaFire & Direct HTTP** | Edge CDN `HTTP 509` / `429` rate limits, landing-page redirects, and dropped large-file streams. | Extracts direct MediaFire CDN URLs from landing pages and polls/resumes any HTTP/HTTPS endpoint returning `429`, `503`, or `509`. |

---

## Why Not Just Use the Google Drive Folder-Shortcut ZIP Workaround?

For a **single, small Google Drive file**, experienced users often rely on a well-known manual workaround: create a personal folder in Google Drive, add a **Shortcut** pointing to the quota-exceeded file inside that folder, and click **Download** on the folder so Google packages it into a new `.zip` on the server.

While handy for a quick one-off file, that workaround breaks down quickly in real-world workflows—which is why **QuotaPulse** exists:

1. **Google's Dynamic Folder ZIP Stream Cannot Be Resumed (`No HTTP Range`):** When downloading a 15–40 GB archive via folder zipping, you have to keep a browser tab open waiting 10–30 minutes on *"Preparing download... Zipping files..."* before transfer even begins. Because the `.zip` is generated on the fly, Google provides no `Content-Length` or `Range` support—if your network drops at 92%, the entire download dies and must restart from 0% (or gets split into awkward `2 GB` multi-zip chunks requiring double extraction). **QuotaPulse** downloads the raw original binary directly with byte-accurate `.part` resume.
2. **Multi-Part Batches & Restricted Permissions:** Creating shortcuts, waiting on server-side zipping, and unwrapping outer `.zip` containers manually across 15–30 split archives (`.part01.rar` … `.part30.rar`)—or on institutional view-only files where the owner disabled copying/shortcuts or where you don't want to sign in—is tedious. With **QuotaPulse**, you bulk-paste all links once and let lightweight background goroutines pull every raw file directly into your target directory.
3. **MEGA, Dropbox, GoFile, MediaFire & OneDrive Have No Equivalent Trick:** Importing a file to a free MEGA account still hits MEGA's rolling **5-hour IP bandwidth wall (`HTTP 509`)** mid-download, and Dropbox `429` disabled links apply link-wide. Unattended polling paired with byte-level `.part` resumption is the cleanest way to finish multi-host transfers reliably without sitting at your keyboard.

---

## Polling & Byte-Level Resume Flowchart

Each concurrent poller worker executes the following lifecycle independently (following standard flowchart conventions: **stadium ovals** for `START` / `END` terminals, **diamonds** for decisions, and **rectangles** for processing steps):

```mermaid
flowchart TD
    START(["▶ START: Paste Share or Direct URL"]) --> DETECT["Auto-Detect Provider & Extract Resource ID"]
    DETECT --> CHECK_PART{"Existing .part file on disk?"}

    CHECK_PART -- "Yes (Resume)" --> SET_OFFSET["Set HTTP Range Header or MEGA AES-CTR Counter Offset"]
    CHECK_PART -- "No (Fresh)" --> ZERO_OFFSET["Initialize Offset at Byte 0"]

    SET_OFFSET --> PROBE["Send Upstream Request (with Optional CookieJar)"]
    ZERO_OFFSET --> PROBE

    PROBE --> CLASSIFY{"Classify Upstream Response"}

    CLASSIFY -- "200 OK / 206 Partial Binary Stream" --> STREAM["Stream & Decrypt 64 KB Chunks to .part File"]
    STREAM --> COMPLETE{"All Bytes Received?"}

    COMPLETE -- "Yes" --> END_OK(["✔ END (COMPLETED): Atomic Rename .part to Final File"])
    COMPLETE -- "No (Network Drop / Mid-Stream HTTP 509)" --> KEEP["Preserve Partial .part Progress on Disk"]
    KEEP --> SLEEP["⏳ Wait: Poll Interval + Random 0-8s Jitter"]

    CLASSIFY -- "Quota / Bandwidth Limit (GDrive 24h Cap, MEGA -17/509, Dropbox 429, GoFile Overload)" --> SLEEP
    SLEEP --> CHECK_PART

    CLASSIFY -- "404 Not Found / Auth Required / Anti-Bot Gate" --> END_HALT(["⏹ END (HALTED): Pause Worker Safely & Alert User"])

    classDef startNode fill:#0284c7,stroke:#38bdf8,stroke-width:3px,color:#ffffff,font-weight:bold;
    classDef endSuccess fill:#059669,stroke:#34d399,stroke-width:3px,color:#ffffff,font-weight:bold;
    classDef endHalt fill:#be123c,stroke:#fb7185,stroke-width:3px,color:#ffffff,font-weight:bold;
    classDef waitNode fill:#92400e,stroke:#fbbf24,stroke-width:2px,color:#ffffff;

    class START startNode;
    class END_OK endSuccess;
    class END_HALT endHalt;
    class SLEEP waitNode;
```

---

## System Architecture

```mermaid
flowchart LR
    subgraph UI["Native Windows Desktop UI (WebView2)"]
        SLOTS["Dynamic Poller Slots (Default 5, Scalable 1-50)"]
        BULK["Bulk URL Importer & Live Telemetry"]
        CFG["Settings & Optional cookies.txt Vault"]
    end

    subgraph CORE["Pure Go Core Engine (Under 20 MB RAM)"]
        MGR["Concurrent Worker Manager & Jitter Scheduler"]
        ROUTER["Provider Auto-Router"]
        JAR["Multi-Domain CookieJar"]
        DISK["Resumable .part Streamer (HTTP Range & AES-128-CTR Seek)"]
    end

    subgraph DRIVERS["Protocol Drivers"]
        GD["Google Drive (Virus-Scan Form & Quota Parser)"]
        MG["MEGA v2 API (On-the-Fly AES-128-CTR Decrypt)"]
        DB["Dropbox (dl=1 Direct Streamer)"]
        GF["GoFile (Guest Token & Node Negotiator)"]
        OT["MediaFire / OneDrive / Direct HTTP"]
    end

    UI <-->|"Loopback JSON API"| MGR
    CFG --> JAR
    MGR --> ROUTER
    ROUTER --> GD & MG & DB & GF & OT
    JAR -.-> GD & DB & GF & OT
    GD & MG & DB & GF & OT --> DISK
```

---

## Core Highlights

- **Dynamic Concurrent Pollers (Default 5, Scalable 1–50):** Launches with **5 concurrent poller slots** by default. Click **`+ Add Poller`** to expand capacity, **`🗑`** to remove unused slots, or **`📋 Bulk Import`** to paste dozens of multi-part URLs at once (filling empty slots first and spawning additional pollers automatically).
- **Zero Headless Browser Overhead (`< 20 MB` RAM):** Built purely on Go's `net/http`, `net/http/cookiejar`, and `crypto/aes` standard packages (`CGO_ENABLED=0`). No Chromium, Puppeteer, Playwright, Python, or Java runtime required.
- **Byte-Level Resumable `.part` Transfers (Including Encrypted MEGA Streams):** Writes active downloads to `<filename>.<provider_id>.part` and resumes seamlessly across network drops or mid-transfer bandwidth lockouts.
- **Paste Any Link Format:** Automatically normalizes Google Drive `/view?usp=sharing` links, Dropbox `?dl=0` previews, modern & legacy MEGA links, GoFile `/d/` shares, MediaFire pages, and OneDrive URLs.
- **Optional Multi-Provider Cookie Vault:** Public *"Anyone with the link"* shares require zero login. For restricted university (`.edu` / Google Workspace), private Dropbox, or GoFile accounts, import a standard Netscape `cookies.txt` file (or raw `Cookie:` header) in **Settings**.
- **Polite Jitter & Anti-Bot Safety:** Staggers initial worker launches (`1.1s` apart) and adds `0–8s` random jitter per poll cycle. If an upstream host ever returns a CAPTCHA or anti-bot gate (`/sorry/`, `g-recaptcha`, `cf-turnstile`), QuotaPulse **pauses that worker immediately** rather than attempting circumvention.

### Comparison with Existing Tools

| Tool | Unattended Quota Polling | Native GUI | RAM Footprint | External Runtime Required | Mid-Stream MEGA `509` Resume |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **QuotaPulse** | **Yes (Core loop + jitter)** | **Yes (WebView2)** | **~18 MB** | **None (Single `.exe`)** | **Yes (AES-CTR offset seek)** |
| `gdown` (Python) | No (exits on quota error) | No (CLI) | ~45 MB | Python + pip | Google Drive only |
| `JDownloader 2` | Partial | Yes (Swing) | 400–900 MB | Java JVM | Yes |
| Headless Browser Scripts | Custom only | No | 600 MB–2 GB | Node/Python + Chromium | No |

---

## Quick Start

### Option A: Run Prebuilt Windows Binary
1. Download **`QuotaPulse.exe`** from the [**Releases**](https://github.com/dquang0504/quotapulse/releases) page.
2. Double-click `QuotaPulse.exe` (uses the built-in Windows 10/11 Edge WebView2 runtime—zero installation needed).
3. Paste links from **Google Drive, MEGA, Dropbox, GoFile, MediaFire, OneDrive, or Direct HTTP** into the 5 default poller slots (or use **`+ Add Poller`** / **`📋 Bulk Import`**).
4. Click **`▶ Start All`** (or **`▶ Poll`** on individual slots). Configuration and active links auto-save to `%APPDATA%\QuotaPulse\config.json`.

### Option B: Build from Source (Pure Go, No GCC/CGO Needed)

Requires **Go 1.23+** on Windows:

```powershell
git clone https://github.com/dquang0504/quotapulse.git
cd quotapulse

# Run unit tests
go test -v ./...

# Compile standalone Windows GUI executable (no console window)
$env:CGO_ENABLED="0"
go build -ldflags="-s -w -H windowsgui" -o QuotaPulse.exe .
```

### Optional: Importing Cookies for Restricted Institutional / Workspace Links
1. Sign into Google Drive (or Dropbox / GoFile) in your regular browser.
2. Export cookies in Netscape `cookies.txt` format using a local browser extension such as *Get cookies.txt LOCALLY*.
3. Open **`⚙ Settings`** in QuotaPulse -> click **`📄 Import cookies.txt`** (or paste a raw `Cookie:` header string) -> **`💾 Save Settings`**.

### Optional: Local Windows Authenticode Self-Signing
To sign a locally compiled `QuotaPulse.exe` with a personal `CodeSigningCert` in `Cert:\CurrentUser\My`:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\sign-local.ps1 -TrustOnThisPC
```

---

## Responsible Use

QuotaPulse **does not exploit, bypass, or circumvent** cloud provider access controls, authentication checks, or CAPTCHAs. It operates strictly as a polite, automated HTTP retry and resumable download client that waits for temporary shared-link quota windows to reopen legitimately.

## License

Released under the [MIT License](LICENSE).
