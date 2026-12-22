"""Portable numerical checks for the deployment graph, without a trained model."""

import unittest

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper
from onnx.reference import ReferenceEvaluator

from python_export.stage4_lower import lower_convolution
from python_export.stage4_quantize import encode8


class LoweringTests(unittest.TestCase):
    def test_temporal_upsampling(self):
        # The two U-Net upsamplers double the time length. Small, unequal input
        # and output channel counts exercise both weight order and alignment.
        rng = np.random.default_rng(11)
        weights = rng.standard_normal((3, 5, 4)).astype(np.float32)
        bias = rng.standard_normal(5).astype(np.float32)
        conv = helper.make_node("ConvTranspose", ["x", "w", "b"], ["y"], name="up", strides=[2], pads=[1, 1])
        for length in (4, 8):
            with self.subTest(length=length):
                x = rng.standard_normal((1, 3, length)).astype(np.float32)
                nodes, params, matrix, offset = lower_convolution(conv, length, weights, bias)
                params += [
                    numpy_helper.from_array(matrix, "w__gemm"),
                    numpy_helper.from_array(offset, "b__gemm"),
                ]
                graph = helper.make_graph(
                    nodes,
                    "up",
                    [helper.make_tensor_value_info("x", TensorProto.FLOAT, x.shape)],
                    [helper.make_tensor_value_info("y", TensorProto.FLOAT, [1, 5, 2 * length])],
                    params,
                )
                model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 19)])
                onnx.checker.check_model(model)
                (actual,) = ReferenceEvaluator(model).run(None, {"x": x})

                # Scatter each input's four contributions, then trim both ends.
                expected = np.zeros((1, 5, 2 * length + 2), dtype=np.float32)
                for t in range(length):
                    expected[0, :, 2 * t : 2 * t + 4] += np.einsum("i,iok->ok", x[0, :, t], weights)
                expected = expected[:, :, 1:-1] + bias[None, :, None]
                np.testing.assert_allclose(np.asarray(actual), expected, rtol=1e-5, atol=1e-6)

    def test_reject_grouped_convolution(self):
        conv = helper.make_node("Conv", ["x", "w", "b"], ["y"], group=2)
        with self.assertRaisesRegex(ValueError, "group=1"):
            lower_convolution(conv, 4, np.ones((2, 1, 3)), np.zeros(2))


class QuantizationTests(unittest.TestCase):
    def test_int8_saturates_and_rounds_ties_to_even(self):
        x = np.array([-150, -1.5, -0.5, 0.5, 1.5, 150], np.float32)
        np.testing.assert_array_equal(encode8(x, False), [-128, -2, 0, 0, 2, 127])

    def test_fp8_e4m3fn(self):
        # Include the smallest subnormal, two rounding ties, and saturation.
        x = np.array([-500, -1, 0, 2**-9, 1.0625, 1.1875, 448, 500], np.float32)
        codes = encode8(x, True)
        np.testing.assert_array_equal(codes, [0xFE, 0xB8, 0, 1, 0x38, 0x3A, 0x7E, 0x7E])


if __name__ == "__main__":
    unittest.main()
