import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import Block

__all__ = [
        "ResNet",
        "resnet",
        "resnetex",
]


# resnet, GD
class Module_resnet(nn.Module):

    def __init__(self, block, d_in, d_hidden):
        super(Module_resnet, self).__init__()
        self.block = block(d_in, d_hidden)

    def forward(self, x):
        block_out = self.block(x)

        return x + block_out


class ResNet(nn.Module):
    def __init__(self, block, block_num=15, num_classes=2, d_in=2, d_hidden=16, first_expansion=False):
        super(ResNet, self).__init__()
        self.first_expansion = first_expansion
        if self.first_expansion:
            self.linear1 = nn.Linear(d_in, d_hidden)
            d_in = d_hidden
        layers = []
        for _ in range(block_num):
            layers.append(Module_resnet(block, d_in, d_hidden))
        self.layers = nn.Sequential(*layers)

        if num_classes != d_in:
            self.fc = nn.Linear(d_in, num_classes)
        else:
            self.fc = None

    
    def _forward_impl(self, x, block_num=None):
        if self.first_expansion:
            x = self.linear1(x)
        if block_num is None:
            x = self.layers(x)
        else:
            for i in range(block_num):
                x = self.layers[i](x)

        if self.fc is None:
            return x
        else:
            return self.fc(x)


    def forward(self, x, block_num=None):
        return self._forward_impl(x, block_num)


def resnet(**kwargs):
    return ResNet(Block, **kwargs)


def resnetex(**kwargs):
    return ResNet(Block, first_expansion=True, **kwargs)

