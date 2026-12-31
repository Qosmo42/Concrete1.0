#!/bin/sh
# Run from the repository root. The checked-in modules let players skip this step.
set -eu
zig="${ZIG:-zig}"
if [ "$#" -eq 0 ]; then
  set -- blocks cast crisps nectar pleat shuttle skin tint
fi
for name in "$@"; do
  case "$name" in
    blocks|cast|crisps|nectar|pleat|shuttle|skin|tint|steel-hot) ;;
    *) echo "Unknown module $name" >&2; exit 1 ;;
  esac
  "$zig" c++ -target wasm32-freestanding -std=c++17 -fno-exceptions -fno-rtti -nostdlib -nostdlib++ -O3 -msimd128 -fvisibility=hidden -ffp-contract=off -Wl,--no-entry -Wl,--export-dynamic -Wl,--export-memory -Wl,--strip-all -Wl,-z,stack-size=1048576 -Wall -Wextra "orbit/geometry/$name.cpp" -o "orbit/geometry/$name.wasm"
  chmod 644 "orbit/geometry/$name.wasm"
  node -e "const m=new WebAssembly.Module(require('fs').readFileSync('orbit/geometry/$name.wasm')); if(WebAssembly.Module.imports(m).length) throw Error('Unresolved imports'); console.log(WebAssembly.Module.exports(m).map(x=>x.name))"
done
