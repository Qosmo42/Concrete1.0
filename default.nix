# non-flake entry point: `nix-build` builds the package, and
# `imports = [ "${src}/module.nix" ];` in a NixOS / Mobile NixOS
# configuration adds the `programs.ukb` options.
{
  pkgs ? import <nixpkgs> {},
}:
pkgs.callPackage ./package.nix {}
