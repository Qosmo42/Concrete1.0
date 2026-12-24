import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import Block

__all__ = [
        "OptDNN_APG2",
        "optdnn_apg2",
        "optdnn_apg2ex",
]


# model optdnn_apg2, APG
class Module_optdnn_apg2(nn.Module):

    def __init__(self, block, d_in, d_hidden, theta1=1., theta2=1.):
        super(Module_optdnn_apg2, self).__init__()
        self.block = block(d_in, d_hidden)

        # theta learnable
        self.theta1 = nn.Parameter(torch.tensor(theta1))
        self.theta2 = nn.Parameter(torch.tensor(theta2))
        self.theta3 = nn.Parameter(torch.tensor(1 - theta1))

    def forward(self, x_list):
        x = x_list[0]
        z = x_list[1]
        
        y = self.theta1 * z + (1 - self.theta1) * x

        block_out = self.block(y)

        z = self.theta2 * y + (1 - self.theta2) * x + block_out

        x = self.theta3 * x + (1 - self.theta3) * z

        return [x, z]


class OptDNN_APG2(nn.Module):
    def __init__(self, block, block_num=15, num_classes=2, d_in=2, d_hidden=16, first_expansion=False):
        super(OptDNN_APG2, self).__init__()
        self.first_expansion = first_expansion
        if self.first_expansion:
            self.linear1 = nn.Linear(d_in, d_hidden)
            d_in = d_hidden
        layers = []
        thetak = 1.
        for _ in range(block_num):
            theta1 = thetak
            theta2 = 2. / (1 + thetak)
            layers.append(Module_optdnn_apg2(block, d_in, d_hidden, theta1, theta2))
            thetak = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.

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


def optdnn_apg2(**kwargs):
    return OptDNN_APG2(Block, **kwargs)


def optdnn_apg2ex(**kwargs):
    return OptDNN_APG2(Block, first_expansion=True, **kwargs)

