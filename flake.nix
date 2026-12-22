{
  description = "ukb - Unexpected-Keyboard-style swipe keyboard for NixOS / Mobile NixOS phones";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = {
    self,
    nixpkgs,
  }: let
    systems = ["aarch64-linux" "x86_64-linux"];
    forAllSystems = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});

    # evaluate a NixOS system with the module and return the toplevel's .drv
    # path as a file: proves the module evaluates without building a system
    evalCheck = pkgs: name: modules: let
      nixos = nixpkgs.lib.nixosSystem {
        modules =
          [
            self.nixosModules.default
            {
              nixpkgs.hostPlatform = pkgs.stdenv.hostPlatform.system;
              boot.loader.grub.enable = false;
              fileSystems."/" = {
                device = "/dev/null";
                fsType = "ext4";
              };
              system.stateVersion = "26.05";
            }
          ]
          ++ modules;
      };
    in
      pkgs.writeText "ukb-eval-${name}"
      (builtins.unsafeDiscardStringContext nixos.config.system.build.toplevel.drvPath);
  in {
    packages = forAllSystems (pkgs: rec {
      ukb = pkgs.callPackage ./package.nix {};
      default = ukb;
    });

    overlays.default = final: _prev: {
      ukb = final.callPackage ./package.nix {};
    };

    nixosModules.default = ./module.nix;
    nixosModules.ukb = ./module.nix;

    checks = forAllSystems (pkgs: {
      package = self.packages.${pkgs.stdenv.hostPlatform.system}.ukb;
      plasma-mobile = evalCheck pkgs "plasma-mobile" [./examples/plasma-mobile.nix];
      plain = evalCheck pkgs "plain" [{programs.ukb.enable = true;}];
    });

    formatter = forAllSystems (pkgs: pkgs.alejandra);
  };
}
