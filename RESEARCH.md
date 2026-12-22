# Sharing macOS skills

## Three conventions for this collection

1. **Use a portable entry point.** The [Agent Skills specification](https://agentskills.io/specification) requires YAML frontmatter with a name matching the containing directory and a description. Use lowercase letters, digits and single internal hyphens. Describe the user request that should activate the skill. Keep client-specific features optional.
2. **Keep the main entry point self-contained.** The standalone macos-displaylink package adds optional vendor diagnostics. [GitHub CLI](https://cli.github.com/manual/gh_skill_install) discovers the standard `skills/macos/SKILL.md` layout. The [Skills CLI](https://github.com/vercel-labs/skills) copies its references alongside it. Separate packages allowed selective installation, but multi-setting requests depended on having the right combination installed. One package keeps the guides available together and loads only relevant detail.
3. **Load detail on demand.** The [specification recommends](https://agentskills.io/specification#progressive-disclosure) keeping the entry point under 500 lines. Link version tables in `references/`, tested helpers in `scripts/` and reusable resources in `assets/` only as needed. Keep dependencies inside each installable folder or document external prerequisites.

## Related projects

| Project | Overlap |
| --- | --- |
| [Paldom/mac-os-setup-skills](https://github.com/Paldom/mac-os-setup-skills) | Developer setup, Homebrew and a dedicated macos-defaults skill for Finder, Dock, keyboard and screenshots. |
| [atahansocial/macos-clean-setup-skill](https://github.com/atahansocial/macos-clean-setup-skill) | System audits, power tuning, UI preferences and optimization presets. |
| [anis-dr/macos-uninstall](https://www.skills.sh/anis-dr/skills/macos-uninstall) | A focused macOS app removal skill. |

These are examples of prior work. Their scripts have not been audited here.

## Where to focus

Make everyday personalization predictable. For example, a request to change a battery timer should preserve the AC profile. Undo should restore the user's own values, including the absence of an explicit preference. A theme should be a readable recipe with display scope and an undo record.

Prioritize live verification of hardware-specific controls and reversibility before adding new areas. Screenshot settings are a potential extension.

## Implementation evidence by capability

Use the version selector in Apple's guide to match the target Mac. UI names, feature availability and policy can differ. The links describe supported interfaces. A reference does not establish that the agent has UI access.

| Capability | Primary sources | Decision for agents |
| --- | --- | --- |
| Appearance | [Appearance](https://support.apple.com/guide/mac-help/mchl52e1c2d2/mac), [Wallpaper](https://support.apple.com/guide/mac-help/mchlp1103/mac) | Preserve the selected Auto mode. A monitor-specific wallpaper request should not silently change the global palette. |
| Apps | [Apple removal guidance](https://support.apple.com/102610), [Homebrew manual](https://docs.brew.sh/Manpage) | Resolve installer ownership before choosing an uninstall path. A reinstall cannot guarantee recovery of data. |
| Power | [Battery](https://support.apple.com/guide/mac-help/mchlfc3b7879/mac), [Lock Screen](https://support.apple.com/guide/mac-help/mh11784/mac), local `man pmset` and `man caffeinate` | Select the correct source, distinguish sleep from display timeout, and prefer expiring assertions for temporary needs. |
| Preferences | [Finder](https://support.apple.com/guide/mac-help/mchlp2803/mac), [Desktop & Dock](https://support.apple.com/guide/mac-help/mchlp1119/mac), [file associations](https://support.apple.com/guide/mac-help/mh35597/mac), local `man defaults` | Verify each preference key on the actual OS. A documented control does not guarantee a stable backing key. |
| Windows | [Apple tiling shortcuts](https://support.apple.com/en-gb/guide/mac-help/mchl9674d0b0/mac) | The paired command acts on windows. Two windows may belong to the same app. Preserve focus before selecting the pair. |
| Displays | [Displays](https://support.apple.com/guide/mac-help/mh40768/mac), [resolution and recovery](https://support.apple.com/guide/mac-help/mchl86d72b76/mac) | Identify the physical monitor and preserve a visible recovery route. Logical scale and signal resolution can differ. |
| Input | [Modifier keys](https://support.apple.com/guide/mac-help/mchlp1011/mac), [Mouse](https://support.apple.com/guide/mac-help/mh29222/mac), [Trackpad](https://support.apple.com/guide/mac-help/mchlp1226/mac) | Verify device selection and coupled controls. Preserve usable input throughout. |
| Notifications | [Notifications](https://support.apple.com/guide/mac-help/mchl205da693/mac), [Focus](https://support.apple.com/guide/mac-help/mchl613dc43f/mac) | Choose between permanent per-app controls and scheduled or temporary filtering. Inspect device sharing. |
| Accessibility | [Accessibility overview](https://support.apple.com/guide/mac-help/get-started-mh35884/mac), [settings](https://support.apple.com/guide/mac-help/mchlp1400/mac) | Separate assistive features from automation permission. Keep the existing interaction method usable. |
| Network | [Wi-Fi](https://support.apple.com/guide/mac-help/mchlp1180/mac), [DNS](https://support.apple.com/guide/mac-help/mh14127/mac), [TCP/IP](https://support.apple.com/guide/mac-help/mh14129/mac), [proxies](https://support.apple.com/guide/mac-help/mchlp2591/mac), local `networksetup -help` | Service overrides, DHCP and scoped VPN resolvers can differ. Capturing only the effective resolver list is insufficient for undo. |
| Audio | [Sound](https://support.apple.com/guide/mac-help/mchl9777ee30/mac), [output devices](https://support.apple.com/guide/mac-help/mchlp2256/mac) | Check device, stream, mute and gain independently. Hardware may control volume. |
| Storage | [Storage](https://support.apple.com/guide/mac-help/change-storage-settings-mchl3d437fbc/mac), [iCloud Drive](https://support.apple.com/guide/mac-help/mchl1a02d711/mac) | Local eviction, Trash and permanent deletion have different consequences. Measure space on the affected volume. |

## Client compatibility and evidence

[Codex](https://developers.openai.com/codex/skills/), [Claude Code](https://code.claude.com/docs/en/skills) and [GitHub Copilot](https://docs.github.com/en/copilot/concepts/customizations/agent-skills) document skill discovery. Their runtime tools and permissions differ. A copied folder establishes availability to a client scanner. Actual invocation, desktop control and authorization need separate tests.

### Development checks on macOS 26.6.2

- **Packaging** — Skills CLI 1.5.0 installed both macos (twelve guides) and macos-displaylink in an isolated project targeting all three clients. Codex and Copilot shared the .agents tree. Claude Code used .claude. Both package trees matched the source.
- **Power and preferences** — Read-only checks distinguished power sources and timers, typed boolean preferences and missing overrides. This does not establish how a laptop or managed account will respond.
- **Storage and networking** — Checked free-space reporting, a directory-size scan confined to this repository, and the local networksetup help for DNS syntax. No network settings were written.
- **Display and sound limitations** — The initial sandboxed shell returned no usable display mode or default audio device from system_profiler. A volume query through osascript also failed in this environment. The later desktop-capable shell returned the display inventory. Check the execution environment before diagnosing hardware. Missing command output cannot establish that a device is absent.
- **Rehearsal** — Simulated a temporary public DNS request over a remote VPN and a storage target with protected cloud files. The resulting guidance addresses restoration timing, private DNS scope and local eviction exclusions.
- **Window tiling** — During an earlier three-monitor trial, Chrome exposed Left & Right and subsequently enabled Return to Previous Size. The second window was inaccessible. This establishes only partial evidence. The revised procedure has not been live-tested.
- **Chrome display move and undo** — On three extended displays, Chrome offered destinations 2 and 3. After selecting 2 it offered 1 and 3. Selecting 1 restored the original menu. These observations support the round trip independently of menu order. They do not verify pixel coordinates. This was an observed Chrome behavior, not a guarantee for other apps. The live trial preceded the written procedure.
- **Command-line mirroring** — [Apple Core Graphics](https://developer.apple.com/documentation/coregraphics/cgconfiguredisplaymirrorofdisplay(_:_:_:)) and the installed SDK header CGDisplayConfiguration.h describe mirror sources and application-lifetime configurations. The Swift helper compiled. A simulated child process exercised the verification flow. A sandboxed session reported no displays and stopped safely. In a desktop-capable shell the original helper verified both receivers mirrored the main display and restored the recorded three-screen layout. The revised helper subsequently passed the live round trip. See the CLI evidence below.

- **Outstanding** — Other apps, changed monitor configurations, administrator changes, app installs, deletions and broader rollback workflows still need testing. Client selection from free-form prompts remains unverified. Use the [scenario matrix](tests/AGENTS.md) to expand coverage.

## Maintaining the evidence

When changing a procedure, record the exact OS release, relevant hardware class, source, observation and remaining uncertainty. Prefer the installed manual for command flags and Apple documentation for supported UI actions. Treat a community defaults key as a hypothesis until observed. If a method fails, preserve the failure context and supply a supported fallback. Keep credentials, hardware identifiers and private settings out of the repository.

## DisplayLink on macOS

### How the video reaches a screen

[Synaptics describes DisplayLink](https://www.synaptics.com/products/displaylink-graphics/corporate/how) as a host and device graphics system using a codec that adapts to link capacity. In a USB dock setup the Mac prepares display updates and sends them over USB to the DisplayLink hardware driving the monitor. Mac display roles are a separate layer. A DisplayLink output can show a mirror or an extended desktop.

A dock can combine native video and USB graphics. USB-C describes the connector. To establish the actual path, check the exact dock model's port diagram and match it with Manager's identified outputs. A GPU label, macOS display name, numerical suffix, screen count or presence of a USB device cannot establish that mapping alone.

### Local evidence and limits

On Apple silicon the USB tree identified a dock under DisplayLink vendor 0x17e9 and the Manager agent was running. System Information grouped identically named monitors under Apple graphics. Searching the GPU section alone would have missed USB graphics. Physical ports, permission state and per-panel routing remain unverified.

For example, a 2560 × 1440 workspace can use a 5120 × 2880 backing buffer. A backing buffer describes rendering and scaling. It does not prove a 5K input signal. The default Core Graphics mode list omitted the active mode on one display. Including duplicate low-resolution modes exposed multiple choices with the same logical dimensions. The helper now returns the actual current mode first. The live display IDs are transient and must never be copied into installation instructions.

### Troubleshooting evidence

| Layer | Evidence and consequence |
| --- | --- |
| USB detection | [Synaptics device detection](https://support.displaylink.com/knowledgebase/articles/618597-my-displaylink-device-does-not-work-at-all-when-co) identifies vendor 0x17e9. A missing device calls for checking power, host cable, port and accessory approval before replacing software. [USB restricted mode](https://support.displaylink.com/knowledgebase/articles/1995952-displaylink-manager-app-usb-restricted-mode-prot) can affect connection. |
| Manager and permissions | [First-time setup](https://support.displaylink.com/knowledgebase/articles/2024872-displaylink-manager-first-time-configuration) covers device detection, screen capture access, Manager restart and background activity. [Screen Recording permission](https://support.displaylink.com/knowledgebase/articles/2008685-macos-screen-recording-permission) allows the software to obtain pixels for the USB display. Granting it is a user decision. Never infer permission from a process name. |
| Startup | The [vendor command-line guide](https://support.displaylink.com/knowledgebase/articles/1964953-enabling-disabling-displaylink-manager-autostart-v) documents AppAutostart in the Manager user domain and retires the old -autostart parameter. A preference, a background permission and an actually running process are three distinct observations. |
| Scaling | [Additional HiDPI modes](https://support.displaylink.com/knowledgebase/articles/1993915) offers 3008 × 1692 and 2560 × 1440 on compatible Apple silicon setups. The vendor describes the feature as enabled by default starting in Manager 15.0. Check the installed version and actual control. Toggling it may briefly interrupt video. |
| Brightness and contrast | [Manager's DDC/CI controls](https://support.displaylink.com/knowledgebase/articles/2021015-brightness-and-contrast-control-settings) require compatible monitor hardware, a DisplayLink device, macOS Ventura or later and Manager 1.12.1 or later. A missing slider is insufficient evidence of a failed dock. |
| Protected video | [Vendor playback guidance](https://support.displaylink.com/knowledgebase/articles/830301) describes black playback with working sound for some protected content. First distinguish this from a blank desktop or total loss of signal. Do not attempt to circumvent content protection. |
| Software lifecycle | Check [official macOS downloads and release notes](https://www.synaptics.com/products/displaylink-graphics/downloads/macos) against the OS and equipment before installation. Keep updates separate from routine layout changes. For unresolved problems follow [vendor support guidance](https://support.displaylink.com/knowledgebase/articles/755301) and obtain explicit authorization before sending logs. |

The optional [macos-displaylink skill](skills/macos-displaylink/SKILL.md) contains the diagnostic sequence. Its shell helper reads only local state and returns a small report. Live checks of that vendor helper covered discovery only. No driver installation, permission edit, startup write, dock disconnect or Manager restart was performed.

## Native CLI and display differences

### What varies across setups

| Difference | Implementation decision |
| --- | --- |
| Native video versus USB graphics | [Apple’s external display guidance](https://support.apple.com/en-us/102501) ties native support to the Mac model, cable, adapter, number of displays and selected modes. [Synaptics’ Manager overview](https://support.displaylink.com/knowledgebase/articles/1932214) describes a separate limit for virtual displays. Treat such limits as version-specific. Enumerate what macOS actually exposes instead of calculating capacity from the processor or dock count. |
| Intel versus Apple silicon, desktops versus laptops | The Manager HiDPI switch is specific to supported Apple silicon configurations. [Display-closed sleep](https://support.displaylink.com/knowledgebase/articles/1990267) is a MacBook setting. A lid change can alter the display set. Check the live set and refuse an incompatible profile. Do not toggle sleep policy while applying a layout. |
| Online versus active screens | [Apple's active display list](https://developer.apple.com/documentation/coregraphics/cggetactivedisplaylist(_:_:_:)) can exclude hardware mirror receivers. The CLI queries the online count, allocates space and reads the list again. It checks mirror source relationships separately from active status. An inactive independent panel blocks changes. |
| Display roles versus placement | [Mirror configuration](https://developer.apple.com/documentation/coregraphics/cgconfiguredisplaymirrorofdisplay(_:_:_:)) takes a receiver and a source. The [origin API](https://developer.apple.com/documentation/coregraphics/cgconfiguredisplayorigin(_:_:_:_:)) sets desktop coordinates. Setting an origin can break a mirror group. The CLI detaches changed receivers, configures independent leaders and joins the requested groups in one transaction. |
| Temporary versus session changes | Apple documents [session scope](https://developer.apple.com/documentation/coregraphics/cgconfigureoption/forsession). The CLI applies explicit changes for the login session. The five-second test uses application scope in a child process. Profiles persist on disk separately. Neither command changes permanent login defaults. |
| Reconnect and duplicate monitors | [displayplacer documents identifier instability](https://github.com/jakehilborn/displayplacer) on wake and port changes. A saved profile maps vendor, model and serial fingerprints plus built-in status to live IDs. Serial numbers are hashed locally with the other attributes. Duplicate or changed fingerprints block profile operations. A driver-synthesized identity can change or represent a connector. Inspect physical mapping after reconnects. |

### Test record

The CLI ran directly on a signed-in Apple silicon Mac with three extended screens and DisplayLink active. Temporary tests used a separate profile directory so regression checks did not replace the user's undo history.

- Saved the starting profile and verified status, compact inventory and a no-op restore. The layout included negative and positive horizontal offsets from the main screen.
- Mirrored all three within the login session. Both receivers stayed online with the main as their source while reporting inactive. Extended all three, verified the original coordinates and confirmed that a no-op arrangement preserved undo. Undo restored the mirror group. Named profile restore returned to the original extended layout.
- Applied a test-only profile with a side screen vertically offset by 40 points. Horizontal arrangement brought it back to zero. A second baseline comparison reported no differences.
- Ran the application-only five-second mirror test and verified restoration. Duplicate profile saves, malformed names and a missing --all flag were rejected.
- Offline fixtures exercise two through eight screens at selected counts, changed IDs, duplicate identities, incomplete mirroring, unexpected layout changes and recovery verification. Physical Intel hardware, lid changes, multiple docks, hot unplug, alternate panel rotations, unsupported mode recovery and real failure injection remain unverified. Monitor transport, image quality and window positions are outside the CLI's verification scope.

## Power command evidence

The installed `pmset` and `caffeinate` manuals on macOS 26.6.2 distinguish persistent timers in minutes from temporary assertions in seconds. A display assertion and a system assertion can belong to different processes. The CLI uses both for a request to keep the screen on. The output filters out arbitrary assertion detail, which may contain dock identifiers.

[Apple’s scheduling guide](https://support.apple.com/guide/mac-help/mchl40376151/mac) explains repeating wake events. [Apple’s pmset source](https://github.com/apple-oss-distributions/PowerManagement/blob/main/pmset/pmset.m) shows that the recurring report represents wake and sleep slots together and may abbreviate an arbitrary day mask to “Some days”. The CLI refuses ambiguous schedules. It never uses the one-time schedule cancellation command. [Apple's charging guide](https://support.apple.com/en-ge/102338) covers charge limits separately from sleep timers.

Native checks returned AC and battery profiles, battery condition and adapter details, hardware capabilities, sleep blockers and historical sleep and wake transitions. Separate short system-only and display-inclusive assertions appeared under the expected processes. The system-only assertion was observed from a second shell and expired. A snapshot of the current AC and battery keys restored as an unchanged profile. The saved power settings and schedule were unchanged after testing.

Persistent writes, rollback, recurring schedule changes and immediate sleep were exercised through isolated command substitutes. Actual administrator authorization, scheduled wake at the requested time and real sleep transitions remain untested. The tool does not control charge limits, force lid-closed operation, manage UPS profiles or modify hibernation.

## Appearance research and implementation

### Comparable agent skills

| Project | Demonstrated approach in its documentation | What to borrow |
| --- | --- | --- |
| [Mura](https://github.com/risingjerry/Mura) | Renders desktop notes into a wallpaper. Its agent workflow previews the result before applying and records the previous background for restoration. | Show the user the output of the actual renderer. Keep restore state separate from the design. |
| [macos-auto-dark-light-wallpaper](https://github.com/K0maz/macos-auto-dark-light-wallpaper/blob/main/SKILL.md) | Packages paired images as a two-frame HEIC with appearance metadata. Addresses the case where macOS interprets a file as a shuffle. | Validate the actual Light/Dark behavior on the target OS. Two image frames alone are insufficient evidence. |
| [TahoeWallpaperSwap](https://github.com/SidCK09/TahoeWallpaperSwap) | Provides verification and restoration for a video replacement workflow targeting Tahoe's aerial player. | Borrow its explicit compatibility checks. Exclude replacement of Apple-managed media from the default implementation because updates and cache refreshes can invalidate it. |

These projects were reviewed through their published documentation. Their scripts were not installed or executed. The closest matches found specialize in wallpaper. A coordinated desktop theme also needs system preferences, display mapping, asset ownership and recovery.

### Useful tools outside the skill format

- [desktoppr](https://github.com/scriptingosx/desktoppr) provides a reference for listing and changing wallpaper across multiple screens in the logged-in user session. [wallall](https://github.com/TresChar/wallall) tackles all Spaces via WallpaperAgent's internal store. Keep private database edits out of the default path.
- [Equinox](https://github.com/rlxone/Equinox) and [wallpapper](https://github.com/mczachurski/wallpapper) distinguish appearance pairs from time-based or solar wallpapers. Treat these as separate asset types.
- [Matugen](https://github.com/InioX/matugen) extracts a palette from an image and feeds templates. Use supported system color choices for macOS and optional app-specific palettes for programs that accept exact colors. Do not execute arbitrary theme hooks.

### What the Mac can expose

[Apple's macOS 26 Appearance guide](https://support.apple.com/en-gb/guide/mac-help/mchlp1225/26/mac/26) separates Light, Dark and Auto, Liquid Glass, control and highlight colors, icon and widget style, folder color and wallpaper tinting. Some choices depend on icon style. Capture configured Auto separately from its currently visible rendering. Inspect each capability on the target release. A documented control in Settings does not imply a public command-line setter.

AppKit exposes [image URL](https://developer.apple.com/documentation/appkit/nsworkspace/desktopimageurl(for:)), [image options](https://developer.apple.com/documentation/appkit/nsworkspace/desktopimageoptions(for:)) and [setting an image for a screen](https://developer.apple.com/documentation/appkit/nsworkspace/setdesktopimageurl(_:for:options:)). [Apple's wallpaper settings](https://support.apple.com/guide/mac-help/mchlp1103/mac) also include Show on all Spaces, which spans desktops and displays. Do not infer this setting from identical URLs. Avoid promising restoration of shuffle, aerials, dynamic behavior or unseen Spaces from a file URL alone.

A read-only AppKit probe on macOS 26.6.2 saw three independent 2560 × 1440 logical screens in a horizontal row. All three returned the same accessible, single-frame HEIC URL and three options each. No wallpaper was written. Actual setters, re-login persistence, per-Space behavior and reversal remain untested. The screen configuration supports a 7680 × 1440 logical panorama preview. Render separate crops using the layout and available image detail. Logical dimensions alone do not set export quality.

### Implementation and evidence

[macos-appearance](skills/macos/scripts/macos-appearance) uses a native AppKit and CFPreferences helper, an ImageIO renderer and a versioned package validator. Preference keys are implementation details that may vary by release. Read-back verifies persistence at the preference layer only. Icon tokens are hints. Icon activation, folder styling and screen saver selection remain manual. App edits require a separate flag and use a private file backup. The [runtime guide](skills/macos/references/appearance.md) documents the supported fields and restore boundaries.

Read-only checks identified writable controls including wallpaper. A saved profile matched on a dry restore. Nordic Night rendered paired HEIC crops for all three active displays and produced light and dark PNG previews. The public illustrations use synthetic display IDs. A custom theme was created, exported and imported into a separate store. No live settings were changed.

Native and Python fixtures cover raw preference restoration, managed fields, unavailable images, wrong targets, layout changes, partial writes, app rollback and intervening edits. Pixel checks distinguish repeated, spanning and independent crops. HEIC checks cover frame counts and embedded appearance, time and solar metadata. They do not prove macOS will switch frames or refresh the running desktop.

For a first live acceptance test use a disposable static wallpaper on one extended display. Confirm the other two screens and global appearance stay unchanged, restore the original image and fit, then repeat with a missing file, a changed display set, and unavailable desktop access. Leave unsupported controls pending and state what remains unverified.

## Appearance transactions and live activation

The [appearance CLI](skills/macos/scripts/macos-appearance) and [runtime helper](skills/macos/scripts/appearance_runtime.py) now archive changed wallpapers and app files before writing. File comparison uses bounded reads of independent files. Preview keeps full-resolution renders for application, including paired HEIC files whose encoding could differ on a second pass. Verification checks the file at each observed AppKit URL against its own source. A match cannot establish the exact on-screen picture, visible Space, scaling, dynamic frame or animation. When undo needs a missing or changed original, it can select the verified copy without overwriting the user's file.

[Kitty documents SIGUSR1](https://sw.kovidgoyal.net/kitty/conf/) for reload. A reload can also happen automatically. The CLI targets standard executable paths under the current UID and skips ambiguous processes. A replacement Dock PID is evidence of a relaunch. Check visible effects separately. Refresh happens after saved changes pass verification, and failure leaves undo available. A prior manual rehearsal showed a new Dock process, Kitty remaining open and three matching crops. New automated process tests use simulated signals.

## Animated Mac backgrounds

### Which mechanism fits the job?

| Method | When it moves | Application to a panorama |
| --- | --- | --- |
| [Appearance, time or solar HEIC](https://github.com/mczachurski/wallpapper) | Frame selection follows appearance or the day's progression. | Lowest complexity. Generate dawn, dusk, moonlight and aurora keyframes. Verify actual switching on each display. |
| [Apple aerials and screen savers](https://support.apple.com/en-gb/guide/mac-help/mchlp3013/26/mac/26) | Apple pairs supported aerial artwork with the screen saver and desktop transitions. | [The public desktop image setter](https://developer.apple.com/documentation/appkit/nsworkspace/setdesktopimageurl(_:for:options:)) documents images. It offers no arbitrary continuous video player. |
| [ScreenSaverView](https://developer.apple.com/documentation/screensaver/screensaverview) | During idle screen saver sessions. | Possible separate idle experience. Test host compatibility and retain password and sleep timing. |
| [Aerial](https://aerialscreensaver.github.io/release-notes/) | Local video and wallpaper options vary by release. | Its release notes document a private extension API. Treat OS upgrades and multi-screen behavior as compatibility risks. |
| [Plash](https://apps.apple.com/us/app/plash/id1494023538) or [ScreenPlay](https://screen-play.app/why-screenplay/) | Web scene or player while active. | Convenient for experimenting on one screen. Independent playback needs explicit panorama and timing checks. |
| [LiveWall](https://github.com/emhasala/livewall) | A spanning video with [clock and drift correction](https://github.com/emhasala/livewall/blob/main/src/main/sync.js). | Useful reference for cropping and resuming. Software clocks cannot guarantee matching physical refresh on different display paths. |
| Native desktop companion | Continuously while visible. | Best control over the original procedural scene, palette, timing and power use. Requires a separate running process. |

### Example study for a looping pixel landscape

For a winter landscape, draw the aurora, stars, ridges, lake, trees and cabin in separate layers. These ideas apply to a possible continuous player. The shipped transition ends after a short introduction. Keep the seeded terrain, foreground and moon locked. Use distinct deterministic random streams for scenery and each animated layer so changing the particle count never redraws a mountain. Use a single 48-second periodic timeline. The following are proposed art settings.

| Layer | Motion | Constraint |
| --- | --- | --- |
| Aurora | Phase-shift both existing ribbons over 48 and 24 seconds. Move crests by 2–5 source pixels. | Use indexed colors and a fixed dither pattern to avoid sparkling noise. |
| Lake | Slide short streaks sideways by 1–3 pixels in 4- and 6-second cycles. | Mask the water. Keep the reflection under the moon and the shoreline fixed. |
| Chimney | Swap 6–8 smoke sprites over 8 seconds, fading each puff into the sky. | Start every puff at the chimney. Clip behind foreground branches. |
| Cabin | Alternate two neighboring amber values over 12 seconds. | Keep window geometry stable. Never flash the whole building. |
| Stars | Vary a handful of bright stars slowly at different phases. | Keep most stars fixed. Disable twinkle and snow by default. |
| Optional snowfall | Wrap sparse near and far flakes over a shared canvas. | Preserve readability. Avoid full-screen random noise and independent panel seeds. |

Render one 1,536 × 288 indexed frame. Slice three adjacent 512 × 288 regions and magnify exactly 10× with nearest-neighbor sampling for a hypothetical row of three 5K screens. The source has 442,368 pixels against 44,236,800 output pixels, a 100× difference before compositing. Start at 8–12 frames per second, then measure. At 12 fps the 48-second loop has 576 frames. Sample time modulo 48 seconds without duplicating the end frame. Render on demand to avoid storing hundreds of full-resolution frames.

Use one monotonic timebase and a shared frame index. Use [NSScreen timing](https://developer.apple.com/documentation/appkit/nsscreen) for presentation, [desktop and icon window levels](https://developer.apple.com/documentation/coregraphics/cgwindowlevelkey) for click-through panels below icons, and the original wallpaper underneath. Rebuild geometry after reconnect, mirroring, rotation or resolution changes. On unexpected layouts, stop drawing and show the saved PNG. Test Mission Control, Stage Manager, Spaces, Finder selection, desktop widgets and dragging files. An optional [video loop](https://developer.apple.com/documentation/avfoundation/avplayerlooper) should [allow display sleep](https://developer.apple.com/documentation/avfoundation/avplayer/preventsdisplaysleepduringvideoplayback).

[DisplayLink transmits changed content](https://www.synaptics.com/products/displaylink-graphics/corporate/how). Scope motion to the ribbons, reflection and chimney. Its [screen capture permission](https://support.displaylink.com/knowledgebase/articles/2008685-macos-screen-recording-permission) is for the driver. A player drawing its own local artwork should have no need to capture the screen, drive other apps, install a login item or use the network. Honor [Reduce Motion](https://developer.apple.com/documentation/appkit/nsworkspace/accessibilitydisplayshouldreducemotion) and suspend updates when [occluded](https://developer.apple.com/documentation/appkit/nsapplication/occlusionstate-swift.property), sleeping, locked, in Low Power Mode or under significant thermal pressure. Provide explicit pause and quit.

For acceptance compare five-minute static, 8 fps and 12 fps runs on the same display arrangement and power source. Record player, WindowServer and DisplayLink Manager CPU and energy impact, dropped frames, both seams, and whether sleep works. Repeat after wake and dock reconnection. Stop the player and verify the underlying PNGs remain selected. These are research recommendations. The continuous player, screen saver and login service remain proposals.

## Theme shortlist

The [interactive comparison](docs/theme-studies.html) includes ten locally authored color studies with opt-in Kitty settings. GitHub stars are approximate project-level snapshots, subject to change. OS defaults have no comparable download totals. This order prioritizes coverage of distinct tests and palette contrast on panoramas. It is not a market-share ranking. The samples use the existing desktop image, icons and Dock.

| Rank | Reference | Selection evidence and test |
| --- | --- | --- |
| 1 | [Nord](https://github.com/nordtheme/nord) | About 6.9k stars. Compare an arctic cursor and dark background against a cold landscape. |
| 2 | [Catppuccin Mocha](https://github.com/catppuccin/catppuccin) | About 20k stars and [Kitty support](https://github.com/catppuccin/kitty). Check pastel selection colors. |
| 3 | [macOS Mojave](https://512pixels.net/projects/default-mac-wallpapers-in-5k/) | Apple day and night reference. Compare the night palette with warm text. |
| 4 | [Chicago95](https://github.com/grassmunk/Chicago95) | Linux Xfce theme, about 6.1k stars. Check retro gray and navy in light mode. |
| 5 | [Windows 11 Bloom](https://www.wallpaper.com/technology/microsoft-windows-11-new-era-os-design) | Microsoft design team interview. Check layered blues and cursor separation. |
| 6 | [Orchis](https://github.com/vinceliuice/Orchis-theme) | Linux GTK, about 4.2k stars. Check softer violet against the system accent. |
| 7 | [Windows XP Bliss](https://ucrarts.ucr.edu/education/bliss/) | Recognizable landscape default. Compare grass green with a pale sky background. |
| 8 | [Dracula](https://github.com/dracula/dracula-theme) | About 23.6k stars and a [Kitty port](https://github.com/dracula/kitty). Check high-chroma pink. |
| 9 | [WhiteSur](https://github.com/vinceliuice/WhiteSur-gtk-theme) | Linux GTK, about 9.5k stars. Compare a warm accent with pale surfaces. |
| 10 | [Windows Aero](https://github.com/Sand216/Aero11) | Windows heritage theme with a community recreation. Test pale blues without modifying glass settings. |

The examples are adaptations limited to the supported color fields. No third-party installers, shell replacements, copied wallpapers or OS-specific theme engines are included.

## Panorama framing and short desktop animation

A three-panel fixture with three aligned 5120 × 2880 displays needs a 15360 × 2880 master (16∶3). A 2172 × 724 image spans only 3∶1. Scaling it to full width leaves 56.25% of its height visible. The previous cover render reproduced the observed per-panel files byte for byte. File integrity alone therefore missed the composition error. The CLI now measures the original against the logical display union before slicing. Exact fit checks aspect independently of resolution. A source previously cropped or stretched to the correct shape still requires visual review.

Every new wallpaper theme includes a short transition selected for its scene. Store the choice in `wallpaper.intro` so it survives export and import. Snow suits a wintry landscape, rain a wet street, sunrise a dawn scene and a quiet reveal an abstract palette. In automatic mode the CLI uses theme and artwork names as hints. Choose the style from the actual artwork when names are ambiguous. The [intro helper](skills/macos/scripts/appearance-intro.swift) plays the transition on the desktop after verification and supports an MP4 preview. Respect Reduce Motion and leave accessibility settings unchanged. Offline tests exercised rendering and movie encoding. Live multi-panel timing, layer ordering, Spaces and energy impact remain unverified. [Apple’s wallpaper guide](https://support.apple.com/en-gb/guide/mac-help/mchlp3013/26/mac/26) describes the separate system wallpaper experience. This helper leaves that lock screen behavior alone.

## Terminal theme adapters

[Kitty color configuration](https://sw.kovidgoyal.net/kitty/conf/#color-scheme) supports indexed colors through 255. The original five fields were a conservative skill default. [Ghostty](https://ghostty.org/docs/config) and [cmux](https://cmux.com/docs/configuration) can share settings, so the CLI coordinates writes. [iTerm2 dynamic profiles](https://iterm2.com/documentation-dynamic-profiles.html), [Apple Terminal profile imports](https://support.apple.com/guide/terminal/import-and-export-terminal-profiles-trml4299c696/mac) and [Warp custom themes](https://docs.warp.dev/terminal/appearance/custom-themes/) permit separate artifacts. [WezTerm configuration discovery](https://wezterm.org/config/files.html) and [color schemes](https://wezterm.org/config/appearance.html) inform the Lua and TOML paths. Fixtures cover file generation, intervening edits and recovery. A matching file cannot establish the running session's effective colors.

### Apple Terminal background and activation

Apple documents [opacity, inactive windows and ANSI colors](https://support.apple.com/guide/terminal/trmltxt/mac) per profile. [Startup and default profiles](https://support.apple.com/guide/terminal/trml5856b1f2/mac) are separate, and [new windows and tabs](https://support.apple.com/guide/terminal/trmlstrtup/mac) can inherit the current profile. Importing a file and activating it are distinct steps.

On macOS 26.6.2 the bundled Clear Dark profile contained 16 ANSI color keys and a background color archived with alpha 0.95. This file format is an implementation detail. The previous generator forced alpha 1 and omitted ANSI keys for palette-only themes. Disposable AppKit fixtures checked alpha 0.82 for 18% transparency, an opacity override, opaque foreground colors, fallback and explicit ANSI rows, denied helper access and export rollback. A separately authorized live import confirmed all 21 saved colors, including alpha 0.82, and the active, default and startup profile selections. Visual contrast, inactive windows and live rollback remain unverified.

[Kitty’s macOS title bar setting](https://sw.kovidgoyal.net/kitty/conf/#opt-kitty.macos_titlebar_color) accepts `background` to follow the active window. Apple’s [Window](https://support.apple.com/guide/terminal/trmlwindw/mac) and [Tab](https://support.apple.com/guide/terminal/trmltab/mac) settings describe title content. Neither those settings nor the Terminal scripting dictionary inspected on macOS 26.6.2 expose a corresponding bar color control. The CLI reports this limit and leaves system appearance alone for terminal-only changes.

## Preferences, Apps, Windows and Storage CLI evidence

Development checks used Apple silicon and macOS 26.6.2. These checks cover source and synthetic scenarios. The earlier Chrome menu trial is separate from the new Windows command.

- **Preferences.** The installed defaults manual, SDK CFPreferences.h and Apple's [Finder](https://support.apple.com/guide/mac-help/mchlp2803/mac) and [Desktop & Dock](https://support.apple.com/guide/mac-help/mchlp1119/mac) controls informed the scoped reader. The six Dock mappings follow the Appearance helper. The Swift bridge compiled with an empty request. A simulated backend exercised explicit false, absence, management, typed values, profile restore, failed writes and drift during rollback. The keys are implementation details. Live preference writes, effective defaults, managed accounts and refresh remain unverified.
- **Apps.** Checked the [Homebrew manual](https://docs.brew.sh/Manpage), installed brew manual and [Apple removal guidance](https://support.apple.com/102610). Disposable bundle metadata and simulated Homebrew responses exercised inventory, cask matching, receipt hints, failed commands and mismatched postconditions. These comparisons cannot establish provenance. Real catalogs, mixed installations, custom destinations, authentication, installer scripts, uninstall and recovery remain untested.
- **Windows.** Apple's [usable screen frame](https://developer.apple.com/documentation/appkit/nsscreen/visibleframe) and [Accessibility API](https://developer.apple.com/documentation/applicationservices/axuielement_h) describe the two coordinate and control interfaces. The Swift helper compiled. Synthetic screens and handles covered offset origins, odd dimensions, selected-window layouts, denied access, app constraints, partial rollback, changed displays and closed windows. Live frame matching, Spaces, app animations, focus and permission behavior remain open.
- **Storage.** Compared the local df and du manuals with the SDK's sys/stat.h for allocated blocks and SF_DATALESS. Checked macOS 26 [Storage](https://support.apple.com/en-gb/guide/mac-help/mchl3d437fbc/26/mac/26), [iCloud downloads](https://support.apple.com/en-gb/guide/mac-help/mchl1a02d711/26/mac/26) and [Trash recovery](https://support.apple.com/en-gb/guide/mac-help/mchlp1093/26/mac/26). Temporary files exercised ranking, sparse allocation, links, exclusions, changed selections and a simulated move and return. Injected failures and metadata represented denied reads, other owners, placeholders and other volumes. Finder Trash, actual iCloud eviction, APFS clone savings and provider-specific sync behavior remain unverified.

## Audio and Input CLI evidence

- **Audio.** Apple's [Sound controls](https://support.apple.com/guide/mac-help/mchl9777ee30/mac) and [Core Audio system output property](https://developer.apple.com/documentation/coreaudio/kaudiohardwarepropertydefaultsystemoutputdevice) distinguish the effects route from the media output. Checked the local AudioHardware, AudioHardwareBase and AudioHardwareService headers. Swift fixtures simulated unavailable controls, ambiguous names, retained mute, rounding, changed devices, failed restore and undo. Real driver behavior, Bluetooth switching, app-specific overrides, playback and microphone levels remain untested.
- **Input.** The macOS 26.6.2 HID headers and [Apple device matching documentation](https://developer.apple.com/documentation/iokit/1438371-iohidmanagersetdevicematching) informed a counts-only inventory. The [repeat controls](https://support.apple.com/guide/mac-help/mchl0311bdb4/mac) and [AppKit delay](https://developer.apple.com/documentation/appkit/nsevent/keyrepeatdelay) distinguish behavioral timing from preference numbers. The local defaults and hidutil manuals and [Apple's keyboard remapping note](https://developer.apple.com/library/archive/technotes/tn2450/) do not establish isolated, persistent remapping for one physical keyboard. Use the selected keyboard in System Settings. Synthetic tests checked counts, shared scrolling, absence, conflicts, failed reads, recovery and separate histories. Device enumeration, private key mappings and visible effects still need target-Mac verification.
