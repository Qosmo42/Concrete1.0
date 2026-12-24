import argparse
import matplotlib.pyplot as plt
import torch
import imageio.v2 as imageio
import os


parser = argparse.ArgumentParser(description='telgarski')
parser.add_argument('-model', type=str, default='optdnn_hbex')

args = parser.parse_args()

if not os.path.isdir("results_telgarski"):
    os.mkdir("results_telgarski")


pred = torch.load(f"results_telgarski/{args.model}.pt")

##############################################
# Plot the results
##############################################

grid_path = "results_telgarski/grid.pt"
if os.path.exists(grid_path):
    grid = torch.load(grid_path)
else:
    x = torch.arange(0, 1, 0.001)
    xx, yy = torch.meshgrid(x, x, indexing='ij')
    grid = torch.stack([xx, yy], dim=2).reshape(-1, 2)

fig = plt.figure(figsize=(10, 10))
ax = fig.add_subplot(111, projection='3d')
#ax.plot_surface(xx.numpy(), yy.numpy(), pred.reshape(1000, 1000).numpy())
stride = max(1, pred.size(0) // 50000)
ax.scatter(grid[::stride, 0], grid[::stride, 1], pred[::stride].reshape(-1), s=1)
plt.savefig("results_telgarski/fignew_{model}.png".format(model=args.model), dpi=600)
