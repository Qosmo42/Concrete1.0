import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import Block

__all__ = [
        "OptDNN_AGD2",
        "optdnn_agd2",
        "optdnn_agd2ex",
]


# model optdnn_agd2 AGD2
# resnet-like hyper-parameters
class Module_optdnn_agd2(nn.Module):

    def __init__(self, block, d_in, d_hidden, block_num):
        super(Module_optdnn_agd2, self).__init__()
        # in experiments we set inplanes_origin == planes so that inplanes = k * planes
        self.block_num = block_num
        block_list = []
        for i in range(self.block_num):
            block_list.append(block(d_in, d_hidden))
        self.block_list = nn.ModuleList(block_list)

    def forward(self, x_list):
        x0_list = x_list[0] # list of previous components
        x1 = x_list[1]

        block_out = self.block_list[0](x0_list[0])
        for i in range(1, self.block_num):
            block_out += self.block_list[i](x0_list[i])

        x2 = x1 + block_out

        x0_list.append(x2)

        return [x0_list, x2]


class OptDNN_AGD2(nn.Module):
    def __init__(self, block, block_num=15, num_classes=2, d_in=2, d_hidden=16, first_expansion=False):
        super(OptDNN_AGD2, self).__init__()
        self.first_expansion = first_expansion
        if self.first_expansion:
            self.linear1 = nn.Linear(d_in, d_hidden)
            d_in = d_hidden
        layers = []
        for b in range(block_num):
            layers.append(Module_optdnn_agd2(block, d_in, d_hidden, b+1))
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


def optdnn_agd2(**kwargs):
    return OptDNN_AGD2(Block, **kwargs)


def optdnn_agd2ex(**kwargs):
    return OptDNN_AGD2(Block, first_expansion=True, **kwargs)

