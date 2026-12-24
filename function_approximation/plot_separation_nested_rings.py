import argparse
import matplotlib.pyplot as plt
import torch
import imageio.v2 as imageio
import os
import matplotlib.colors as colors


parser = argparse.ArgumentParser(description='nested ring')
parser.add_argument('-model', type=str, default=None,
                    help='ignored; kept for backward compatibility')

args = parser.parse_args()

if not os.path.isdir("figures"):
    os.makedirs("figures", exist_ok=True)


block_num = 15
models = ['resnet', 'optdnn_hb', 'optdnn_agd1', 'optdnn_agd2', 'optdnn_apg1',
          'optdnn_apg2', 'optdnn_apg3', 'optdnn_ladmm1', 'optdnn_ladmm2']

cmap = colors.ListedColormap(['blue', 'red'])

for model in models:
    y_ = torch.load(f"results/labels_{model}.pt")

    for i in range(block_num + 1):
        pred_ = torch.load("results/{model}_{layer}.pt".format(model=model, layer=i))
        plt.figure(figsize=(10, 10))
        plt.scatter(pred_[:, 0], pred_[:, 1], c=y_, s=10, cmap=cmap)
        plt.axis("off")
        plt.savefig("figures/{model}_{layer}.png".format(model=model, layer=i), format='png')
        plt.close("all")

    images = []
    for i in range(block_num + 1):
        images.append(imageio.imread("figures/{model}_{layer}.png".format(model=model, layer=i)))

    imageio.mimsave(f"figures/animation_separation_{model}.gif", images)
