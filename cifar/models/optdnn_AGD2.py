import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import *

__all__ = [
        "OptDNN_AGD2",
        "optdnn_agd2_sw",
        "optdnn_agd2_dn",
]


# model optdnn_agd2 AGD2
# resnet-like hyper-parameters
class Module_optdnn_agd2(nn.Module):

    def __init__(self, block, inplanes, planes, inplanes_origin, h_list, stride=1, groups=1, 
                 base_width=64, dilation=1, norm_layer=None):
        super(Module_optdnn_agd2, self).__init__()
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d
        # in experiments we set inplanes_origin == planes so that inplanes = k * planes
        self.block_num = inplanes // planes
        block_list = []
        for i in range(self.block_num):
            block_list.append(block(planes, planes, stride, groups, base_width, dilation, norm_layer))
        self.block_list = nn.ModuleList(block_list)

        ## h learnable
        #self.h = nn.Parameter(torch.tensor(h_list))

    def forward(self, x_list):
        x0_list = x_list[0] # list of previous components
        x1 = x_list[1]

        #block_out = self.block_list[0](x0_list[0]) * self.h[0]
        block_out = self.block_list[0](x0_list[0])
        for i in range(1, self.block_num):
            #block_out += self.block_list[i](x0_list[i]) * self.h[i]
            block_out += self.block_list[i](x0_list[i])

        x2 = x1 + block_out

        x0_list.append(x2)

        return [x0_list, x2]


class Transition_optdnn_agd2(nn.Module):
    def __init__(self, inplanes, outplanes):
        super(Transition_optdnn_agd2, self).__init__()
        self.bn1 = nn.BatchNorm2d(inplanes)
        self.conv1 = conv1x1(inplanes, outplanes)
        self.relu = nn.ReLU(inplace=True)
        self.spatial_transform = SpatialTransform(outplanes)

    def forward(self, x_list):
        x = torch.cat(x_list[0], 1)
        out = self.bn1(x)
        out = self.relu(out)
        out = self.conv1(out)
        out = self.spatial_transform(out)
        return [[out], out]


class OptDNN_AGD2(nn.Module):
    def __init__(self, block, layers, nf=16, num_classes=10, groups=1, width_per_group=64, 
                 replace_stride_with_dilation=None, norm_layer=None):
        super(OptDNN_AGD2, self).__init__()
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d
        self._norm_layer = norm_layer

        self.inplanes = nf
        self.current_inplanes = self.inplanes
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
        self.trans1 = Transition_optdnn_agd2(self.current_inplanes, self.inplanes)
        self.inplanes *= 4
        self.current_inplanes = self.inplanes
        self.layer2 = self._make_layer(block, self.current_inplanes, layers[1])
        if len(layers) > 2:
            self.trans2 = Transition_optdnn_agd2(self.current_inplanes, self.inplanes)
            self.inplanes *= 4
            self.current_inplanes = self.inplanes
            self.layer3 = self._make_layer(block, self.current_inplanes, layers[2])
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


    def _make_layer(self, block, planes, blocks):
        thetak = 1.

        norm_layer = self._norm_layer
        layers = []
        thetaknew = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
        theta = thetaknew * (1 - thetak) / thetak
        thetak = thetaknew
        h_list = []
        h_list.append(1 + theta)
        layers.append(Module_optdnn_agd2(block, self.current_inplanes, planes, self.inplanes, h_list, norm_layer=norm_layer))
        self.current_inplanes += planes
        for i in range(1, blocks):
            thetaknew = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
            theta = thetaknew * (1 - thetak) / thetak
            thetak = thetaknew
            h_list_new = []
            for j in range(i - 1):
                h_list_new.append(theta * h_list[j])
            h_list_new.append(theta * (h_list[i - 1] - 1))
            h_list_new.append(1 + theta)
            h_list = h_list_new
            layers.append(Module_optdnn_agd2(block, self.current_inplanes, planes, planes, h_list, norm_layer=norm_layer))
            self.current_inplanes += planes

        return nn.Sequential(*layers)

    
    def _forward_impl(self, x):
        x = self.conv1(x)

        x_list = [[x], x]
        x_list = self.layer1(x_list)
        x_list = self.trans1(x_list)
        x_list = self.layer2(x_list)
        if self.layer3 is not None:
            x_list = self.trans2(x_list)
            x_list = self.layer3(x_list)

        x = self.relu(self.bn(x_list[1]))
        x = self.avgpool(x)
        x = torch.flatten(x, 1)
        x = self.fc(x)

        return x


    def forward(self, x):
        return self._forward_impl(x)


def optdnn_agd2_dn(**kwargs):
    return OptDNN_AGD2(Block, [8, 6], **kwargs)

def optdnn_agd2_sw(**kwargs):
    return OptDNN_AGD2(Block, [2, 2, 2], nf=27, **kwargs)

