# ImageNet experiments (OptDNN-ConvNeXt and OptDNN-ViT)

This directory contains the ImageNet experiments of the paper
(Table VIII and Table IX). The two subdirectories are vendored from the
official ConvNeXt and DeiT repositories with OptDNN-APG2 models added.

| Subdirectory | Base repo | OptDNN model | File |
|---|---|---|---|
| `OptDNN-ConvNeXt/` | [ConvNeXt](https://github.com/facebookresearch/ConvNeXt) | `optdnn_apg2_convnext_tiny` | `models/optdnn_convnext.py` |
| `OptDNN-ConvNeXt/` | [ConvNeXt](https://github.com/facebookresearch/ConvNeXt) | `optdnn_apg2_convnext_isotropic_small` | `models/optdnn_convnext_isotropic.py` |
| `OptDNN-ViT/` | [DeiT](https://github.com/facebookresearch/deit) | `optdnn_vit_small_patch16_224` | `optdnn_models.py` |

## OptDNN-ConvNeXt (Table VIII, Table IX)

Install dependencies following `OptDNN-ConvNeXt/INSTALL.md`
(`torch>=1.8`, `timm==0.3.2`, `tensorboardX`, `six`, plus `wandb` if used).
Prepare ImageNet-1K as described in `OptDNN-ConvNeXt/TRAINING.md`.

Train `OptDNN-APG2` with the ConvNeXt-T recipe (Table VIII):

```bash
cd OptDNN-ConvNeXt
python -m torch.distributed.launch --nproc_per_node=8 main.py \
  --model optdnn_apg2_convnext_tiny --drop_path 0.1 \
  --batch_size 128 --lr 4e-3 --update_freq 4 \
  --model_ema true --model_ema_eval true \
  --data_path /path/to/imagenet-1k \
  --output_dir /path/to/save_results
```

Train `OptDNN-APG2` with the ConvNeXt-S isotropic recipe (Table IX):

```bash
cd OptDNN-ConvNeXt
python -m torch.distributed.launch --nproc_per_node=8 main.py \
  --model optdnn_apg2_convnext_isotropic_small --drop_path 0.1 \
  --batch_size 128 --lr 4e-3 --update_freq 4 \
  --layer_scale_init_value 0 \
  --warmup_epochs 50 --model_ema true --model_ema_eval true \
  --data_path /path/to/imagenet-1k \
  --output_dir /path/to/save_results
```

Baselines (`convnext_tiny`, `convnext_isotropic_small`) use the same commands
with `--model convnext_tiny` / `--model convnext_isotropic_small`. See
`OptDNN-ConvNeXt/TRAINING.md` for the full recipe list.

## OptDNN-ViT (Table IX)

```bash
cd OptDNN-ViT
pip install -r requirements.txt
python -m torch.distributed.launch --nproc_per_node=8 main.py \
  --model optdnn_vit_small_patch16_224 \
  --data_path /path/to/imagenet-1k \
  --output_dir /path/to/save_results
```

`OptDNN-ViT/main.py` keeps the upstream DeiT/ViT-S training options (see
`OptDNN-ViT/README*.md` for the meaning of the flags), so the default
`--epochs 300` / `--lr 5e-4` setting matches ViT-S training in the paper's
comparison. The `README_*.md` files other than this one are the original DeiT
documentation kept for reference.
