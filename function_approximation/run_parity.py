import argparse
import torch
import torch.nn as nn
import torch.optim as optim
import models as optdnn_model
from toy_datasets import make_data_parity, get_all_data_parity
import os
import numpy as np

_seed_ = 1
import random
random.seed(_seed_)

torch.manual_seed(_seed_)  # use torch.manual_seed() to seed the RNG for all devices (both CPU and CUDA)
torch.cuda.manual_seed_all(_seed_)
torch.backends.cudnn.deterministic = True
torch.backends.cudnn.benchmark = False

np.random.seed(_seed_)

parser = argparse.ArgumentParser(description='parity')
parser.add_argument('-model', type=str, default='optdnn_hb')
parser.add_argument('-epochs', type=int, default=3000)
parser.add_argument('-lr', type=float, default=0.001)
parser.add_argument('-n_bits', type=int, default=16)
parser.add_argument('-subset_bits', type=int, default=12)
parser.add_argument('-gpu-id', default='0', type=str,
                    help='id(s) for CUDA_VISIBLE_DEVICES')

args = parser.parse_args()
os.environ['CUDA_VISIBLE_DEVICES'] = args.gpu_id

if not os.path.isdir("results_parity"):
    os.mkdir("results_parity")


hidden = args.n_bits * 4
block_num = 15

net = optdnn_model.__dict__[args.model](block_num=block_num, num_classes=2, d_in=args.n_bits, d_hidden=hidden).cuda()

criterion = nn.CrossEntropyLoss()

n_epochs = args.epochs

optimizer = optim.AdamW(net.parameters(), lr=args.lr, weight_decay=2e-5)
lr_scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs)


###################################
# Training
###################################

if __name__ == "__main__":
    with open(f"results_parity/log_{args.model}.txt", 'w', encoding='utf-8') as log_txt:
        log_txt.write("loss:\n")
    subset = None
    for i in range(n_epochs):
        optimizer.zero_grad()
        x, y, subset = make_data_parity(2000, n_bits=args.n_bits, subset_bits=args.subset_bits, subset=subset)
        x = x.cuda()
        y = y.cuda()
        pred = net(x)
        loss = criterion(pred, y)
        loss.backward()
        optimizer.step()
        lr_scheduler.step()
        if i % 100 == 0:
            print("itr %s, loss = %.3f" % (i, loss.item()))
            print("- " * 20)
        with open(f"results_parity/log_{args.model}.txt", 'a', encoding='utf-8') as log_txt:
            log_txt.write(str(loss.item())+'\n')

    # test over all 2^n_bits inputs (in batches to avoid OOM)
    x_, y_ = get_all_data_parity(args.n_bits, args.subset_bits, subset)
    x_ = x_.cuda()
    y_ = y_.cuda()
    batch_size = 4096
    total_loss = 0.0
    correct = 0
    with torch.no_grad():
        for start in range(0, x_.size(0), batch_size):
            xb = x_[start:start + batch_size]
            yb = y_[start:start + batch_size]
            pred_ = net(xb)
            total_loss += criterion(pred_, yb).item() * xb.size(0)
            correct += (pred_.argmax(1) == yb).sum().item()
    loss_ = total_loss / x_.size(0)
    acc = correct / x_.size(0)
    print("loss = %.3f, acc = %.3f" % (loss_, acc))

