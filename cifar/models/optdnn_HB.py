import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import *

__all__ = [
        "OptDNN_HB",
        "optdnn_hb_sw",
        "optdnn_hb_dn",
]


# model optdnn_hb, heavy ball
class Module_optdnn_hb(nn.Module):

    def __init__(self, block, inplanes, planes, stride=1, groups=1, 
                 base_width=64, dilation=1, norm_layer=None):
        super(Module_optdnn_hb, self).__init__()
        self.block = block(inplanes, planes, stride, groups, base_width,
                           dilation, norm_layer)
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d

        # beta learnable
        #self.beta = nn.Parameter(torch.tensor(1.))
        self.beta = nn.Parameter(torch.tensor(1./3))
        #self.beta = 1. / 3
        #self.beta = 1.

    def forward(self, x_list):
        x0 = x_list[0]
        x1 = x_list[1]

        block_out = self.block(x1)

        x2 = x1 + block_out + self.beta * (x1 - x0)

        return [x1, x2]


class OptDNN_HB(nn.Module):
    def __init__(self, block, layers, nf=16, num_classes=10, groups=1, width_per_group=64, 
                 replace_stride_with_dilation=None, norm_layer=None):
        super(OptDNN_HB, self).__init__()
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

        self.layer1 = self._make_layer(block, self.inplanes, layers[0])
        self.spatial_transform1 = SpatialTransform(self.inplanes)
        self.inplanes *= 4
        self.layer2 = self._make_layer(block, self.inplanes, layers[1])
        if len(layers) > 2:
            self.spatial_transform2 = SpatialTransform(self.inplanes)
            self.inplanes *= 4
            self.layer3 = self._make_layer(block, self.inplanes, layers[2])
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


    def _make_layer(self, block, planes, blocks, stride=1, dilate=False):
        norm_layer = self._norm_layer
        previous_dilation = self.dilation
        layers = []
        layers.append(Module_optdnn_hb(block, self.inplanes, planes, stride, self.groups, self.base_width, previous_dilation, norm_layer))
        self.inplanes = planes * block.expansion
        for _ in range(1, blocks):
            layers.append(Module_optdnn_hb(block, self.inplanes, planes, groups=self.groups, base_width=self.base_width, dilation=self.dilation, norm_layer=norm_layer))

        return nn.Sequential(*layers)

    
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


def optdnn_hb_dn(**kwargs):
    return OptDNN_HB(Block, [22, 22], **kwargs)


def optdnn_hb_sw(**kwargs):
    return OptDNN_HB(Block, [2, 4, 2], nf=32, **kwargs)

