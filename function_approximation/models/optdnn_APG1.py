import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import Block

__all__ = [
        "OptDNN_APG1",
        "optdnn_apg1",
        "optdnn_apg1ex",
]


# model optdnn_apg1 APG1
# resnet-like hyper-parameters
class Module_optdnn_apg1(nn.Module):

    def __init__(self, block, d_in, d_hidden, block_num, h_list):
        super(Module_optdnn_apg1, self).__init__()
        self.block_num = block_num
        block_list = []
        for i in range(self.block_num):
            block_list.append(block(d_in, d_hidden))
        self.block_list = nn.ModuleList(block_list)

        # h learnable
        self.h = nn.Parameter(torch.tensor(h_list))

    def forward(self, x_list):
        x0_list = x_list[0] # list of previous components
        x1 = x_list[1]

        block_out = self.block_list[0](x0_list[0]) - self.h[0] * x0_list[0]
        for i in range(1, self.block_num):
            block_out += self.block_list[i](x0_list[i]) - self.h[i] * x0_list[i]

        x2 = x1 + block_out / 2.

        x0_list.append(x2)

        return [x0_list, x2]


class OptDNN_APG1(nn.Module):
    def __init__(self, block, block_num=15, num_classes=2, d_in=2, d_hidden=16, first_expansion=False):
        super(OptDNN_APG1, self).__init__()
        self.first_expansion = first_expansion
        if self.first_expansion:
            self.linear1 = nn.Linear(d_in, d_hidden)
            d_in = d_hidden
        layers = []
        thetak = 1.
        thetaknew = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
        theta = thetaknew * (1 - thetak) / thetak
        thetak = thetaknew
        h_list = []
        h_list.append(1 + theta)
        for b in range(block_num):
            layers.append(Module_optdnn_apg1(block, d_in, d_hidden, b+1, h_list))
            thetaknew = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
            theta = thetaknew * (1 - thetak) / thetak
            thetak = thetaknew
            h_list_new = []
            for j in range(b):
                h_list_new.append(theta * h_list[j])
            h_list_new.append(theta * (h_list[b] - 1))
            h_list_new.append(1 + theta)
            h_list = h_list_new

        self.layers = nn.Sequential(*layers)

        if num_classes != d_in:
            self.fc = nn.Linear(d_in, num_classes)
        else:
            self.fc = None


    def _forward_impl(self, x, block_num=None):
        if self.first_expansion:
            x = self.linear1(x)
        x_list = [[x], x]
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


def optdnn_apg1(**kwargs):
    return OptDNN_APG1(Block, **kwargs)


def optdnn_apg1ex(**kwargs):
    return OptDNN_APG1(Block, first_expansion=True, **kwargs)

