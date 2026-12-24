#!/bin/sh
# Runs test-vscode.js in a real VS Code on a copy of ../src. Needs a display and the network.
here=$(cd "$(dirname "$0")" && pwd)
s=$(mktemp -d)
mkdir -p "$s/ws/projects" "$s/home/tex/templates"
cp -r "$here/../projects/Master's Dissertation" "$s/ws/projects/Master's Dissertation"
cp -r "$HOME/tex/templates/puc-rio" "$s/home/tex/templates/puc-rio"
cp -r "$HOME/tex/templates/puc-rio" "$s/ws/projects/Other"
rm -rf "$s/ws/projects/Master's Dissertation/pdf"
HOME="$s/home" "${CODE_BIN:-/snap/code/current/usr/share/code/code}" --no-sandbox --disable-gpu --disable-workspace-trust --skip-welcome \
  --user-data-dir="$s/data" --extensions-dir="$s/ext" \
  --extensionDevelopmentPath="$here" --extensionTestsPath="$here/test-vscode.js" "$s/ws" > "$s/log.txt" 2>&1
code=$?
grep -E "STEP|CHECK|OPEN|^(TypeError|AssertionError|Error)" "$s/log.txt"
echo "exit $code; scratch copy: $s/ws"
