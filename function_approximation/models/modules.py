import torch
import torch.nn as nn
import numpy as np
import torch.nn.functional as F
from torch.autograd import Function


class Block(nn.Module):

    def __init__(self, d_in, d_hidden, d_out=None):
        super(Block, self).__init__()

        if d_out is None:
            d_out = d_in
        self.linear1 = nn.Linear(d_in, d_hidden)
        self.linear2 = nn.Linear(d_hidden, d_out)
        self.relu = nn.ReLU(inplace=True)


    def forward(self, x):
        out = self.linear1(x)
        out = self.relu(out)
        out = self.linear2(out)

        return out
