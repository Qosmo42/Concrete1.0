#!/bin/zsh
set -e

DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

PYTHON="$DIR/.venv/bin/python"
PYINSTALLER="$DIR/.venv/bin/pyinstaller"

echo "1) 아이콘 생성 중..."
"$PYTHON" "$DIR/make_icon.py"

echo "2) 기존 빌드 폴더 정리 중..."
rm -rf "$DIR/build" "$DIR/dist" "$DIR/BlockTube.spec"

echo "3) 독립 실행형 BlockTube.app 빌드 중..."
"$PYINSTALLER" \
  --noconfirm \
  --clean \
  --windowed \
  --onedir \
  --name "BlockTube" \
  --icon "$DIR/assets/BlockTube.icns" \
  --osx-bundle-identifier "com.blocktube.macos" \
  --collect-submodules "yt_dlp" \
  --exclude-module "PySide6.QtWebEngineCore" \
  --exclude-module "PySide6.QtWebEngineWidgets" \
  --exclude-module "PySide6.QtWebEngineQuick" \
  --exclude-module "PySide6.QtPdf" \
  --exclude-module "PySide6.QtPdfWidgets" \
  --exclude-module "PySide6.QtQml" \
  --exclude-module "PySide6.QtQuick" \
  --exclude-module "PySide6.QtQuickWidgets" \
  --exclude-module "PySide6.Qt3DCore" \
  --exclude-module "PySide6.Qt3DRender" \
  --exclude-module "PySide6.QtCharts" \
  --exclude-module "PySide6.QtDataVisualization" \
  --exclude-module "PySide6.QtDesigner" \
  --exclude-module "PySide6.QtSql" \
  --exclude-module "PySide6.QtTest" \
  --exclude-module "tkinter" \
  "$DIR/main.py"

echo "✅ 빌드 완료: $DIR/dist/BlockTube.app"
