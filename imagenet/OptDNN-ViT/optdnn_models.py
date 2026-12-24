from typing import Any, Callable, Dict, Optional, Sequence, Set, Tuple, Type, Union, List
try:
    from typing import Literal
except ImportError:
    from typing_extensions import Literal
import torch
import torch.nn as nn
from functools import partial

from timm.models.vision_transformer import Block, VisionTransformer, _cfg
from timm.models.registry import register_model
from timm.models.layers import trunc_normal_, Mlp, PatchEmbed, get_act_layer, get_norm_layer
#from timm.layers import PatchEmbed, Mlp, DropPath, AttentionPoolLatent, RmsNorm, PatchDropout, SwiGLUPacked, \
#    trunc_normal_, lecun_normal_, resample_patch_embed, resample_abs_pos_embed, use_fused_attn, \
#    get_act_layer, get_norm_layer, LayerType

import numpy as np


__all__ = [
    'optdnn_vit_small_patch16_224',
]


class OptDNNBlock(Block):
    def __init__(
            self,
            dim: int,
            num_heads: int,
            mlp_ratio: float = 4.,
            qkv_bias: bool = False,
            qk_norm: bool = False,
            proj_drop: float = 0.,
            attn_drop: float = 0.,
            init_values: Optional[float] = None,
            drop_path: float = 0.,
            act_layer: nn.Module = nn.GELU,
            norm_layer: nn.Module = nn.LayerNorm,
            mlp_layer: nn.Module = Mlp,
            theta1: float = 1.,
            theta2: float = 1.,
    ) -> None:
        super().__init__(dim, num_heads, mlp_ratio, qkv_bias, qk_norm, proj_drop, attn_drop, init_values, drop_path, act_layer, norm_layer, mlp_layer)
        self.theta1 = nn.Parameter(theta1 * torch.ones((1)), requires_grad=True)
        self.theta2 = nn.Parameter(theta2 * torch.ones((1)), requires_grad=True)
        self.theta3 = nn.Parameter((1 - theta1) * torch.ones((1)), requires_grad=True)
        
    def forward(self, x_list):
        x, z = x_list[0], x_list[1]
        y = self.theta1 * z + (1 - self.theta1) * x
        attn_y = self.drop_path1(self.ls1(self.attn(self.norm1(y))))
        block_out = attn_y + self.drop_path2(self.ls2(self.mlp(self.norm2(y + attn_y))))
        z = self.theta2 * y + (1 - self.theta2) * x + block_out
        x = self.theta3 * x + (1 - self.theta3) * z
        #x = x + self.drop_path1(self.ls1(self.attn(self.norm1(x))))
        #x = x + self.drop_path2(self.ls2(self.mlp(self.norm2(x))))
        return [x, z]


class OptDNNVisionTransformer(VisionTransformer):
    def __init__(
            self,
            img_size: Union[int, Tuple[int, int]] = 224,
            patch_size: Union[int, Tuple[int, int]] = 16,
            in_chans: int = 3,
            num_classes: int = 1000,
            global_pool: Literal['', 'avg', 'token', 'map'] = 'token',
            embed_dim: int = 768,
            depth: int = 12,
            num_heads: int = 12,
            mlp_ratio: float = 4.,
            qkv_bias: bool = True,
            qk_norm: bool = False,
            init_values: Optional[float] = None,
            class_token: bool = True,
            no_embed_class: bool = False,
            reg_tokens: int = 0,
            pre_norm: bool = False,
            fc_norm: Optional[bool] = None,
            dynamic_img_size: bool = False,
            dynamic_img_pad: bool = False,
            drop_rate: float = 0.,
            pos_drop_rate: float = 0.,
            patch_drop_rate: float = 0.,
            proj_drop_rate: float = 0.,
            attn_drop_rate: float = 0.,
            drop_path_rate: float = 0.,
            weight_init: Literal['skip', 'jax', 'jax_nlhb', 'moco', ''] = '',
            embed_layer: Callable = PatchEmbed,
            norm_layer = None,
            act_layer = None,
            block_fn: Type[nn.Module] = Block,
            mlp_layer: Type[nn.Module] = Mlp,
            **kwargs
    ) -> None:
        super().__init__(img_size, patch_size, in_chans, num_classes, global_pool, embed_dim, depth, num_heads, mlp_ratio, qkv_bias, qk_norm, init_values, class_token,
                        no_embed_class, reg_tokens, pre_norm, fc_norm, dynamic_img_size, dynamic_img_pad, drop_rate, pos_drop_rate, patch_drop_rate, proj_drop_rate,
                        attn_drop_rate, drop_path_rate, weight_init, embed_layer, norm_layer, act_layer, block_fn, mlp_layer)

        norm_layer = get_norm_layer(norm_layer) or partial(nn.LayerNorm, eps=1e-6)
        act_layer = get_act_layer(act_layer) or nn.GELU

        dpr = [x.item() for x in torch.linspace(0, drop_path_rate, depth)]  # stochastic depth decay rule
        thetak = 1.
        theta_list = []
        for k in range(depth):
            theta_list.append(thetak)
            thetak = (-thetak ** 2 + np.sqrt(thetak ** 4 + 4 * thetak ** 2)) / 2.
        self.blocks = nn.Sequential(*[
            OptDNNBlock(
                dim=embed_dim,
                num_heads=num_heads,
                mlp_ratio=mlp_ratio,
                qkv_bias=qkv_bias,
                qk_norm=qk_norm,
                init_values=init_values,
                proj_drop=proj_drop_rate,
                attn_drop=attn_drop_rate,
                drop_path=dpr[i],
                norm_layer=norm_layer,
                act_layer=act_layer,
                mlp_layer=mlp_layer,
                theta1=theta_list[i],
                theta2=2./(1+theta_list[i]),
            )
            for i in range(depth)])

    def forward_features(self, x: torch.Tensor) -> torch.Tensor:
        x = self.patch_embed(x)
        x = self._pos_embed(x)
        x = self.patch_drop(x)
        x = self.norm_pre(x)
        #if self.grad_checkpointing and not torch.jit.is_scripting():
        #    x = checkpoint_seq(self.blocks, x)
        #else:
        #    x = self.blocks(x)
        x_list = [x, x]
        x_list = self.blocks(x_list)
        x = x_list[0]
        x = self.norm(x)
        return x


@register_model
def optdnn_vit_small_patch16_224(pretrained=False, **kwargs):
    model = OptDNNVisionTransformer(
        patch_size=16, embed_dim=384, depth=12, num_heads=6, mlp_ratio=4, qkv_bias=True,
        norm_layer=partial(nn.LayerNorm, eps=1e-6), **kwargs)
    model.default_cfg = _cfg()
    return model

