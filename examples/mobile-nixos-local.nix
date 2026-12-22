# Mobile NixOS: the phosh example + ukb. copy this file to `local.nix` in a
# mobile-nixos checkout, then build from the checkout root:
#
#   nix-build --argstr device pine64-pinephone -A outputs.default
#
# phosh has no KWin, so ukb runs as a layer-shell panel that starts hidden
# with the session (programs.ukb.autostart); the "Swipe Keyboard" launcher
# shows and hides it. phosh's own keyboard (squeekboard) stays as it is.
{...}: let
  ukb = builtins.fetchTarball "https://github.com/sophronesis/nixos-unexpected-keyboard/archive/v0.1.0.tar.gz";
in {
  imports = [
    ./examples/phosh/configuration.nix
    "${ukb}/module.nix"
  ];

  programs.ukb = {
    enable = true;
    haptics.durationMs = 20;
  };

  # vibration on key press needs write access to the motor's input device
  users.users.alice.extraGroups = ["input"];
}
