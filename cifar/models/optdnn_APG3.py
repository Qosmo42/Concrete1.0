import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function

from .modules import *

__all__ = [
        "OptDNN_APG3",
        "optdnn_apg3_sw",
        "optdnn_apg3_dn",
]


# model optdnn_apg3 APG3
# resnet-like hyper-parameters
class Module_optdnn_apg3(nn.Module):

    def __init__(self, block, inplanes, planes, inplanes_origin, theta_list, stride=1, groups=1, 
                 base_width=64, dilation=1, norm_layer=None, theta1=1., theta2=1., theta3=1.):
        super(Module_optdnn_apg3, self).__init__()
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d
        # in experiments we set inplanes_origin == planes so that inplanes = k * planes
        self.block_num = inplanes // planes
        block_list = []
        for i in range(self.block_num):
            block_list.append(block(planes, planes, stride, groups, base_width, dilation, norm_layer))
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


class Transition_optdnn_apg3(nn.Module):
    def __init__(self, inplanes, outplanes):
        super(Transition_optdnn_apg3, self).__init__()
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
        return [[out], out, out]


class OptDNN_APG3(nn.Module):
    def __init__(self, block, layers, nf=16, num_classes=10, groups=1, width_per_group=64, 
                 replace_stride_with_dilation=None, norm_layer=None):
        super(OptDNN_APG3, self).__init__()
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
        self.trans1 = Transition_optdnn_apg3(self.current_inplanes, self.inplanes)
        self.inplanes *= 4
        self.current_inplanes = self.inplanes
        self.layer2 = self._make_layer(block, self.current_inplanes, layers[1])
        if len(layers) > 2:
            self.trans2 = Transition_optdnn_apg3(self.current_inplanes, self.inplanes)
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
        thetaksum = 1.
        theta_list = [1. / thetak]

        norm_layer = self._norm_layer
        layers = []
        theta1 = 1. / (1 + thetaksum)
        theta2 = thetak
        theta3 = thetak
        theta_list_ = [x / (1. + thetaksum) for x in theta_list]
        layers.append(Module_optdnn_apg3(block, self.current_inplanes, planes, self.inplanes, theta_list_, norm_layer=norm_layer, theta1=theta1, theta2=theta2, theta3=theta3))
        self.current_inplanes += planes
        for _ in range(1, blocks):
            thetak = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
            thetaksum += thetak
            theta_list.append(1. / thetak)
            theta1 = 1. / (1 + thetaksum)
            theta2 = thetak
            theta3 = thetak
            theta_list_ = [x / (1. + thetaksum) for x in theta_list]
            layers.append(Module_optdnn_apg3(block, self.current_inplanes, planes, planes, theta_list_, norm_layer=norm_layer, theta1=theta1, theta2=theta2, theta3=theta3))
            self.current_inplanes += planes

        return nn.Sequential(*layers)

    
    def _forward_impl(self, x):
        x = self.conv1(x)

        x_list = [[x], x, x]
        x_list = self.layer1(x_list)
        x_list = self.trans1(x_list)
        x_list = self.layer2(x_list)
        if self.layer3 is not None:
            x_list = self.trans2(x_list)
            x_list = self.layer3(x_list)

        x = self.relu(self.bn(x_list[2]))
        x = self.avgpool(x)
        x = torch.flatten(x, 1)
        x = self.fc(x)

        return x


    def forward(self, x):
        return self._forward_impl(x)


def optdnn_apg3_dn(**kwargs):
    return OptDNN_APG3(Block, [8, 6], **kwargs)

def optdnn_apg3_sw(**kwargs):
    return OptDNN_APG3(Block, [2, 2, 2], nf=27, **kwargs)

