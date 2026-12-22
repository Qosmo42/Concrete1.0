"""[AllINT4 Kit] Built-in Zero-Dependency PyTorch TorchDispatchMode ATen Hard Isolation Sandbox."""
import torch
from torch.utils._python_dispatch import TorchDispatchMode

_BANNED_FLOAT_GEMMS = {
    torch.ops.aten.mm.default, torch.ops.aten.bmm.default,
    torch.ops.aten.addmm.default, torch.ops.aten.baddbmm.default,
    torch.ops.aten._scaled_mm.default,
}
_BANNED_SDPAS = {
    torch.ops.aten._scaled_dot_product_flash_attention.default,
    torch.ops.aten._scaled_dot_product_efficient_attention.default,
    torch.ops.aten._scaled_dot_product_cudnn_attention.default,
    torch.ops.aten.scaled_dot_product_attention.default,
}


class AllINT4Sandbox(TorchDispatchMode):
    """Hard-blocks any floating-point GEMM or native float SDPA (allows integer int32 matmul on CPU!)."""
    def __init__(self, strict: bool = True):
        super().__init__()
        self.strict = strict
        self.banned_aten_float_gemm_calls = 0
        self.banned_aten_sdpa_calls = 0
        self.int_gemm_calls = 0

    def __torch_dispatch__(self, func, types, args=(), kwargs=None):
        kwargs = kwargs or {}
        if func in _BANNED_SDPAS:
            self.banned_aten_sdpa_calls += 1
            if self.strict:
                raise RuntimeError(f"[AllINT4Sandbox] BLOCKED float SDPA: {func}")
        elif func in _BANNED_FLOAT_GEMMS:
            # Allow pure-integer int32/int16 matmul (CPU pure-int backend); block ANY float GEMM!
            tensors = [a for a in args if isinstance(a, torch.Tensor)]
            if any(t.is_floating_point() for t in tensors):
                self.banned_aten_float_gemm_calls += 1
                if self.strict:
                    raise RuntimeError(f"[AllINT4Sandbox] BLOCKED float GEMM: {func} dtypes={[t.dtype for t in tensors]}")
            else:
                self.int_gemm_calls += 1
        return func(*args, **kwargs)
