# SPDX-License-Identifier: AGPL-3.0-only
import os
from setuptools import setup
from torch.utils.cpp_extension import BuildExtension, CUDAExtension

setup(
    name="glimmer_loop",
    version="0.1",
    packages=[],
    ext_modules=[
        CUDAExtension(
            "glimmer_loop",
            ["loop.cpp", "pair.cu"],
            extra_compile_args={
                "cxx": ["/O2", "/GL-", "/DNOMINMAX", "/bigobj", "/utf-8"]
                if os.name == "nt"
                else ["-O2", "-g0"],
                "nvcc": ["-O3", "--use_fast_math", "-DNOMINMAX", "--expt-relaxed-constexpr"]
                + (["-Xcompiler=/utf-8"] if os.name == "nt" else []),
            },
        )
    ],
    cmdclass={"build_ext": BuildExtension},
)
