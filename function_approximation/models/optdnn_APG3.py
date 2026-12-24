import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import Block

__all__ = [
        "OptDNN_APG3",
        "optdnn_apg3",
        "optdnn_apg3ex",
]


# model optdnn_apg3 APG
# resnet-like hyper-parameters
class Module_optdnn_apg3(nn.Module):

    def __init__(self, block, d_in, d_hidden, block_num, theta_list, theta1=1., theta2=1., theta3=1.):
        super(Module_optdnn_apg3, self).__init__()
        self.block_num = block_num
        block_list = []
        for i in range(self.block_num):
            block_list.append(block(d_in, d_hidden))
        self.block_list = nn.ModuleList(block_list)

        # theta learnable
        self.theta1 = nn.Parameter(torch.tensor(theta1))
        self.theta2 = nn.Parameter(torch.tensor(theta2))
        self.theta3 = nn.Parameter(torch.tensor(theta3))

        self.theta = nn.Parameter(torch.tensor(theta_list))

    def forward(self, x_list):
        y_list = x_list[0] # list of previous components
        x0 = x_list[1]
        x = x_list[2]

        z = self.theta1 * x0 + self.block_list[0](y_list[0]) - self.theta[0] * y_list[0]
        for i in range(1, self.block_num):
            z += self.block_list[i](y_list[i]) - self.theta[i] * y_list[i]

        x = self.theta2 * z + (1 - self.theta2) * x

        y_ = self.theta3 * z + (1 - self.theta3) * x
        y_list.append(y_)

        return [y_list, x0, x]


class OptDNN_APG3(nn.Module):
    def __init__(self, block, block_num=15, num_classes=2, d_in=2, d_hidden=16, first_expansion=False):
        super(OptDNN_APG3, self).__init__()
        self.first_expansion = first_expansion
        if self.first_expansion:
            self.linear1 = nn.Linear(d_in, d_hidden)
            d_in = d_hidden
        layers = []
        thetak = 1.
        thetaksum = 1.
        theta_list = [1. / thetak]
        theta1 = 1. / (1 + thetaksum)
        theta2 = thetak
        theta3 = thetak
        theta_list_ = [x / (1. + thetaksum) for x in theta_list]
        for b in range(block_num):
            layers.append(Module_optdnn_apg3(block, d_in, d_hidden, b+1, theta_list_, theta1, theta2, theta3))
            thetak = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
            thetaksum += thetak
            theta_list.append(1. / thetak)
            theta1 = 1. / (1 + thetaksum)
            theta2 = thetak
            theta3 = thetak
            theta_list_ = [x / (1. + thetaksum) for x in theta_list]

        self.layers = nn.Sequential(*layers)

        if num_classes != d_in:
            self.fc = nn.Linear(d_in, num_classes)
        else:
            self.fc = None

    
    def _forward_impl(self, x, block_num=None):
        if self.first_expansion:
            x = self.linear1(x)
        x_list = [[x], x, x]
        if block_num is None:
            x_list = self.layers(x_list)
        else:
            for i in range(block_num):
                x_list = self.layers[i](x_list)

        if self.fc is None:
            return x_list[2]
        else:
            return self.fc(x_list[2])


    def forward(self, x, block_num=None):
        return self._forward_impl(x, block_num)


def optdnn_apg3(**kwargs):
    return OptDNN_APG3(Block, **kwargs)


def optdnn_apg3ex(**kwargs):
    return OptDNN_APG3(Block, first_expansion=True, **kwargs)

