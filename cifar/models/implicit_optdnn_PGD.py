import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function
from copy import deepcopy

from .modules import *
from .solvers import anderson, broyden

__all__ = [
        "ImpOptDNN_PGD",
        "impoptdnn_pgd_sw",
        "impoptdnn_pgd_dn",
]


# model implicit optdnn_pgd, PGD
class Module_impoptdnn_pgd(nn.Module):

    def __init__(self, block, inplanes, planes, stride=1, groups=1, 
                 base_width=64, dilation=1, norm_layer=None):
        super(Module_impoptdnn_pgd, self).__init__()
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d
        self.block1 = block(inplanes, planes, stride, groups, base_width,
                            dilation, norm_layer)
        self.block2 = block(planes, planes, 1, groups, base_width,
                            dilation, norm_layer)

        self.iter = 5
        #self.wd = 0.01
        self.graph = False


    def forward(self, x_list):
        x = x_list[0]

        x0 = x + self.block1(x)

        #with torch.no_grad():
        #    x_ = x0 + self.block2(x0)
        #    shape = x_.shape
        #    func = lambda z: (x0 + self.block2(z.reshape(shape))).reshape(shape[0], -1, 1)
        #    x_ = x_.reshape(shape[0], -1, 1)
        #    #result = anderson(func, x_, threshold=10)
        #    result = anderson(func, x_, threshold=30)
        #    #result = broyden(func, x_, threshold=30)
        #    x = result['result'].reshape(shape)

        ##x = x0 + self.block2(x)
        #if self.training:
        #    for i in range(self.iter):
        #        x = (x0 + self.block2(x) + x) / 2

        x = x0 + self.block2(x0)
        #for i in range(self.iter):
        #    block2_i = deepcopy(self.block2)
        #    with torch.set_grad_enabled(True):
        #        x.requires_grad_(True)
        #        loss = torch.norm(x - x0 - block2_i(x)) ** 2 / 2.
        #        f = torch.autograd.grad(loss, x, retain_graph=self.graph, create_graph=self.graph)
        #        x = x - self.wd * f[0]
        for i in range(self.iter):
            x = x0 + self.block2(x)

        return [x]


class ImpOptDNN_PGD(nn.Module):
    def __init__(self, block, layers, nf=16, num_classes=10, groups=1, width_per_group=64, 
                 replace_stride_with_dilation=None, norm_layer=None):
        super(ImpOptDNN_PGD, self).__init__()
        if norm_layer is None:
            norm_layer = lambda x: nn.GroupNorm(4, x)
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
        self.norm = norm_layer(self.inplanes * block.expansion)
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
        layers.append(Module_impoptdnn_pgd(block, self.inplanes, planes, stride, self.groups, self.base_width, previous_dilation, norm_layer))
        self.inplanes = planes * block.expansion
        for _ in range(1, blocks):
            layers.append(Module_impoptdnn_pgd(block, self.inplanes, planes, groups=self.groups, base_width=self.base_width, dilation=self.dilation, norm_layer=norm_layer))

        return nn.Sequential(*layers)

    
    def _forward_impl(self, x):
        x = self.conv1(x)

        x_list = [x]
        x_list = self.layer1(x_list)
        x_list = self.spatial_transform1(x_list)
        x_list = self.layer2(x_list)
        if self.layer3 is not None:
            x_list = self.spatial_transform2(x_list)
            x_list = self.layer3(x_list)

        x = self.relu(self.norm(x_list[0]))
        x = self.avgpool(x)
        x = torch.flatten(x, 1)
        x = self.fc(x)

        return x


    def forward(self, x):
        return self._forward_impl(x)


def impoptdnn_pgd_dn(**kwargs):
    return ImpOptDNN_PGD(Block, [11, 11], **kwargs)


def impoptdnn_pgd_sw(**kwargs):
    return ImpOptDNN_PGD(Block, [1, 2, 1], nf=32, **kwargs)


