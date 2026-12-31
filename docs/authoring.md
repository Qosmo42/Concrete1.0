# Recreate the stacked coins

The web game reads compact, time-indexed arrays. Solving the stack and synthesizing the sound are separate jobs. This example rebuilds both the single column (`coins-52`) and the two columns (`coins-36`) from the source models. Run commands from the repository root.

## 1. Bake the two strokes

Install the Node dependencies with `npm ci`. The following commands use a POSIX shell and the Python 3.11 environment tested for this example.

```sh
python3.11 -m venv .venv
. .venv/bin/activate
python -m pip install -r docs/requirements-coins.txt
export OPENBLAS_NUM_THREADS=1 VECLIB_MAXIMUM_THREADS=1
python orbit/tools/coins.py
SLOW=1.5,2.5,4 python orbit/acoustics/mint.py
```

[coins.py](../orbit/tools/coins.py) computes column travel, lateral slip, elastic strain, plastic flow and force. It writes its intermediate records below `proof/orbit/coins/`. The scene archives go to `proof/orbit/build/takes/`. The results include each coin's position, height and radius over time.

[mint.py](../orbit/acoustics/mint.py) uses those tracks to excite the coupled stack and supports. [field.py](../orbit/acoustics/field.py) mixes the directional material sound and hydraulic drive. The optional `SLOW` setting renders extra time scales for the slow-playback mixer. The scene, `snd-` and `rates-` files share a setup key. The separate mix previews land in `proof/orbit/mix/`.

## 2. Try a change

Adjust the stack parameters in [coins.py](../orbit/tools/coins.py), or change the damping, contact sounds or mix in [mint.py](../orbit/acoustics/mint.py). Rerun the two jobs. The next commands install your three local packets into the development game. They update the tracked `assets/manifest.json` and write new content-addressed chunks in `assets/data/`. Use a branch to keep experiments separate.

```sh
for key in coins-52 snd-coins-52 rates-coins-52; do
  node tools/packet.mjs install "proof/orbit/build/takes/$key.js"
done
npm test
npm run dev
```

Visit [the single stack](http://127.0.0.1:4173/?item=coins&take=52). Substitute `36` for `52` to install or open the other setup. Keep the sound and motion clocks aligned when changing stroke duration. If you distribute a modified setup, include its new chunks and manifest together.

## 3. Inspect the data

```sh
node tools/packet.mjs inspect can-52
node tools/packet.mjs extract can-52
```

Extraction writes `.cache/extracted/can-52.raw`. The [manifest](../assets/manifest.json) lists chunk order, sizes, hashes and any reversible transform. After concatenating chunks, the loader decompresses gzip and reverses the optional [codec](../orbit/src/codecs.js). These steps preserve the shipped arrays. The solver itself can quantize coordinates when baking a scene.

Each scene packet starts with a little-endian 32-bit JSON byte length, then UTF-8 metadata and a table directory. Data begins at the next four-byte boundary. Table offsets are relative to that boundary. For a delta-coded table, add the previous row at the recorded stride before applying any scale. Clock rows hold seconds, die gap in millimetres, force in newtons and work in joules. The studio packet instead decodes to JSON holding the environment and texture maps.

## Native code and other materials

The player bundles eight WebAssembly modules. Rebuild them with Zig 0.14.1 using `npm run wasm`. Set `ZIG` to the compiler path if necessary. A ninth module handles heat transfer in the forge. To rebuild it, run `sh orbit/geometry/make.sh steel-hot`. Both forge archives embed this module, so changes take effect when those scenes are repacked. See the [engine guide](../ENGINE.md) for the module list.

The [material jobs](../orbit/tools), [C++ models](../solver) and [audio models](../orbit/acoustics) are optional. Several jobs use Clang, Apple Accelerate, additional Python packages or precomputed contacts. The coin requirements only cover this walkthrough. There is no single command to regenerate every original bake from scratch. The verified data in the release supports all setups without running these jobs.

Run the offline jobs only on your own trusted intermediate files. Some of the research tools read Python pickle caches or compile local C++ code. The browser and normal npm build never load those caches.
