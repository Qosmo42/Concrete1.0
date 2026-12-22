# nixos-unexpected-keyboard

`ukb`: a swipe keyboard for linux phones in the style of android's
[Unexpected Keyboard](https://github.com/Julow/Unexpected-Keyboard), packaged
as a nix flake and a NixOS module, so a NixOS or
[Mobile NixOS](https://github.com/mobile-nixos/mobile-nixos) config turns it
on with one option.

<p align="center">
  <img src="docs/screenshot.png" width="300"
       alt="ukb as KWin's input method on plasma mobile, under konsole">
</p>

it's a rewrite in python + GTK4, not a port of the android code, and not
affiliated with the Unexpected Keyboard project. it reads Unexpected
Keyboard's own XML layouts. it started in
[nixos-fp6](https://github.com/sophronesis/nixos-fp6) as `fp6-ukb`, the
fairphone 6's keyboard.

## what it does

- tap a key for its centre symbol, swipe towards one of 8 directions for the
  symbol drawn there (digits, punctuation, Esc, Tab, arrows, ...)
- real Ctrl / Alt / Meta / Shift / Fn: tap = next key only, tap again =
  locked, third tap = off. good enough for a terminal and vim
- several layouts (EN, UA, RU shipped, or your own XML), switched by swiping
  up/down on the space bar
- a short buzz on every key press, on the phone's vibration motor
- clipboard pane (swipe Ctrl down-left): the last 20 copied texts, kept in
  memory only, tap one to paste it. off while the screen is locked
- types through a uinput virtual keyboard, so it works under any compositor

two ways to run it:

| mode | where | how it shows up |
|---|---|---|
| KWin input method | plasma mobile / plasma 6 | KWin starts it, docks it and shows it for every focused text field, lock screen included. replaces maliit |
| layer-shell panel | phosh, sway, anything with wlr-layer-shell (KWin too) | starts hidden with the session, the "Swipe Keyboard" launcher or `pkill -USR1 ukb` shows and hides it |

## install

### flake

```nix
{
  inputs.ukb.url = "github:sophronesis/nixos-unexpected-keyboard";

  outputs = {nixpkgs, ukb, ...}: {
    nixosConfigurations.phone = nixpkgs.lib.nixosSystem {
      modules = [
        ukb.nixosModules.default
        {programs.ukb.enable = true;}
        # ...
      ];
    };
  };
}
```

the module builds the package from this repo with your nixpkgs, no overlay
needed. `overlays.default` adds `pkgs.ukb` if you want it elsewhere.

### Mobile NixOS

Mobile NixOS doesn't use flakes, so import the module from a tarball. put
this in `local.nix` in a mobile-nixos checkout (full version with the phosh
example: [`examples/mobile-nixos-local.nix`](examples/mobile-nixos-local.nix)):

```nix
{...}: let
  ukb = builtins.fetchTarball "https://github.com/sophronesis/nixos-unexpected-keyboard/archive/v0.1.0.tar.gz";
in {
  imports = [
    ./examples/phosh/configuration.nix
    "${ukb}/module.nix"
  ];
  programs.ukb.enable = true;
}
```

then build as usual: `nix-build --argstr device pine64-pinephone -A outputs.default`.

on phosh it runs as a layer-shell panel next to squeekboard; phosh's own
keyboard stays as it is.

### plasma mobile

```nix
{
  services.desktopManager.plasma6.enable = true;
  programs.ukb.enable = true; # becomes KWin's input method automatically
}
```

see [`examples/plasma-mobile.nix`](examples/plasma-mobile.nix) for three layouts.

## options

| option | default | what |
|---|---|---|
| `programs.ukb.enable` | `false` | install ukb + the uinput udev rule |
| `programs.ukb.package` | built from this repo | the ukb package |
| `programs.ukb.kwinInputMethod` | `true` if plasma6 is enabled | make it KWin's input method (immutable `InputMethod` in /etc/xdg/kwinrc) |
| `programs.ukb.autostart` | `!kwinInputMethod` | start hidden as a layer-shell panel in every graphical session (systemd user service) |
| `programs.ukb.layouts` | `[{file = "latn_qwerty_us.xml"; xkb = "us"; tag = "EN";}]` | layouts on the space bar. `file` is a shipped layout name or a path to your own XML |
| `programs.ukb.height` | `244` | panel height in logical px |
| `programs.ukb.haptics.durationMs` | `25` | buzz per key press, 0 = off |
| `programs.ukb.haptics.strength` | `100` | buzz strength in % |
| `programs.ukb.settings` | `{}` | extra `[ukb]` keys for /etc/xdg/ukb/config.ini |

per user, without a rebuild: `~/.config/ukb/config.ini` (`[ukb]` section,
same keys as /etc/xdg/ukb/config.ini) or `UKB_<KEY>` environment variables,
e.g. `UKB_VIBRATE_MS=0`.

## things to know

- **xkb layouts**: ukb sends key codes, so a letter comes out right only
  while the compositor's active layout matches the ukb layout. on KWin ukb
  switches KWin's layout itself (and the module adds the layouts to
  /etc/xdg/kxkbrc). on other compositors set the matching xkb layout yourself,
  or stick to one layout.
- **vibration** goes to the first input device with FF_RUMBLE. the user
  needs write access to it, e.g. the `input` group. without it ukb types
  without feedback.
- **uinput**: the module adds a udev rule that gives the logged-in user
  access to /dev/uinput (`uaccess`), no group needed.
- **clipboard pane** needs ext_data_control_v1 and
  org.freedesktop.ScreenSaver. without them it stays off.
- the input-method mode speaks KWin's `zwp_input_method_v1` /
  `zwp_input_panel_v1`. phosh/phoc use input-method v2, so there it's the
  layer-shell panel.

## status

- daily driver as KWin's input method on a fairphone 6 with plasma mobile
  ([nixos-fp6](https://github.com/sophronesis/nixos-fp6))
- Mobile NixOS: the phosh example + this module evaluates for `uefi-x86_64`
  and `pine64-pinephone` ([`tests/mobile-nixos.nix`](tests/mobile-nixos.nix)).
  the layer-shell mode runs under sway. not tried on a real phosh phone yet,
  reports welcome

## development

```bash
nix build                     # the package
nix flake check               # package + NixOS evals (plasma mobile, plain)
nix-instantiate tests/mobile-nixos.nix --argstr device uefi-x86_64
nix-instantiate tests/mobile-nixos.nix --argstr device pine64-pinephone --argstr system aarch64-linux
```

the keyboard is one file, [`src/ukb.py`](src/ukb.py).

## license

GPL-3.0-only, see [LICENSE](LICENSE). the XML layouts in `src/layouts` come
from [Unexpected Keyboard](https://github.com/Julow/Unexpected-Keyboard) by
Jules Aguillon, GPL-3.0.
