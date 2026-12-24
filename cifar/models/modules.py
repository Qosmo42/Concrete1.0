import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function


def conv3x3(in_planes, out_planes, stride=1, groups=1, dilation=1):
    """3x3 convolution with padding"""
    return nn.Conv2d(in_planes, out_planes, kernel_size=3, stride=stride,
                     padding=dilation, groups=groups, bias=True, dilation=dilation)


def conv1x1(in_planes, out_planes, stride=1):
    """1x1 convolution"""
    return nn.Conv2d(in_planes, out_planes, kernel_size=1, stride=stride, bias=True)


# follow preact resnet
class Block(nn.Module):
    expansion = 1

    def __init__(self, inplanes, planes, stride=1, groups=1, base_width=64, 
                 dilation=1, norm_layer=None):
        super(Block, self).__init__()
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d

        if groups != 1 or base_width != 64:
            raise ValueError('BasicBlock only supports groups=1 and base_width=64')
        if dilation > 1:
            raise NotImplementedError("Dilation > 1 not supported in BasicBlock")

        self.bn1 = norm_layer(inplanes)
        self.conv1 = conv3x3(inplanes, planes, stride)
        self.bn2 = norm_layer(planes)
        self.conv2 = conv3x3(planes, planes)
        self.relu = nn.ReLU(inplace=True)
        self.stride = stride


    def forward(self, x):
        out = self.bn1(x)
        out = self.relu(out)
        out = self.conv1(out)
        out = self.bn2(out)
        out = self.relu(out)
        out = self.conv2(out)

        return out


class Bottleneck(nn.Module):

    expansion = 4

    def __init__(self, inplanes, planes, stride=1, groups=1, base_width=64, 
                 dilation=1, norm_layer=None):
        super(Bottleneck, self).__init__()
        if norm_layer is None:
            norm_layer = nn.BatchNorm2d

        width = int(planes * (base_width / 64.)) * groups

        self.bn1 = norm_layer(inplanes)
        self.conv1 = conv1x1(inplanes, width)
        self.bn2 = norm_layer(width)
        self.conv2 = conv3x3(width, width, stride, groups, dilation)
        self.bn3 = norm_layer(width)
        self.conv3 = conv1x1(width, planes * self.expansion)
        self.relu = nn.ReLU(inplace=True)
        self.stride = stride


    def forward(self, x):
        out = self.bn1(x)
        out = self.relu(out)
        out = self.conv1(out)
        out = self.bn2(out)
        out = self.relu(out)
        out = self.conv2(out)
        out = self.bn3(x)
        out = self.relu(out)
        out = self.conv3(out)

        return out


## follow densenet
class BlockD(nn.Module):

    def __init__(self, inplanes, growthRate=12, dropRate=0):
        super(BlockD, self).__init__()

        self.bn1 = nn.BatchNorm2d(inplanes)
        self.conv1 = conv3x3(inplanes, growthRate)
        self.relu = nn.ReLU(inplace=True)
        self.dropRate = dropRate


    def forward(self, x):
        out = self.bn1(x)
        out = self.relu(out)
        out = self.conv1(out)
        if self.dropRate > 0:
            out = F.dropout(out, p=self.dropRate, training=self.training)

        #out = torch.cat((x, out), 1)

        return out

class Block1x1(nn.Module):

    def __init__(self, inplanes, planes, dropRate=0):
        super(Block1x1, self).__init__()

        self.bn1 = nn.BatchNorm2d(inplanes)
        self.conv1 = conv1x1(inplanes, planes)
        self.relu = nn.ReLU(inplace=True)
        self.dropRate = dropRate


    def forward(self, x):
        out = self.bn1(x)
        out = self.relu(out)
        out = self.conv1(out)
        if self.dropRate > 0:
            out = F.dropout(out, p=self.dropRate, training=self.training)

        #out = torch.cat((x, out), 1)

        return out


class BottleneckD(nn.Module):

    def __init__(self, inplanes, expansion=4, growthRate=12, dropRate=0):
        super(BottleneckD, self).__init__()
        planes = expansion * growthRate

        self.bn1 = nn.BatchNorm2d(inplanes)
        self.conv1 = conv1x1(inplanes, planes)
        self.bn2 = nn.BatchNorm2d(planes)
        self.conv2 = conv3x3(planes, growthRate)
        self.relu = nn.ReLU(inplace=True)
        self.dropRate = dropRate


    def forward(self, x):
        out = self.bn1(x)
        out = self.relu(out)
        out = self.conv1(out)
        out = self.bn2(out)
        out = self.relu(out)
        out = self.conv2(out)
        if self.dropRate > 0:
            out = F.dropout(out, p=self.dropRate, training=self.training)

        #out = torch.cat((x, out), 1)

        return out


class SpatialTransform(nn.Module):

    def __init__(self, channel_in):
        super(SpatialTransform, self).__init__()

        self.channel_in = channel_in

        self.weight = torch.zeros(4, 1, 2, 2)

        self.weight[0, 0, 0, 0] = 1.
        self.weight[1, 0, 0, 1] = 1.
        self.weight[2, 0, 1, 0] = 1.
        self.weight[3, 0, 1, 1] = 1.

        self.weight = torch.cat([self.weight] * self.channel_in, 0)
        self.weight = nn.Parameter(self.weight)
        self.weight.requires_grad = False

    def forward(self, x):
        if isinstance(x, list):
            out = []
            for x_ in x:
                out.append(F.conv2d(x_, self.weight, bias=None, stride=2, groups=self.channel_in))
        else:
            out = F.conv2d(x, self.weight, bias=None, stride=2, groups=self.channel_in)
        return out
