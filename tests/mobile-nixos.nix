# evaluates the Mobile NixOS phosh example with the ukb module added, the
# same way a mobile-nixos `local.nix` would. returns the system toplevel.
#
#   nix-instantiate tests/mobile-nixos.nix --argstr device uefi-x86_64
#   nix-instantiate tests/mobile-nixos.nix --argstr device pine64-pinephone --argstr system aarch64-linux
{
  mobile-nixos ? builtins.fetchTarball "https://github.com/mobile-nixos/mobile-nixos/archive/development.tar.gz",
  device ? "uefi-x86_64",
  system ? builtins.currentSystem,
}: let
  eval = import "${mobile-nixos}/lib/eval-with-configuration.nix" {
    inherit device system;
    configuration = [
      "${mobile-nixos}/examples/phosh/configuration.nix"
      ../module.nix
      {
        programs.ukb.enable = true;
        users.users.alice.extraGroups = ["input"];
      }
    ];
  };
in
  assert eval.config.programs.ukb.autostart;
  assert !eval.config.programs.ukb.kwinInputMethod;
  assert eval.config.environment.etc ? "xdg/ukb/config.ini";
    eval.config.system.build.toplevel
