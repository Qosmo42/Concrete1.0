"""CPU checks for the Stage 5 local equivalence test, using only in-memory mutations."""

from copy import deepcopy
import unittest

import numpy as np

import validate_stage5_local as local
from stage5_arm4 import fold_weight


@unittest.skipUnless(
    all((local.BASE / arm / "noise_pred_net.onnx").is_file() for arm in local.ARMS),
    "Requires the exported Arm 1, 2 and 4 ONNX models",
)
class LocalProbeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.models = {key: local.extract(key) for key in local.ARMS}
        cls.x = local.synthetic()["random_1"][None]

    def test_fp64_and_zero_bias(self):
        y = local.math_outputs(np.stack(list(local.synthetic().values())), self.models)
        bias = local.constants(self.models["arm1"])[local.BIAS]
        np.testing.assert_array_equal(y["conv64"][0], np.broadcast_to(bias[None, :, None], (1, 1024, 8)))
        for name in ("arm2_64", "arm4_64"):
            np.testing.assert_array_equal(y[name], y["conv64"])

    def test_fold_preserves_activation_qdq_and_rounds_to_frozen_half(self):
        model = deepcopy(self.models["arm2"])
        keep = [n for n in model.graph.node if n.name != local.TARGET + "_DQweight"]
        fold_weight(model)
        self.assertEqual(list(model.graph.node), keep)
        w = local.constants(model)["s4_733_wh"]
        stored = local.constants(self.models["arm4"])["s4_733_wh"]
        np.testing.assert_array_equal(w.view(np.uint16), stored.view(np.uint16))

    def test_reject_wrong_weight_axis_or_zero_point(self):
        model = deepcopy(self.models["arm2"])
        (dq,) = [n for n in model.graph.node if n.name == local.TARGET + "_DQweight"]
        dq.attribute[0].i = 1
        with self.assertRaises(ValueError):
            fold_weight(model)
        dq.attribute[0].i = 0
        (zero,) = [t for t in model.graph.initializer if t.name == dq.input[2]]
        zero.raw_data = b"\1" + zero.raw_data[1:]
        with self.assertRaises(ValueError):
            fold_weight(model)

    def test_reject_corrupt_window_crop_and_weights(self):
        for arm, name, mask in (
            ("arm2", local.TARGET + "__Lower/time_indices", 4),  # zero row -> first real row
            ("arm4", local.TARGET + "__Lower/end", 1),
            ("arm2", "s4_733_wq", 1),
            ("arm4", "s4_733_wh", 1),
        ):
            with self.subTest(arm=arm, name=name):
                (tensor,) = [t for t in self.models[arm].graph.initializer if t.name == name]
                original = tensor.raw_data
                try:
                    tensor.raw_data = bytes([original[0] ^ mask]) + original[1:]
                    with self.assertRaises((AssertionError, ValueError)):
                        local.math_outputs(self.x, self.models)
                finally:
                    tensor.raw_data = original


if __name__ == "__main__":
    unittest.main()
