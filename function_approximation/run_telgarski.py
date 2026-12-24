import argparse
import torch
import torch.nn as nn
import torch.optim as optim
import models as optdnn_model
from toy_datasets import make_data_telgarski
import os
import numpy as np
import matplotlib.pyplot as plt

_seed_ = 1
import random
random.seed(_seed_)

torch.manual_seed(_seed_)  # use torch.manual_seed() to seed the RNG for all devices (both CPU and CUDA)
torch.cuda.manual_seed_all(_seed_)
torch.backends.cudnn.deterministic = True
torch.backends.cudnn.benchmark = False

np.random.seed(_seed_)

parser = argparse.ArgumentParser(description='telgarski')
parser.add_argument('-model', type=str, default='optdnn_hbex')
parser.add_argument('-block_num', type=int, default=50)
parser.add_argument('-hidden', type=int, default=128)
parser.add_argument('-epochs', type=int, default=50000)
parser.add_argument('-batch_size', type=int, default=50000)
parser.add_argument('-lr', type=float, default=0.001)
parser.add_argument('-n', type=int, default=4)
parser.add_argument('-d', type=int, default=2)
parser.add_argument('-gpu-id', default='0', type=str,
                    help='id(s) for CUDA_VISIBLE_DEVICES')

args = parser.parse_args()
os.environ['CUDA_VISIBLE_DEVICES'] = args.gpu_id

if not os.path.isdir("results_telgarski"):
    os.mkdir("results_telgarski")


net = optdnn_model.__dict__[args.model](block_num=args.block_num, num_classes=1, d_in=args.d, d_hidden=args.hidden).cuda()

criterion = nn.MSELoss()

n_epochs = args.epochs

optimizer = optim.AdamW(net.parameters(), lr=args.lr, weight_decay=0.02)
lr_scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs)


###################################
# Training
###################################

if __name__ == "__main__":
    with open(f"results_telgarski/log_{args.model}.txt", 'w', encoding='utf-8') as log_txt:
        log_txt.write("loss:\n")
    for i in range(n_epochs):
        optimizer.zero_grad()
        x, y, = make_data_telgarski(args.batch_size, n=args.n, d=args.d)
        x = x.cuda()
        y = y.cuda()
        pred = net(x)
        loss = criterion(pred, y)
        loss.backward()
        optimizer.step()
        lr_scheduler.step()
        if i % 100 == 0:
            print("itr %s, loss = %.4f" % (i, loss.item()))
            print("- " * 20)
        with open(f"results_telgarski/log_{args.model}.txt", 'a', encoding='utf-8') as log_txt:
            log_txt.write(str(loss.item())+'\n')

    # test on a 1000 x 1000 grid over [0, 1]^2
    x = torch.arange(0, 1, 0.001)
    xx, yy = torch.meshgrid(x, x, indexing='ij')
    grid = torch.stack([xx, yy], dim=2).reshape(-1, 2).cuda()
    target = (torch.remainder(torch.floor(grid[:, 0] * (2**args.n)), 2) == 0).float().unsqueeze(1)
    target[target==0] = -1
    batch_size = 50000
    preds = []
    with torch.no_grad():
        for start in range(0, grid.size(0), batch_size):
            preds.append(net(grid[start:start + batch_size]).cpu())
    pred = torch.cat(preds, dim=0)
    loss = criterion(pred.cuda(), target)
    print("test loss = %.8f" % loss.item())
    grid = grid.cpu()
    torch.save(pred, "results_telgarski/{model}.pt".format(model=args.model))
    torch.save(grid, "results_telgarski/grid.pt")

    fig = plt.figure(figsize=(10, 10))
    ax = fig.add_subplot(111, projection='3d')
    stride = max(1, pred.size(0) // 50000)
    ax.scatter(grid[::stride, 0], grid[::stride, 1], pred[::stride].reshape(-1), s=1)
    plt.savefig("results_telgarski/fig_{model}.png".format(model=args.model), dpi=600)
