import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import *

__all__ = [
        "OptDNN_AGD1",
        "optdnn_agd1_sw",
        "optdnn_agd1_dn",
]


# model optdnn_agd1, AGD1
class Module_optdnn_agd1(nn.Module):

    def __init__(self, block, inplanes, planes, stride=1, groups=1, 
                 base_width=64, dilation=1, norm_layer=None, theta=1.):
        super(Module_optdnn_agd1, self).__init__()
        self.block = block(inplanes, planes, stride, groups, base_width,
                           dilation, norm_layer)
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d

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
    def __init__(self, block, layers, nf=16, num_classes=10, groups=1, width_per_group=64, 
                 replace_stride_with_dilation=None, norm_layer=None):
        super(OptDNN_AGD1, self).__init__()
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d
        self._norm_layer = norm_layer

        self.inplanes = nf
        self.dilation = 1
        if replace_stride_with_dilation is None:
            replace_stride_with_dilation = [False, False, False]
        if len(replace_stride_with_dilation) != 3:
            raise ValueError("replace_stride_with_dilation should be None "
                             "or a 3-element tuple, got {}".format(replace_stride_with_dilation))
        self.groups = groups
        self.base_width = width_per_group

        self.conv1 = nn.Conv2d(3, self.inplanes, kernel_size=3, stride=1, padding=1, bias=False)

        thetak = 1.
        self.layer1, thetak = self._make_layer(block, self.inplanes, layers[0], thetak=thetak)
        self.spatial_transform1 = SpatialTransform(self.inplanes)
        self.inplanes *= 4
        self.layer2, thetak = self._make_layer(block, self.inplanes, layers[1], thetak=thetak)
        if len(layers) > 2:
            self.spatial_transform2 = SpatialTransform(self.inplanes)
            self.inplanes *= 4
            self.layer3, thetak = self._make_layer(block, self.inplanes, layers[2], thetak=thetak)
        else:
            self.layer3 = None
        self.bn = norm_layer(self.inplanes * block.expansion)
        self.relu = nn.ReLU(inplace=True)
        self.avgpool = nn.AdaptiveAvgPool2d((1, 1))
        self.fc = nn.Linear(self.inplanes * block.expansion, num_classes)

        for m in self.modules():
            if isinstance(m, nn.Conv2d):
                nn.init.kaiming_normal_(m.weight, mode="fan_out", nonlinearity='relu')
            elif isinstance(m, (nn.BatchNorm2d, nn.GroupNorm)):
                nn.init.constant_(m.weight, 1)
                nn.init.constant_(m.bias, 0)


    def _make_layer(self, block, planes, blocks, stride=1, dilate=False, thetak=1.):
        norm_layer = self._norm_layer
        previous_dilation = self.dilation
        layers = []
        thetaknew = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
        theta = thetaknew * (1. - thetak) / thetak
        layers.append(Module_optdnn_agd1(block, self.inplanes, planes, stride, self.groups, self.base_width, previous_dilation, norm_layer, theta))
        thetak = thetaknew
        self.inplanes = planes * block.expansion
        for _ in range(1, blocks):
            thetaknew = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
            theta = thetaknew * (1. - thetak) / thetak
            layers.append(Module_optdnn_agd1(block, self.inplanes, planes, groups=self.groups, base_width=self.base_width, dilation=self.dilation, norm_layer=norm_layer, theta=theta))
            thetak = thetaknew

        return nn.Sequential(*layers), thetak

    
    def _forward_impl(self, x):
        x = self.conv1(x)

        x_list = [x, x]
        x_list = self.layer1(x_list)
        x_list = self.spatial_transform1(x_list)
        x_list = self.layer2(x_list)
        if self.layer3 is not None:
            x_list = self.spatial_transform2(x_list)
            x_list = self.layer3(x_list)

        x = self.relu(self.bn(x_list[1]))
        x = self.avgpool(x)
        x = torch.flatten(x, 1)
        x = self.fc(x)

        return x


    def forward(self, x):
        return self._forward_impl(x)


def optdnn_agd1_dn(**kwargs):
    return OptDNN_AGD1(Block, [22, 22], **kwargs)

def optdnn_agd1_sw(**kwargs):
    return OptDNN_AGD1(Block, [2, 4, 2], nf=32, **kwargs)

