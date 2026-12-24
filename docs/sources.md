# Source provenance

The machine-readable pins, upstream archive hashes, post-patch file hashes and HTTP source hashes are in [sources.json](../sources.json).

| Component | Pinned source | Local changes |
|---|---|---|
| ExLlamaV3 | [dev-gvs branch snapshot](https://github.com/dev-gvs/exllamav3/tree/7304fe3df2c7d61881d5774115d79545abb439ce) based on Turboderp's 1.7.5 | [Five source changes](../patches/src.patch) covering DFlash2, video pairing, pooling, pointer construction and CUDA compilation |
| ExLlamaV3 release | [Official 1.7.5 wheels](https://github.com/turboderp-org/exllamav3/releases/tag/v1.7.5) | [Glimmer video patch](../patches/release.patch). The pinned release binary and its own Python package stay paired. |
| TabbyAPI | [theroyallab](https://github.com/theroyallab/tabbyAPI/tree/d6c644d4db3b53fee10506fa2912d9f2629e9b77) | [API, template, tool and listener changes](../patches/tabby.patch) and [video support](../overlay/tabby) |
| cpp-httplib | [yhirose's HTTP implementation via llama.cpp](https://github.com/ggml-org/llama.cpp/tree/18e1bd7e513971330432b4d0f5b217cf5237dbc1/vendor/cpp-httplib) | Compiled directly into the HTTP adapter |

The project uses its own native host and dispatch code. The C++ modules still use the Python, PyTorch and EXL3 runtimes. FFmpeg is an external program provided by the operator.

Upstream license texts are included for [ExLlamaV3](../licenses/ExLlamaV3.txt), [TabbyAPI](../licenses/TabbyAPI.txt) and [cpp-httplib](../licenses/cpp-httplib.txt). TabbyAPI includes the GNU AGPL version 3. Original project work is licensed under [AGPL-3.0-only](../LICENSE). The upstream MIT notices for ExLlamaV3 and cpp-httplib are preserved. The project modifies TabbyAPI through a patch and new overlay files. The respective upstream terms continue to apply to their code.

## Modification notice

The glimmer-exl3-cpp contributors prepared the changes in this distribution on 2026-12-20. TabbyAPI changes add video request parsing and processing, native HTTP dispatch, context checks and typed tool argument handling. EXL3 changes add temporal patch handling and video pooling. The source backend also adjusts DFlash2, projection pointers and CUDA diagnostics. For exact differences, see the patches above.

## Model credits

See [the checkpoint directory](models.md) for the original Meta model and assistant, OpenUncensored derivative, and EXL3 quants by snirjhar-colab, Honkware, aktor-lab and SharkQuant. Model terms are separate from the code license. The source preparer downloads no weights.
