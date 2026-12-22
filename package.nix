{
  gobject-introspection,
  gtk4,
  gtk4-layer-shell,
  lib,
  libxkbcommon,
  pango,
  python3,
  stdenvNoCC,
  wrapGAppsHook4,
}:
# ukb: Unexpected-Keyboard-style on-screen keyboard - KWin input method (input
# panel) or a plain wlr-layer-shell panel, typing through uinput (see
# src/ukb.py). the layouts are Unexpected Keyboard's own XML (GPL-3.0,
# github.com/Julow/Unexpected-Keyboard).
let
  pyEnv = python3.withPackages (ps: [ps.pygobject3 ps.pycairo ps.evdev]);
in
  stdenvNoCC.mkDerivation {
    pname = "ukb";
    version = "0.1.0";

    src = ./src;

    nativeBuildInputs = [gobject-introspection wrapGAppsHook4];
    buildInputs = [gtk4 gtk4-layer-shell pango];

    dontConfigure = true;
    dontBuild = true;

    installPhase = ''
      runHook preInstall
      install -Dm644 layouts/*.xml -t "$out/share/ukb/layouts/"
      install -Dm755 ukb.py "$out/bin/ukb"
      substituteInPlace "$out/bin/ukb" \
        --replace-fail "#!/usr/bin/env python3" "#!${pyEnv}/bin/python3"
      install -Dm644 io.github.sophronesis.ukb.desktop -t "$out/share/applications/"
      # the KWin input-method entry (the module points kwinrc at it): absolute
      # Exec, KWin's session-start launch of a bare name fails silently; hidden
      # from the app grid
      substitute io.github.sophronesis.ukb.im.desktop \
        "$out/share/applications/io.github.sophronesis.ukb.im.desktop" \
        --subst-var out
      runHook postInstall
    '';

    # gtk4-layer-shell must be loaded before libwayland-client, which a python
    # entry point can only guarantee through LD_PRELOAD
    preFixup = ''
      gappsWrapperArgs+=(
        --set LD_PRELOAD "${gtk4-layer-shell}/lib/libgtk4-layer-shell.so"
        --set-default UKB_LAYOUTS "$out/share/ukb/layouts"
        --set-default UKB_LIBXKBCOMMON "${libxkbcommon}/lib/libxkbcommon.so.0"
      )
    '';

    meta = {
      description = "Unexpected-Keyboard-style swipe keyboard for Linux phones (KWin input method or layer-shell panel)";
      homepage = "https://github.com/sophronesis/nixos-unexpected-keyboard";
      license = lib.licenses.gpl3Only;
      mainProgram = "ukb";
      platforms = lib.platforms.linux;
    };
  }
