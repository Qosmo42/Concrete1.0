import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import Block

__all__ = [
        "OptDNN_HB",
        "optdnn_hb",
        "optdnn_hbex",
]


# model optdnn_hb, heavy ball
class Module_optdnn_hb(nn.Module):

    def __init__(self, block, d_in, d_hidden):
        super(Module_optdnn_hb, self).__init__()
        self.block = block(d_in, d_hidden)

        # beta learnable
        #self.beta = nn.Parameter(torch.tensor(1.))
        self.beta = nn.Parameter(torch.tensor(1./3))
        #self.beta = 1. / 3

    def forward(self, x_list):
        x0 = x_list[0]
        x1 = x_list[1]

        block_out = self.block(x1)

        x2 = x1 + block_out + self.beta * (x1 - x0)

        return [x1, x2]


class OptDNN_HB(nn.Module):
    def __init__(self, block, block_num=15, num_classes=2, d_in=2, d_hidden=16, first_expansion=False):
        super(OptDNN_HB, self).__init__()
        self.first_expansion = first_expansion
        if self.first_expansion:
            self.linear1 = nn.Linear(d_in, d_hidden)
            d_in = d_hidden
        layers = []
        for _ in range(block_num):
            layers.append(Module_optdnn_hb(block, d_in, d_hidden))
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


def optdnn_hb(**kwargs):
    return OptDNN_HB(Block, **kwargs)


def optdnn_hbex(**kwargs):
    return OptDNN_HB(Block, first_expansion=True, **kwargs)
