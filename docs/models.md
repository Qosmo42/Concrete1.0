# Muse Glimmer 1.5 EXL3 checkpoints

Choose **one target** and, for speculative decoding, **one assistant**. This guide links to Hugging Face. This repository contains no model weights. Review each model card and its terms before downloading.

The target is [Meta's Muse Glimmer 1.5 30B](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B). The OpenUncensored quants use the [OpenUncensored derivative](https://huggingface.co/OpenUncensored/Muse-Glimmer-1.5-30B-Uncensored). The stock quants below are published by other community members.

## OpenUncensored and stock targets

H6/V6 means a 6-bit language head and 6-bit vision tower. Each target listed here reports EXL3, H6/V6 and a processor configuration. The table gives approximate **download size of the safetensor shards** in decimal GB. GPU memory also depends on offload, KV, context, drafting and temporary buffers.

| Text precision | OpenUncensored by snirjhar-colab | Stock by Honkware | Weights per target |
|---|---|---|---:|
| 2.5 bpw | [OpenUncensored 2.5](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-2.5bpw-H6-V6) | [Stock 2.5](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-2.5bpw) | 13.03 GB |
| 3.0 bpw | [OpenUncensored 3.0](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-3.0bpw-H6-V6) | [Stock 3.0](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-3.0bpw) | 14.60 GB |
| 3.5 bpw | [OpenUncensored 3.5](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-3.5bpw-H6-V6) | [Stock 3.5](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-3.5bpw) | 16.17 GB |
| 4.0 bpw | [OpenUncensored 4.0](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-4.0bpw-H6-V6) | [Stock 4.0](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-4.0bpw) | 17.75 GB |
| 4.5 bpw | [OpenUncensored 4.5](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-4.5bpw-H6-V6) | [Stock 4.5](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-4.5bpw) | 19.32 GB |

**More stock options**

| Publisher | EXL3 targets |
|---|---|
| aktor-lab | [3.0 bpw](https://huggingface.co/aktor-lab/Muse-Glimmer-1.5-30B-EXL3-3.0bpw) (14.69 GB) · [3.5 bpw](https://huggingface.co/aktor-lab/Muse-Glimmer-1.5-30B-EXL3-3.5bpw) (16.26 GB) · [4.0 bpw](https://huggingface.co/aktor-lab/Muse-Glimmer-1.5-30B-EXL3-4.0bpw) (17.83 GB) |
| Honkware | [5.0 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-5.0bpw) (20.89 GB) · [6.0 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-6.0bpw) (24.04 GB) |
| SharkQuant | [5.0 bpw](https://huggingface.co/SharkQuant/Muse-Glimmer-1.5-30B-EXL3-5.0bpw) (20.89 GB) |

## DFlash2 assistants

Both are quants of [Meta's Glimmer 1.5 assistant](https://huggingface.co/meta-models/Muse-Glimmer-1.5-30B-assistant) with a 16-token block. The server accepts up to 15 proposals per round.

- [aktor-lab 4.0 bpw mixed](https://huggingface.co/aktor-lab/Muse-Glimmer-1.5-30B-assistant-EXL3-4.0bpw-mixed) (1.71 GB) was used for the Windows integration tests.
- [Honkware 3.0 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-assistant-exl3-3.0bpw) (1.39 GB) is a smaller option. Its metadata was checked, but its acceptance rate has not been measured here.

## Pick a starting point

- **16 GiB** — The [measured configuration](results.md) pairs [OpenUncensored 3.0 bpw](https://huggingface.co/snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-3.0bpw-H6-V6) with aktor-lab's mixed 4.0 bpw assistant. For stock weights at the same text precision, see [Honkware 3.0 bpw](https://huggingface.co/Honkware/Muse-Glimmer-1.5-30B-exl3-3.0bpw).
- **12 GiB** — Try a 2.5 bpw target with `--profile compact --draft 0` first. Fit is unverified. Adding a draft model also allocates a draft cache.
- **Larger targets** — Check available VRAM before choosing a higher bitrate. Inclusion here indicates a metadata check, not a full generation test for every revision.

## Download with the Hugging Face CLI

Run these commands from the project root with the build environment activated. Choose one target command. The examples pin the revisions inspected for this guide. Keep different checkpoints in separate directories.

### OpenUncensored

```text
hf download snirjhar-colab/Muse-Glimmer-1.5-30B-OpenUncensored-EXL3-3.0bpw-H6-V6 --revision 96f636317757fd0e965ff09d027a19e425a6f733 --local-dir models/openuncensored
```

### Stock

```text
hf download Honkware/Muse-Glimmer-1.5-30B-exl3-3.0bpw --revision ab2610e8553211207256fc22ae30fffcf078424b --local-dir models/stock
```

### Optional assistant

```text
hf download aktor-lab/Muse-Glimmer-1.5-30B-assistant-EXL3-4.0bpw-mixed --revision 8412b274ab5db8d7e8ef2603a87ad240fed26adb --local-dir drafts/assistant
```

Pass the chosen directory as `-m models/openuncensored` or `-m models/stock`, then add `--draft-model drafts/assistant` or `--draft 0`. Use `--check` before starting the server. See [usage](usage.md) for Windows and Linux commands.
