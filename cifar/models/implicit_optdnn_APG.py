import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function
from copy import deepcopy

from .modules import *
from .solvers import anderson, broyden

__all__ = [
        "ImpOptDNN_APG",
        "impoptdnn_apg_sw",
        "impoptdnn_apg_dn",
]


# model implicit optdnn_apg, APG
class Module_impoptdnn_apg(nn.Module):

    def __init__(self, block, inplanes, planes, stride=1, groups=1, 
                 base_width=64, dilation=1, norm_layer=None, thetak=1.):
        super(Module_impoptdnn_apg, self).__init__()
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d
        self.block1 = block(inplanes, planes, stride, groups, base_width,
                            dilation, norm_layer)
        self.block2 = block(planes, planes, 1, groups, base_width,
                            dilation, norm_layer)

        self.iter = 5
        #self.wd = 0.01
        self.graph = False

        # theta learnable
        self.theta1 = nn.Parameter(torch.tensor(thetak))
        self.theta2 = nn.Parameter(torch.tensor(1. / thetak))
        self.theta3 = nn.Parameter(torch.tensor(1 - thetak))


    def forward(self, x_list):
        z = x_list[0]
        x = x_list[1]

        y = self.theta1 * z + (1 - self.theta1) * x
        z0 = self.theta2 * y + (1 - self.theta2) * x + self.block1(y)

        #with torch.no_grad():
        #    z_ = z0 + self.block2(z0)
        #    shape = z_.shape
        #    func = lambda z: (z0 + self.block2(z.reshape(shape))).reshape(shape[0], -1, 1)
        #    z_ = z_.reshape(shape[0], -1, 1)
        #    result = anderson(func, z_, threshold=30)
        #    z = result['result'].reshape(shape)
        #if self.training:
        #    for i in range(self.iter):
        #        z = (z0 + self.block2(z) + z) / 2

        z = z0 + self.block2(z0)
        for i in range(self.iter):
            z = z0 + self.block2(z)
            #z = (z0 + self.block2(z) + z) / 2.

        x = self.theta3 * x + (1 - self.theta3) * z

        return [z, x]


class ImpOptDNN_APG(nn.Module):
    def __init__(self, block, layers, nf=16, num_classes=10, groups=1, width_per_group=64, 
                 replace_stride_with_dilation=None, norm_layer=None):
        super(ImpOptDNN_APG, self).__init__()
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


    def _make_layer(self, block, planes, blocks, stride=1, dilate=False, thetak=1.):
        norm_layer = self._norm_layer
        previous_dilation = self.dilation
        layers = []
        layers.append(Module_impoptdnn_apg(block, self.inplanes, planes, stride, self.groups, self.base_width, previous_dilation, norm_layer, thetak))
        thetaknew = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
        thetak = thetaknew
        self.inplanes = planes * block.expansion
        for _ in range(1, blocks):
            layers.append(Module_impoptdnn_apg(block, self.inplanes, planes, groups=self.groups, base_width=self.base_width, dilation=self.dilation, norm_layer=norm_layer, thetak=thetak))
            thetaknew = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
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

        x = self.relu(self.norm(x_list[1]))
        x = self.avgpool(x)
        x = torch.flatten(x, 1)
        x = self.fc(x)

        return x


    def forward(self, x):
        return self._forward_impl(x)


def impoptdnn_apg_dn(**kwargs):
    return ImpOptDNN_APG(Block, [11, 11], **kwargs)


def impoptdnn_apg_sw(**kwargs):
    return ImpOptDNN_APG(Block, [1, 2, 1], nf=32, **kwargs)

