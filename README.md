# OptDNN: Designing Universally-Approximating Deep Neural Networks

Official experiment code for the paper:

> **Designing Universally-Approximating Deep Neural Networks: A First-Order Optimization Approach**
> Zhoutong Wu, Mingqing Xiao, Cong Fang, Zhouchen Lin
> IEEE Transactions on Pattern Analysis and Machine Intelligence (TPAMI), vol. 46, no. 9, pp. 6231–6245, 2024.
> DOI: [10.1109/TPAMI.2024.3380007](https://doi.org/10.1109/TPAMI.2024.3380007)

OptDNN is a unified framework that designs deep neural network architectures
from first-order optimization algorithms: the gradient terms in each iteration
of a convergent first-order algorithm are replaced by learnable modules `T`,
yielding (explicit or implicit) networks that inherit universal approximation
guarantees. This repository reproduces all experiments of Section V:

- **Section V-A**: nested ring separation (`function_approximation/`)
- **Section V-B**: parity function and Telgarsky function approximation (`function_approximation/`)
- **Section V-C**: CIFAR-10 / CIFAR-100 image classification, explicit and implicit models (`cifar/`)
- **Section V-C**: ImageNet-1K with OptDNN-APG2 integrated into ConvNeXt and ViT (`imagenet/`)

## Repository structure

```
.
├── function_approximation/        # Toy tasks: nested rings, parity, Telgarsky regression
│   ├── run_separation_nested_rings.py
│   ├── plot_separation_nested_rings.py
│   ├── run_parity.py
│   ├── run_telgarski.py
│   ├── plot_telgarski.py
│   ├── toy_datasets.py
│   └── models/                    # MLP-based OptDNNs for the toy tasks
├── cifar/                         # CIFAR-10 / CIFAR-100 classification
│   ├── train_cifar10.py           # supports both CIFAR-10 and CIFAR-100 (-dataset)
│   ├── models/                    # Conv-based explicit / implicit OptDNNs + PreActResNet baseline
│   └── utils/
├── imagenet/
│   ├── OptDNN-ConvNeXt/           # OptDNN-APG2 in ConvNeXt (hierarchical + isotropic)
│   ├── OptDNN-ViT/                # OptDNN-APG2 in ViT
│   └── README.md                  # ImageNet training commands
├── requirements.txt
└── README.md
```

## Networks and corresponding optimization algorithms

| Network | Underlying algorithm | Toy / `function_approximation` | CIFAR (explicit) | ImageNet |
|---|---|---|---|---|
| ResNet / PreActResNet | Gradient descent (baseline) | `resnet`, `resnetex` | `preactresnet_sw`, `preactresnet_dn` | — |
| OptDNN-HB | Heavy-ball | `optdnn_hb`, `optdnn_hbex` | `optdnn_hb_sw`, `optdnn_hb_dn` | — |
| OptDNN-AGD1 / AGD2 | Accelerated gradient descent | `optdnn_agd1(ex)`, `optdnn_agd2(ex)` | `optdnn_agd1_sw/dn`, `optdnn_agd2_sw/dn` | — |
| OptDNN-APG1 / APG2 / APG3 | Accelerated proximal gradient | `optdnn_apg1(ex)`, `optdnn_apg2(ex)`, `optdnn_apg3(ex)` | `optdnn_apg1/2/3_sw/dn` | `optdnn_apg2_convnext_tiny`, `optdnn_apg2_convnext_isotropic_small`, `optdnn_vit_small_patch16_224` |
| OptDNN-LADMM1 / LADMM2 | Linearized ADMM | `optdnn_ladmm1(ex)`, `optdnn_ladmm2(ex)` | `optdnn_ladmm1/2_sw/dn` | — |
| ImpOptDNN-PGD / FISTA / APG | Proximal gradient / FISTA / accelerated proximal gradient (implicit) | — | `impoptdnn_pgd/fista/apg_sw/dn` | — |

Notes:
- In `function_approximation`, the `*ex` variants add a linear input-expansion
  layer `d_in -> d_hidden` (used for the Telgarsky regression, where `d = 2`
  and `q = 128`); the parity and nested-ring experiments use the non-`ex`
  variants because `z` keeps the input dimension.
- In `cifar`, `*_sw` is the shallower-and-wider setting (similar to ResNet-18),
  `*_dn` the deeper-and-narrower setting (similar to ResNet-110). The implicit
  models (`impoptdnn_*`) follow the MDEQ / MonDEQ / MOptEqs comparison setting.
- `cifar/models/modules.py` also includes DenseNet-style building blocks
  (`BlockD`, `BottleneckD`) used in the framework; the corresponding full
  DenseNet-setting models of Table VII are not included in this release.

## Installation

```bash
pip install -r requirements.txt
```

The CIFAR and toy experiments require PyTorch with CUDA for `run_parity.py`,
`run_telgarski.py` and `cifar/train_cifar10.py` (the nested-ring experiment
runs on CPU). The ImageNet experiments have their own instructions in
`imagenet/README.md`.

## Experiment 1: Toy tasks (`function_approximation/`)

All commands are run from the `function_approximation/` directory. Results
are written to `results/` and `results_telgarski/`.

### Nested ring separation (Section V-A, Fig. 4)

4 nested rings in `R^2`, 2,000 points per ring per training batch and 500
test points per ring, depth 15, hidden dimension 16, ReLU, cross-entropy,
Adam, lr 1e-3, 1,500 iterations.

```bash
cd function_approximation
for m in resnet optdnn_hb optdnn_agd1 optdnn_agd2 optdnn_apg1 optdnn_apg2 optdnn_apg3 optdnn_ladmm1 optdnn_ladmm2; do
    python run_separation_nested_rings.py -model $m
done
python plot_separation_nested_rings.py
```

The plot script reads `results/` and writes per-layer scatter plots and GIF
animations to `figures/`.

### Parity function (Section V-B, Fig. 5(a))

`n_bits = 16`, a random subset of `subset_bits = 12` bits, all `2^16`
samples, hidden dimension 64, depth 15, cross-entropy, AdamW, lr 1e-3,
weight decay 2e-5, cosine annealing, 3,000 iterations, batch size 2,000.

```bash
cd function_approximation
for m in resnet optdnn_hb optdnn_agd1 optdnn_agd2 optdnn_apg1 optdnn_apg2 optdnn_apg3 optdnn_ladmm1 optdnn_ladmm2; do
    python run_parity.py -model $m
done
```

Training/test losses are logged to `results_parity/log_<model>.txt`.

### Telgarsky function regression (Section V-B, Fig. 5(b)-(d))

`d = 2`, `n = 4`, hidden dimension 128, depth 50, an input expansion
`2 -> 128` at the first layer and an output layer `128 -> 1` at the last,
MSE loss, AdamW, lr 1e-3, weight decay 0.02, cosine annealing, 50,000
iterations, batch size 50,000. Use the `*ex` variants.

```bash
cd function_approximation
for m in resnetex optdnn_hbex optdnn_agd1ex optdnn_agd2ex optdnn_apg1ex optdnn_apg2ex optdnn_apg3ex optdnn_ladmm1ex optdnn_ladmm2ex; do
    python run_telgarski.py -model $m
done
python plot_telgarski.py -model optdnn_hbex
```

`run_telgarski.py` evaluates on a 1000 x 1000 grid over `[0, 1]^2` and saves
the predictions and the grid to `results_telgarski/`.

## Experiment 2: CIFAR-10 / CIFAR-100 (`cifar/`)

Training details (Section V-C): SGD with 0.9 Nesterov momentum, weight decay
5e-4, 300 epochs, kaiming initialization for convolutions and Xavier for the
final fully connected layer, batch size 128, cosine annealing with initial
learning rate 0.1 and `T_max = 300`, fixed random seed 1, with random crop,
cutout and horizontal flip augmentation.

```bash
cd cifar
# shallower & wider setting (Table V)
python train_cifar10.py -dataset cifar10 -model optdnn_apg2_sw -cnf sw -data_dir ./data
python train_cifar10.py -dataset cifar100 -model optdnn_apg2_sw -cnf sw -data_dir ./data

# deeper & narrower setting (Table VI)
python train_cifar10.py -dataset cifar100 -model optdnn_apg2_dn -cnf dn -data_dir ./data

# implicit models (Table X)
python train_cifar10.py -dataset cifar100 -model impoptdnn_pgd_sw -cnf sw -data_dir ./data
```

- `-dataset` is `cifar10` or `cifar100`.
- `-model` accepts any name listed in the table above, e.g.
  `preactresnet_sw`, `optdnn_hb_sw`, `optdnn_agd1_dn`,
  `optdnn_apg2_sw`, `optdnn_ladmm2_dn`, `impoptdnn_fista_sw`, ...
- Optional flags: `-amp` (mixed precision), `-opt Adam`, `-epochs`,
  `-lr`, `-b`, `-j`, `-weight_decay`, `-resume`, `-out_dir`.
- Logs and checkpoints are saved under `<out_dir>/<model>_<cnf>_.../`;
  TensorBoard logs are written to `logs/` inside that directory.

## Experiment 3: ImageNet-1K (`imagenet/`)

See [`imagenet/README.md`](imagenet/README.md) for the commands and the
mapping to Table VIII and Table IX.

## Citation

```bibtex
@article{wu2024designing,
  title   = {Designing Universally-Approximating Deep Neural Networks: A First-Order Optimization Approach},
  author  = {Wu, Zhoutong and Xiao, Mingqing and Fang, Cong and Lin, Zhouchen},
  journal = {IEEE Transactions on Pattern Analysis and Machine Intelligence},
  volume  = {46},
  number  = {9},
  pages   = {6231--6245},
  year    = {2024},
  doi     = {10.1109/TPAMI.2024.3380007}
}
```

## Acknowledgements

The ImageNet code in `imagenet/OptDNN-ConvNeXt/` is modified from
[ConvNeXt](https://github.com/facebookresearch/ConvNeXt) (MIT License), and
`imagenet/OptDNN-ViT/` is modified from
[DeiT](https://github.com/facebookresearch/deit) (Apache 2.0 License); the
original license files are kept in each subdirectory. The implicit-model
solvers in `cifar/models/solvers.py` are adapted from the
[DEQ](https://github.com/locuslab/deq) repository.
