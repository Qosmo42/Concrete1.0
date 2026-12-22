"""Fixed-shape TensorRT engines for off-line numerical verification."""

from contextlib import ExitStack
from pathlib import Path

import numpy as np
from polygraphy.backend.trt import EngineFromPath, TrtRunner


class TrtBackend:
    def __init__(self, engine_dir: Path):
        self._stack = ExitStack()
        try:
            self._vision = self._open(engine_dir / "vision_encoder.engine")
            self._unet = self._open(engine_dir / "noise_pred_net.engine")
        except BaseException:
            self.close()
            raise

    def _open(self, path):
        return self._stack.enter_context(TrtRunner(EngineFromPath(str(path))))

    def vision(self, obs):
        outputs = self._vision.infer(obs)
        # The runner reuses host output buffers across calls.
        return np.array(outputs["global_cond"], dtype=np.float32, copy=True)

    def unet(self, sample, timestep, global_cond):
        inputs = {"sample": sample, "timestep": timestep, "global_cond": global_cond}
        return np.array(self._unet.infer(inputs)["eps"], dtype=np.float32, copy=True)

    def close(self):
        self._stack.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc_info):
        self.close()
