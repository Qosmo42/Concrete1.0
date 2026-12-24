import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import Block

__all__ = [
        "OptDNN_AGD1",
        "optdnn_agd1",
        "optdnn_agd1ex",
]


# model optdnn_agd1, AGD1
class Module_optdnn_agd1(nn.Module):

    def __init__(self, block, d_in, d_hidden, theta=1.):
        super(Module_optdnn_agd1, self).__init__()
        self.block = block(d_in, d_hidden)

        # theta learnable
        self.theta = nn.Parameter(torch.tensor(theta))

    def forward(self, x_list):
        x0 = x_list[0]
        x1 = x_list[1]

        y = x1 + self.theta * (x1 - x0)

        block_out = self.block(y)

        x2 = y + block_out

        return [x1, x2]


class OptDNN_AGD1(nn.Module):
    def __init__(self, block, block_num=15, num_classes=2, d_in=2, d_hidden=16, first_expansion=False):
        super(OptDNN_AGD1, self).__init__()
        self.first_expansion = first_expansion
        if self.first_expansion:
            self.linear1 = nn.Linear(d_in, d_hidden)
            d_in = d_hidden
        layers = []
        thetak = 1.
        for _ in range(block_num):
            thetaknew = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
            theta = thetaknew * (1. - thetak) / thetak
            layers.append(Module_optdnn_agd1(block, d_in, d_hidden, theta))
            thetak = thetaknew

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


def optdnn_agd1(**kwargs):
    return OptDNN_AGD1(Block, **kwargs)


def optdnn_agd1ex(**kwargs):
    return OptDNN_AGD1(Block, first_expansion=True, **kwargs)
