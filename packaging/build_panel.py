#!/usr/bin/env python3
"""Builds the self-contained Sorne panel (Python runtime included) with PyInstaller.
Usage: python packaging/build_panel.py [--name Sorne] [--windowed] [--icon path]  -> dist/<name>/"""
import argparse, os, pathlib, sys
import PyInstaller.__main__ as pyi
root = pathlib.Path(__file__).resolve().parent.parent; os.chdir(root)
ap = argparse.ArgumentParser(); ap.add_argument("--name", default="Sorne"); ap.add_argument("--windowed", action="store_true"); ap.add_argument("--icon")
a = ap.parse_args(); sep = os.pathsep
args = ["--noconfirm", "--clean", "--onedir", "--name", a.name, "--collect-all=anthropic", "--collect-submodules=keyring.backends", "--collect-data=certifi",
        f"--add-data=ui.html{sep}.", f"--add-data=agents{sep}agents", f"--add-data=validate_narrative.py{sep}."]
if a.windowed: args.append("--windowed")
if a.icon: args += ["--icon", a.icon]
pyi.run(args + ["sorne_app.py"])
