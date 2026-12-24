import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function
from copy import deepcopy

from .modules import Block

__all__ = [
        "OptDNN_LADMM1",
        "optdnn_ladmm1",
        "optdnn_ladmm1ex",
]


# model optdnn_ladmm1, ADMM
class Module_optdnn_ladmm1(nn.Module):

    def __init__(self, block, d_in, d_hidden):
        super(Module_optdnn_ladmm1, self).__init__()
        self.block1 = block(d_in, d_hidden)
        self.block2 = block(d_in, d_hidden)

    def forward(self, x_list):
        lmbd = x_list[0]
        y = x_list[1]

        x0 = y - lmbd
        x = x0 + self.block1(x0)

        y0 = x + lmbd
        y = y0 + self.block2(y0)

        lmbd = lmbd + x - y

        return [lmbd, y]


class OptDNN_LADMM1(nn.Module):
    def __init__(self, block, block_num=15, num_classes=2, d_in=2, d_hidden=16, first_expansion=False):
        super(OptDNN_LADMM1, self).__init__()
        self.first_expansion = first_expansion
        if self.first_expansion:
            self.linear1 = nn.Linear(d_in, d_hidden)
            d_in = d_hidden
        layers = []
        for _ in range(block_num):
            layers.append(Module_optdnn_ladmm1(block, d_in, d_hidden))
        self.layers = nn.Sequential(*layers)

        if num_classes != d_in:
            self.fc = nn.Linear(d_in, num_classes)
        else:
            self.fc = None

    
    def _forward_impl(self, x, block_num=None):
        if self.first_expansion:
            x = self.linear1(x)
        x_list = [x, x]
        if block_num is None:
            x_list = self.layers(x_list)
        else:
            for i in range(block_num):
                x_list = self.layers[i](x_list)

        if self.fc is None:
            return x_list[1]
        else:
            return self.fc(x_list[1])


    def forward(self, x, block_num=None):
        return self._forward_impl(x, block_num)


def optdnn_ladmm1(**kwargs):
    return OptDNN_LADMM1(Block, **kwargs)


def optdnn_ladmm1ex(**kwargs):
    return OptDNN_LADMM1(Block, first_expansion=True, **kwargs)

