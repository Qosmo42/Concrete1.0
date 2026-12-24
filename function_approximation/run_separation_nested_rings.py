import argparse
import torch
import torch.nn as nn
import torch.optim as optim
import models as optdnn_model
from toy_datasets import make_data
import os
import numpy as np

torch.manual_seed(1)

parser = argparse.ArgumentParser(description='nested ring')
parser.add_argument('-model', type=str, default='optdnn_hb')
parser.add_argument('-epochs', type=int, default=1500)
parser.add_argument('-lr', type=float, default=0.001)

args = parser.parse_args()

if not os.path.isdir("results"):
    os.mkdir("results")

hidden = 16
block_num = 15

net = optdnn_model.__dict__[args.model](block_num=block_num, num_classes=2, d_in=2, d_hidden=hidden)

criterion = nn.CrossEntropyLoss()

n_epochs = args.epochs
lr_list = np.ones(n_epochs) * args.lr

optimizer = optim.Adam(net.parameters(), lr=lr_list[0])


###################################
# Training
###################################

if __name__ == "__main__":
    with open(f"results/log_{args.model}.txt", 'w', encoding='utf-8') as log_txt:
        log_txt.write("loss:\n")
    for i in range(n_epochs):
        for param_group in optimizer.param_groups:
            param_group["lr"] = lr_list[i]
        optimizer.zero_grad()
        x, y = make_data(2000, n_r=4)
        pred = net(x)
        loss = criterion(pred, y)
        loss.backward()
        optimizer.step()
        if i % 100 == 0:
            print("itr %s, loss = %.3f" % (i, loss.item()))
            print("- " * 20)
        with open(f"results/log_{args.model}.txt", 'a', encoding='utf-8') as log_txt:
            log_txt.write(str(loss.item())+'\n')

    # Save the output of intermediate layers for visualization
    x_, y_ = make_data(500, n_r=4)

    for i in range(block_num + 1):
        with torch.no_grad():
            pred_ = net(x_, block_num=i)
        torch.save(pred_.cpu(), "results/{model}_{layer}.pt".format(model=args.model, layer=i))

    torch.save(y_.cpu(), "results/labels_{model}.pt".format(model=args.model))
