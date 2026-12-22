{
  config,
  lib,
  pkgs,
  ...
}:
# ukb: Unexpected-Keyboard-style on-screen keyboard. plain NixOS module, so it
# works the same in a Mobile NixOS configuration, a flake or a channel setup.
let
  inherit (lib) mkEnableOption mkIf mkOption types;
  cfg = config.programs.ukb;

  layoutType = types.submodule {
    options = {
      file = mkOption {
        type = types.either types.str types.path;
        example = "latn_qwerty_us.xml";
        description = ''
          Unexpected Keyboard XML layout: a file name from the package's
          `share/ukb/layouts` (`latn_qwerty_us.xml`, `cyrl_jcuken_uk.xml`,
          `cyrl_jcuken_ru.xml`), or a path to your own.
        '';
      };
      xkb = mkOption {
        type = types.str;
        example = "us";
        description = ''
          XKB layout the key codes are looked up in. ukb types through uinput,
          so a key code only means the right letter while the compositor's
          active layout is this one. KWin is switched along over D-Bus; other
          compositors have to be on this layout already.
        '';
      };
      tag = mkOption {
        type = types.str;
        example = "EN";
        description = "Short label shown on the space bar.";
      };
    };
  };

  layoutList =
    lib.concatMapStringsSep ","
    (l: "${toString l.file}:${l.xkb}:${l.tag}")
    cfg.layouts;

  iniValue = v:
    if lib.isBool v
    then
      (
        if v
        then "1"
        else "0"
      )
    else toString v;

  # [ukb] of /etc/xdg/ukb/config.ini, read when the keyboard starts. a
  # ~/.config/ukb/config.ini or UKB_<KEY> environment variable beats it.
  settings =
    {
      layout_list = layoutList;
      height = cfg.height;
      vibrate_ms = cfg.haptics.durationMs;
      vibrate_strength = cfg.haptics.strength;
    }
    // cfg.settings;

  # the logged-in user may create uinput devices - ukb types through one (KWin
  # has no zwp_virtual_keyboard_v1). uaccess = a logind ACL for whoever holds
  # the seat, no group or re-login needed. must sort before
  # 73-seat-late.rules, which is where uaccess turns into the ACL.
  uinputRule = pkgs.writeTextFile {
    name = "ukb-uinput-udev-rule";
    destination = "/etc/udev/rules.d/70-ukb-uinput.rules";
    text = ''
      KERNEL=="uinput", SUBSYSTEM=="misc", TAG+="uaccess", OPTIONS+="static_node=uinput"
    '';
  };
in {
  options.programs.ukb = {
    enable = mkEnableOption "ukb, an Unexpected-Keyboard-style swipe keyboard";

    package = mkOption {
      type = types.package;
      default = pkgs.callPackage ./package.nix {};
      defaultText = lib.literalExpression "pkgs.callPackage ./package.nix { }";
      description = "The ukb package.";
    };

    kwinInputMethod = mkOption {
      type = types.bool;
      default = config.services.desktopManager.plasma6.enable or false;
      defaultText = lib.literalExpression "config.services.desktopManager.plasma6.enable";
      description = ''
        Make ukb KWin's input method, the slot maliit has on plasma-mobile:
        KWin starts it, docks its panel and shows it for every focused text
        field, the lock screen included. Writes an immutable
        `[Wayland] InputMethod` into /etc/xdg/kwinrc, because plasma-mobile
        writes its own into the user config and would win otherwise.
        Without KWin (phosh, sway, ...) leave it off and use `autostart`.
      '';
    };

    autostart = mkOption {
      type = types.bool;
      default = !cfg.kwinInputMethod;
      defaultText = lib.literalExpression "!config.programs.ukb.kwinInputMethod";
      description = ''
        Start ukb hidden in every graphical session (a systemd user service
        bound to graphical-session.target), as a plain layer-shell panel that
        the "Swipe Keyboard" launcher (or SIGUSR1) shows and hides. Works on any
        compositor with wlr-layer-shell. Pointless as KWin's input method,
        where KWin starts it.
      '';
    };

    layouts = mkOption {
      type = types.nonEmptyListOf layoutType;
      default = [
        {
          file = "latn_qwerty_us.xml";
          xkb = "us";
          tag = "EN";
        }
      ];
      example = lib.literalExpression ''
        [
          { file = "latn_qwerty_us.xml"; xkb = "us"; tag = "EN"; }
          { file = "cyrl_jcuken_uk.xml"; xkb = "ua"; tag = "UA"; }
          { file = "cyrl_jcuken_ru.xml"; xkb = "ru"; tag = "RU"; }
        ]
      '';
      description = ''
        Layouts to cycle through by swiping up/down on the space bar. With
        `kwinInputMethod` and more than one layout, their XKB layouts also
        become KWin's default layout list (/etc/xdg/kxkbrc).
      '';
    };

    height = mkOption {
      type = types.ints.positive;
      default = 244;
      description = "Panel height in logical pixels.";
    };

    haptics = {
      durationMs = mkOption {
        type = types.ints.unsigned;
        default = 25;
        description = ''
          Length of the buzz on every key press, on the first input device
          with FF_RUMBLE (the phone's vibration motor). 0 = off. The user
          needs write access to that device, e.g. through the `input` group;
          without it ukb just types without feedback.
        '';
      };
      strength = mkOption {
        type = types.ints.between 1 100;
        default = 100;
        description = "Buzz strength, percent of the motor's maximum.";
      };
    };

    settings = mkOption {
      type = types.attrsOf (types.oneOf [types.str types.int types.bool]);
      default = {};
      example = {exclusive = false;};
      description = ''
        Extra keys for the `[ukb]` section of /etc/xdg/ukb/config.ini, e.g.
        `exclusive` (plain mode: switch KWin's own on-screen keyboard off
        while ukb is shown, default on). Overrides the options above.
      '';
    };
  };

  config = mkIf cfg.enable (lib.mkMerge [
    {
      environment.systemPackages = [cfg.package];
      services.udev.packages = [uinputRule];

      environment.etc."xdg/ukb/config.ini".text = ''
        [ukb]
        ${lib.concatStringsSep "\n" (lib.mapAttrsToList (k: v: "${k} = ${iniValue v}") settings)}
      '';
    }

    (mkIf cfg.kwinInputMethod {
      # immutable ([$i]): plasma-mobile's envmanager writes its own
      # InputMethod into ~/.config/plasma-mobile/kwinrc, an XDG_CONFIG_DIRS
      # entry that outranks /etc/xdg, and a ~/.config/kwinrc line beats both.
      # only an immutable system key holds against all of them.
      environment.etc."xdg/kwinrc".text = ''
        [Wayland]
        InputMethod[$i]=${cfg.package}/share/applications/io.github.sophronesis.ukb.im.desktop
      '';
    })

    (mkIf (cfg.kwinInputMethod && builtins.length cfg.layouts > 1) {
      # KWin needs every XKB layout ukb switches to in its own list. system
      # default only: a ~/.config/kxkbrc from the keyboard KCM overrides it.
      environment.etc."xdg/kxkbrc".text = lib.mkDefault ''
        [Layout]
        LayoutList=${lib.concatMapStringsSep "," (l: l.xkb) cfg.layouts}
        Use=true
      '';
    })

    (mkIf cfg.autostart {
      systemd.user.services.ukb = {
        description = "ukb swipe keyboard (hidden until toggled)";
        wantedBy = ["graphical-session.target"];
        partOf = ["graphical-session.target"];
        after = ["graphical-session.target"];
        environment.UKB_START_HIDDEN = "1";
        serviceConfig = {
          ExecStart = lib.getExe cfg.package;
          Restart = "on-failure";
          RestartSec = 3;
        };
      };
    })
  ]);
}
